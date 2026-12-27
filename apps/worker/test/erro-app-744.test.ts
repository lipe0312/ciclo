// #744 Relato de erro do app (POST /api/erro-app), rede de segurança do Worker e rastro das rotinas do cron. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BOOT, call, makeEnv } from "./fakes.ts";
import { readFileSync } from "node:fs";
import { ESPELHO_CRON } from "@ciclo/core";
import { REF_RE } from "../src/erro-log.ts";
import { handleErroApp } from "../src/erro-app.ts";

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
const ORIGEM = "http://localhost:8791";
const relatar = (env: unknown, body: unknown, user = "ana", headers: Record<string, string> = { Origin: ORIGEM }) => call(env, "POST", "/api/erro-app", { user, body, headers });
/** Os assets publicados: a página do app e a de consentimento, com o hash da entrada de cada uma. */
const ASSETS = { fetch: async (r: Request | URL | string) => new Response(`<script type="module" crossorigin src="/assets/${new URL(r instanceof Request ? r.url : String(r)).pathname === "/autorizar" ? "autorizar-Zz9_-aB1" : "main-Ab_1-cD9"}.js"></script>`) };

test("relato com sessão: 204, só os 4 campos e o ambiente no log; nada do relato vai para o D1", async () => {
  const env = makeEnv({ ASSETS }); await call(env, "GET", "/api/state", { user: "ana" });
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
  const l = await espiar(async () => { r = await call(env, "POST", "/api/erro-app", { body: bom, headers: { Origin: ORIGEM } }); });
  assert.equal(r.status, 401);
  assert.ok(!l.some((x) => x.startsWith("erro-app")));
});

test("origem de fora ou ausente: 403, sem contar nem registrar", async () => {
  const env = makeEnv();
  const l = await espiar(async () => {
    assert.equal((await relatar(env, bom, "ana", { Origin: "https://outro.exemplo.test" })).status, 403);
    assert.equal((await relatar(env, bom, "ana", {})).status, 403, "sem Origin");
  });
  assert.ok(!l.some((x) => x.startsWith("erro-app")));
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM auth_rate_limit WHERE key LIKE 'erro:%'").get().n, 0);
});

test("versão: só a que o servidor publica (app e consentimento); texto no formato de hash vira 'outra'", async () => {
  const env = makeEnv({ ASSETS });
  const l = await espiar(async () => {
    for (const versao of ["Marilene", "Ab_1-cD9", "Zz9_-aB1", "dev"]) assert.equal((await relatar(env, { ...bom, versao })).status, 204);
  });
  assert.deepEqual(l.map((x) => /versao=(\S+)/.exec(x)![1]), ["outra", "Ab_1-cD9", "Zz9_-aB1", "dev"]);
});

test("tela de saúde chega ao log como 'outro'", async () => {
  const env = makeEnv();
  const l = await espiar(async () => { for (const tela of ["comida", "corpo", "diario"]) assert.equal((await relatar(env, { ...bom, tela })).status, 204); });
  assert.deepEqual(l.map((x) => /tela=(\S+)/.exec(x)![1]), ["outro", "outro", "outro"]);
});

test("campo extra ou faltando: 400; texto em campo válido vira 'outro'; acima de 1 KB: 413; nada da pessoa no log", async () => {
  const env = makeEnv();
  const l = await espiar(async () => {
    for (const corpo of [{ ...bom, mensagem: CANARIO }, { ...bom, stack: CANARIO }, { classe: "TypeError" }, [bom]]) assert.equal((await relatar(env, corpo)).status, 400, JSON.stringify(corpo));
    assert.equal((await relatar(env, { classe: CANARIO, tela: `#perfil?x=${CANARIO}`, versao: CANARIO, plataforma: CANARIO })).status, 204);
    assert.equal((await relatar(env, { ...bom, classe: "x".repeat(1100) })).status, 413);
    assert.equal((await call(env, "GET", "/api/erro-app", { user: "ana", headers: { Origin: ORIGEM } })).status, 404);
  });
  assert.deepEqual(l.filter((x) => x.startsWith("erro-app")), ["erro-app amb=local classe=outro tela=outro versao=outra plataforma=outro"]);
  assert.equal((env.DB.raw.prepare("SELECT count FROM auth_rate_limit WHERE key LIKE 'erro:%'").get() as any).count, 1, "corpo recusado não conta");
  assert.ok(!l.join("\n").includes("maria") && !l.join("\n").includes("82,5"), l.join(" | "));
});

