// #170 Entrar com Google (ADR-0017): PKCE S256, URL de autorização, corpo do token e conferência das claims do id_token.
// Tudo fictício (client id, sub e e-mails de exemplo).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { webcrypto } from "node:crypto";
import {
  GOOGLE_AUTH_URL, GOOGLE_ERRO_MSG, GOOGLE_TOKEN_URL, codigoGoogle, corpoTokenGoogle, googleLigado, intencaoGoogle,
  GOOGLE_MAX_AGE_S, googleReautenticou, lerIdTokenSemAssinatura, pkceS256, pkceVerifierDe, podeDesvincularGoogle, urlAutorizacaoGoogle, validarIdToken,
  GOOGLE_CERTS_URL, cabecalhoIdToken, lerJwksGoogle, precisaBuscarDeNovo, ttlChavesGoogle, verificarIdTokenRs256,
} from "../src/google.ts";
import { b64urlDecode, b64urlEncode } from "../src/index.ts";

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

test("lerIdTokenSemAssinatura: só JWT de 3 partes com payload JSON objeto", () => {
  assert.deepEqual(lerIdTokenSemAssinatura(jwt({ a: 1 })), { a: 1 });
  for (const x of [null, 1, "", "a.b", "a.b.c.d", "x.@@.y", `x.${b64urlEncode(new TextEncoder().encode("[1]"))}.y`, "x." + "a".repeat(20_000) + ".y"]) assert.equal(lerIdTokenSemAssinatura(x), null, String(x).slice(0, 20));
});

test("claims boas: sub, e-mail normalizado e nome/sobrenome (sem foto nem perfil)", () => {
  const r = validarIdToken(lerIdTokenSemAssinatura(jwt(BOM)), want);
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

// ---- #232 assinatura do id_token (ASVS V9.1): RS256 com as chaves públicas do Google. Par de chaves fictício gerado aqui. ----
const ALG = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" } as const;
const txt = (o: unknown) => b64urlEncode(new TextEncoder().encode(JSON.stringify(o)));
async function par(kid: string) {
  const k = await crypto.subtle.generateKey({ ...ALG, modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]) }, true, ["sign", "verify"]);
  const j = await crypto.subtle.exportKey("jwk", k.publicKey);
  return { priv: k.privateKey, jwk: { kid, kty: "RSA", alg: "RS256", use: "sig", n: j.n!, e: j.e! } };
}
async function assinado(priv: webcrypto.CryptoKey, header: Record<string, unknown>, payload: unknown) {
  const corpo = `${txt(header)}.${txt(payload)}`;
  const sig = new Uint8Array(await crypto.subtle.sign(ALG, priv, new TextEncoder().encode(corpo)));
  return `${corpo}.${b64urlEncode(sig)}`;
}
const A = await par("kid-a"), B = await par("kid-b"), OUTRO = await par("kid-a"); // OUTRO: mesmo kid, chave de outro par
const JWKS = { keys: [A.jwk, B.jwk] };

test("#232 GOOGLE_CERTS_URL é o JWKS oficial (host fixo)", () => {
  assert.equal(GOOGLE_CERTS_URL, "https://www.googleapis.com/oauth2/v3/certs");
});

test("#232 lerJwksGoogle: só RSA de assinatura com kid, n de ≥ 2048 bits e e; nada → null", () => {
  assert.deepEqual(lerJwksGoogle(JWKS)?.map((k) => k.kid), ["kid-a", "kid-b"]);
  for (const x of [null, 1, "x", [], {}, { keys: [] }, { keys: "x" }]) assert.equal(lerJwksGoogle(x), null, JSON.stringify(x));
  const ruins = [
    { ...A.jwk, kty: "EC" }, { ...A.jwk, use: "enc" }, { ...A.jwk, alg: "RS512" }, { ...A.jwk, kid: "" }, { ...A.jwk, kid: 1 },
    { ...A.jwk, n: undefined }, { ...A.jwk, e: "" }, { ...A.jwk, n: "@@" }, { ...A.jwk, n: A.jwk.n.slice(0, 100) }, // 600 bits: fraca demais
  ];
  for (const k of ruins) assert.equal(lerJwksGoogle({ keys: [k] }), null, JSON.stringify(k).slice(0, 60));
  assert.deepEqual(lerJwksGoogle({ keys: [{ ...A.jwk, kty: "EC" }, B.jwk] })?.map((k) => k.kid), ["kid-b"], "a inválida é ignorada, a boa fica");
  assert.equal(lerJwksGoogle({ keys: Array.from({ length: 50 }, () => A.jwk) })?.length, 20, "no máximo 20 chaves");
});

