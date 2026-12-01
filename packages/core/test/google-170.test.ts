// #170 Entrar com Google (ADR-0017): PKCE S256, URL de autorização, corpo do token e conferência das claims do id_token.
// Tudo fictício (client id, sub e e-mails de exemplo).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  GOOGLE_AUTH_URL, GOOGLE_ERRO_MSG, GOOGLE_TOKEN_URL, codigoGoogle, corpoTokenGoogle, googleLigado, intencaoGoogle,
  GOOGLE_MAX_AGE_S, googleReautenticou, lerIdToken, pkceS256, pkceVerifierDe, podeDesvincularGoogle, urlAutorizacaoGoogle, validarIdToken,
} from "../src/google.ts";
import { b64urlEncode } from "../src/index.ts";

const CLIENT = "123-ficticio.apps.googleusercontent.com";
const NOW = Date.UTC(2026, 10, 28, 12);
const S = Math.floor(NOW / 1000);
const BOM = { iss: "https://accounts.google.com", aud: CLIENT, azp: CLIENT, sub: "109876543210", email: "Ana@Exemplo.com", email_verified: true,
  iat: S - 5, exp: S + 3600, nonce: "nonce-ficticio", given_name: "Ana", family_name: "Fictícia", picture: "https://exemplo.com/foto.png" };
const jwt = (p: unknown) => `${b64urlEncode(new TextEncoder().encode(JSON.stringify({ alg: "RS256", kid: "x" })))}.${b64urlEncode(new TextEncoder().encode(JSON.stringify(p)))}.assinatura`;
const want = { clientId: CLIENT, nonce: "nonce-ficticio", now: NOW };

test("ligado só com os dois secrets (sem eles: nenhum botão, rotas 404)", () => {
  assert.equal(googleLigado({}), false);
  assert.equal(googleLigado({ GOOGLE_CLIENT_ID: CLIENT }), false);
  assert.equal(googleLigado({ GOOGLE_CLIENT_SECRET: "s" }), false);
  assert.equal(googleLigado({ GOOGLE_CLIENT_ID: " ", GOOGLE_CLIENT_SECRET: "s" }), false);
  assert.equal(googleLigado({ GOOGLE_CLIENT_ID: CLIENT, GOOGLE_CLIENT_SECRET: "s" }), true);
});

test("intenção só entrar|criar|vincular; código de erro da tela só da lista", () => {
  assert.equal(intencaoGoogle("entrar"), "entrar");
  assert.equal(intencaoGoogle("vincular"), "vincular");
  assert.equal(intencaoGoogle("criar"), "criar");
  for (const x of ["", "admin", null, 1, "ENTRAR"]) assert.equal(intencaoGoogle(x), null);
  assert.equal(codigoGoogle("sem_vinculo"), "sem_vinculo");
  assert.equal(codigoGoogle("<script>"), null);
  assert.match(GOOGLE_ERRO_MSG.desconhecido, /passkey.*conecte o Google em Conta/i);
  assert.match(GOOGLE_ERRO_MSG.sem_vinculo, /entre com a passkey e conecte o Google em Conta/);
});