test("limite por conta: passou de 20 na janela = 429; a outra conta segue", async (t) => {
  t.mock.method(Date, "now", () => Date.parse("2026-11-22T12:01:00Z"));
  const env = makeEnv();
  await espiar(async () => {
    for (let i = 0; i < 20; i++) assert.equal((await relatar(env, bom)).status, 204, `relato ${i}`);
    const r = await relatar(env, bom);
    assert.equal(r.status, 429); assert.ok(Number(r.headers.get("Retry-After")) > 0);
    for (let i = 0; i < 40; i++) assert.equal((await relatar(env, bom)).status, 429);
    assert.equal((env.DB.raw.prepare("SELECT count FROM auth_rate_limit WHERE key LIKE 'erro:%'").get() as any).count, 20, "no teto não se grava mais");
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

test("sem AUTH_PEPPER em produção: 503 (falha fechado), nada gravado nem relatado", async () => {
  const env = makeEnv();
  const req = new Request("https://app.exemplo.test/api/erro-app", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(bom) });
  let r!: Response;
  const l = await espiar(async () => { r = await handleErroApp(req, env, "u-ficticio"); });
  assert.equal(r.status, 503);
  assert.match(((await r.json()) as any).ref, REF_RE);
  assert.ok(!l.some((x) => x.startsWith("erro-app")), l.join(" | "));
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM auth_rate_limit").get().n, 0);
});

test("OAuth: banco fora ao ler a sessão é 500 do protocolo com rastro, nunca 401 nem autenticado", async () => {
  const env = makeEnv({ DEV_NO_AUTH: undefined }), rid = "a".repeat(32), cookie = `__Host-ciclo=${"b".repeat(64)}`;
  env.DB.raw.prepare("INSERT INTO oauth_client (id, name, redirect_uris, auth_method, created_at) VALUES (?, 'x', '[]', 'none', 1)").run("c".repeat(32));
  env.DB.raw.prepare("INSERT INTO oauth_request (id, client_id, redirect_uri, code_challenge, expires_at) VALUES (?, ?, 'https://claude.ai/api/mcp/auth_callback', ?, ?)").run(rid, "c".repeat(32), "x".repeat(43), Date.now() + 60_000);
  quebrar(env, /FROM sessions/);
  for (const [metodo, caminho, rota, body] of [["GET", `/oauth/pedido/${rid}`, "/oauth/pedido", undefined], ["POST", "/oauth/decidir", "/oauth/decidir", { req: rid, permitir: true }]] as const) {
    let r: any;
    const l = await espiar(async () => { r = await call(env, metodo, caminho, { user: cookie, body, headers: { Origin: ORIGEM } }); });
    assert.equal(r.status, 500, `${caminho}: ${r.status} ${r.text}`);
    assert.equal(r.data.error, "server_error");
    assert.deepEqual(l, [`oauth ${rota} Error amb=producao ref=${r.data.ref}`]);
    assert.ok(!(l.join("\n") + r.text).includes("maria"));
  }
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM oauth_code").get().n, 0, "nada foi autorizado");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM oauth_request").get().n, 1, "o pedido não foi consumido");
});

test("OAuth: o 500 de rota pública leva CORS; recusa prevista (muitos clientes) não vira registro de falha", async () => {
  const env = makeEnv(); quebrar(env, /auth_rate_limit/);
  let r: any;
  await espiar(async () => { r = await call(env, "POST", "/oauth/revoke", { body: { token: "x" } }); });
  assert.equal(r.status, 500); assert.equal(r.headers.get("Access-Control-Allow-Origin"), "*");
  const cheio = makeEnv();
  const ins = cheio.DB.raw.prepare("INSERT INTO oauth_client (id, name, redirect_uris, auth_method, created_at, last_used_at) VALUES (?, 'x', '[]', 'none', ?, ?)");
  for (let i = 0; i < 200; i++) ins.run(String(i).padStart(32, "0"), Date.now(), Date.now());
  const l = await espiar(async () => { r = await call(cheio, "POST", "/oauth/register", { body: { client_name: "Fictício", redirect_uris: ["https://claude.ai/api/mcp/auth_callback"] } }); });
  assert.equal(r.status, 503, r.text); assert.equal(r.data.error, "temporarily_unavailable"); assert.equal(r.data.ref, undefined);
  assert.deepEqual(l, []);
});

test("OAuth: conta em revisão no /oauth/token é recusa prevista, sem registro de falha", async () => {
  const { recusaPrevista, foiPrevista } = await import("../src/erro-log.ts");
  const r = recusaPrevista(new Response("{}", { status: 503 }));
  assert.equal(foiPrevista(r), true); assert.equal(foiPrevista(new Response("{}", { status: 503 })), false);
  const src = readFileSync(new URL("../src/oauth.ts", import.meta.url), "utf8");
  assert.match(src, /const contaEmRevisao = \(\) => recusaPrevista\(/);
});

test("MCP: [null], primitivo e pedido sem method = -32600 em JSON-RPC, sem 500 nem registro", async () => {
  const env = makeEnv(); await rpc(env, "ping", {});
  for (const body of [[null], { jsonrpc: "2.0", id: 1 }, 5, [{ jsonrpc: "2.0", id: 2, method: 7 }]]) {
    let r: any;
    const l = await espiar(async () => { r = await call(env, "POST", "/mcp", { bearer: BOOT, body }); });
    assert.equal(r.status, 200, `${JSON.stringify(body)}: ${r.status} ${r.text}`);
    assert.equal((Array.isArray(r.data) ? r.data[0] : r.data).error.code, -32600, r.text);
    assert.deepEqual(l, []);
  }
});

test("cron do espelho que resolve com código de falha também deixa rastro", async () => {
  const env = makeEnv({ ENVIRONMENT: "staging" });
  const worker = (await import("../src/index.ts")).default as any;
  const l = await espiar(async () => {
    const ps: Promise<unknown>[] = [];
    await worker.scheduled({ scheduledTime: Date.parse("2026-11-22T06:00:00Z"), cron: ESPELHO_CRON }, env, { waitUntil: (p: Promise<unknown>) => ps.push(p) });
    await Promise.all(ps);
  });
  assert.ok(l.some((x) => /^cron espelho Espelho_config amb=staging ref=[A-Z2-9]{6}$/.test(x)), l.join(" | "));
});

test("Workers Logs sem o log automático de invocação (URL, cabeçalhos e IP) em produção e staging", () => {
  const txt = readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8");
  const c = JSON.parse(txt.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_m, s) => s ?? "").replace(/,(\s*[}\]])/g, "$1"));
  for (const [nome, o] of [["produção", c.observability], ["staging", c.env.staging.observability]]) assert.deepEqual(o, { enabled: true, logs: { enabled: true, invocation_logs: false } }, nome);
});