test("#232 ttlChavesGoogle respeita o Cache-Control (max-age), sem guardar com no-store/no-cache e no máximo 1 dia", () => {
  assert.equal(ttlChavesGoogle("public, max-age=19800, must-revalidate, no-transform"), 19800);
  assert.equal(ttlChavesGoogle("max-age=60"), 60);
  assert.equal(ttlChavesGoogle("public, max-age=9999999"), 86_400);
  for (const x of [null, "", "public", "no-store, max-age=600", "no-cache, max-age=600", "private, max-age=600", "max-age=-5", "max-age=abc", "max-age=0"]) assert.equal(ttlChavesGoogle(x), 0, String(x));
});

test("#232 cabecalhoIdToken: só RS256 com kid; none, HS256 e outros recusados", () => {
  assert.deepEqual(cabecalhoIdToken(`${txt({ alg: "RS256", kid: "kid-a", typ: "JWT" })}.${txt({})}.x`), { ok: true, kid: "kid-a" });
  const alg = (h: unknown) => cabecalhoIdToken(`${txt(h)}.${txt({})}.x`);
  for (const a of ["none", "None", "HS256", "HS512", "RS512", "PS256", "ES256", "rs256", "", undefined]) assert.deepEqual(alg({ alg: a, kid: "kid-a" }), { ok: false, erro: "alg" }, String(a));
  assert.deepEqual(alg({ alg: "RS256" }), { ok: false, erro: "kid" }, "sem kid");
  assert.deepEqual(alg({ alg: "RS256", kid: "x".repeat(300) }), { ok: false, erro: "kid" });
  assert.deepEqual(alg({ alg: "RS256", kid: "kid-a", crit: ["exp"] }), { ok: false, erro: "formato" }, "crit desconhecido recusa (RFC 7515)");
  for (const x of [null, 1, "", "a.b", "a.b.c.d", "@@.b.c", `${b64urlEncode(new TextEncoder().encode("[1]"))}.b.c`, "x".repeat(9000)]) assert.deepEqual(cabecalhoIdToken(x), { ok: false, erro: "formato" }, String(x).slice(0, 20));
});

test("#232 precisaBuscarDeNovo: só uma vez por requisição e só se a chave do kid falta (ou não importa)", () => {
  assert.equal(precisaBuscarDeNovo({ ok: true }, false), false, "verificou: nada a buscar");
  assert.equal(precisaBuscarDeNovo({ ok: false, erro: "assinatura" }, false), false, "assinatura errada não é chave nova");
  assert.equal(precisaBuscarDeNovo({ ok: false, erro: "alg" }, false), false);
  assert.equal(precisaBuscarDeNovo({ ok: false, erro: "kid" }, false), true, "kid novo e ainda não buscou nesta requisição: busca 1 vez");
  assert.equal(precisaBuscarDeNovo({ ok: false, erro: "kid" }, true), false, "já buscou nesta requisição: não busca de novo (sem laço)");
});

test("#232 revisão: módulo em bits reais (2047 recusa), key_ops só com verify e expoente válido (ímpar, 3 a 8 bytes)", () => {
  const n = b64urlDecode(A.jwk.n);
  const n2047 = Uint8Array.from(n); n2047[0] = (n2047[0] & 0x7f) | 0x40; // 256 bytes, mas o bit mais alto desligado
  assert.equal(lerJwksGoogle({ keys: [{ ...A.jwk, n: b64urlEncode(n2047) }] }), null, "2047 bits ocupa 256 bytes e mesmo assim recusa");
  const comZero = new Uint8Array(n.length + 1); comZero.set(n, 1);
  assert.equal(lerJwksGoogle({ keys: [{ ...A.jwk, n: b64urlEncode(comZero) }] })?.length, 1, "zero à esquerda não muda o tamanho real");
  assert.equal(lerJwksGoogle({ keys: [{ ...A.jwk, key_ops: ["verify"] }] })?.length, 1);
  for (const ko of [["sign"], ["encrypt", "decrypt"], [], "verify", null]) assert.equal(lerJwksGoogle({ keys: [{ ...A.jwk, key_ops: ko }] }), null, JSON.stringify(ko));
  assert.equal(lerJwksGoogle({ keys: [{ ...A.jwk, use: undefined }] })?.length, 1, "use ausente vale");
  for (const e of ["A", "Aw", "AQAC", "AAAB", "AQ", "AQAB" + "A".repeat(12), "@@@@"]) assert.equal(lerJwksGoogle({ keys: [{ ...A.jwk, e }] }), null, `e=${e}`);
  assert.equal(lerJwksGoogle({ keys: [{ ...A.jwk, e: "AQAB" }] })?.length, 1, "65537");
  assert.equal(lerJwksGoogle({ keys: [{ ...A.jwk, e: "A", kid: "kid-quebrado" }, A.jwk] })?.map((k) => k.kid).join(), "kid-a", "a quebrada não entra no cache");
});

