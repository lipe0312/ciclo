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
  // #744 registro padronizado
  assert.match(log, /mcp ciclo_exame_pendente \/mcp Error amb=local ref=[A-Z2-9]{6}/); assert.ok(!log.includes(MARCADOR), log); assert.ok(!r.text.includes(MARCADOR));
  const env2 = makeEnv(), tok2 = await token(env2);
  quebrar(env2, /FROM profile/);
  log = await espiarConsole(async () => { r = await call(env2, "POST", "/mcp", { bearer: tok2, body: { jsonrpc: "2.0", id: 1, method: "resources/read", params: { uri: "ciclo://contexto" } } }); });
  assert.equal(r.data.error.code, -32603); assert.match(log, /mcp resources\/read \/mcp Error amb=local ref=[A-Z2-9]{6}/);
  assert.ok(!log.includes(MARCADOR), log); assert.ok(!r.text.includes(MARCADOR));
});

test("versao: falha ao subir a versão não loga a mensagem e não derruba a escrita", async () => {
  const env = makeEnv(); await call(env, "GET", "/api/state", { user: "ana" });
  quebrar(env, /INSERT INTO conta_versao/);
  let r: any; const log = await espiarConsole(async () => { r = await call(env, "POST", "/api/inbox", { user: "ana", body: { text: "troca o supino", date: "2026-11-10" } }); });
  assert.ok(r.status < 400, r.text);
  assert.match(log, /versao Error/); assert.ok(!log.includes(MARCADOR), log);
});

/** #242: apaga o texto de strings, templates (mantém o que está dentro de `${…}`) e comentários, com o mesmo tamanho; assim
 *  parênteses e nomes dentro de texto não enganam a busca. */
function mascarar(src: string): string {
  let out = "", i = 0; const pilha: number[] = []; // pilha de chaves abertas por `${`
  const lit = (q: string) => { out += q; i++; while (i < src.length && src[i] !== q) { if (src[i] === "\\") { out += " "; i++; } out += src[i] === "\n" ? "\n" : " "; i++; } out += q; i++; };
  const tpl = () => { // dentro do texto de um template, até o fim ou até `${`
    out += "`"; i++;
    while (i < src.length && src[i] !== "`") {
      if (src[i] === "\\") { out += "  "; i += 2; continue; }
      if (src[i] === "$" && src[i + 1] === "{") { out += "${"; i += 2; pilha.push(1); return; }
      out += src[i] === "\n" ? "\n" : " "; i++;
    }
    out += "`"; i++;
  };
  while (i < src.length) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") { while (i < src.length && src[i] !== "\n") { out += " "; i++; } }
    else if (c === "/" && src[i + 1] === "*") { while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) { out += src[i] === "\n" ? "\n" : " "; i++; } out += "  "; i += 2; }
    else if (c === '"' || c === "'") lit(c);
    else if (c === "`") tpl();
    else if (c === "{" && pilha.length) { pilha[pilha.length - 1]++; out += c; i++; }
    else if (c === "}" && pilha.length) { out += c; i++; if (--pilha[pilha.length - 1] === 0) { pilha.pop(); out += "";  tplResto(); } }
    else { out += c; i++; }
  }
  return out;
  function tplResto() { // voltou ao texto do template depois de `}`
    while (i < src.length && src[i] !== "`") {
      if (src[i] === "\\") { out += "  "; i += 2; continue; }
      if (src[i] === "$" && src[i + 1] === "{") { out += "${"; i += 2; pilha.push(1); return; }
      out += src[i] === "\n" ? "\n" : " "; i++;
    }
    out += "`"; i++;
  }
}

