// #174 Segredos: predeploy (secretProblems/secretAvisos), falha fechada com valor de dev ou KEK curta, o OWNER_SETUP_CODE só enquanto o
// 1º acesso está aberto, o log do motivo do 1º acesso recusado (sem dado pessoal) e o gerador por ambiente (valor só na entrada padrão).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { call, makeEnv } from "./fakes.ts";
import { DONO_EMAIL, SETUP, CAD, dono, envConta, ip, registrar, treino } from "./conta-helpers.ts";
import { segredosFaltando, segredosInseguros, valorDeDev } from "../src/ambiente.ts";
import { AUTH_LIMIT, handleAuth, hitAuthLimit } from "../src/auth-conta.ts";
import { readWrangler, secretAvisos, secretProblems, stagingProblems, staticProblems } from "../../../scripts/predeploy.mjs";
import { CODIGO_TAMANHO, gerarSegredos, gerarValor, lerArgs } from "../../../scripts/segredos-gerar.mjs";

const ROOT = new URL("../../../", import.meta.url).pathname;
const PEPPER = "p".repeat(40);
const KEK_OK = Buffer.alloc(32, 7).toString("base64");
const KEK_CURTA = Buffer.alloc(16, 7).toString("base64");
const HOST_STG = "ciclo-staging.exemplo.workers.dev", HOST_PROD = "ciclo.exemplo.workers.dev";
const IP = { "CF-Connecting-IP": "203.0.113.9" };
const TURN = ["TURNSTILE_SITE_KEY", "TURNSTILE_SECRET"];

// ---------- predeploy ----------
test("secretProblems produção: exige AUTH_PEPPER, KEK_V1 e as duas chaves do Turnstile; Google os dois ou nenhum", () => {
  assert.deepEqual(secretProblems(["AUTH_PEPPER", "KEK_V1", ...TURN]), []);
  assert.deepEqual(secretProblems(["AUTH_PEPPER", "KEK_V1", ...TURN, "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"]), []);
  assert.match(secretProblems(["KEK_V1", ...TURN]).join(), /AUTH_PEPPER/);
  assert.match(secretProblems(["AUTH_PEPPER", ...TURN]).join(), /KEK_V1/, "sem KEK = erro");
  assert.match(secretProblems(["AUTH_PEPPER", "KEK_V1"]).join(), /Turnstile ausente/, "produção sem Turnstile = erro");
  assert.match(secretProblems(["AUTH_PEPPER", "KEK_V1", "TURNSTILE_SECRET"]).join(), /Turnstile pela metade/);
  assert.deepEqual(secretProblems(["AUTH_PEPPER", "KEK_V1", "TURNSTILE_SECRET"], { TURNSTILE_SITE_KEY: "x" }), [], "a chave pública pode vir de vars");
  assert.match(secretProblems(["AUTH_PEPPER", "KEK_V1", ...TURN, "GOOGLE_CLIENT_ID"]).join(), /Google pela metade/);
  assert.match(secretProblems(["AUTH_PEPPER", "KEK_V1", ...TURN, "GOOGLE_CLIENT_SECRET"]).join(), /Google pela metade/);
  assert.equal(secretProblems([]).length, 3, "sem nada: pepper, KEK e Turnstile (Google ausente é ok)");
});

test("secretProblems staging: mesma lista, mas o Turnstile é só aviso", () => {
  assert.deepEqual(secretProblems(["AUTH_PEPPER", "KEK_V1"], {}, { ambiente: "staging" }), []);
  assert.match(secretProblems(["KEK_V1"], {}, { ambiente: "staging" }).join(), /AUTH_PEPPER.*--env staging|--env staging.*AUTH_PEPPER/);
  assert.match(secretProblems(["AUTH_PEPPER"], {}, { ambiente: "staging" }).join(), /KEK_V1/);
  assert.match(secretProblems(["AUTH_PEPPER", "KEK_V1", "GOOGLE_CLIENT_ID"], {}, { ambiente: "staging" }).join(), /Google pela metade/);
  const av = secretAvisos(["AUTH_PEPPER", "KEK_V1"], {}, { ambiente: "staging" }).join();
  assert.match(av, /staging sem Turnstile/);
  assert.match(secretAvisos(["TURNSTILE_SECRET"], {}, { ambiente: "staging" }).join(), /pela metade/);
  assert.deepEqual(secretAvisos([...TURN], {}, { ambiente: "staging" }), []);
});

