// #31 Pronto para deploy: configuração de produção, CSP, migrations, falha fechada em TODAS as rotas e ferramentas
// (listas geradas do roteador e do schema, sem lista manual) e LGPD (export/apagar cobrem toda tabela com user_id).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { routeSignatures } from "../src/api.ts";
import { toolNames } from "../src/mcp.ts";
import { USER_TABLES } from "../src/db.ts";
import { CATALOGO } from "@ciclo/core/consentimento";
import { call, makeEnv, mcp } from "./fakes.ts";
// script JS (sem tipos): a mesma checagem roda no `npm run deploy`
import { LIMITES_BORDA, limitesBordaProblems, readMigrations, readWrangler, secretProblems, staticProblems, stagingProblems } from "../../../scripts/predeploy.mjs";

const PROD = "ciclo.exemplo.workers.dev";
const sample = (p: string) => p.replace(/:(\w+)/g, (_m, k) => (k === "date" ? "2026-11-05" : k === "setNo" ? "1" : "x1"));

test("config de produção: sem variável de dev, sem preview, bindings e migrations aceitas pelo D1 remoto", () => {
  assert.deepEqual(staticProblems(readWrangler(), readMigrations()), []);
  const ruim = staticProblems({ vars: { DEV_NO_AUTH: "1" }, preview_urls: true }, [{ name: "0011_x.sql", sql: "BEGIN TRANSACTION; CREATE TABLE a(x); COMMIT;" }, { name: "0011_y.sql", sql: "" }]);
  for (const s of ["DEV_NO_AUTH", "preview_urls", "workers_dev", "transação", "repetido", "MEDIA"]) assert.ok(ruim.some((p: string) => p.includes(s)), s);
  const gatilho = staticProblems(readWrangler(), [{ name: "0001_a.sql", sql: "CREATE TRIGGER t AFTER INSERT ON a BEGIN\n  INSERT INTO b VALUES (1);\nEND;" }]);
  assert.deepEqual(gatilho, [], "BEGIN de gatilho não é transação");
});

test("CSP do app: só 'self', o Turnstile (ADR-0012) e, só com o item em vigor, os tiles do OSM (ADR-0010, #625); sem inline/eval nem outros terceiros", () => {
  const h = readFileSync(new URL("../../web/public/_headers", import.meta.url), "utf8");
  const csp = /Content-Security-Policy: (.+)/.exec(h)![1];
  const dir = Object.fromEntries(csp.split(";").map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
  // #572 'wasm-unsafe-eval' só compila WebAssembly (o leitor de código de barras, ADR-0025); não libera eval de JS
  assert.deepEqual(dir["script-src"], ["'self'", "'wasm-unsafe-eval'", "https://challenges.cloudflare.com"]);
  assert.deepEqual(dir["frame-src"], ["https://challenges.cloudflare.com"]);
  assert.deepEqual(dir["connect-src"], ["'self'"]);
  assert.deepEqual(dir["frame-ancestors"], ["'none'"]);
  assert.deepEqual(dir["object-src"], ["'none'"]);
  const hosts = csp.match(/https?:\/\/[^\s;]+/g) ?? [];
  // #625 falha fechada também na CSP: quem puser transferencia_osm em vigor precisa devolver o host dos tiles ao img-src
  assert.deepEqual([...new Set(hosts)].sort(), ["https://challenges.cloudflare.com", ...(CATALOGO.transferencia_osm.vigente ? ["https://tile.openstreetmap.org"] : [])]);
  assert.ok(!/'unsafe-eval'|\*/.test(csp), "sem 'unsafe-eval' (só o 'wasm-unsafe-eval' do ADR-0025)");
  for (const [k, v] of Object.entries(dir)) if (k !== "script-src") assert.ok(!v.includes("'wasm-unsafe-eval'"), `'wasm-unsafe-eval' só em script-src (${k})`);
  assert.match(h, /Strict-Transport-Security/); assert.match(h, /Permissions-Policy/);
  const html = readFileSync(new URL("../../web/index.html", import.meta.url), "utf8");
  assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), "sem script inline");
  assert.match(html, /rel="manifest"[^>]*crossorigin="use-credentials"/, "manifest leva o cookie (senão o PWA não instala)");
});

