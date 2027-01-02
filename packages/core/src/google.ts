// #170 Entrar com Google (ADR-0017): OIDC authorization code no servidor, com PKCE S256 e sem script do Google na página.
// Regras puras: o PKCE, a URL de autorização, o corpo do token, a assinatura RS256 do id_token (#232, ASVS V9.1) e a conferência
// das claims. A conta é presa ao `sub`, nunca ao e-mail. A assinatura é conferida ANTES das claims, com as chaves públicas do
// Google (JWKS); o Worker só busca e guarda o JWKS. Nada de foto nem de perfil: só sub, e-mail e nome.
import { b64urlDecode, b64urlEncode, nomeValido as nomeCad } from "./conta.ts";
import { emailValido, sobrenomeValido } from "./cadastro.ts";

export const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
/** #232 chaves públicas do Google (JWKS) para conferir a assinatura do id_token. */
export const GOOGLE_CERTS_URL = "https://www.googleapis.com/oauth2/v3/certs";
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
  autorizar: "Antes de ir ao Google, leia o aviso junto do botão e tente de novo.", // #642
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
/** Payload do JWT SEM conferir a assinatura: só para teste. O login usa `verificarIdTokenRs256`. null = formato inválido. */
export function lerIdTokenSemAssinatura(jwt: unknown): Record<string, unknown> | null {
  if (typeof jwt !== "string" || jwt.length > 8192) return null;
  const p = jwt.split(".");
  if (p.length !== 3 || !p[1]) return null;
  try {
    const o = JSON.parse(new TextDecoder().decode(b64urlDecode(p[1])));
    return o && typeof o === "object" && !Array.isArray(o) ? (o as Record<string, unknown>) : null;
  } catch { return null; }
}

// ---- #232 assinatura do id_token (RS256 com o JWKS do Google) ----
const RS256 = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } as const;
const B64URL_RE = /^[A-Za-z0-9_-]*$/;
const KID_RE = /^[\x21-\x7e]{1,128}$/;
/** No máximo 20 chaves do JWKS (o Google publica 2 ou 3). */
export const GOOGLE_MAX_CHAVES = 20;
/** O cache das chaves dura o max-age do Google, no máximo 1 dia. */
export const GOOGLE_CERTS_TTL_MAX_S = 86_400;

export interface ChaveGoogle { kid: string; n: string; e: string }

function jsonDe(seg: string): unknown {
  try { return JSON.parse(new TextDecoder().decode(b64urlDecode(seg))); } catch { return undefined; }
}
const objeto = (o: unknown): o is Record<string, unknown> => !!o && typeof o === "object" && !Array.isArray(o);
/** Inteiro sem sinal em base64url sem os zeros à esquerda; null = base64url inválido. */
function inteiroB64(s: unknown): Uint8Array | null {
  if (typeof s !== "string" || !s || s.length > 2048 || !B64URL_RE.test(s)) return null;
  let b: Uint8Array;
  try { b = b64urlDecode(s); } catch { return null; }
  let i = 0;
  while (i < b.length && b[i] === 0) i++;
  return b.subarray(i);
}
/** Tamanho real do módulo em bits (o bit mais alto do primeiro byte conta: 2047 bits também ocupam 256 bytes). */
function bitsDe(b: Uint8Array): number {
  return b.length ? (b.length - 1) * 8 + (32 - Math.clz32(b[0])) : 0;
}
/** Expoente público: 3 a 8 bytes, sem zero à esquerda, ímpar (o Google usa 65537 = AQAB). */
function expoenteOk(s: unknown): boolean {
  if (typeof s !== "string" || !B64URL_RE.test(s)) return false;
  let b: Uint8Array;
  try { b = b64urlDecode(s); } catch { return false; }
  return b.length >= 3 && b.length <= 8 && b[0] !== 0 && (b[b.length - 1] & 1) === 1;
}

/** Lê o JWKS: só chave RSA de assinatura (use sig ou ausente; key_ops, se houver, com verify; alg RS256 ou ausente), com kid,
 *  módulo de 2048 a 8192 bits reais e expoente válido. As inválidas são descartadas (nunca entram no cache); nenhuma boa → null. */
export function lerJwksGoogle(j: unknown): ChaveGoogle[] | null {
  if (!objeto(j) || !Array.isArray(j.keys)) return null;
  const out: ChaveGoogle[] = [];
  for (const k of j.keys) {
    if (out.length >= GOOGLE_MAX_CHAVES) break;
    if (!objeto(k) || k.kty !== "RSA") continue;
    if (k.use !== undefined && k.use !== "sig") continue;
    if (k.key_ops !== undefined && !(Array.isArray(k.key_ops) && k.key_ops.includes("verify"))) continue;
    if (k.alg !== undefined && k.alg !== "RS256") continue;
    if (typeof k.kid !== "string" || !KID_RE.test(k.kid)) continue;
    const n = inteiroB64(k.n);
    if (!n || bitsDe(n) < 2048 || bitsDe(n) > 8192) continue;
    if (!expoenteOk(k.e)) continue;
    out.push({ kid: k.kid, n: k.n as string, e: k.e as string });
  }
  return out.length ? out : null;
}

