// #133 Pelo Worker real: cofre com openrouter e deepseek (validação no host fixo, canário, eco do provedor, isolamento)
// e o perfil de IA (perfil.ia) salvo por conta. Provedores falsos (fetch trocado); chaves fictícias montadas aqui.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync } from "node:fs";
import { call, makeEnv } from "./fakes.ts";
import { comChaveDoUsuario } from "../src/chaves.ts";

const KEK = Buffer.alloc(32, 6).toString("base64");
const OR_A = "sk-" + "or-v1-" + "CANARIO" + "a".repeat(57);
const DS_B = "sk-" + "dead" + "beef".repeat(7); // 32 hex (formato DeepSeek)
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

type Chamada = { url: string; headers: Record<string, string>; redirect?: string };
function provedorFalso(o: { status?: number; statusKey?: number } = {}) {
  const calls: Chamada[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url), headers = { ...(init?.headers as Record<string, string>) };
    calls.push({ url: u, headers, redirect: init?.redirect });
    const eco = () => new Response(JSON.stringify({ error: { message: `bad key ${JSON.stringify(headers)}` } }), { status: o.status ?? o.statusKey });
    if (o.status) return eco();
    if (u.endsWith("/api/v1/key")) return o.statusKey ? eco() : Response.json({ data: { label: "x", is_free_tier: true } });
    if (u.includes("openrouter.ai/api/v1/models")) return Response.json({ data: [{ id: "openai/gpt-4o" }, { id: "meta-llama/llama-3.3-70b-instruct:free" }, { id: "openrouter/auto" }] });
    if (u.includes("api.deepseek.com/models")) return Response.json({ data: [{ id: "deepseek-chat" }, { id: "deepseek-reasoner" }] });
    return new Response("{}", { status: 404 });
  }) as typeof fetch;
  return calls;
}
const nova = (provedor: string, chave: string) => ({ provedor, apelido: "Chave fictícia", chave, tetoDia: 1, tetoMes: 5, aceiteAvisoGratis: true }); // #138 aceite do aviso grátis no servidor
const dumpD1 = (env: any) => JSON.stringify((env.DB.raw.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[])
  .map((t) => env.DB.raw.prepare(`SELECT * FROM "${t.name}"`).all()));

test("OpenRouter: autentica no endpoint da chave e lista os modelos (host fixo, sem redirect); padrão grátis; a chave não volta nem fica em claro", async () => {
  const logs: string[] = [];
  const orig = { log: console.log, warn: console.warn, error: console.error };
  for (const k of Object.keys(orig) as (keyof typeof orig)[]) console[k] = (...a: unknown[]) => { logs.push(a.map(String).join(" ")); };
  try {
    const env = makeEnv({ KEK_V1: KEK });
    const calls = provedorFalso();
    const r = await call(env, "POST", "/api/account/chaves", { user: "ana", body: nova("openrouter", OR_A) });
    assert.equal(r.status, 201, r.text);
    assert.deepEqual(calls.map((c) => c.url), ["https://openrouter.ai/api/v1/key", "https://openrouter.ai/api/v1/models"]);
    for (const c of calls) { assert.equal(c.headers.Authorization, `Bearer ${OR_A}`); assert.equal(c.redirect, "manual"); }
    assert.equal(r.data.chave.nomeProvedor, "OpenRouter");
    assert.equal(r.data.chave.modelo, "meta-llama/llama-3.3-70b-instruct:free", "ninguém paga sem escolher");
    assert.deepEqual(r.data.chave.modelos.map((m: any) => m.id), ["meta-llama/llama-3.3-70b-instruct:free", "openai/gpt-4o"]);
    const lista = await call(env, "GET", "/api/account/chaves", { user: "ana" });
    assert.ok(lista.data.provedores.some((p: any) => p.id === "openrouter") && lista.data.provedores.some((p: any) => p.id === "deepseek"));
    for (const [rot, txt] of [["POST", r.text], ["GET", lista.text], ["export", (await call(env, "GET", "/api/account/export", { user: "ana" })).text], ["D1", dumpD1(env)], ["console", logs.join("\n")]]) {
      assert.ok(!txt.includes("CANARIO"), `${rot} vazou a chave`);
    }
  } finally { Object.assign(console, orig); }
});

test("OpenRouter: chave recusada no endpoint da chave → 422 com mensagem fixa (corpo que ecoa o cabeçalho é descartado) e sem a 2ª chamada", async () => {
  const env = makeEnv({ KEK_V1: KEK });
  const calls = provedorFalso({ statusKey: 401 });
  const r = await call(env, "POST", "/api/account/chaves", { user: "ana", body: nova("openrouter", OR_A) });
  assert.equal(r.status, 422); assert.equal(r.data.code, "chave_recusada");
  assert.ok(!r.text.includes("CANARIO") && !r.text.includes("Bearer"));
  assert.equal(calls.length, 1);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM chave_ia").get().n, 0);
});

