// #227 S-10c Log do Worker sem a mensagem livre da exceção: erro de D1/validação pode citar texto da pessoa, então os
// 5 caminhos de erro gravam só categoria fixa + e.name. O teste faz o D1 falso lançar um erro com um marcador fictício na
// mensagem e confere que o marcador não chega a console.* (e que a resposta HTTP continua a mesma). Mais uma guarda
// estática: nenhum console.* em apps/worker/src usa .message nem String(e).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { call, makeEnv, mcp } from "./fakes.ts";
import { CLEAR_SESSION } from "../src/auth-conta.ts";
import { criar, novoAutenticador } from "../../../packages/core/test/fake-autenticador.ts";
import { CAD, DONO_EMAIL, ORIGEM, SETUP, envConta, ip } from "./conta-helpers.ts";

const MARCADOR = "MARCADOR-FICTICIO-Fulano-de-Tal-99999";

async function espiarConsole(f: () => Promise<void>): Promise<string> {
  const c = console as unknown as Record<string, (...a: unknown[]) => void>, nomes = ["log", "info", "warn", "error", "debug"], orig = nomes.map((k) => c[k]);
  const saida: string[] = [];
  nomes.forEach((k) => { c[k] = (...a: unknown[]) => { saida.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")); }; });
  try { await f(); } finally { nomes.forEach((k, i) => { c[k] = orig[i]; }); }
  return saida.join("\n");
}
/** Faz o D1 lançar um erro com o marcador na mensagem quando o SQL casa com `re`. */
function quebrar(env: any, re: RegExp) {
  const prep = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql: string) => { if (re.test(sql)) throw new Error(`D1_ERROR: ${MARCADOR} ${sql.slice(0, 20)}`); return prep(sql); };
}
async function token(env: any) {
  const r = await call(env, "POST", "/api/account/tokens", { user: "ana", body: { label: "t" } });
  assert.equal(r.status, 201, r.text); return r.data.token as string;
}

test("api: erro inesperado em rota não loga a mensagem, responde 500 igual", async () => {
  const env = makeEnv(); await call(env, "GET", "/api/state", { user: "ana" });
  quebrar(env, /INSERT INTO health_exam/);
  let r: any; const log = await espiarConsole(async () => { r = await call(env, "POST", "/api/exames", { user: "ana", body: { label: "Sangue", text: "Hemoglobina 13,5 g/dL 13,5 a 17,5" } }); });
  assert.equal(r.status, 500); assert.equal(r.data.error, "erro interno");
  assert.match(log, /api .*Error/); assert.ok(!log.includes(MARCADOR), log);
});

test("auth: erro inesperado não loga a mensagem, responde 500 igual", async () => {
  const env = makeEnv(); quebrar(env, /./);
  let r: any; const log = await espiarConsole(async () => { r = await call(env, "POST", "/auth/logout", { user: `__Host-ciclo=${"a".repeat(64)}`, body: {} }); }); // #228: logout só toca o banco com cookie de formato válido
  assert.equal(r.status, 500); assert.equal(r.data.error, "erro interno");
  assert.equal(r.headers.get("set-cookie"), CLEAR_SESSION, "#228: mesmo com o banco fora, o cookie sai do navegador");
  assert.match(log, /auth .*Error/); assert.ok(!log.includes(MARCADOR), log);
});

test("mcp: erro de ferramenta e de resources/read não logam a mensagem", async () => {
  const env = makeEnv(), tok = await token(env);
  quebrar(env, /health_exam/);
  let r: any; let log = await espiarConsole(async () => { r = await mcp(env, tok, "ciclo_exame_pendente"); });
  assert.equal(r.status, 200); assert.equal(r.data.result.isError, true);
  assert.match(log, /mcp ciclo_exame_pendente Error/); assert.ok(!log.includes(MARCADOR), log); assert.ok(!r.text.includes(MARCADOR));
  const env2 = makeEnv(), tok2 = await token(env2);
  quebrar(env2, /FROM profile/);
  log = await espiarConsole(async () => { r = await call(env2, "POST", "/mcp", { bearer: tok2, body: { jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri: "ciclo://contexto" } } }); });
  assert.equal(r.data.error.code, -32603); assert.match(log, /mcp resources\/read Error/);
  assert.ok(!log.includes(MARCADOR), log); assert.ok(!r.text.includes(MARCADOR));
});

test("versao: falha ao subir a versão não loga a mensagem e não derruba a escrita", async () => {
  const env = makeEnv(); await call(env, "GET", "/api/state", { user: "ana" });
  quebrar(env, /INSERT INTO conta_versao/);
  let r: any; const log = await espiarConsole(async () => { r = await call(env, "POST", "/api/inbox", { user: "ana", body: { text: "troca o supino", date: "2026-11-10" } }); });
  assert.ok(r.status < 400, r.text);
  assert.match(log, /versao Error/); assert.ok(!log.includes(MARCADOR), log);
});

/** #242: acha as chamadas console.* inclusive em várias linhas (casa os parênteses) e devolve as que vazam a exceção:
 *  `.message`, `.stack`, `String(e)`, template `${e}` ou o objeto inteiro (`console.error("x", e)`). */
function logsRuins(src: string): string[] {
  const ruins: string[] = [], re = /console\.\w+\(/g;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    let i = m.index + m[0].length, d = 1;
    for (; i < src.length && d > 0; i++) { if (src[i] === "(") d++; else if (src[i] === ")") d--; }
    const args = src.slice(m.index + m[0].length, i - 1), linha = src.slice(0, m.index).split("\n").length;
    const solto = args.split(",").some((a) => /^\s*(e|err|erro|error|ex)\s*$/.test(a));
    if (/\.(message|stack)\b|String\(\s*(e|err|erro|error|ex)\s*\)|\$\{\s*(e|err|erro|error|ex)\b/.test(args) || solto) ruins.push(`${linha}: ${args.replace(/\s+/g, " ").slice(0, 60)}`);
  }
  return ruins;
}

test("guarda: nenhum console.* em apps/worker/src usa .message, String(e), ${e} nem o objeto da exceção (várias linhas incluídas)", () => {
  const dir = new URL("../src/", import.meta.url), ruins: string[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".ts"))) for (const r of logsRuins(readFileSync(new URL(f, dir), "utf8"))) ruins.push(`${f}:${r}`);
  assert.deepEqual(ruins, []);
});