test("produção sem sessão: TODA rota /api → 401 e TODA ferramenta MCP sem token válido → 401 (gerado do roteador)", async () => {
  const env = makeEnv({ DEV_NO_AUTH: undefined });
  const sigs = routeSignatures();
  assert.ok(sigs.length > 60);
  for (const sig of sigs) {
    const [m, p] = sig.split(" ");
    const r = await call(env, m, sample(p), { host: PROD, user: "ana", body: m === "GET" ? undefined : {}, headers: { Cookie: "ciclo_dev_user=ana" } });
    assert.equal(r.status, 401, `${sig}: ${r.status}`);
    assert.match(r.headers.get("Content-Security-Policy") ?? "", /default-src 'none'/, sig);
    assert.equal(r.headers.get("Cache-Control"), "no-store", sig);
  }
  assert.equal((await call(env, "GET", "/api/dev/user?u=ana", { host: PROD })).status, 404, "troca de usuário de dev não existe em produção");
  for (const name of toolNames) {
    for (const tok of ["", "b".repeat(64), `ciclo_${"0".repeat(16)}_${"1".repeat(64)}`]) {
      const r = tok ? await call(env, "POST", "/mcp", { host: PROD, bearer: tok, body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: {} } } })
        : await call(env, "POST", "/mcp", { host: PROD, body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: {} } } });
      assert.equal(r.status, 401, `${name} com token ${tok.slice(0, 6) || "vazio"}`);
    }
  }
  assert.equal((await call(env, "POST", "/mcp/media", { host: PROD, bearer: "b".repeat(64), raw: new Uint8Array([1]), ct: "image/png" })).status, 401);
  assert.equal((await call(env, "GET", "/api/health", { host: PROD })).status, 200, "health fica aberto");
});

test("LGPD: toda tabela com user_id (lida do schema) é apagada com a conta; export cobre todas, menos as técnicas", async () => {
  const env = makeEnv();
  const comUser = env.DB.raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND sql LIKE '%user_id%' AND name NOT LIKE 'busca_%'").all().map((r: any) => r.name)
    .filter((t: string) => t !== "pedido_titular") // #616 fica depois da conta, sem o vínculo (titular-616.test); entra no export na #622
    .sort();
  assert.deepEqual([...USER_TABLES].sort(), comUser, "deleteAccount (USER_TABLES) precisa cobrir toda tabela com user_id");
  // técnicas/derivadas: contador de limite, aparelho de push, descanso agendado e índice de busca (cópia de textos já exportados)
  const TECNICAS = ["auth_challenge", "busca", "conta_versao", "oauth_code", "oauth_code_usado", "push_subscription", "rate_limit", "rest_timer"]; // #54: desafio WebAuthn de 5 min · #66: código OAuth de 5 min · #226: hash do código consumido, 10 min
  const tok = (await call(env, "POST", "/api/account/tokens", { user: "z", body: { label: "t" } })).data.token;
  assert.equal((await mcp(env, tok, "ciclo_estado")).status, 200);
  const exp = (await call(env, "GET", "/api/account/export", { user: "z" })).data;
  const faltam = comUser.filter((t: string) => !TECNICAS.includes(t) && !(t in exp));
  assert.deepEqual(faltam, [], "export sem essas tabelas");
  assert.equal(exp.formato, "ciclo-export-1");
  assert.ok(!JSON.stringify(exp).includes(tok), "export nunca traz o token");
});

/** #133 INSERTs de uma migration que contam como seed. Só o padrão "refazer tabela" copia (não é seed):
 *  INSERT INTO X_<n> (…) SELECT … FROM X, sem VALUES, e no mesmo arquivo DROP TABLE X + ALTER TABLE X_<n> RENAME TO X. */
