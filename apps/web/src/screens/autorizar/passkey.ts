// #66 Login com a passkey (Face ID) dentro da tela de consentimento, pela mesma API do #54 (/auth/login/*).
// Fica aqui (e não importado de screens/entrar) para a tela de consentimento não depender da casca do app.
import { b64urlDecode, b64urlEncode } from "@ciclo/core";
import { reterSessaoNova } from "../../lib/store/reter.ts";

const buf = (s: string) => b64urlDecode(s).buffer as ArrayBuffer;
const enc = (b: ArrayBuffer) => b64urlEncode(new Uint8Array(b));

export class ErroApi extends Error { status: number; code?: string; constructor(m: string, s: number, c?: string) { super(m); this.status = s; this.code = c; } }

/** #322 A conta cujo nome a tela mostra (id vindo do /oauth/pedido). Vai no X-Ciclo-Conta do Face ID e do decidir: com outra conta
 *  no cookie (login em outra aba), o servidor responde 409 conta_mudou e nada é permitido em nome dela. */
export const contaDaTela = { id: null as string | null };

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const quem: Record<string, string> = contaDaTela.id ? { "X-Ciclo-Conta": contaDaTela.id } : {};
  const r = await fetch(path, { method, credentials: "same-origin", headers: body ? { "Content-Type": "application/json", ...quem } : quem, body: body ? JSON.stringify(body) : undefined });
  const data = r.headers.get("Content-Type")?.includes("json") ? await r.json() : null;
  if (!r.ok) throw new ErroApi((await import("../../lib/aviso/mapa.ts")).mensagem(r.status, data), r.status, data?.code); // #452 mapa único: nunca "HTTP 502" cru
  return data as T;
}

export const temPasskey = () => "PublicKeyCredential" in window && !!navigator.credentials;

export async function entrarComPasskey(): Promise<void> {
  const o = await api<{ challengeId: string; options: any }>("POST", "/auth/login/options", {});
  const cred = await navigator.credentials.get({ publicKey: { ...o.options, challenge: buf(o.options.challenge) } }) as PublicKeyCredential | null;
  if (!cred) throw new Error("cancelado");
  const r = cred.response as AuthenticatorAssertionResponse;
  await api("POST", "/auth/login", {
    challengeId: o.challengeId,
    credential: { id: cred.id, type: cred.type, response: { clientDataJSON: enc(r.clientDataJSON), authenticatorData: enc(r.authenticatorData), signature: enc(r.signature), userHandle: r.userHandle ? enc(r.userHandle) : null } },
  });
  reterSessaoNova(); // #739 sessão nova: o que está no aparelho pode ser de outra conta
}

/** #62 Face ID de novo sem deslogar (/auth/reauth): o consentimento é ação sensível. #225: o servidor gira o token (cookie novo). */
export async function confirmarFaceId(): Promise<void> {
  const o = await api<{ challengeId: string; options: any }>("POST", "/auth/reauth/options", {});
  const cred = await navigator.credentials.get({ publicKey: { ...o.options, challenge: buf(o.options.challenge), allowCredentials: (o.options.allowCredentials ?? []).map((c: { id: string; type: "public-key" }) => ({ ...c, id: buf(c.id) })) } }) as PublicKeyCredential | null;
  if (!cred) throw new Error("cancelado");
  const r = cred.response as AuthenticatorAssertionResponse;
  await api("POST", "/auth/reauth", {
    challengeId: o.challengeId,
    credential: { id: cred.id, type: cred.type, response: { clientDataJSON: enc(r.clientDataJSON), authenticatorData: enc(r.authenticatorData), signature: enc(r.signature), userHandle: r.userHandle ? enc(r.userHandle) : null } },
  }).catch((e) => {
    // #237 outro Face ID desta sessão (outra aba) ganhou a corrida: o cookie novo pode ainda não ter chegado. Não segue para o
    // /oauth/decidir com o antigo; a tela fica aberta e a pessoa toca de novo.
    if (e instanceof ErroApi && e.status === 409 && e.code === "sessao_girada") throw new ErroApi(GIRADA_MSG, 409, e.code);
    throw e;
  });
}
export const GIRADA_MSG = "O Face ID já foi confirmado em outra aba. Toque em Permitir com Face ID de novo.";
export const CONTA_MUDOU_MSG = "A conta deste navegador mudou em outra aba. Confira a conta abaixo e toque de novo.";

export function erroTexto(e: unknown): string {
  if (e instanceof ErroApi) return e.code === "turnstile" ? "Muitas tentativas. Entre pelo app do Ciclo primeiro e volte a esta tela." : e.message;
  const n = (e as { name?: string })?.name;
  if (n === "NotAllowedError") return "Cancelado, ou não há passkey do Ciclo neste aparelho.";
  if (n === "SecurityError") return "O navegador recusou: abra pelo endereço oficial do Ciclo (https).";
  return "Não deu certo. Tente de novo.";
}