test("#232 revisão: TTL desconta o Age e usa o menor entre max-age e s-maxage", () => {
  assert.equal(ttlChavesGoogle("public, max-age=19800", "800"), 19000);
  assert.equal(ttlChavesGoogle("public, max-age=100", "500"), 0, "já vencido no caminho");
  assert.equal(ttlChavesGoogle("public, max-age=100", "x"), 0, "Age inválido: não guarda");
  assert.equal(ttlChavesGoogle("public, max-age=100", null), 100);
  assert.equal(ttlChavesGoogle("public, max-age=19800, s-maxage=600"), 600, "o menor dos dois");
  assert.equal(ttlChavesGoogle("public, max-age=600, s-maxage=19800"), 600);
  assert.equal(ttlChavesGoogle("public, s-maxage=600"), 600, "só s-maxage também vale");
  assert.equal(ttlChavesGoogle("public, max-age=600, s-maxage=600", "100"), 500);
});

test("#232 verificarIdTokenRs256: assinatura válida passa e devolve só as claims verificadas", async () => {
  const jwt = await assinado(A.priv, { alg: "RS256", kid: "kid-a", typ: "JWT" }, BOM);
  const r = await verificarIdTokenRs256(jwt, lerJwksGoogle(JWKS)!);
  assert.deepEqual(r, { ok: true, claims: BOM });
  // e o resto do fluxo continua conferindo as claims depois
  assert.equal(r.ok && validarIdToken(r.claims, want).ok, true);
  const b = await verificarIdTokenRs256(await assinado(B.priv, { alg: "RS256", kid: "kid-b" }, BOM), lerJwksGoogle(JWKS)!);
  assert.equal(b.ok, true, "a segunda chave do JWKS também vale");
});

test("#232 verificarIdTokenRs256 recusa: 1 byte alterado, alg trocado, kid desconhecido, chave de outro par e formato", async () => {
  const ks = lerJwksGoogle(JWKS)!;
  const bom = await assinado(A.priv, { alg: "RS256", kid: "kid-a" }, BOM);
  const [h, p, s] = bom.split(".");
  const erro = async (jwt: unknown) => { const r = await verificarIdTokenRs256(jwt, ks); return r.ok ? "ok" : r.erro; };
  // 1 byte alterado: no payload (sub de outra pessoa), na assinatura e no cabeçalho
  assert.equal(await erro(`${h}.${txt({ ...BOM, sub: "109876543211" })}.${s}`), "assinatura");
  const sig = b64urlDecode(s); sig[10] ^= 1;
  assert.equal(await erro(`${h}.${p}.${b64urlEncode(sig)}`), "assinatura");
  assert.equal(await erro(`${txt({ alg: "RS256", kid: "kid-a", x: 1 })}.${p}.${s}`), "assinatura");
  // alg trocado: none (sem assinatura), HS256 com a chave pública como segredo, RS512
  assert.equal(await erro(`${txt({ alg: "none", kid: "kid-a" })}.${p}.`), "alg");
  const hmac = await crypto.subtle.importKey("raw", new TextEncoder().encode(JSON.stringify(A.jwk)), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const corpoHs = `${txt({ alg: "HS256", kid: "kid-a" })}.${p}`;
  const hs = b64urlEncode(new Uint8Array(await crypto.subtle.sign("HMAC", hmac, new TextEncoder().encode(corpoHs))));
  assert.equal(await erro(`${corpoHs}.${hs}`), "alg");
  assert.equal(await erro(await assinado(A.priv, { alg: "RS512", kid: "kid-a" }, BOM)), "alg");
  // kid desconhecido; kid de outra chave do JWKS; chave de outro par com o mesmo kid; chave embutida no cabeçalho é ignorada
  assert.equal(await erro(await assinado(A.priv, { alg: "RS256", kid: "kid-z" }, BOM)), "kid");
  assert.equal(await erro(await assinado(A.priv, { alg: "RS256", kid: "kid-b" }, BOM)), "assinatura");
  assert.equal(await erro(await assinado(OUTRO.priv, { alg: "RS256", kid: "kid-a" }, BOM)), "assinatura");
  assert.equal(await erro(await assinado(OUTRO.priv, { alg: "RS256", kid: "kid-x", jwk: OUTRO.jwk }, BOM)), "kid");
  // formato: sem assinatura, assinatura que não é base64url, payload que não é JSON objeto, nada
  assert.equal(await erro(`${h}.${p}.`), "assinatura");
  assert.equal(await erro(`${h}.${p}.@@`), "formato");
  assert.equal(await erro(null), "formato");
  assert.equal(await erro("a.b"), "formato");
  assert.equal(await erro(await assinado(A.priv, { alg: "RS256", kid: "kid-a" }, [1, 2])), "formato");
  // chave que não importa (vinda de fora do lerJwksGoogle): tratada como ausente
  assert.deepEqual(await verificarIdTokenRs256(bom, [{ kid: "kid-a", n: A.jwk.n, e: undefined as unknown as string }]), { ok: false, erro: "kid" });
  // sem chaves: recusa (nunca aceita sem verificar)
  assert.equal((await verificarIdTokenRs256(bom, [])).ok, false);
});