test("versões: resposta que não é ok não fica em cache; busca pendurada não prende o próximo relato", async () => {
  const pagina = () => new Response('<script type="module" crossorigin src="/assets/main-Ab_1-cD9.js"></script>');
  let chamadas = 0;
  const env = makeEnv({ ASSETS: { fetch: async () => (++chamadas <= 2 ? new Response("fora", { status: 500 }) : pagina()) } });
  const l = await espiar(async () => { for (let i = 0; i < 2; i++) assert.equal((await relatar(env, { ...bom, versao: "Ab_1-cD9" })).status, 204); });
  assert.deepEqual(l.map((x) => /versao=(\S+)/.exec(x)![1]), ["outra", "Ab_1-cD9"]);

  let n = 0;
  const preso = makeEnv({ ASSETS: { fetch: () => (++n <= 2 ? new Promise<Response>(() => {}) : Promise.resolve(pagina())) } });
  const l2 = await espiar(async () => {
    void relatar(preso, bom); // fica pendurado nos assets
    while (n < 2) await new Promise((r) => setTimeout(r, 5));
    const r = await Promise.race([relatar(preso, bom), new Promise<null>((ok) => setTimeout(() => ok(null), 2000).unref())]);
    assert.equal(r?.status, 204, "o segundo relato ficou preso na promessa do primeiro");
  });
  assert.equal(l2.length, 1);
});

test("/auth: banco fora ao achar a conta é 500 com registro, não 401, e não soma falha ao IP", async () => {
  const env = makeEnv(); quebrar(env, /FROM user WHERE email/);
  for (const caminho of ["/auth/register/options", "/auth/register"]) {
    let r: any;
    const l = await espiar(async () => { r = await call(env, "POST", caminho, { user: "ana", body: {}, headers: { Origin: ORIGEM } }); });
    if (caminho === "/auth/register") { assert.notEqual(r.status, 401, r.text); continue; }
    assert.equal(r.status, 500, `${caminho}: ${r.status} ${r.text}`);
    assert.deepEqual(l, [`auth ${caminho} Error amb=local ref=${r.data.ref}`]);
  }
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM auth_rate_limit WHERE key LIKE 'f:%'").get().n, 0);
  const src = readFileSync(new URL("../src/index.ts", import.meta.url), "utf8");
  assert.doesNotMatch(src, /authenticateApi\([^)]*\)\.catch/, "nem no /auth nem no OAuth");
});