test("DeepSeek: valida em api.deepseek.com e isola entre contas (B não vê nem mexe na chave de A)", async () => {
  const env = makeEnv({ KEK_V1: KEK });
  provedorFalso();
  const rb = await call(env, "POST", "/api/account/chaves", { user: "bia", body: nova("deepseek", DS_B) });
  assert.equal(rb.status, 201, rb.text);
  assert.equal(rb.data.chave.modelo, "deepseek-chat");
  const la = await call(env, "GET", "/api/account/chaves", { user: "ana" });
  assert.deepEqual(la.data.chaves, []);
  for (const [m, p, b] of [["PATCH", `/api/account/chaves/${rb.data.chave.id}`, { ativo: false }], ["DELETE", `/api/account/chaves/${rb.data.chave.id}`, undefined]] as const) {
    assert.equal((await call(env, m, p, { user: "ana", body: b })).status, 404);
  }
  assert.ok(!rb.text.includes(DS_B) && !rb.text.includes("beefbeef"));
  assert.equal(env.DB.raw.prepare("SELECT ativo FROM chave_ia WHERE id = ?1").get(rb.data.chave.id).ativo, 1);
});

test("formato e host: chave de outro formato recusada sem chamar; provedor fora da lista recusado; CHECK do D1 aceita só os 5", async () => {
  const env = makeEnv({ KEK_V1: KEK });
  const calls = provedorFalso();
  assert.equal((await call(env, "POST", "/api/account/chaves", { user: "ana", body: nova("deepseek", OR_A) })).status, 400);
  assert.equal((await call(env, "POST", "/api/account/chaves", { user: "ana", body: nova("xai", OR_A) })).status, 400);
  assert.equal(calls.length, 0);
  const ins = (p: string) => () => env.DB.raw.prepare(`INSERT INTO chave_ia (id, user_id, provedor, apelido, ultimos4, impressao, ciphertext, iv, dek_cifrada, kek_versao, teto_dia, teto_mes, criado_em)
    VALUES (?1, ?3, ?2, 'x', 'abcd', 'abcdefabcdef', 'c', 'i', 'd', 1, 1, 1, 1)`).run(`id-${p}-000`, p, uid);
  const uid = (env.DB.raw.prepare("SELECT id FROM user LIMIT 1").get() as { id: string }).id;
  ins("openrouter")(); ins("deepseek")();
  assert.throws(ins("xai"));
});

test("perfil.ia: salva pelo PATCH do perfil, valida (sem campo estranho nem principal fora da lista) e fica por conta", async () => {
  const env = makeEnv();
  const ia = { usa: [{ provedor: "claude", acesso: ["assinatura"] }, { provedor: "gemini", acesso: ["chave"] }], principal: "gemini" };
  assert.equal((await call(env, "PATCH", "/api/profile", { user: "ana", body: { data: { ia } } })).status, 200);
  const sa = await call(env, "GET", "/api/state?date=2026-11-21", { user: "ana" });
  assert.deepEqual(sa.data.profile.ia, ia);
  const sb = await call(env, "GET", "/api/state?date=2026-11-21", { user: "bia" });
  assert.equal(sb.data.profile?.ia, undefined, "a conta B não vê o perfil de IA da A");
  for (const bad of [{ usa: [{ provedor: "claude", acesso: ["x"] }] }, { usa: [], principal: "claude" }, { usa: [{ provedor: "outra", acesso: [], nome: "<img src=x>" }] }, { usa: [], hack: 1 }]) {
    assert.equal((await call(env, "PATCH", "/api/profile", { user: "ana", body: { data: { ia: bad } } })).status, 400, JSON.stringify(bad));
  }
  assert.deepEqual((await call(env, "GET", "/api/state?date=2026-11-21", { user: "ana" })).data.profile.ia, ia, "recusado não grava");
});

test("GET /api/account/ia: conexão e provedores com chave ativa, só da própria conta e sem segredo", async () => {
  const env = makeEnv({ KEK_V1: KEK });
  provedorFalso();
  assert.equal((await call(env, "POST", "/api/account/chaves", { user: "bia", body: nova("deepseek", DS_B) })).status, 201);
  const b = await call(env, "GET", "/api/account/ia", { user: "bia" });
  const criadaEm = env.DB.raw.prepare("SELECT criado_em FROM chave_ia").get().criado_em as number;
  assert.deepEqual(b.data, { conector: "nenhum", chaves: [{ provedor: "deepseek", ativo: true, usada: false, criadaEm }], consumo: [] }, "#334 criadaEm: o prazo do aviso do 1º uso");
  assert.ok(!b.text.includes(DS_B));
  const a = await call(env, "GET", "/api/account/ia", { user: "ana" });
  assert.deepEqual(a.data, { conector: "nenhum", chaves: [], consumo: [] }, "a conta A não vê a chave da B");
});

