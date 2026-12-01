// #170 Entrar com Google (ADR-0017): OIDC authorization code no servidor, com PKCE S256 e sem script do Google na página.
// Regras puras: o PKCE, a URL de autorização, o corpo do token e a conferência das claims do id_token. A conta é presa ao `sub`,
// nunca ao e-mail. O id_token chega direto do endpoint de token do Google por TLS (host fixo), então a assinatura é dispensada
// (OIDC Core 3.1.3.7, item 6), mas TODAS as claims são conferidas aqui. Nada de foto nem de perfil: só sub, e-mail e nome.
import { b64urlDecode, b64urlEncode, nomeValido as nomeCad } from "./conta.ts";
import { emailValido, sobrenomeValido } from "./cadastro.ts";

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
export const GOOGLE_ISS: readonly string[] = ["https://accounts.google.com", "accounts.google.com"];
export const GOOGLE_SCOPE = "openid email profile";
/** Cookie curto que prende o `state` ao navegador que começou o login. */
export const GOOGLE_COOKIE = "__Host-ciclo-g";
/** O login com o Google precisa terminar em 10 min (state, nonce e verificador de uso único). */
export const GOOGLE_STATE_MS = 10 * 60_000;
/** Folga de relógio para exp/iat. */
export const GOOGLE_FOLGA_MS = 60_000;
export const GOOGLE_CALLBACK = "/auth/google/callback";
/** max_age (OIDC): pede ao Google o auth_time do último login de verdade. select_account sozinho não pede a senha de novo. */
export const GOOGLE_MAX_AGE_S = 300;

export type IntencaoGoogle = "entrar" | "criar" | "vincular";
export const intencaoGoogle = (v: unknown): IntencaoGoogle | null => (v === "entrar" || v === "criar" || v === "vincular" ? v : null);

/** Ligado só com os dois secrets. Sem eles: /auth/status diz google:false, as rotas dão 404 e nenhum botão aparece. */
export const googleLigado = (env: { GOOGLE_CLIENT_ID?: string; GOOGLE_CLIENT_SECRET?: string }) =>
  !!env.GOOGLE_CLIENT_ID?.trim() && !!env.GOOGLE_CLIENT_SECRET?.trim();

/** Motivos que a tela mostra depois do retorno do Google (`?google=<código>` no hash). Só estes valem. */
export const GOOGLE_ERRO_MSG = {
  conectado: "Google conectado. Agora você também entra com ele.",
  cancelado: "Login com o Google cancelado.",
  state: "O login com o Google venceu ou começou em outro navegador. Tente de novo.",
  token: "O Google não confirmou o login. Tente de novo.",
  email_nao_verificado: "Este e-mail do Google ainda não foi verificado pelo Google.",
  desconhecido: "Não foi possível entrar com este Google. Já tem conta? Entre com a passkey e conecte o Google em Conta. Se ainda não tem conta, peça um convite.",
  sem_vinculo: "Já existe uma conta com este e-mail: entre com a passkey e conecte o Google em Conta.",
  email_convite: "Este convite é de outro e-mail. Entre no Google com o e-mail do convite.",
  convite: "Este convite não vale mais. Peça um novo a quem te convidou.",
  sem_vagas: "Sem vagas nesta fase do piloto. Fale com quem te convidou.",
  outra_conta: "Este Google já está conectado a outra conta do Ciclo.",
  ja_tem_google: "Esta conta já tem outro Google conectado. Desconecte o atual antes.",
  sessao: "Sua sessão mudou no meio do caminho. Entre de novo e tente conectar.",
  reauth: "Confirme com o Face ID e tente conectar de novo.",
  fora: "O Google não respondeu agora. Tente de novo em instantes.",
  limite: "Muitas tentativas. Espere alguns minutos.",
  erro: "Não deu certo. Tente de novo.",
} as const;
export type CodigoGoogle = keyof typeof GOOGLE_ERRO_MSG;
export const codigoGoogle = (v: unknown): CodigoGoogle | null =>
  typeof v === "string" && Object.prototype.hasOwnProperty.call(GOOGLE_ERRO_MSG, v) ? (v as CodigoGoogle) : null;

