// D1 e R2 falsos para testar o Worker real no Node (node:sqlite, sem dependência). Aplica as migrations de verdade.
import { CONSENT_VERSAO } from "@ciclo/core";
import { CATALOGO, ITENS_CONSENT, TEXTOS_LEGAIS, itensDeReaceite } from "@ciclo/core/consentimento";
import type { Catalogo, ItemConsent } from "@ciclo/core/consentimento";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { createHmac, generateKeyPairSync, sign as assinarNode } from "node:crypto";
import type { KeyObject } from "node:crypto";
import { zerarChavesGoogle } from "../src/google-chaves.ts";
import { rodarTitular } from "../src/titular-executor.ts";

const MIG = new URL("../migrations/", import.meta.url);
type V = string | number | null;
const norm = (a: unknown[]): V[] => a.map((v) => {
  if (v === undefined) throw new Error("D1_TYPE_ERROR: undefined");
  return typeof v === "boolean" ? Number(v) : (v as V);
});
const plain = (r: unknown) => (r ? { ...(r as object) } : null);

class Stmt {
  db: DatabaseSync; sql: string; args: V[];
  constructor(db: DatabaseSync, sql: string, args: V[] = []) { this.db = db; this.sql = sql; this.args = args; }
  bind(...a: unknown[]) { return new Stmt(this.db, this.sql, norm(a)); }
  async first<T>(col?: string): Promise<T | null> {
    const r = plain(this.db.prepare(this.sql).get(...this.args)) as Record<string, unknown> | null;
    return (r ? (col ? r[col] : r) : null) as T | null;
  }
  allSync() { return { success: true, meta: {}, results: this.db.prepare(this.sql).all(...this.args).map(plain) }; }
  async all() { return this.allSync(); }
  runSync() {
    const i = this.db.prepare(this.sql).run(...this.args);
    return { success: true, results: [] as unknown[], meta: { changes: Number(i.changes), last_row_id: Number(i.lastInsertRowid) } };
  }
  async run() { return this.runSync(); }
}

export function fakeD1(antesDe?: string) {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  for (const f of readdirSync(MIG).filter((f) => f.endsWith(".sql") && (!antesDe || f < antesDe)).sort()) db.exec(readFileSync(new URL(f, MIG), "utf8"));
  return {
    raw: db,
    prepare: (sql: string) => new Stmt(db, sql),
    async batch(st: Stmt[]) {
      db.exec("BEGIN");
      // #288 como o D1: escrita sem RETURNING devolve meta.changes (a rota confere quem ganhou a corrida pelas linhas alteradas)
      const escrita = (q: string) => /^\s*(INSERT|UPDATE|DELETE|REPLACE)\b/i.test(q) && !/\bRETURNING\b/i.test(q);
      try { const r = st.map((s) => (escrita(s.sql) ? s.runSync() : s.allSync())); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; }
    },
  };
}

export function fakeR2() {
  const m = new Map<string, Uint8Array>();
  return {
    m,
    async put(key: string, body: BodyInit | null) { const b = new Uint8Array(await new Response(body).arrayBuffer()); m.set(key, b); return { key, size: b.length }; },
    async get(key: string, o?: { range?: { offset: number; length: number } }) {
      const b = m.get(key); if (!b) return null;
      const part = o?.range ? b.slice(o.range.offset, o.range.offset + o.range.length) : b;
      return { body: new Response(part).body, size: part.length };
    },
    async delete(k: string | string[]) { for (const x of [k].flat()) m.delete(x); },
    async list(o: { prefix?: string; cursor?: string; limit?: number }) {
      const keys = [...m.keys()].filter((k) => k.startsWith(o.prefix ?? "")).sort();
      const s = Number(o.cursor ?? 0), e = s + (o.limit ?? 1000);
      return { objects: keys.slice(s, e).map((key) => ({ key })), truncated: e < keys.length, cursor: String(e) };
    },
  };
}