test("#334 GET /api/account/ia: conectorDesde é o cadastro do token pendente da própria conta; o da outra não vaza", async () => {
  const env = makeEnv({ KEK_V1: KEK });
  provedorFalso();
  assert.equal((await call(env, "POST", "/api/account/chaves", { user: "bia", body: nova("deepseek", DS_B) })).status, 201);
  const uidB = env.DB.raw.prepare("SELECT user_id FROM chave_ia").get().user_id as string;
  await call(env, "GET", "/api/account/ia", { user: "ana" });
  const uidA = env.DB.raw.prepare("SELECT id FROM user WHERE id <> ?").get(uidB).id as string;
  const cria = (uid: string, id: string, hash: string, em: number) =>
    env.DB.raw.prepare("INSERT INTO mcp_token (id, user_id, hash, label, created_at, escopo) VALUES (?, ?, ?, 'x', ?, 'ler escrever')").run(id, uid, hash, em);
  const emA = Date.now() - 2 * 86_400_000, emB = Date.now() - 1 * 86_400_000;
  cria(uidA, "tok-a", "a".repeat(64), emA);
  cria(uidB, "tok-b", "b".repeat(64), emB);
  const a = (await call(env, "GET", "/api/account/ia", { user: "ana" })).data;
  assert.equal(a.conector, "pendente");
  assert.equal(a.conectorDesde, emA, "a conta A vê só o cadastro do próprio token");
  assert.equal((await call(env, "GET", "/api/account/ia", { user: "bia" })).data.conectorDesde, emB);
  env.DB.raw.prepare("UPDATE mcp_token SET last_used_at = ? WHERE id = 'tok-a'").run(Date.now());
  const usado = (await call(env, "GET", "/api/account/ia", { user: "ana" })).data;
  assert.equal(usado.conector, "ativo");
  assert.equal(usado.conectorDesde, undefined, "usado: sem prazo");
});

test("#217 usada: só depois de uma resposta bem-sucedida; chamada que falha no provedor não conta", async () => {
  const env = makeEnv({ KEK_V1: KEK });
  provedorFalso();
  assert.equal((await call(env, "POST", "/api/account/chaves", { user: "bia", body: nova("deepseek", DS_B) })).status, 201);
  const uid = env.DB.raw.prepare("SELECT user_id FROM chave_ia").get().user_id as string;
  const usada = async () => (await call(env, "GET", "/api/account/ia", { user: "bia" })).data.chaves[0].usada;
  assert.deepEqual(await comChaveDoUsuario(env, uid, "deepseek", () => 0.0001, async () => { throw new Error("provedor fora"); }), { ok: false, motivo: "falhou" });
  assert.equal(await usada(), false, "falhou: não é uso");
  assert.deepEqual(await comChaveDoUsuario(env, uid, "deepseek", () => 0.0001, async () => ({ valor: "oi" })), { ok: true, valor: "oi" });
  assert.equal(await usada(), true, "respondeu: usada");
});

test("migration 0024: aplicada sobre uma chave já guardada pela 0023, a linha fica idêntica (envelope, metadados e índice)", () => {
  const dir = new URL("../migrations/", import.meta.url);
  const db = new DatabaseSync(":memory:"); db.exec("PRAGMA foreign_keys = ON");
  const migs = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const i24 = migs.findIndex((f) => f.startsWith("0024_133"));
  assert.ok(i24 > 0);
  for (const f of migs.slice(0, i24)) db.exec(readFileSync(new URL(f, dir), "utf8"));
  db.prepare("INSERT INTO user (id, email, created_at) VALUES ('u-fict', 'ficticia@exemplo.invalid', 1)").run();
  db.prepare(`INSERT INTO chave_ia (id, user_id, provedor, apelido, ultimos4, impressao, ciphertext, iv, dek_cifrada, kek_versao, modelos_json, modelo, esforco, teto_dia, teto_mes, criado_em, usado_em, ativo)
    VALUES ('k-ficticia-1', 'u-fict', 'gemini', 'Chave fictícia', 'WXYZ', 'abcdef012345', 'Q0lQSEVSVEVYVA==', 'SVZJVklWSVZJVg==', 'REVLREVLREVL', 1, '["gemini-2.5-flash"]', 'gemini-2.5-flash', 'alto', 150, 900, 1700000000000, 1700000500000, 0)`).run();
  const antes = JSON.stringify(db.prepare("SELECT * FROM chave_ia").all());
  for (const f of migs.slice(i24, i24 + 1)) db.exec(readFileSync(new URL(f, dir), "utf8"));
  assert.equal(JSON.stringify(db.prepare("SELECT * FROM chave_ia").all()), antes, "linha idêntica");
  assert.ok(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'index' AND name = 'chave_ia_user'").get(), "índice recriado");
  assert.ok(!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'chave_ia_133'").get(), "sem tabela temporária");
  db.prepare("DELETE FROM user WHERE id = 'u-fict'").run();
  assert.equal((db.prepare("SELECT COUNT(*) AS n FROM chave_ia").get() as { n: number }).n, 0, "o ON DELETE CASCADE segue valendo");
});