// ---- PKCE (RFC 7636) ----
/** code_verifier = base64url de 32 bytes aleatórios (43 caracteres). */
export function pkceVerifierDe(bytes: Uint8Array): string {
  if (bytes.length !== 32) throw new Error("o verificador PKCE usa 32 bytes");
  return b64urlEncode(bytes);
}
/** code_challenge = base64url(SHA-256(verifier)). */
export async function pkceS256(verifier: string): Promise<string> {
  return b64urlEncode(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
}

export function urlAutorizacaoGoogle(o: { clientId: string; redirectUri: string; state: string; nonce: string; codeChallenge: string }): string {
  const q = new URLSearchParams({
    client_id: o.clientId, redirect_uri: o.redirectUri, response_type: "code", scope: GOOGLE_SCOPE,
    state: o.state, nonce: o.nonce, code_challenge: o.codeChallenge, code_challenge_method: "S256", prompt: "select_account",
    max_age: String(GOOGLE_MAX_AGE_S),
  });
  return `${GOOGLE_AUTH_URL}?${q}`;
}

export function corpoTokenGoogle(o: { code: string; clientId: string; clientSecret: string; redirectUri: string; codeVerifier: string }): string {
  return new URLSearchParams({
    grant_type: "authorization_code", code: o.code, client_id: o.clientId, client_secret: o.clientSecret, redirect_uri: o.redirectUri, code_verifier: o.codeVerifier,
  }).toString();
}

// ---- id_token ----
/** Payload do JWT (sem conferir a assinatura: o token veio do endpoint de token por TLS). null = formato inválido. */
export function lerIdToken(jwt: unknown): Record<string, unknown> | null {
  if (typeof jwt !== "string" || jwt.length > 8192) return null;
  const p = jwt.split(".");
  if (p.length !== 3 || !p[1]) return null;
  try {
    const o = JSON.parse(new TextDecoder().decode(b64urlDecode(p[1])));
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : null;
  } catch { return null; }
}

export type ErroIdToken = "formato" | "iss" | "aud" | "exp" | "iat" | "nonce" | "email_verificado" | "sub" | "email";
export interface IdentidadeGoogle { sub: string; email: string; nome: string | null; sobrenome: string | null; /** auth_time em ms (null = o Google não mandou) */ authTime: number | null }

/** Confere iss, aud (e azp quando aud é lista), exp e iat com folga pequena, nonce, email_verified === true, sub e e-mail. */
export function validarIdToken(c: Record<string, unknown> | null, want: { clientId: string; nonce: string; now: number }):
  { ok: true; valor: IdentidadeGoogle } | { ok: false; erro: ErroIdToken } {
  const no = (erro: ErroIdToken) => ({ ok: false as const, erro });
  if (!c) return no("formato");
  if (typeof c.iss !== "string" || !GOOGLE_ISS.includes(c.iss)) return no("iss");
  const aud = c.aud;
  const audOk = typeof aud === "string" ? aud === want.clientId
    : Array.isArray(aud) && aud.includes(want.clientId) && c.azp === want.clientId;
  if (!audOk || (c.azp !== undefined && c.azp !== want.clientId)) return no("aud");
  if (typeof c.exp !== "number" || !Number.isFinite(c.exp) || c.exp * 1000 + GOOGLE_FOLGA_MS <= want.now) return no("exp");
  if (typeof c.iat !== "number" || !Number.isFinite(c.iat) || c.iat * 1000 > want.now + GOOGLE_FOLGA_MS || c.iat * 1000 < want.now - GOOGLE_STATE_MS - GOOGLE_FOLGA_MS) return no("iat");
  if (typeof c.nonce !== "string" || !want.nonce || c.nonce !== want.nonce) return no("nonce");
  if (c.email_verified !== true) return no("email_verificado");
  if (typeof c.sub !== "string" || !/^[\x21-\x7e]{1,255}$/.test(c.sub)) return no("sub");
  const email = emailValido(c.email);
  if (!email) return no("email");
  const authTime = typeof c.auth_time === "number" && Number.isFinite(c.auth_time) ? c.auth_time * 1000 : null;
  return { ok: true, valor: { sub: c.sub, email, nome: nomeCad(c.given_name), sobrenome: sobrenomeValido(c.family_name), authTime } };
}

/** Desconectar o Google só se sobrar outro jeito de entrar (uma passkey). Nunca deixar a pessoa sem acesso. */
export const podeDesvincularGoogle = (passkeys: number) => passkeys >= 1;

/** O login com Google vale como "Face ID de novo" (reauth_at) só se o Google provou um login recente: auth_time dentro do
 *  max_age (com folga). Sem auth_time, a pessoa entra, mas as ações sensíveis pedem confirmação de novo. */
export const googleReautenticou = (authTime: number | null, now: number) =>
  authTime != null && authTime <= now + GOOGLE_FOLGA_MS && now - authTime <= GOOGLE_MAX_AGE_S * 1000 + GOOGLE_FOLGA_MS;