test("guarda: o detector pega os jeitos que a versão por linha deixava passar", () => {
  assert.equal(logsRuins('console.error(\n  "x",\n  e.message,\n);').length, 1);
  assert.equal(logsRuins('console.error("x", e);').length, 1);
  assert.equal(logsRuins("console.warn(`falhou ${e}`);").length, 1);
  assert.equal(logsRuins('console.error("x", err.stack)').length, 1);
  assert.equal(logsRuins('console.error("auth", path, e instanceof Error ? e.name : "erro");').length, 0);
});

test("passkey: attestationObject malformado responde texto fixo, sem a mensagem da biblioteca (#242)", async () => {
  const env = envConta(), opt = await call(env, "POST", "/auth/register/options", { body: { setup: SETUP, email: DONO_EMAIL, nome: "Dona Fictícia", ...CAD }, headers: ip() });
  assert.equal(opt.status, 200, opt.text);
  const cred: any = await criar(await novoAutenticador(), { ...ORIGEM, challenge: opt.data.options.challenge });
  cred.response.attestationObject = "_w"; // 0xff: CBOR inválido
  const r = await call(env, "POST", "/auth/register", { body: { challengeId: opt.data.challengeId, credential: cred }, headers: ip() });
  assert.equal(r.status, 400); assert.equal(r.data.error, "passkey recusada (formato)");
});

test("oauth: a mensagem devolvida ao cliente vem só de HttpError com texto fixo do código (#242)", () => {
  const src = readFileSync(new URL("../src/oauth.ts", import.meta.url), "utf8");
  assert.ok(!/new Error\(/.test(src), "oauth.ts não lança Error cru; só HttpError controlado");
  assert.ok(!/HttpError\([^)]*\$\{\s*(e|err)\b/.test(src));
});
