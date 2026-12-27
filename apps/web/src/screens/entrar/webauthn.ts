// #54: passkey no navegador (WebAuthn). O servidor manda as opções em base64url; aqui viram ArrayBuffer e voltam.
import { b64urlDecode, b64urlEncode } from "@ciclo/core";
import { HttpError, api } from "../../lib/api/index.ts";
import { textoDoErro } from "../../lib/aviso/texto.ts";
import { reterCache } from "../../lib/store/dono.ts";

const buf = (s: string) => b64urlDecode(s).buffer as ArrayBuffer;
const enc = (b: ArrayBuffer) => b64urlEncode(new Uint8Array(b));

export const temPasskey = () => typeof window !== "undefined" && "PublicKeyCredential" in window && !!navigator.credentials;

/** #741 Recusas do servidor escritas para quem desenvolve ("Login recusado (rpId)", "Credencial malformada", "Desafio vencido"). */
const TECNICO = /^(passkey|login) recusad[oa] \(|^credencial /i, VENCIDO = /^desafio /i, OUTRA = /^(use a passkey desta conta|passkey não reconhecida)/i;

/** Mensagem curta para erro de cerimônia: o que houve e o que fazer (cancelou, demorou, sem passkey, sem suporte, servidor recusou). */
export function erroPasskey(e: unknown): string {
  if (e instanceof HttpError) {
    if (VENCIDO.test(e.message)) return "O pedido do Face ID venceu. Toque no botão para tentar de novo.";
    if (OUTRA.test(e.message)) return "Esta passkey não vale aqui. Escolha a da sua conta ou use outro jeito de entrar."; // #741 a mesma frase nos dois casos: não diz se é de outra conta
    return TECNICO.test(e.message) ? "Não deu para confirmar esta passkey. Tente de novo ou use outro jeito de entrar." : e.message;
  }
  const n = (e as { name?: string })?.name;
  if (n === "NotAllowedError" || n === "AbortError" || (e as Error)?.message === "cancelado") return "O Face ID foi cancelado, ou este aparelho não tem a passkey da conta. Toque no botão para tentar de novo.";
  if (n === "TimeoutError") return "O Face ID demorou demais. Toque no botão para tentar de novo.";
  if (n === "OperationError") return "Já há um pedido de Face ID aberto neste aparelho. Feche-o e tente de novo.";
  if (n === "NotSupportedError") return "Este aparelho não aceita a passkey do app. Use outro jeito de entrar.";
  if (n === "InvalidStateError") return "Este aparelho já tem uma passkey desta conta.";
  if (n === "SecurityError") return "O navegador recusou: abra o app pelo endereço oficial (https).";
  return textoDoErro(e, "Não deu certo. Tente de novo.");
}

/** #741 Pede a passkey ao aparelho. O prazo do servidor vale também aqui: se o sistema nunca responder (o app foi para o fundo no meio
 *  do Face ID), o pedido é encerrado e o botão volta. */
async function cerimonia(tipo: "create" | "get", publicKey: any): Promise<PublicKeyCredential> {
  const c = new AbortController();
  let t: ReturnType<typeof setTimeout> | undefined;
  const prazo = new Promise<never>((_, falhar) => {
    t = setTimeout(() => { falhar(Object.assign(new Error("prazo"), { name: "TimeoutError" })); c.abort(); }, (publicKey.timeout ?? 120_000) + 5_000);
  });
  try {
    const cred = await Promise.race([navigator.credentials[tipo]({ publicKey, signal: c.signal }), prazo]);
    if (!cred) throw new Error("cancelado");
    return cred as PublicKeyCredential;
  } finally { clearTimeout(t); }
}

/** Cria a passkey: convite, primeiro acesso (setup) ou mais uma passkey da conta logada ({}). */
export async function criarPasskey(body: Record<string, unknown>): Promise<{ codigos?: string[]; sincronizada?: boolean; conta?: string }> {
  const o = await api<{ challengeId: string; options: any }>("POST", "/auth/register/options", body);
  const op = o.options;
  const cred = await cerimonia("create", {
    ...op, challenge: buf(op.challenge), user: { ...op.user, id: buf(op.user.id) },
    excludeCredentials: (op.excludeCredentials ?? []).map((c: { id: string; type: "public-key" }) => ({ ...c, id: buf(c.id) })),
  });
  const r = cred.response as AuthenticatorAttestationResponse;
  const feito = await api<{ codigos?: string[]; sincronizada?: boolean; conta?: string }>("POST", "/auth/register", {
    challengeId: o.challengeId,
    credential: { id: cred.id, type: cred.type, response: { clientDataJSON: enc(r.clientDataJSON), attestationObject: enc(r.attestationObject), transports: r.getTransports?.() ?? [] } },
  });
  if (body.convite || body.setup) reterCache(); // #739 conta criada ou passkey refeita: sessão nova (cadastro pode parar nos códigos)
  return feito;
}

/** #62 Face ID de novo sem deslogar: destrava depois de 7 dias fechado e libera ações sensíveis por 5 min. #225: o servidor gira o
 *  token (cookie novo). #237: perder a corrida para outro Face ID desta aba, com o cookie ainda da mesma conta, vale como feito
 *  (lib/api confere); senão o 409 sobe como "tente de novo" e a ação sensível não segue. */
export async function faceIdDeNovo(): Promise<{ conta?: string }> {
  const o = await api<{ challengeId: string; options: any }>("POST", "/auth/reauth/options", {});
  const op = o.options;
  const cred = await cerimonia("get", { ...op, challenge: buf(op.challenge), allowCredentials: (op.allowCredentials ?? []).map((c: { id: string; type: "public-key" }) => ({ ...c, id: buf(c.id) })) });
  const r = cred.response as AuthenticatorAssertionResponse;
  return api("POST", "/auth/reauth", {
    challengeId: o.challengeId,
    credential: { id: cred.id, type: cred.type, response: { clientDataJSON: enc(r.clientDataJSON), authenticatorData: enc(r.authenticatorData), signature: enc(r.signature), userHandle: r.userHandle ? enc(r.userHandle) : null } },
  });
}

/** #288 Trocar o e-mail da administração: desafio novo só para esta ação, a passkey deste aparelho com Face ID NA HORA e a troca.
 *  Sem e-mail enviado. Se der certo, todas as sessões da administração caem (inclusive esta). */
export async function trocarEmailComPasskey(email: string, confirmacao: string): Promise<void> {
  const o = await api<{ challengeId: string; options: any }>("POST", "/api/account/email/opcoes", {});
  const op = o.options;
  const cred = await cerimonia("get", { ...op, challenge: buf(op.challenge), allowCredentials: (op.allowCredentials ?? []).map((c: { id: string; type: "public-key" }) => ({ ...c, id: buf(c.id) })) });
  const r = cred.response as AuthenticatorAssertionResponse;
  await api("POST", "/api/account/email", {
    challengeId: o.challengeId, email, confirmacao,
    credential: { id: cred.id, type: cred.type, response: { clientDataJSON: enc(r.clientDataJSON), authenticatorData: enc(r.authenticatorData), signature: enc(r.signature), userHandle: r.userHandle ? enc(r.userHandle) : null } },
  });
}

/** Ação sensível (chave do Chat, convidar, apagar conta, códigos, sair de todos): se o servidor pedir, faz o Face ID e tenta de novo uma vez. */
export async function comFaceId<T>(f: () => Promise<T>): Promise<T> {
  try { return await f(); } catch (e) {
    if (!(e instanceof HttpError) || e.status !== 403 || (e.data as { code?: string } | null)?.code !== "reauth") throw e;
    await faceIdDeNovo();
    return f();
  }
}

/** Login com a passkey deste aparelho (ou de um iPhone por perto, pelo QR do próprio sistema). `conta`: quem entrou. */
export async function entrarComPasskey(extra: Record<string, unknown> = {}): Promise<{ conta?: string }> {
  const o = await api<{ challengeId: string; options: any }>("POST", "/auth/login/options", extra);
  const cred = await cerimonia("get", { ...o.options, challenge: buf(o.options.challenge) });
  const r = cred.response as AuthenticatorAssertionResponse;
  return api("POST", "/auth/login", {
    challengeId: o.challengeId,
    credential: {
      id: cred.id, type: cred.type,
      response: { clientDataJSON: enc(r.clientDataJSON), authenticatorData: enc(r.authenticatorData), signature: enc(r.signature), userHandle: r.userHandle ? enc(r.userHandle) : null },
    },
  });
}