/** Nomes ligados por `catch (x)`, `catch {…}` não tem, `.catch((x) =>` e `.catch(x =>`. */
function nomesDeExcecao(code: string): Set<string> {
  const n = new Set<string>();
  for (const m of code.matchAll(/\bcatch\s*\(\s*([A-Za-z_$][\w$]*)/g)) n.add(m[1]);
  for (const m of code.matchAll(/\.catch\(\s*(?:async\s*)?\(?\s*([A-Za-z_$][\w$]*)\s*\)?\s*=>/g)) n.add(m[1]);
  return n;
}

/** Acha console.* (inclusive em várias linhas) em que a exceção aparece solta: só `x.name` e `x instanceof …` são aceitos. */
function logsRuins(src: string): string[] {
  const code = mascarar(src), nomes = nomesDeExcecao(code), ruins: string[] = [], re = /console\s*\.\s*\w+\s*\(/g;
  for (let m = re.exec(code); m; m = re.exec(code)) {
    let i = m.index + m[0].length, d = 1;
    for (; i < code.length && d > 0; i++) { if (code[i] === "(") d++; else if (code[i] === ")") d--; }
    const args = code.slice(m.index + m[0].length, i - 1), linha = code.slice(0, m.index).split("\n").length;
    const quente = /\.(message|stack|cause)\b/.test(args) && [...nomes].some((x) => new RegExp(`\\b${x}\\s*\\.\\s*(message|stack|cause)\\b`).test(args));
    const solto = [...nomes].some((x) => {
      for (const u of args.matchAll(new RegExp(`(?<![\\w$.])${x.replace(/\$/g, "\\$")}(?![\\w$])`, "g"))) {
        const resto = args.slice(u.index! + x.length);
        if (/^\s*\.\s*name\b/.test(resto) || /^\s+instanceof\b/.test(resto)) continue;
        return true;
      }
      return false;
    });
    if (quente || solto || /\.(message|stack)\b|String\(\s*\w+\s*\)/.test(args)) ruins.push(`${linha}: ${args.replace(/\s+/g, " ").slice(0, 60)}`);
  }
  return ruins;
}
function arquivosTs(dir: URL): URL[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => d.isDirectory() ? arquivosTs(new URL(`${d.name}/`, dir)) : d.name.endsWith(".ts") ? [new URL(d.name, dir)] : []);
}

test("guarda: nenhum console.* em apps/worker/src (subpastas incluídas) vaza a exceção", () => {
  const ruins: string[] = [];
  for (const f of arquivosTs(new URL("../src/", import.meta.url))) for (const r of logsRuins(readFileSync(f, "utf8"))) ruins.push(`${f.pathname.split("/src/")[1]}:${r}`);
  assert.deepEqual(ruins, []);
});

test("guarda: o detector pega cada jeito de vazar e deixa passar e.name", () => {
  const ruim = (t: string) => assert.equal(logsRuins(t).length, 1, t);
  const bom = (t: string) => assert.deepEqual(logsRuins(t), [], t);
  ruim('try {} catch (e) { console.error(\n  "x",\n  e.message,\n); }');
  ruim('try {} catch (e) { console.error("x", e); }');
  ruim("try {} catch (e) { console.warn(`falhou ${e}`); }");
  ruim('try {} catch (erro) { console.error("x" + erro); }');
  ruim('try {} catch (falha) { console.error({ falha }); }');
  ruim('try {} catch (e) { console.error(JSON.stringify(e)); }');
  ruim('try {} catch (e) { console.error(e.toString()); }');
  ruim('try {} catch (e) { console.error("x", e.cause); }');
  ruim('try {} catch (e) { console.error("x", e.stack); }');
  ruim('try {} catch (e) { console.error("x", e.code); }'); // #328 decisão: só `.name` passa; `code` de erro de biblioteca não é controlado por nós
  ruim('try {} catch (e) { console.error("x", (e as { code?: string }).code); }');
  ruim('p.catch((x) => console.error("x", x));');
  ruim('p.catch(x => console.error(x));');
  ruim('try {} catch (e) { console.error("a)", e); }'); // ")" dentro de string não fecha a chamada
  bom('try {} catch (e) { console.error("auth", path, e instanceof Error ? e.name : "erro"); }');
  bom("try {} catch (e) { console.error(`falhou ${e instanceof Error ? e.name : 'erro'} (e)`); }");
  bom('try {} catch (e) { console.error("x", e.name); }');
  bom('try {} catch (e) { console.error("a)"); } // console.error(e)');
});

test("passkey: attestationObject malformado responde texto fixo, sem a mensagem da biblioteca (#242)", async () => {
  const env = envConta(), opt = await call(env, "POST", "/auth/register/options", { body: { setup: SETUP, email: DONO_EMAIL, nome: "Dona Fictícia", ...CAD }, headers: ip() });
  assert.equal(opt.status, 200, opt.text);
  const cred: any = await criar(await novoAutenticador(), { ...ORIGEM, challenge: opt.data.options.challenge });
  cred.response.attestationObject = "_w"; // 0xff: CBOR inválido
  const r = await call(env, "POST", "/auth/register", { body: { challengeId: opt.data.challengeId, credential: cred }, headers: ip() });
  assert.equal(r.status, 400); assert.equal(r.data.error, "passkey recusada (formato)");
});

test("oauth: erro que não é HttpError responde corpo genérico, sem a mensagem nem String(e) (#242)", () => {
  const src = readFileSync(new URL("../src/oauth.ts", import.meta.url), "utf8"), i = src.indexOf("} catch (e) {\n    if (e instanceof HttpError)");
  assert.ok(i > 0, "catch final do roteador OAuth");
  const bloco = src.slice(i, src.indexOf("\n  }\n", i));
  // #744 o corpo ganhou só o código de correlação, gerado aqui (nada da exceção)
  assert.match(bloco, /const ref = logarErro\("oauth", /);
  assert.match(bloco, /const r = json\(\{ error: "server_error", error_description: `erro interno \(código \$\{ref\}\)`, ref \}, 500\);\n    return publico \? cors\(r\) : r;/);
  assert.ok(!/String\(\s*e\s*\)|\.message/.test(bloco.replace(/oErro\([^\n]*\n/, "")), "fora do ramo HttpError, nada da exceção");
  assert.ok(!/new Error\(/.test(src), "oauth.ts não lança Error cru");
});

test("passkey: chave que a WebCrypto recusa dá 400 de texto fixo e conta como falha de tentativa (#242)", async () => {
  const env = envConta(), opt = await call(env, "POST", "/auth/register/options", { body: { setup: SETUP, email: DONO_EMAIL, nome: "Dona Fictícia", ...CAD }, headers: ip() });
  const cred = await criar(await novoAutenticador(), { ...ORIGEM, challenge: opt.data.options.challenge });
  const orig = crypto.subtle.importKey;
  (crypto.subtle as any).importKey = async (...a: unknown[]) => { if (a[0] !== "jwk") return (orig as any).apply(crypto.subtle, a); throw new Error(`MARCADOR-CRYPTO ${MARCADOR}`); };
  let r: any, antes = 0, depois = 0;
  const conta = () => (env.DB.raw.prepare("SELECT COUNT(*) AS n FROM auth_falhas").get() as any).n as number;
  try { antes = conta(); r = await call(env, "POST", "/auth/register", { body: { challengeId: opt.data.challengeId, credential: cred }, headers: ip() }); depois = conta(); } finally { (crypto.subtle as any).importKey = orig; }
  assert.equal(r.status, 400); assert.equal(r.data.error, "passkey recusada (chave)"); assert.ok(!r.text.includes("MARCADOR"));
  assert.ok(depois > antes, "a falha entrou na contagem de tentativas");
});