/** Segundos de cache das chaves pelo Cache-Control e pelo Age do Google. O mesmo valor vale para a memória e para o
 *  caches.default (compartilhado), então usa o MENOR entre max-age e s-maxage (o que existir), menos o Age (o tempo que a
 *  resposta já passou em cache no caminho), até 1 dia. no-store, no-cache, private, sem max-age/s-maxage, Age inválido ou
 *  já vencido → 0 (não guarda: busca de novo no próximo login). */
export function ttlChavesGoogle(cacheControl: string | null | undefined, age?: string | null): number {
  if (!cacheControl) return 0;
  const dirs = cacheControl.toLowerCase().split(",").map((d) => d.trim());
  if (dirs.some((d) => d === "no-store" || d === "no-cache" || d === "private")) return 0;
  const seg = (nome: string) => { const m = dirs.map((d) => new RegExp(`^${nome}\\s*=\\s*(\\d{1,10})$`).exec(d)).find(Boolean); return m ? Number(m[1]) : null; };
  const vals = [seg("max-age"), seg("s-maxage")].filter((v): v is number => v != null);
  if (!vals.length) return 0;
  let idade = 0;
  if (age != null && age !== "") { if (!/^\d{1,10}$/.test(age.trim())) return 0; idade = Number(age.trim()); }
  return Math.max(0, Math.min(Math.min(...vals) - idade, GOOGLE_CERTS_TTL_MAX_S));
}

export type ErroAssinatura = "formato" | "alg" | "kid" | "assinatura";

/** Cabeçalho do id_token: só `alg` RS256 (none, HS*, RS512, PS*, ES* → "alg") e `kid` presente. `crit` → recusa. */
export function cabecalhoIdToken(jwt: unknown): { ok: true; kid: string } | { ok: false; erro: ErroAssinatura } {
  if (typeof jwt !== "string" || jwt.length > 8192) return { ok: false, erro: "formato" };
  const p = jwt.split(".");
  if (p.length !== 3 || !p[0] || !p[1]) return { ok: false, erro: "formato" };
  const h = jsonDe(p[0]);
  if (!objeto(h) || h.crit !== undefined) return { ok: false, erro: "formato" };
  if (h.alg !== "RS256") return { ok: false, erro: "alg" };
  if (typeof h.kid !== "string" || !KID_RE.test(h.kid)) return { ok: false, erro: "kid" };
  return { ok: true, kid: h.kid };
}

/** A verificação disse "kid" (kid fora das chaves guardadas ou chave que não importa): busca o JWKS de novo UMA vez por
 *  requisição (o Google girou a chave). Já buscou → não busca mais (um kid inventado não força N buscas). */
export const precisaBuscarDeNovo = (r: { ok: boolean; erro?: ErroAssinatura }, jaBuscou: boolean) =>
  !jaBuscou && !r.ok && r.erro === "kid";

/** Confere a assinatura RS256 (RSASSA-PKCS1-v1_5 SHA-256) com a chave do `kid`. Só depois lê o payload, do MESMO texto
 *  assinado. Qualquer erro de parse ou de cripto recusa (falha fechada). */
export async function verificarIdTokenRs256(jwt: unknown, chaves: readonly ChaveGoogle[]):
  Promise<{ ok: true; claims: Record<string, unknown> } | { ok: false; erro: ErroAssinatura }> {
  const h = cabecalhoIdToken(jwt);
  if (!h.ok) return h;
  const [cab, corpo, sig] = (jwt as string).split(".");
  if (!B64URL_RE.test(corpo) || !B64URL_RE.test(sig)) return { ok: false, erro: "formato" };
  const k = chaves.find((c) => c.kid === h.kid);
  if (!k) return { ok: false, erro: "kid" };
  let chave: Awaited<ReturnType<typeof crypto.subtle.importKey>>;
  try {
    chave = await crypto.subtle.importKey("jwk", { kty: "RSA", n: k.n, e: k.e, alg: "RS256", ext: true }, RS256, false, ["verify"]);
  } catch { return { ok: false, erro: "kid" }; } // chave que não importa = chave ausente
  let valida = false;
  try {
    valida = await crypto.subtle.verify(RS256, chave, b64urlDecode(sig) as Uint8Array<ArrayBuffer>, new TextEncoder().encode(`${cab}.${corpo}`));
  } catch { valida = false; }
  if (!valida) return { ok: false, erro: "assinatura" };
  const claims = jsonDe(corpo);
  return objeto(claims) ? { ok: true, claims } : { ok: false, erro: "formato" };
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