export const BOOT = "b".repeat(64);
/** #378 Textos de medição e privacidade publicados (só nos testes; no repositório são rascunho e a medição fica travada). */
export const PUBLICADOS = TEXTOS_LEGAIS.map((t) => (t.doc === "medicao" || t.doc === "privacidade"
  ? { ...t, versao: t.doc === "privacidade" ? CONSENT_VERSAO.privacidade : t.versao, publicadoEm: "2026-12-20" } : t));

export function makeEnv(extra: Record<string, unknown> = {}) {
  return {
    DB: fakeD1(), MEDIA: fakeR2(), AI: { run: async () => ({ text: "ok" }) },
    ASSETS: { fetch: async () => new Response("asset") }, APP_VERSION: "test", DEV_NO_AUTH: "1", MCP_TOKEN: BOOT, ...extra,
  } as any;
}

// #625 Os itens de envio a terceiros são rascunho: em produção, o que o app envia por conta dele fica desligado.
export const ITENS_ENVIO: readonly ItemConsent[] = ["transferencia_ia", "transferencia_app_openai", "transferencia_app_anthropic", "transferencia_app_cloudflare", "transferencia_voz_navegador", "transferencia_voz_cloudflare", "transferencia_off", "transferencia_osm"];
export const CATALOGO_ENVIOS = Object.fromEntries(ITENS_CONSENT.map((i) => [i, { ...CATALOGO[i], vigente: CATALOGO[i].vigente || ITENS_ENVIO.includes(i) }])) as Catalogo;
/** Para os testes que exercitam o envio em si: os itens em vigor no catálogo do teste e toda conta do banco (as de agora e as que
 *  nascerem) com o aceite deles. Sem isto, nada sai. */
export function autorizarEnvios<E>(env: E): E {
  const e = env as any;
  e.catalogoConsent = CATALOGO_ENVIOS;
  const itens = ITENS_ENVIO.map((i) => `('${i}', '${CATALOGO_ENVIOS[i].versao}')`).join(", ");
  const aceite = (uid: string, de: string) => `INSERT INTO consent (user_id, doc, versao, aceito_em) SELECT ${uid}, column1, column2, 1 FROM (VALUES ${itens})${de}`;
  e.DB.raw.exec(`${aceite("u.id", " CROSS JOIN user u")};
    CREATE TRIGGER IF NOT EXISTS teste_autoriza_envios AFTER INSERT ON user BEGIN ${aceite("NEW.id", "")}; END;`);
  return env;
}

const worker = (await import("../src/index.ts")).default as { fetch(r: Request, e: unknown): Promise<Response> };
export async function call(env: unknown, method: string, path: string, o: { user?: string; body?: unknown; raw?: Uint8Array; ct?: string; bearer?: string; host?: string; headers?: Record<string, string> } = {}) {
  const h: Record<string, string> = { ...(o.headers ?? {}) };
  // user com "=" é um cookie de sessão (#54: "__Host-ciclo=…"); senão é o usuário de dev (só localhost + DEV_NO_AUTH)
  if (o.user) { if (o.user.includes("=")) h.Cookie = h.Cookie ? `${h.Cookie}; ${o.user}` : o.user; else h["x-dev-user"] = o.user; }
  if (o.bearer) h.Authorization = `Bearer ${o.bearer}`;
  let body: BodyInit | undefined;
  if (o.raw) { body = o.raw; h["Content-Type"] = o.ct!; h["Content-Length"] = String(o.raw.length); }
  else if (o.body !== undefined) { body = JSON.stringify(o.body); h["Content-Type"] = "application/json"; }
  const r = await worker.fetch(new Request(`http://${o.host ?? "localhost:8791"}${path}`, { method, headers: h, body }), env);
  const text = await r.text();
  let data: any = null; try { data = JSON.parse(text); } catch { /* binário */ }
  return { status: r.status, text, data, headers: r.headers };
}
/** #616/#618 A rota só marca o pedido; quem apaga é o executor, depois da carência. Aqui ela vence já e o executor de verdade roda. */
export async function executarPedidos(env: any) {
  const agora = Date.now();
  env.DB.raw.prepare("UPDATE pedido_titular SET executar_em = ? WHERE estado = 'em_carencia'").run(agora);
  await rodarTitular({ ...env, TITULAR_EXECUTOR: "1" }, agora);
}
export const mcp = (env: unknown, token: string, name: string, args: Record<string, unknown> = {}) =>
  call(env, "POST", "/mcp", { bearer: token, body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } } });
/** #781 O perfil pelo conector, com o sim da pessoa: prévia → confirmar. Sem token (recusa, conflito, nada a mudar) devolve a 1ª resposta. */
export async function mcpPerfil(env: unknown, token: string, args: Record<string, unknown>) {
  const r = await mcp(env, token, "ciclo_perfil_atualizar", args);
  const prv = /prv_[0-9a-f]{32}/.exec(r.text)?.[0];
  return prv ? mcp(env, token, "ciclo_perfil_atualizar", { confirmar: prv }) : r;
}

// #170 Google falso no fetch: só oauth2.googleapis.com/token e www.googleapis.com/oauth2/v3/certs são interceptados (o resto vai
// para o fetch de verdade). Cada código vale uma vez e devolve um id_token com as claims dadas.
// #232 o id_token é assinado em RS256 com um par RSA fictício gerado aqui (nada de chave real); o JWKS publica `st.publicadas`.
// `st` deixa o teste trocar alg/kid, assinar com outra chave, mexer no token, derrubar o JWKS e mudar o Cache-Control.
// O PKCE é conferido como o Google faria: SHA-256(code_verifier) tem de bater com o code_challenge do pedido.
export const GOOGLE_CLIENT_FICTICIO = "123-ficticio.apps.googleusercontent.com";
const paresGoogle = new Map<string, { priv: KeyObject; jwk: Record<string, unknown> }>();
function parGoogle(nome: string) {
  let p = paresGoogle.get(nome);
  if (!p) {
    const k = generateKeyPairSync("rsa", { modulusLength: 2048 });
    p = { priv: k.privateKey, jwk: { ...(k.publicKey.export({ format: "jwk" }) as Record<string, unknown>), kid: nome, alg: "RS256", use: "sig" } };
    paresGoogle.set(nome, p);
  }
  return p;
}
/** caches.default falso (Map, respeita o max-age gravado). */
function cacheFalso() {
  const m = new Map<string, { corpo: string; headers: [string, string][]; ate: number }>();
  const cache = {
    async match(req: Request | string) {
      const e = m.get(typeof req === "string" ? req : req.url);
      if (!e || e.ate <= Date.now()) return undefined;
      return new Response(e.corpo, { headers: e.headers });
    },
    async delete(req: Request | string) { return m.delete(typeof req === "string" ? req : req.url); },
    async put(req: Request | string, res: Response) {
      const age = Number(/max-age=(\d+)/.exec(res.headers.get("Cache-Control") ?? "")?.[1] ?? 0);
      if (age > 0) m.set(typeof req === "string" ? req : req.url, { corpo: await res.text(), headers: [...res.headers], ate: Date.now() + age * 1000 });
    },
  };
  return { m, cache };
}
export function googleFalso() {
  const real = globalThis.fetch;
  const g0 = globalThis as { caches?: unknown };
  const cachesReal = g0.caches;
  const cf = cacheFalso();
  g0.caches = { default: cf.cache };
  zerarChavesGoogle();
  const codigos = new Map<string, { claims: Record<string, unknown>; challenge: string }>();
  const chamadas: { url: string; body: string; redirect?: RequestRedirect }[] = [];
  const certs: { url: string; redirect?: RequestRedirect; cache?: RequestCache }[] = [];
  const st = {
    fora: false, status: 0,
    alg: "RS256", kid: "kid-ficticio-1", assinaCom: "", publicadas: ["kid-ficticio-1"], mexer: null as ((jwt: string) => string) | null,
    certsFora: false, certsStatus: 0, certsCorpo: null as string | null, cacheControl: "public, max-age=19800, must-revalidate, no-transform",
    age: null as string | null, certsContentLength: null as string | null,
  };
  let n = 0;
  const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const idToken = (claims: Record<string, unknown>) => {
    const corpo = `${b64({ alg: st.alg, kid: st.kid, typ: "JWT" })}.${b64(claims)}`;
    const sig = st.alg === "none" ? ""
      : st.alg === "HS256" ? createHmac("sha256", JSON.stringify(parGoogle(st.kid).jwk)).update(corpo).digest("base64url")
      : assinarNode("sha256", Buffer.from(corpo), parGoogle(st.assinaCom || st.kid).priv).toString("base64url");
    const jwt = `${corpo}.${sig}`;
    return st.mexer ? st.mexer(jwt) : jwt;
  };
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = url instanceof Request ? url.url : String(url);
    if (u === "https://www.googleapis.com/oauth2/v3/certs") {
      certs.push({ url: u, redirect: init?.redirect, cache: init?.cache });
      if (st.certsFora) throw new TypeError("fetch failed");
      if (st.certsStatus) return new Response("<html>erro</html>", { status: st.certsStatus, headers: { Location: "https://exemplo.com/" } });
      const corpo = st.certsCorpo ?? JSON.stringify({ keys: st.publicadas.map((k) => parGoogle(k).jwk) });
      const h: Record<string, string> = { "Content-Type": "application/json", "Cache-Control": st.cacheControl };
      if (st.age != null) h.Age = st.age;
      if (st.certsContentLength != null) h["Content-Length"] = st.certsContentLength;
      return new Response(corpo, { headers: h });
    }
    if (!u.startsWith("https://oauth2.googleapis.com/")) return real(url as RequestInfo, init);
    chamadas.push({ url: u, body: String(init?.body ?? ""), redirect: init?.redirect });
    if (st.fora) throw new TypeError("fetch failed");
    if (st.status) return new Response("<html>erro</html>", { status: st.status });
    const p = new URLSearchParams(String(init?.body ?? ""));
    const c = codigos.get(p.get("code") ?? "");
    codigos.delete(p.get("code") ?? "");
    const pkce = c && Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(p.get("code_verifier") ?? ""))).toString("base64url") === c.challenge;
    if (!c || !pkce || p.get("grant_type") !== "authorization_code" || p.get("client_secret") !== "segredo-ficticio") return Response.json({ error: "invalid_grant" }, { status: 400 });
    return Response.json({ access_token: "acesso-ficticio-nao-usado", token_type: "Bearer", expires_in: 3599, id_token: idToken(c.claims) });
  }) as typeof fetch;
  return {
    chamadas, certs, st, cache: cf.m,
    /** A chave pública (JWK) do par fictício com este kid. */
    jwk: (kid: string) => parGoogle(kid).jwk,
    /** Registra um código de uso único que devolve estas claims (o challenge vem da URL de autorização). */
    codigo(claims: Record<string, unknown>, challenge: string) { const k = `4/codigo-ficticio-${++n}`; codigos.set(k, { claims, challenge }); return k; },
    restaurar() { globalThis.fetch = real; g0.caches = cachesReal; zerarChavesGoogle(); },
  };
}

/** #633 Aceite vigente (itens de re-aceite, na versão de agora) para toda conta do banco: só quem tem conta como pessoa ativa. */
export function aceitarTodos(env: any, cat: Catalogo = CATALOGO) {
  for (const i of itensDeReaceite(cat)) env.DB.raw.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, acao, controle) SELECT id, ?, ?, 1, 'aceito', 'cadastro' FROM user").run(i, cat[i].versao);
}

/** #649 Os limites contam em janela fixa do relógio: a virada do minuto (ou da hora) no meio das tentativas zerava a contagem e o 429
 *  esperado não vinha. O teste que conta até o teto para o relógio no instante em que começa. */
export const relogioParado = (t: import("node:test").TestContext) => t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