test("secretAvisos: OWNER_SETUP_CODE presente → aviso 'apague depois do 1º acesso' (e o tamanho mínimo); ausente ou dono sem código esperado → nada", () => {
  const a = secretAvisos(["OWNER_SETUP_CODE", ...TURN], {}, { donoExiste: true }).join();
  assert.match(a, /apague/); assert.match(a, /dono já existe/); assert.match(a, /16/);
  assert.match(secretAvisos(["OWNER_SETUP_CODE", ...TURN]).join(), /apague/, "sem saber se o dono existe, o aviso vale");
  assert.match(secretAvisos(["OWNER_SETUP_CODE"], {}, { ambiente: "staging", donoExiste: true }).join(), /--env staging/);
  assert.deepEqual(secretAvisos(["OWNER_SETUP_CODE", ...TURN], {}, { donoExiste: false }), [], "1º acesso ainda por fazer: o código é esperado");
  assert.deepEqual(secretAvisos(["AUTH_PEPPER", ...TURN]), []);
});

// ---------- .dev.vars.example ----------
test(".dev.vars.example só tem valores de mentira (dev-nao-usar-…) e o Worker os reconhece; nenhum valor real", () => {
  const txt = readFileSync(`${ROOT}apps/worker/.dev.vars.example`, "utf8");
  const nomes = ["AUTH_PEPPER", "OWNER_SETUP_CODE", "MCP_TOKEN", "TURNSTILE_SITE_KEY", "TURNSTILE_SECRET"];
  const achados = new Map<string, string>();
  for (const l of txt.split("\n")) { const m = /^#?\s*([A-Z0-9_]+)=(\S+)$/.exec(l.trim()); if (m && nomes.includes(m[1]) && !m[2].includes("…")) achados.set(m[1], m[2]); }
  assert.ok(achados.size >= 4, `esperava os valores de exemplo, achei ${[...achados.keys()]}`);
  for (const [k, v] of achados) assert.ok(valorDeDev(v), `${k} do .dev.vars.example precisa ser valor de mentira`);
  for (const k of ["MCP_TOKEN", "OWNER_SETUP_CODE", "AUTH_PEPPER"]) assert.match(achados.get(k) ?? "dev-nao-usar-", /^dev-nao-usar-/);
  assert.ok((achados.get("OWNER_SETUP_CODE") ?? "").length >= 16, "o código de exemplo funciona no local (≥ 16)");
});

test("valorDeDev e segredosInseguros: só NOMES; ausente ou vazio não conta; KEK com menos de 32 bytes conta", () => {
  assert.ok(valorDeDev("dev-nao-usar-qualquer-coisa") && valorDeDev("troque-por-um-codigo-local") && valorDeDev("1x0000000000000000000000000000000AA"));
  assert.ok(!valorDeDev(PEPPER));
  assert.deepEqual(segredosInseguros({ AUTH_PEPPER: PEPPER, KEK_V1: KEK_OK }), []);
  assert.deepEqual(segredosInseguros({}), []);
  assert.deepEqual(segredosInseguros({ KEK_V1: "", AUTH_PEPPER: "" }), []);
  const cofre = { cofre: true };
  assert.deepEqual(segredosInseguros({ AUTH_PEPPER: "dev-nao-usar-x", KEK_V1: KEK_CURTA }), ["AUTH_PEPPER"]);
  assert.deepEqual(segredosInseguros({ AUTH_PEPPER: "dev-nao-usar-x", KEK_V1: KEK_CURTA }, cofre), ["AUTH_PEPPER", "KEK_V1"]);
  assert.deepEqual(segredosInseguros({ KEK_V2: "curta" }, cofre), ["KEK_V2"]);
  assert.deepEqual(segredosInseguros({ KEK_V1: Buffer.alloc(48, 7).toString("base64") }, cofre), ["KEK_V1"], "mais de 32 bytes também é recusada (como o lerKeks)");
  assert.deepEqual(segredosInseguros({ KEK_V1: Buffer.alloc(32, 7).toString("base64url").replace(/[A-Za-z0-9]/g, "-") }, cofre), ["KEK_V1"], "base64url não vale (atob não lê)");
  assert.deepEqual(segredosInseguros({ OWNER_SETUP_CODE: "troque-por-um-codigo-local", TURNSTILE_SECRET: "1x0000000000000000000000000000000AA" }), ["OWNER_SETUP_CODE", "TURNSTILE_SECRET"]);
});

// ---------- inicialização: falha fechado ----------
const stg = (extra: Record<string, unknown> = {}) => envConta({ ENVIRONMENT: "staging", AUTH_PEPPER: PEPPER, ...extra });
const login = (env: unknown, host = HOST_STG) => call(env, "POST", "/auth/login/options", { host, body: {}, headers: IP });

test("valor de dev em staging ou produção → 503 `config` no login (e na entrada com o Google); no local segue", async () => {
  for (const [nome, extra] of [["AUTH_PEPPER", { AUTH_PEPPER: "dev-nao-usar-pepper" }], ["OWNER_SETUP_CODE", { OWNER_SETUP_CODE: "troque-por-um-codigo-local" }],
    ["TURNSTILE_SECRET", { TURNSTILE_SECRET: "1x0000000000000000000000000000000AA" }], ["GOOGLE_CLIENT_SECRET", { GOOGLE_CLIENT_SECRET: "dev-nao-usar-google" }]] as const) {
    const r = await login(stg(extra));
    assert.equal(r.status, 503, nome); assert.equal(r.data.code, "config", nome);
    assert.ok(!r.text.includes("dev-nao-usar") && !r.text.includes(nome), "a resposta ao navegador é genérica (nem o nome, nem o valor)");
  }
  const prod = await login(makeEnv({ DEV_NO_AUTH: undefined, AUTH_PEPPER: "dev-nao-usar-pepper" }), HOST_PROD);
  assert.equal(prod.status, 503); assert.equal(prod.data.code, "config");
  const g = await call(stg({ AUTH_PEPPER: "dev-nao-usar-p", GOOGLE_CLIENT_ID: "id.apps.exemplo", GOOGLE_CLIENT_SECRET: "x".repeat(30) }), "GET", "/auth/google/inicio?intencao=entrar", { host: HOST_STG, headers: IP });
  assert.equal(g.status, 503);
  // local: o mesmo valor de dev segue (localhost nunca é produção)
  const local = await call(stg({ AUTH_PEPPER: "dev-nao-usar-pepper" }), "POST", "/auth/login/options", { body: {}, headers: IP });
  assert.notEqual(local.status, 503);
  const semAmb = await call(makeEnv({ AUTH_PEPPER: "dev-nao-usar-pepper" }), "POST", "/auth/login/options", { body: {} });
  assert.notEqual(semAmb.status, 503, "sem ENVIRONMENT no localhost = local");
  assert.notEqual((await login(stg())).status, 503, "valor bom em staging: segue");
});

test("KEK curta ou de desenvolvimento em staging/produção → 503 `config` só nas rotas das chaves", async () => {
  const kekDev = "dev-nao-usar-kek";
  for (const KEK_V1 of [KEK_CURTA, kekDev, KEK_OK]) {
    assert.equal((await login(stg({ KEK_V1 }))).status, 200);
    assert.equal((await login(stg({ ENVIRONMENT: undefined, KEK_V1 }), HOST_PROD)).status, 200);
    const google = await call(stg({ KEK_V1, GOOGLE_CLIENT_ID: "id.apps.exemplo", GOOGLE_CLIENT_SECRET: "segredo-ficticio" }),
      "GET", "/auth/google/inicio?intencao=entrar", { host: HOST_STG, headers: IP });
    assert.equal(google.status, 302);
    assert.equal(new URL(google.headers.get("Location")!).host, "accounts.google.com");
  }
  // rotas das chaves (precisam de sessão): o dono nasce no local, a mesma base atende o "servidor" de staging
  const base = envConta({ AUTH_PEPPER: PEPPER, KEK_V1: KEK_OK });
  const c = await treino(base); // #234 chave de API é da conta de treino (a de administração não tem)
  const h = { Cookie: c.cookie, ...IP };
  const ruim = { ...base, ENVIRONMENT: "staging", KEK_V1: KEK_CURTA };
  const r = await call(ruim, "GET", "/api/account/chaves", { host: HOST_STG, headers: h });
  assert.equal(r.status, 503); assert.equal(r.data.code, "config");
  const w = await call({ ...ruim, KEK_V1: kekDev }, "POST", "/api/account/chaves", { host: HOST_STG, headers: h, body: { provedor: "openai", chave: "x" } });
  assert.equal(w.status, 503);
  const bom = await call({ ...base, ENVIRONMENT: "staging" }, "GET", "/api/account/chaves", { host: HOST_STG, headers: h });
  assert.equal(bom.status, 200); assert.equal(bom.data.cofre, true);
  const local = await call({ ...base, KEK_V1: KEK_CURTA }, "GET", "/api/account/chaves", { headers: h });
  assert.equal(local.status, 200); assert.equal(local.data.cofre, false, "local: segue (cofre desligado, sem 503)");
  const dev = await call({ ...base, ENVIRONMENT: "staging", AUTH_PEPPER: "dev-nao-usar-x" }, "GET", "/api/account/chaves", { host: HOST_STG, headers: h });
  assert.equal(dev.status, 503, "valor de dev em qualquer secret também fecha as chaves");
});

test("OWNER_EMAIL do exemplo é recusado fora do local, com mensagem genérica", async () => {
  const exemplo = readFileSync(`${ROOT}apps/worker/.dev.vars.example`, "utf8").match(/^# OWNER_EMAIL=(\S+)$/m)?.[1];
  assert.ok(exemplo);
  const OWNER_EMAIL = ` ${exemplo.toUpperCase()} `;
  const { r, linhas } = await comLog(() => login(stg({ OWNER_EMAIL })));
  assert.equal(r.status, 503);
  assert.equal(r.data.code, "config");
  assert.ok(!r.text.includes(exemplo) && !r.text.includes("OWNER_EMAIL"));
  assert.ok(!linhas.join("\n").toLowerCase().includes(exemplo));
  assert.equal((await login(stg({ OWNER_EMAIL }), "localhost:8791")).status, 200);
});

test("staging no limite de POST retorna 429 antes de consultar se o primeiro acesso está aberto", async (t) => {
  const env = stg({ OWNER_SETUP_CODE: undefined });
  const req = new Request(`https://${HOST_STG}/auth/login/options`, { method: "POST", headers: { ...IP, "Content-Type": "application/json" }, body: "{}" });
  const now = 1_800_000_000_000;
  for (let i = 0; i < AUTH_LIMIT.max; i++) assert.equal(await hitAuthLimit(env, req, now), 0);
  const prepare = t.mock.method(env.DB, "prepare");
  const res = await handleAuth(req, env, async () => null, now);
  assert.equal(res.status, 429);
  assert.ok(res.headers.has("Retry-After"));
  assert.equal(prepare.mock.callCount(), 1);
  assert.match(prepare.mock.calls[0].arguments[0], /^INSERT INTO auth_rate_limit/);
});

test("Google em staging com pepper ausente cita só o secret que a rota exige", async () => {
  const env = stg({ AUTH_PEPPER: undefined, OWNER_SETUP_CODE: undefined, GOOGLE_CLIENT_ID: "id.apps.exemplo", GOOGLE_CLIENT_SECRET: "segredo-ficticio" });
  for (const path of ["/auth/google/inicio?intencao=entrar", "/auth/google/callback"]) {
    const r = await call(env, "GET", path, { host: HOST_STG, headers: IP });
    assert.equal(r.status, 503);
    assert.equal(r.data.error, "ambiente de testes sem o secret AUTH_PEPPER");
  }
});

// ---------- OWNER_SETUP_CODE só enquanto o 1º acesso está aberto ----------
test("segredosFaltando: o OWNER_SETUP_CODE só é exigido com o 1º acesso aberto; depois só o AUTH_PEPPER", () => {
  const s = { ENVIRONMENT: "staging" } as const;
  assert.deepEqual(segredosFaltando({ ...s }, true), ["AUTH_PEPPER", "OWNER_SETUP_CODE"]);
  assert.deepEqual(segredosFaltando({ ...s, AUTH_PEPPER: PEPPER }, true), ["OWNER_SETUP_CODE"]);
  assert.deepEqual(segredosFaltando({ ...s, AUTH_PEPPER: PEPPER }, false), []);
  assert.deepEqual(segredosFaltando({ ...s }, false), ["AUTH_PEPPER"]);
  assert.deepEqual(segredosFaltando({ ENVIRONMENT: undefined }, true), [], "produção segue as regras próprias");
});

test("staging: com dono e sem OWNER_SETUP_CODE o login funciona; sem dono e sem o código o 503 continua (e a mensagem acompanha)", async () => {
  const base = envConta({ AUTH_PEPPER: PEPPER });
  const antes = await login({ ...base, ENVIRONMENT: "staging", OWNER_SETUP_CODE: undefined });
  assert.equal(antes.status, 503);
  assert.match(antes.data.error, /OWNER_SETUP_CODE/);
  assert.equal((await login({ ...base, ENVIRONMENT: "staging", AUTH_PEPPER: undefined })).status, 503);
  await dono(base); // o dono nasce (local)
  const depois = await login({ ...base, ENVIRONMENT: "staging", OWNER_SETUP_CODE: undefined });
  assert.equal(depois.status, 200, depois.text);
  const semPepper = await login({ ...base, ENVIRONMENT: "staging", OWNER_SETUP_CODE: undefined, AUTH_PEPPER: undefined });
  assert.equal(semPepper.status, 503);
  assert.ok(!semPepper.data.error.includes("OWNER_SETUP_CODE"), "com dono, a mensagem não cita o código");
  assert.match(semPepper.data.error, /AUTH_PEPPER/);
});

// ---------- log do motivo do 1º acesso ----------
async function comLog<T>(f: () => Promise<T>): Promise<{ r: T; linhas: string[] }> {
  const linhas: string[] = [];
  const o = { w: console.warn, l: console.log, e: console.error, i: console.info };
  const grava = (...a: unknown[]) => { linhas.push(a.map(String).join(" ")); };
  console.warn = grava; console.log = grava; console.error = grava; console.info = grava;
  try { return { r: await f(), linhas }; } finally { console.warn = o.w; console.log = o.l; console.error = o.e; console.info = o.i; }
}
const CANARIO_CODIGO = "CANARIO-codigo-digitado-9f3", CANARIO_EMAIL = "canario.digitado@exemplo.com";
const tentar = (env: unknown, setup: string, email: string) =>
  call(env, "POST", "/auth/register/options", { body: { setup, email, nome: "Fulana", ...CAD }, headers: ip() });

test("1º acesso recusado: uma linha com a categoria certa, igual para código e e-mail errados, sem o valor digitado, o e-mail nem o código", async () => {
  const env = envConta();
  const errCodigo = await comLog(() => tentar(env, CANARIO_CODIGO, DONO_EMAIL));
  const errEmail = await comLog(() => tentar(env, SETUP, CANARIO_EMAIL));
  assert.deepEqual([errCodigo.r.status, errCodigo.r.data], [errEmail.r.status, errEmail.r.data], "a resposta ao navegador é a mesma");
  assert.equal(errCodigo.r.data.code, "setup_errado");
  assert.match(errCodigo.linhas.join("\n"), /^primeiro_acesso: codigo_errado \d{4}-\d\d-\d\dT/);
  assert.match(errEmail.linhas.join("\n"), /^primeiro_acesso: email_errado /);
  const vazio = await comLog(() => tentar(env, "", DONO_EMAIL));
  assert.match(vazio.linhas.join("\n"), /primeiro_acesso: codigo_errado/);

  const curto = envConta({ OWNER_SETUP_CODE: "curto-demais" });
  const c1 = await comLog(() => tentar(curto, "curto-demais", DONO_EMAIL));
  assert.match(c1.linhas.join("\n"), /^primeiro_acesso: segredo_ausente_ou_curto /);
  const semEmail = await comLog(() => tentar(envConta({ OWNER_EMAIL: "nao-e-email" }), SETUP, DONO_EMAIL));
  assert.match(semEmail.linhas.join("\n"), /primeiro_acesso: segredo_ausente_ou_curto/);
  const semCodigo = await comLog(() => tentar(envConta({ OWNER_SETUP_CODE: undefined }), SETUP, DONO_EMAIL));
  assert.match(semCodigo.linhas.join("\n"), /primeiro_acesso: segredo_ausente_ou_curto/);

  await dono(env); // agora existe dono: fechado
  const fechado = await comLog(() => tentar(env, SETUP, DONO_EMAIL));
  assert.equal(fechado.r.status, 403);
  assert.match(fechado.linhas.join("\n"), /^primeiro_acesso: fechado /);

  const tudo = [errCodigo, errEmail, vazio, c1, semEmail, semCodigo, fechado].flatMap((x) => x.linhas).join("\n");
  for (const proibido of [CANARIO_CODIGO, CANARIO_EMAIL, SETUP, DONO_EMAIL, "curto-demais", "nao-e-email", "Fulana"]) assert.ok(!tudo.includes(proibido), `o log não pode conter ${proibido}`);
});

test("o /auth/status não muda: não diz por que o 1º acesso está fechado", async () => {
  const s = (env: unknown) => call(env, "GET", "/auth/status", {});
  assert.equal((await s(envConta())).data.bootstrap, true);
  const curto = (await s(envConta({ OWNER_SETUP_CODE: "curto" }))).data;
  assert.equal(curto.bootstrap, false);
  assert.deepEqual(Object.keys(curto).sort(), Object.keys((await s(envConta())).data).sort());
  assert.ok(!JSON.stringify(curto).includes("curto"));
});

// ---------- segredos-gerar.mjs ----------
test("gerarValor: 32 bytes em base64url (KEK_V1: base64 padrão de 32 bytes, que o cofre lê) e 24 alfanuméricos para o código do 1º acesso", () => {
  assert.match(gerarValor("AUTH_PEPPER"), /^[A-Za-z0-9_-]{43}$/);
  const kek = gerarValor("KEK_V1");
  assert.equal(Buffer.from(kek, "base64").length, 32); assert.match(kek, /^[A-Za-z0-9+/]{43}=$/);
  for (let i = 0; i < 50; i++) assert.match(gerarValor("OWNER_SETUP_CODE"), /^[A-Za-z0-9]{24}$/);
  assert.equal(CODIGO_TAMANHO, 24);
  assert.notEqual(gerarValor("AUTH_PEPPER"), gerarValor("AUTH_PEPPER"));
});

test("lerArgs: --env obrigatório e válido; --so só aceita os nomes geráveis", () => {
  assert.ok(lerArgs([]).erro && lerArgs(["--env", "dev"]).erro && lerArgs(["--env"]).erro);
  assert.ok(lerArgs(["--env", "staging", "--so", "TURNSTILE_SECRET"]).erro);
  assert.ok(lerArgs(["--env", "staging", "--xyz"]).erro);
  assert.deepEqual(lerArgs(["--env", "production", "--so", "KEK_V1", "--substituir-kek"]), { env: "production", so: "KEK_V1", substituirKek: true });
});

type Chamada = { cmd: string; args: string[]; input: string | undefined };
function wranglerFalso(existentes: string[] | null = [], falha: string[] = []) {
  const chamadas: Chamada[] = [];
  const rodar = (cmd: string, args: string[], op: { input?: string } = {}) => {
    chamadas.push({ cmd, args, input: op.input });
    if (args.includes("list")) return existentes === null ? { status: 1, stdout: "", stderr: "" } : { status: 0, stdout: JSON.stringify(existentes.map((name) => ({ name }))), stderr: "" };
    const nome = args[args.indexOf("put") + 1];
    // um wrangler que "vaza" o valor no erro: o script precisa escondê-lo
    return falha.includes(nome) ? { status: 1, stdout: "", stderr: `Error: ${op.input?.trim()} rejeitado` } : { status: 0, stdout: `Success! ${nome}`, stderr: "" };
  };
  return { rodar, chamadas, puts: () => chamadas.filter((c) => c.args.includes("put")) };
}
const saida = () => { const out: string[] = [], err: string[] = []; return { out, err, io: { out: (m: string) => out.push(m), err: (m: string) => err.push(m) } }; };

test("segredos-gerar: sem --so gera só os que faltam, o valor vai SÓ pela entrada padrão (nem argumento, nem saída) e cada ambiente recebe o seu", () => {
  const todos: string[] = [];
  for (const env of ["staging", "production"]) {
    const w = wranglerFalso(["KEK_V1"]), s = saida();
    assert.equal(gerarSegredos(["--env", env], { rodar: w.rodar as never, ...s.io }), 0, s.err.join());
    const puts = w.puts();
    assert.deepEqual(puts.map((c) => c.args[c.args.indexOf("put") + 1]), ["AUTH_PEPPER"], "KEK_V1 já existe: não mexe");
    assert.equal(puts[0].args.includes("--env"), env === "staging", "staging usa --env staging; produção não");
    const valor = puts[0].input!.trim();
    assert.match(valor, /^[A-Za-z0-9_-]{43}$/);
    todos.push(valor);
    for (const c of w.chamadas) assert.ok(!c.args.join(" ").includes(valor), "o valor nunca é argumento");
    assert.ok(!s.out.join("\n").includes(valor) && !s.err.join("\n").includes(valor), "nem em stdout nem em stderr");
    assert.match(s.out.join("\n"), /AUTH_PEPPER definido em/);
  }
  assert.notEqual(todos[0], todos[1], "staging e produção nunca compartilham valor");
});

test("segredos-gerar --so OWNER_SETUP_CODE: 24 alfanuméricos pela entrada padrão; aparece no terminal uma vez, com o lembrete de apagar; nunca em argumento", () => {
  const w = wranglerFalso([]), s = saida();
  assert.equal(gerarSegredos(["--env", "staging", "--so", "OWNER_SETUP_CODE"], { rodar: w.rodar as never, ...s.io }), 0);
  const put = w.puts()[0], codigo = put.input!.trim();
  assert.match(codigo, /^[A-Za-z0-9]{24}$/);
  assert.deepEqual(put.args.slice(0, 3), ["wrangler", "secret", "put"]);
  for (const c of w.chamadas) assert.ok(!c.args.join(" ").includes(codigo));
  const texto = s.out.join("\n");
  assert.equal(texto.split(codigo).length - 1, 1, "mostrado uma única vez");
  assert.match(texto, /wrangler secret delete OWNER_SETUP_CODE .*--env staging/);
  assert.match(texto, /wrangler tail/);
  assert.ok(!s.err.join("\n").includes(codigo));
});

test("segredos-gerar: KEK_V1 existente (ou não conferível) só troca com --substituir-kek; falha do wrangler nunca mostra o valor", () => {
  const w = wranglerFalso(["KEK_V1"]), s = saida();
  assert.equal(gerarSegredos(["--env", "production", "--so", "KEK_V1"], { rodar: w.rodar as never, ...s.io }), 1);
  assert.equal(w.puts().length, 0); assert.match(s.err.join(), /ILEGÍVEIS/);
  const w2 = wranglerFalso(null), s2 = saida();
  assert.equal(gerarSegredos(["--env", "production", "--so", "KEK_V1"], { rodar: w2.rodar as never, ...s2.io }), 1);
  assert.equal(w2.puts().length, 0);
  const w3 = wranglerFalso(null), s3 = saida();
  assert.equal(gerarSegredos(["--env", "staging"], { rodar: w3.rodar as never, ...s3.io }), 1, "sem conseguir listar, sem --so, não adivinha");
  const w4 = wranglerFalso(["KEK_V1"], ["KEK_V1"]), s4 = saida();
  assert.equal(gerarSegredos(["--env", "staging", "--so", "KEK_V1", "--substituir-kek"], { rodar: w4.rodar as never, ...s4.io }), 1);
  const valor = w4.puts()[0].input!.trim();
  assert.ok(!s4.err.join("\n").includes(valor) && s4.err.join("\n").includes("***"), "o erro do wrangler sai com o valor escondido");
});

test("segredos-gerar (processo de verdade, npx falso no PATH): o valor só aparece na entrada padrão do wrangler; nada em argumento, stdout ou arquivo", () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-174-"));
  try {
    const bin = join(dir, "bin"); mkdirSync(bin);
    writeFileSync(join(bin, "npx"), `#!/bin/sh\necho "$@" >> "${dir}/args.log"\ncase "$*" in\n  *"secret list"*) echo '[]';;\n  *"secret put"*) cat >> "${dir}/stdin.log";;\nesac\n`);
    chmodSync(join(bin, "npx"), 0o755);
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
    const rodar = (...a: string[]) => spawnSync(process.execPath, ["scripts/segredos-gerar.mjs", ...a], { cwd: ROOT, encoding: "utf8", env });
    const r = rodar("--env", "staging");
    assert.equal(r.status, 0, r.stderr);
    const valores = readFileSync(join(dir, "stdin.log"), "utf8").trim().split("\n");
    assert.equal(valores.length, 2, "AUTH_PEPPER e KEK_V1");
    const args = readFileSync(join(dir, "args.log"), "utf8");
    for (const v of valores) { assert.ok(v.length >= 43); assert.ok(!args.includes(v) && !r.stdout.includes(v) && !r.stderr.includes(v)); }
    assert.match(args, /secret put AUTH_PEPPER --env staging/);
    const r2 = rodar("--env", "production", "--so", "OWNER_SETUP_CODE");
    assert.equal(r2.status, 0, r2.stderr);
    const cod = readFileSync(join(dir, "stdin.log"), "utf8").trim().split("\n").pop()!;
    assert.match(cod, /^[A-Za-z0-9]{24}$/);
    assert.ok(r2.stdout.includes(cod) && !readFileSync(join(dir, "args.log"), "utf8").includes(cod));
    // nenhum arquivo novo no repositório de trabalho além dos do próprio teste
    assert.deepEqual(readdirSync(dir).sort(), ["args.log", "bin", "stdin.log"]);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("KEK em vars do wrangler.jsonc (vai para o git) é erro e nunca conta como secret cumprido; Google secret também", () => {
  const cfg = readWrangler();
  for (const k of ["KEK_V1", "KEK_V9", "GOOGLE_CLIENT_SECRET", "ESPELHO_TOKEN"]) {
    assert.ok(staticProblems({ ...cfg, vars: { ...cfg.vars, [k]: "x" } }, []).some((x: string) => x.includes(`"${k}"`)), k);
    const st = { ...cfg, env: { ...cfg.env, staging: { ...cfg.env.staging, vars: { ...cfg.env.staging.vars, [k]: "x" } } } };
    assert.ok(stagingProblems(st).some((x: string) => x.includes(`"${k}"`)), `staging ${k}`);
  }
});
