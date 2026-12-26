// #744 Relato de erro do app (POST /api/erro-app), rede de segurança do Worker e rastro das rotinas do cron. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BOOT, call, makeEnv } from "./fakes.ts";
import { REF_RE } from "../src/erro-log.ts";

const CANARIO = "maria.ficticia@exemplo.test peso 82,5";
const bom = { classe: "TypeError", tela: "hoje", versao: "Ab_1-cD9", plataforma: "web" };

async function espiar(f: () => Promise<void>): Promise<string[]> {
  const c = console as unknown as Record<string, (...a: unknown[]) => void>, nomes = ["log", "info", "warn", "error", "debug"], orig = nomes.map((k) => c[k]);
  const linhas: string[] = [];
  nomes.forEach((k) => { c[k] = (...a: unknown[]) => { linhas.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")); }; });
  try { await f(); } finally { nomes.forEach((k, i) => { c[k] = orig[i]; }); }
  return linhas;
}
/** O D1 falha (com dado na mensagem) só no SQL que casa. */
function quebrar(env: any, re: RegExp) {
  const prep = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql: string) => { if (re.test(sql)) throw new Error(`D1_ERROR: ${CANARIO}`); return prep(sql); };
}
const relatar = (env: unknown, body: unknown, user = "ana") => call(env, "POST", "/api/erro-app", { user, body });

test("relato com sessão: 204, só os 4 campos e o ambiente no log; nada do relato vai para o D1", async () => {
  const env = makeEnv(); await call(env, "GET", "/api/state", { user: "ana" });
  const uid = (env.DB.raw.prepare("SELECT id FROM user LIMIT 1").get() as { id: string }).id;
  let r: any;
  const l = await espiar(async () => { r = await relatar(env, bom); });
  assert.equal(r.status, 204, r.text); assert.equal(r.text, "");
  assert.deepEqual(l, ["erro-app amb=local classe=TypeError tela=hoje versao=Ab_1-cD9 plataforma=web"]);
  const chaves = env.DB.raw.prepare("SELECT key FROM auth_rate_limit WHERE key LIKE 'erro:%'").all() as { key: string }[];
  assert.equal(chaves.length, 1);
  assert.ok(!chaves[0]!.key.includes(uid), "o contador não leva o id da conta");
});

test("sem sessão: 401 e nada no log do relato", async () => {
  const env = makeEnv({ DEV_NO_AUTH: undefined });
  let r: any;
  const l = await espiar(async () => { r = await call(env, "POST", "/api/erro-app", { body: bom }); });
  assert.equal(r.status, 401);
  assert.ok(!l.some((x) => x.startsWith("erro-app")));
});

test("origem de fora: 403", async () => {
  const env = makeEnv();
  const r = await call(env, "POST", "/api/erro-app", { user: "ana", body: bom, headers: { Origin: "https://outro.exemplo.test" } });
  assert.equal(r.status, 403);
});

test("campo extra ou faltando: 400; texto em campo válido vira 'outro'; acima de 1 KB: 413; nada da pessoa no log", async () => {
  const env = makeEnv();
  const l = await espiar(async () => {
    for (const corpo of [{ ...bom, mensagem: CANARIO }, { ...bom, stack: CANARIO }, { classe: "TypeError" }, [bom]]) assert.equal((await relatar(env, corpo)).status, 400, JSON.stringify(corpo));
    assert.equal((await relatar(env, { classe: CANARIO, tela: `#perfil?x=${CANARIO}`, versao: CANARIO, plataforma: CANARIO })).status, 204);
    assert.equal((await relatar(env, { ...bom, classe: "x".repeat(1100) })).status, 413);
    assert.equal((await call(env, "GET", "/api/erro-app", { user: "ana" })).status, 404);
  });
  assert.deepEqual(l.filter((x) => x.startsWith("erro-app")), ["erro-app amb=local classe=outro tela=outro versao=outro plataforma=outro"]);
  assert.ok(!l.join("\n").includes("maria") && !l.join("\n").includes("82,5"), l.join(" | "));
});

test("limite por conta: passou de 20 na janela = 429; a outra conta segue", async (t) => {
  t.mock.method(Date, "now", () => Date.parse("2026-11-22T12:01:00Z"));
  const env = makeEnv();
  await espiar(async () => {
    for (let i = 0; i < 20; i++) assert.equal((await relatar(env, bom)).status, 204, `relato ${i}`);
    const r = await relatar(env, bom);
    assert.equal(r.status, 429); assert.ok(Number(r.headers.get("Retry-After")) > 0);
    assert.equal((await relatar(env, bom, "bia")).status, 204);
  });
});

test("exceção em qualquer caminho: 500 genérico com código, sem detalhe, e o ambiente no log (produção e staging iguais)", async () => {
  for (const [extra, amb] of [[{ DEV_NO_AUTH: undefined }, "producao"], [{ DEV_NO_AUTH: undefined, ENVIRONMENT: "staging" }, "staging"]] as const) {
    const env = makeEnv({ ...extra, ASSETS: { fetch: async () => { throw new TypeError(CANARIO); } } });
    let r: any;
    const l = await espiar(async () => { r = await call(env, "GET", "/pagina"); });
    assert.equal(r.status, 500);
    assert.deepEqual(r.data, { error: "erro interno", code: "interno", ref: r.data.ref });
    assert.match(r.data.ref, REF_RE);
    assert.ok(l.includes(`worker /assets TypeError amb=${amb} ref=${r.data.ref}`), l.join(" | "));
    assert.ok(!(l.join("\n") + r.text).includes("maria"));
  }
});

test("MCP que estoura antes do protocolo: registro com código, sem detalhe", async () => {
  const env = makeEnv(); quebrar(env, /mcp_token/);
  let r: any;
  const l = await espiar(async () => { r = await call(env, "POST", "/mcp", { bearer: `ciclo_${"a".repeat(16)}_${"b".repeat(64)}`, body: {} }); });
  assert.equal(r.status, 500);
  assert.ok(l.includes(`worker /mcp Error amb=local ref=${r.data.ref}`), l.join(" | "));
  assert.ok(!(l.join("\n") + r.text).includes("maria"));
});

test("5xx que um módulo devolveu sem registrar ganha registro e código", async () => {
  const env = makeEnv({ ENVIRONMENT: "staging" }); // staging sem AUTH_PEPPER: o /auth responde 503 sem passar pelo registro
  let r: any;
  const l = await espiar(async () => { r = await call(env, "POST", "/auth/login/opcoes", { body: {} }); });
  assert.equal(r.status, 503, r.text);
  assert.match(r.data.ref, REF_RE);
  assert.ok(l.includes(`worker /auth Http503 amb=staging ref=${r.data.ref}`), l.join(" | "));
});

/** Uma chamada ao /mcp com o token de bootstrap. */
const rpc = (env: unknown, method: string, params: unknown) => call(env, "POST", "/mcp", { bearer: BOOT, body: { jsonrpc: "2.0", id: 1, method, params } });
/** Nada da pessoa nem o token no log e na resposta; uma única linha do erro. */
function semDado(l: string[], resposta: string) {
  const tudo = l.join("\n") + resposta;
  for (const p of ["maria", "82,5", "D1_ERROR", BOOT]) assert.ok(!tudo.includes(p), `vazou ${p}: ${tudo}`);
}

test("MCP: ferramenta que falha deixa ferramenta, classe, ambiente e código; sem o argumento no log nem na resposta", async () => {
  const env = makeEnv(); await rpc(env, "tools/call", { name: "ciclo_estado", arguments: {} });
  quebrar(env, /INSERT INTO pain/);
  let r: any;
  const l = await espiar(async () => { r = await rpc(env, "tools/call", { name: "ciclo_registrar_dor", arguments: { region: "lombar", intensity: 2, context: CANARIO } }); });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.result.isError, true, r.text);
  const ref = /erro interno \(código ([A-Z2-9]{6})\)/.exec(r.text)?.[1];
  assert.ok(ref, r.text);
  assert.deepEqual(l.filter((x) => x.startsWith("mcp ")), [`mcp ciclo_registrar_dor /mcp Error amb=local ref=${ref}`]);
  semDado(l, r.text);
});

test("MCP: resource que falha deixa o mesmo rastro, com o erro do protocolo", async () => {
  const env = makeEnv(); await rpc(env, "tools/call", { name: "ciclo_estado", arguments: {} });
  quebrar(env, /FROM profile\b/);
  let r: any;
  const l = await espiar(async () => { r = await rpc(env, "resources/read", { uri: "ciclo://contexto" }); });
  assert.equal(r.data.error.code, -32603, r.text);
  const ref = /^erro interno \(código ([A-Z2-9]{6})\)$/.exec(r.data.error.message)?.[1];
  assert.ok(ref, r.text);
  assert.deepEqual(l.filter((x) => x.startsWith("mcp ")), [`mcp resources/read /mcp Error amb=local ref=${ref}`]);
  semDado(l, r.text);
});

test("OAuth: 500 segue no formato do protocolo, com uma linha só (classe real, ambiente e código)", async () => {
  const env = makeEnv(); quebrar(env, /auth_rate_limit/);
  let r: any;
  const l = await espiar(async () => { r = await call(env, "POST", "/oauth/revoke", { body: { token: CANARIO } }); });
  assert.equal(r.status, 500, r.text);
  assert.equal(r.data.error, "server_error");
  assert.match(r.data.ref, REF_RE);
  assert.equal(r.data.error_description, `erro interno (código ${r.data.ref})`);
  assert.deepEqual(l, [`oauth /oauth/revoke Error amb=local ref=${r.data.ref}`]);
  semDado(l, r.text);
});

test("cron: rotina que falha deixa rastro (nome e classe) e não derruba as outras", async () => {
  const env = makeEnv(); await call(env, "GET", "/api/state", { user: "ana" });
  const agora = Date.parse("2026-11-22T12:00:00Z");
  env.DB.raw.prepare("INSERT INTO auth_rate_limit (key, window_start, count) VALUES ('velha', 0, 1)").run();
  quebrar(env, /UPDATE session SET finished_at|oauth_/);
  const worker = (await import("../src/index.ts")).default as any;
  const l = await espiar(async () => {
    const ps: Promise<unknown>[] = [];
    await worker.scheduled({ scheduledTime: agora, cron: "* * * * *" }, env, { waitUntil: (p: Promise<unknown>) => ps.push(p) });
    await Promise.all(ps); // nenhuma rejeita: a falha fica na rotina
  });
  for (const nome of ["fechar-treinos", "oauth"]) assert.ok(l.some((x) => new RegExp(`^cron ${nome} Error amb=local ref=[A-Z2-9]{6}$`).test(x)), `${nome}: ${l.join(" | ")}`);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM auth_rate_limit WHERE key = 'velha'").get().n, 0, "a limpeza do login rodou");
  assert.ok(!l.join("\n").includes("maria"), l.join(" | "));
});