test("PKCE S256 (RFC 7636, apêndice B) e verificador de 43 caracteres", async () => {
  assert.equal(await pkceS256("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  const v = pkceVerifierDe(new Uint8Array(32).fill(7));
  assert.equal(v.length, 43);
  assert.match(v, /^[A-Za-z0-9_-]{43}$/);
  assert.throws(() => pkceVerifierDe(new Uint8Array(16)), /32 bytes/);
});

test("URL de autorização: host fixo, code + S256, escopos mínimos, select_account e redirect do app", () => {
  const u = new URL(urlAutorizacaoGoogle({ clientId: CLIENT, redirectUri: "https://ciclo.exemplo.workers.dev/auth/google/callback", state: "a".repeat(32), nonce: "n1", codeChallenge: "c1" }));
  assert.equal(u.origin + u.pathname, GOOGLE_AUTH_URL);
  const q = Object.fromEntries(u.searchParams);
  assert.deepEqual(q, {
    client_id: CLIENT, redirect_uri: "https://ciclo.exemplo.workers.dev/auth/google/callback", response_type: "code", scope: "openid email profile",
    state: "a".repeat(32), nonce: "n1", code_challenge: "c1", code_challenge_method: "S256", prompt: "select_account", max_age: String(GOOGLE_MAX_AGE_S),
  });
});

test("corpo do token: authorization_code com client_secret e code_verifier", () => {
  assert.equal(new URL(GOOGLE_TOKEN_URL).host, "oauth2.googleapis.com");
  const b = new URLSearchParams(corpoTokenGoogle({ code: "4/abc", clientId: CLIENT, clientSecret: "segredo", redirectUri: "https://x.exemplo/auth/google/callback", codeVerifier: "v" }));
  assert.deepEqual(Object.fromEntries(b), { grant_type: "authorization_code", code: "4/abc", client_id: CLIENT, client_secret: "segredo", redirect_uri: "https://x.exemplo/auth/google/callback", code_verifier: "v" });
});

test("lerIdToken: só JWT de 3 partes com payload JSON objeto", () => {
  assert.deepEqual(lerIdToken(jwt({ a: 1 })), { a: 1 });
  for (const x of [null, 1, "", "a.b", "a.b.c.d", "x.@@.y", `x.${b64urlEncode(new TextEncoder().encode("[1]"))}.y`, "x." + "a".repeat(20_000) + ".y"]) assert.equal(lerIdToken(x), null, String(x).slice(0, 20));
});

test("claims boas: sub, e-mail normalizado e nome/sobrenome (sem foto nem perfil)", () => {
  const r = validarIdToken(lerIdToken(jwt(BOM)), want);
  assert.deepEqual(r, { ok: true, valor: { sub: "109876543210", email: "ana@exemplo.com", nome: "Ana", sobrenome: "Fictícia", authTime: null } });
  const t = validarIdToken({ ...BOM, auth_time: S - 30 }, want);
  assert.equal(t.ok && t.valor.authTime, (S - 30) * 1000, "auth_time em ms");
  assert.equal((validarIdToken({ ...BOM, auth_time: "x" }, want) as any).valor.authTime, null, "auth_time inválido = desconhecido");
  assert.equal(validarIdToken({ ...BOM, iss: "accounts.google.com" }, want).ok, true, "iss sem https também vale");
  assert.equal(validarIdToken({ ...BOM, aud: [CLIENT, "outro"], azp: CLIENT }, want).ok, true, "aud lista com azp = client");
});

test("recusas: iss, aud, exp, iat, nonce, email_verified, sub e e-mail", () => {
  const erro = (p: Record<string, unknown>) => { const r = validarIdToken({ ...BOM, ...p }, want); return r.ok ? "ok" : r.erro; };
  assert.equal(validarIdToken(null, want).ok, false);
  assert.equal(erro({ iss: "https://evil.exemplo" }), "iss");
  assert.equal(erro({ iss: "https://accounts.google.com.evil.exemplo" }), "iss");
  assert.equal(erro({ aud: "outro-client" }), "aud");
  assert.equal(erro({ aud: [CLIENT, "outro"], azp: "outro" }), "aud");
  assert.equal(erro({ aud: undefined }), "aud");
  assert.equal(erro({ exp: S - 120 }), "exp", "vencido (além da folga de 60 s)");
  assert.equal(erro({ exp: S - 30 }), "ok", "dentro da folga");
  assert.equal(erro({ exp: "9999999999" }), "exp", "número, não texto");
  assert.equal(erro({ iat: S + 600 }), "iat", "emitido no futuro");
  assert.equal(erro({ iat: S - 3600 }), "iat", "velho demais para um login que acabou de acontecer");
  assert.equal(erro({ nonce: "outro" }), "nonce");
  assert.equal(erro({ nonce: undefined }), "nonce");
  assert.equal(erro({ email_verified: false }), "email_verificado");
  assert.equal(erro({ email_verified: "true" }), "email_verificado", "só o booleano true");
  assert.equal(erro({ sub: "" }), "sub");
  assert.equal(erro({ sub: "x".repeat(300) }), "sub");
  assert.equal(erro({ email: "sem-arroba" }), "email");
});

test("desvincular só se sobrar outro jeito de entrar (uma passkey)", () => {
  assert.equal(podeDesvincularGoogle(0), false);
  assert.equal(podeDesvincularGoogle(1), true);
  assert.equal(podeDesvincularGoogle(3), true);
});

test("reautenticação pelo Google: só com auth_time dentro do max_age (select_account sozinho não prova senha de novo)", () => {
  assert.equal(GOOGLE_MAX_AGE_S, 300);
  assert.equal(googleReautenticou(null, NOW), false, "sem auth_time: entra, mas sem marcar o Face ID");
  assert.equal(googleReautenticou(NOW - 60_000, NOW), true);
  assert.equal(googleReautenticou(NOW - 5 * 60_000, NOW), true);
  assert.equal(googleReautenticou(NOW - 7 * 60_000, NOW), false, "login antigo no Google");
  assert.equal(googleReautenticou(NOW + 10 * 60_000, NOW), false, "no futuro");
});