function insertsDeSeed(sql: string): string[] {
  const limpo = sql.replace(/--[^\n]*/g, "");
  const refazer = (i: string) => {
    const m = /^INSERT INTO\s+(\w+)_(\d+)\s*\([^)]*\)\s*SELECT\b[^;]*?\bFROM\s+(\w+)(?:\s+ORDER BY\s+[\w\s,]+)?\s*$/i.exec(i.trim()); // #375 ORDER BY só ordena a cópia (o id novo nasce na ordem do aceite)
    if (!m || m[1] !== m[3] || /\bVALUES\b/i.test(i)) return false;
    return new RegExp(`DROP TABLE\\s+${m[1]}\\s*;`, "i").test(limpo) && new RegExp(`ALTER TABLE\\s+${m[1]}_${m[2]}\\s+RENAME TO\\s+${m[1]}\\s*;`, "i").test(limpo);
  };
  return (limpo.match(/INSERT INTO\s+\w+[^;]*/gi) ?? []).filter((i) => !refazer(i));
}

test("#133 refazer tabela: só INSERT INTO X_n (…) SELECT … FROM X com DROP e RENAME no mesmo arquivo passa; o resto é seed", () => {
  const ok = "CREATE TABLE t_9 (a);\nINSERT INTO t_9 (a) SELECT a FROM t;\nDROP TABLE t;\nALTER TABLE t_9 RENAME TO t;";
  assert.deepEqual(insertsDeSeed(ok), []);
  assert.equal(insertsDeSeed("INSERT INTO t_9 (a) SELECT a FROM t;").length, 1, "sem DROP/RENAME");
  assert.deepEqual(insertsDeSeed(ok.replace("FROM t;", "FROM t ORDER BY b, rowid;")), [], "a cópia pode vir ordenada");
  assert.equal(insertsDeSeed("INSERT INTO user (id) SELECT 'x' FROM t;").length, 1, "destino não é cópia");
  assert.equal(insertsDeSeed(ok.replace("FROM t;", "FROM outra;")).length, 1, "copia de outra tabela");
  assert.equal(insertsDeSeed(ok.replace("RENAME TO t;", "RENAME TO u;")).length, 1, "renomeia para outro nome");
  assert.equal(insertsDeSeed("INSERT INTO t (a) VALUES ('x');").length, 1, "VALUES é seed");
  assert.deepEqual(insertsDeSeed(readMigrations().find((m) => m.name.startsWith("0024_133"))!.sql), []);
});

test("nada de dado real versionado: migrations não semeiam pessoas nem e-mails", () => {
  for (const { name, sql } of readMigrations()) {
    const ins = insertsDeSeed(sql);
    for (const i of ins) {
      // #197 migra quantidades existentes: a origem do usuário e da data precisa ser o checkout.
      if (name === "0197_197_alcool_por_dia.sql" && /^INSERT INTO food_log\b/i.test(i)) {
        assert.match(i, /SELECT c\.user_id, lower\(hex\(randomblob\(16\)\)\), c\.date,/i);
        assert.match(i, /FROM checkout c WHERE c\.alcohol_units > 0\s+AND NOT EXISTS/i);
        assert.doesNotMatch(i, /\b(?:VALUES|UNION)\b/i);
      } else if (name === "0251_199_fonte_unica_dia.sql" && /^INSERT INTO (attendance|cardio_log)\b/i.test(i)) {
        // #199 move a cópia do checkout para a tabela dona: conta e data vêm da própria linha do checkout
        assert.match(i, /\bSELECT user_id,/i);
        assert.match(i, /\bFROM checkout\b/i);
        assert.doesNotMatch(i, /\b(?:VALUES|UNION)\b/i);
      } else if (name === "0344_344_conta_menor_revisao.sql" && /^INSERT INTO admin_log\b/i.test(i)) {
        // #344 abre a revisão das contas de menor já no banco: os ids são os da administração e os das contas marcadas
        assert.match(i, /SELECT o\.id, 'revisao_aberta', m\.id,[\s\S]*FROM menor_344 m, user o WHERE o\.role = 'owner'/i);
        assert.doesNotMatch(i, /\b(?:VALUES|UNION)\b/i);
      } else if (name === "0782_646_categoria_corte.sql" && /^INSERT INTO categoria_corte\b/i.test(i)) {
        // #646 a hora do que já foi apagado: conta, categoria e dia vêm do próprio pedido
        assert.match(i, /SELECT p\.user_id, p\.categoria, MAX\(p\.executar_em\) FROM pedido_titular p\b/i);
        assert.doesNotMatch(i, /\b(?:VALUES|UNION)\b/i);
      } else {
        assert.match(i.slice(0, 40), /geocode_gate|busca|^INSERT INTO fase\b/i, `${name}: seed inesperado (${i.slice(0, 40)})`);
      }
    }
    assert.ok(!/@[a-z0-9-]+\.(com|br|net|org)/i.test(sql), `${name}: e-mail no SQL`);
  }
});

test("#56 predeploy: AUTH_PEPPER obrigatório, Turnstile com as duas chaves, secret do Turnstile fora de vars (#174: + KEK_V1; mais em segredos-174.test.ts)", () => {
  const T = ["TURNSTILE_SITE_KEY", "TURNSTILE_SECRET"];
  assert.deepEqual(secretProblems(["AUTH_PEPPER", "KEK_V1", ...T]), []);
  assert.match(secretProblems(["KEK_V1", ...T]).join(), /AUTH_PEPPER/);
  assert.match(secretProblems(["AUTH_PEPPER", "KEK_V1", "TURNSTILE_SECRET"]).join(), /Turnstile pela metade/);
  assert.match(secretProblems(["AUTH_PEPPER", "KEK_V1"], { TURNSTILE_SITE_KEY: "x" }).join(), /Turnstile pela metade/);
  const cfg = readWrangler();
  assert.ok(staticProblems({ ...cfg, vars: { ...cfg.vars, TURNSTILE_SECRET: "x" } }, []).some((x: string) => /TURNSTILE_SECRET/.test(x)));
});

test("#230 config: 4 bindings de limite na borda em produção e staging (120/20/300/600, 60 s, namespaces distintos), sem ENVIRONMENT de dev", () => {
  const cfg = readWrangler();
  assert.deepEqual(limitesBordaProblems(cfg, "p"), []);
  assert.deepEqual(limitesBordaProblems(cfg.env.staging, "s"), []);
  assert.deepEqual(Object.fromEntries(cfg.ratelimits.map((r: any) => [r.name, r.simple.limit])), LIMITES_BORDA);
  assert.deepEqual(Object.fromEntries(cfg.env.staging.ratelimits.map((r: any) => [r.name, r.simple.limit])), LIMITES_BORDA);
  const todos = [...cfg.ratelimits, ...cfg.env.staging.ratelimits].map((r: any) => r.namespace_id);
  assert.equal(new Set(todos).size, 8, "namespace_id distinto entre bindings e entre produção e staging");
  const m = (f: (c: any) => void) => { const c = structuredClone(cfg); f(c); return [...staticProblems(c, readMigrations()), ...stagingProblems(c)]; };
  const tem = (ps: string[], t: string) => ps.some((p) => p.includes(t));
  for (const nome of Object.keys(LIMITES_BORDA)) {
    assert.ok(tem(m((c) => { c.ratelimits = c.ratelimits.filter((r: any) => r.name !== nome); }), `${nome} ausente`), `prod sem ${nome}`);
    assert.ok(tem(m((c) => { c.env.staging.ratelimits = c.env.staging.ratelimits.filter((r: any) => r.name !== nome); }), `${nome} ausente`), `staging sem ${nome}`);
  }
  assert.ok(tem(m((c) => { delete c.env.staging.ratelimits; }), "RL_IP ausente"), "staging não herda");
  assert.ok(tem(m((c) => { c.ratelimits[0].simple.limit = 99999; }), "RL_IP precisa ser 120/60"));
  assert.ok(tem(m((c) => { c.env.staging.ratelimits[1].simple.period = 10; }), "RL_AUTH precisa ser 20/60"));
  assert.ok(tem(m((c) => { c.env.staging.ratelimits[0].namespace_id = c.ratelimits[0].namespace_id; }), "igual ao da produção"));
  assert.ok(tem(m((c) => { c.ratelimits[1].namespace_id = c.ratelimits[0].namespace_id; }), "repetido"));
  for (const amb of ["development", "local", "test"]) {
    assert.ok(tem(m((c) => { c.vars.ENVIRONMENT = amb; }), "desligaria o limite"), `prod ${amb}`);
    assert.ok(tem(m((c) => { c.env.staging.vars.ENVIRONMENT = amb; }), "desligaria o limite"), `staging ${amb}`);
  }
});
