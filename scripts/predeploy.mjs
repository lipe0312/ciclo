// Confere, sem rede, o que costuma quebrar o 1º deploy: database_id ainda de exemplo, variável de dev indo para produção,
// URLs de preview abertas, migration com transação (o D1 remoto recusa) e o build do front ausente.
// `npm run deploy` roda isto antes de tudo; `node scripts/predeploy.mjs` também funciona sozinho.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { CATALOGO, TEXTOS_LEGAIS, pendenciasDePublicacao } from "../packages/core/src/consentimento.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const stripJsonc = (s) => s.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, str) => str ?? "").replace(/,(\s*[}\]])/g, "$1");
export const WRANGLER_PADRAO = `${ROOT}apps/worker/wrangler.jsonc`;
/** #164 Cópia que o CI grava com o database_id real (secret D1_DATABASE_ID do environment). Fica ao lado do wrangler.jsonc para os
 *  caminhos relativos (main, assets, migrations) continuarem valendo; só existe no runner (o comando recusa fora do CI) e nunca vai para o git. */
export const WRANGLER_DEPLOY = `${ROOT}apps/worker/wrangler.deploy.jsonc`;
export const readWrangler = (text = readFileSync(WRANGLER_PADRAO, "utf8")) => JSON.parse(stripJsonc(text));
const MIG_RE = /^(\d{4})_[a-z0-9_]+\.sql$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PLACEHOLDER_RE = /^0{8}-/;
/** #174 KEK_V1..KEK_V9 são secret: em `vars` (git) nunca contam como cumpridas. */
const KEKS = Array.from({ length: 9 }, (_, i) => `KEK_V${i + 1}`);

/** #230 (ADR-0018): os 4 bindings de limite na borda, com os valores finais, period 60 e namespace_id próprio; ENVIRONMENT local/dev/test recusado. */
export const LIMITES_BORDA = { RL_IP: 120, RL_AUTH: 20, RL_CONTA: 300, RL_SRV: 600 };
export function limitesBordaProblems(c, rotulo) {
  const p = [];
  for (const [name, limit] of Object.entries(LIMITES_BORDA)) {
    const b = (c.ratelimits ?? []).find((r) => r.name === name);
    if (!b) { p.push(`${rotulo}: binding de limite ${name} ausente (ratelimits não é herdado; ADR-0018)`); continue; }
    if (b.simple?.limit !== limit || b.simple?.period !== 60) p.push(`${rotulo}: ${name} precisa ser ${limit}/60 s`);
    if (!/^\d+$/.test(String(b.namespace_id ?? ""))) p.push(`${rotulo}: ${name} sem namespace_id numérico`);
  }
  const ids = (c.ratelimits ?? []).map((r) => r.namespace_id);
  if (new Set(ids).size !== ids.length) p.push(`${rotulo}: namespace_id de limite repetido`);
  if (["development", "local", "test"].includes(c.vars?.ENVIRONMENT)) p.push(`${rotulo}: vars.ENVIRONMENT "${c.vars.ENVIRONMENT}" desligaria o limite na borda`);
  return p;
}

/** #780 Os nomes que a produção pode ter: o par de sempre ou o par datado de uma restauração (`ciclo-db-r20270105` com `ciclo-media-r20270105`).
 *  Os dois andam juntos: banco de um lado e arquivos do outro misturaria dois momentos. Staging e nome solto não passam. */
export const parDeProducao = (banco, bucket) => /^ciclo-db(-r\d{8})?$/.test(banco ?? "") && bucket === banco.replace("ciclo-db", "ciclo-media");

/** #780 O nome do banco no git e o id no secret mudam em lugares diferentes: esquecer o secret publicaria no banco antigo. Por isso o git guarda
 *  a impressão (SHA-256) do id junto do nome, e o deploy compara com o id que recebeu. O id é um UUID sorteado: da impressão não se volta a ele. */
export const BANCO_PRODUCAO = `${ROOT}scripts/banco-producao.json`;
const lerBancoProducao = () => JSON.parse(readFileSync(BANCO_PRODUCAO, "utf8"));
const impressaoDoId = (id) => createHash("sha256").update(String(id).trim().toLowerCase()).digest("hex");
const dbDe = (cfg) => (cfg.d1_databases ?? []).find((d) => d.binding === "DB");
/** Da saída de `wrangler d1 info <nome> --json`: nome e id vêm juntos da Cloudflare, e o nome tem de ser o do wrangler.jsonc. */
export function fixarBanco(texto, cfg) {
  let d;
  try { d = JSON.parse(texto.slice(texto.indexOf("{"))); } catch { /* a mensagem abaixo */ }
  if (!d?.name || !UUID_RE.test(d.uuid ?? "")) throw new Error("não recebi a saída de `npx wrangler d1 info <banco> --json` (fez o wrangler login?)");
  const nome = dbDe(cfg)?.database_name;
  if (d.name !== nome) throw new Error(`o banco informado é ${d.name}, e o do wrangler.jsonc é ${nome}: troque os nomes antes ou informe o banco certo`);
  return { nome, impressao: impressaoDoId(d.uuid) };
}
/** Banco restaurado (nome datado) só passa com a impressão dele. No PR não há id; no deploy, o id recebido tem de bater. */
function bancoProblems(cfg, banco) {
  const { database_name: nome, database_id: id } = dbDe(cfg) ?? {};
  if (!nome || (nome === "ciclo-db" && !banco.impressao)) return [];
  if (banco.nome !== nome || !banco.impressao) return [`scripts/banco-producao.json não é do banco ${nome}: rode \`npx wrangler d1 info ${nome} --json | node scripts/predeploy.mjs --fixar-banco\``];
  if (id && !PLACEHOLDER_RE.test(id) && impressaoDoId(id) !== banco.impressao) return [`o database_id deste deploy não é o do banco ${nome}: o secret D1_DATABASE_ID do environment production ainda aponta para outro banco`];
  return [];
}

/** Problemas que valem para qualquer checkout (testados no `npm test`). */
export function staticProblems(cfg, migrations, banco = lerBancoProducao()) {
  const p = bancoProblems(cfg, banco);
  const vars = cfg.vars ?? {};
  for (const k of ["DEV_NO_AUTH", "CENARIO_NOME", "CENARIO_CTRL", "MCP_TOKEN", "ESPELHO_TOKEN", "VAPID_PRIVATE_KEY", "OWNER_EMAIL", "OWNER_SETUP_CODE", "AUTH_PEPPER", "ANALYTICS_SALT", "DEV_TUNNEL", "TURNSTILE_SECRET", "GOOGLE_CLIENT_SECRET", ...KEKS]) if (k in vars) p.push(`wrangler.jsonc: "${k}" não pode estar em vars (dev ou segredo; use wrangler secret put)`);
  try { const o = new URL(vars.PUBLIC_ORIGIN ?? ""); if (o.protocol !== "https:" || o.pathname !== "/" || o.hostname === "localhost") throw 0; } catch { p.push('wrangler.jsonc: vars.PUBLIC_ORIGIN precisa ser a origem https de produção (ex.: "https://ciclo.<conta>.workers.dev"); é a origem do passkey'); }
  if (cfg.workers_dev !== true) p.push("wrangler.jsonc: workers_dev precisa ser true (o app mora em *.workers.dev)");
  if (cfg.preview_urls !== false) p.push("wrangler.jsonc: preview_urls precisa ser false (URL de preview ficaria fora da origem do passkey)");
  const first = cfg.assets?.run_worker_first ?? [];
  for (const r of ["/api/*", "/auth/*", "/mcp", "/mcp/*", "/oauth/*", "/.well-known/*"]) if (!first.includes(r)) p.push(`wrangler.jsonc: assets.run_worker_first sem "${r}"`);
  p.push(...limitesBordaProblems(cfg, "wrangler.jsonc"));
  const db = (cfg.d1_databases ?? []).find((d) => d.binding === "DB");
  const r2 = (cfg.r2_buckets ?? []).find((b) => b.binding === "MEDIA");
  if (!db || db.migrations_dir !== "migrations") p.push("wrangler.jsonc: binding DB (ciclo-db, migrations) ausente");
  if (!r2) p.push("wrangler.jsonc: binding MEDIA (R2) ausente");
  if (db && r2 && !parDeProducao(db.database_name, r2.bucket_name)) p.push("wrangler.jsonc: DB e MEDIA precisam ser ciclo-db e ciclo-media, ou o par restaurado com a mesma data (ciclo-db-rAAAAMMDD e ciclo-media-rAAAAMMDD)");
  const seen = new Set();
  for (const { name, sql } of migrations) {
    const m = MIG_RE.exec(name);
    if (!m) { p.push(`migration ${name}: nome fora do padrão NNNN_slug.sql`); continue; }
    if (seen.has(m[1])) p.push(`migration ${name}: número ${m[1]} repetido`);
    seen.add(m[1]);
    const code = sql.replace(/--[^\n]*/g, "");
    if (/\b(BEGIN\s+(TRANSACTION|IMMEDIATE|EXCLUSIVE|DEFERRED)|BEGIN\s*;|COMMIT|ROLLBACK|SAVEPOINT)\b/i.test(code)) p.push(`migration ${name}: transação explícita (o D1 remoto recusa; ele já aplica cada arquivo numa transação)`);
  }
  return p;
}

/** #58: o env.staging nunca pode tocar a produção (Worker, D1, R2) nem levar variável de dev/segredo. `cfg` = wrangler.jsonc inteiro. */
export function stagingProblems(cfg, banco = lerBancoProducao()) {
  const p = [];
  const st = cfg.env?.staging;
  if (!st) return ["wrangler.jsonc: env.staging ausente"];
  const dbOf = (c) => (c.d1_databases ?? []).find((d) => d.binding === "DB");
  const r2Of = (c) => (c.r2_buckets ?? []).find((b) => b.binding === "MEDIA");
  const prod = { db: dbOf(cfg), r2: r2Of(cfg) }, sdb = dbOf(st), sr2 = r2Of(st);
  if (!st.name || st.name === cfg.name) p.push("env.staging: name igual ao da produção");
  if (!sdb) p.push("env.staging: binding DB ausente (bindings não são herdados)");
  else {
    if (!/-staging$/.test(sdb.database_name ?? "") || sdb.database_name === prod.db?.database_name) p.push("env.staging: D1 precisa ser próprio (*-staging), nunca o da produção");
    if (sdb.database_id === prod.db?.database_id && !/^0{8}-/.test(sdb.database_id ?? "")) p.push("env.staging: database_id igual ao da produção");
    // #780 no CI o id da produção não está na config do staging: compara com a impressão dele, quando já foi gravada
    if (banco.impressao && !PLACEHOLDER_RE.test(sdb.database_id ?? "0") && impressaoDoId(sdb.database_id) === banco.impressao) p.push("env.staging: o database_id é o do banco de produção (confira o secret D1_DATABASE_ID do environment staging)");
    if (sdb.migrations_dir !== "migrations") p.push("env.staging: migrations_dir precisa ser migrations");
  }
  if (!sr2) p.push("env.staging: binding MEDIA ausente (bindings não são herdados)");
  else if (!/-staging$/.test(sr2.bucket_name ?? "") || sr2.bucket_name === prod.r2?.bucket_name) p.push("env.staging: R2 precisa ser próprio (*-staging), nunca o da produção");
  if (st.vars?.ENVIRONMENT !== "staging") p.push('env.staging: vars.ENVIRONMENT precisa ser "staging" (faixa AMBIENTE DE TESTES)');
  for (const k of ["DEV_NO_AUTH", "DEV_TUNNEL", "MCP_TOKEN", "ESPELHO_TOKEN", "VAPID_PRIVATE_KEY", "OWNER_EMAIL", "OWNER_SETUP_CODE", "AUTH_PEPPER", "ANALYTICS_SALT", "TURNSTILE_SECRET", "GOOGLE_CLIENT_SECRET", ...KEKS, "PUBLIC_ORIGIN"]) if (k in (st.vars ?? {})) p.push(`env.staging: "${k}" não pode estar em vars`);
  // #164: staging e produção dividem a cota grátis; no staging, no máximo 1 disparo por hora (minuto fixo, ex.: "0 * * * *")
  for (const c of st.triggers?.crons ?? []) if (!/^\d{1,2}$/.test(String(c).trim().split(/\s+/)[0] ?? "")) p.push(`env.staging: cron "${c}" dispara mais de 1 vez por hora (use "0 * * * *" ou desligue)`);
  if (st.preview_urls !== false) p.push("env.staging: preview_urls precisa ser false");
  p.push(...limitesBordaProblems(st, "env.staging"));
  const idsProd = new Set((cfg.ratelimits ?? []).map((r) => r.namespace_id));
  if ((st.ratelimits ?? []).some((r) => idsProd.has(r.namespace_id))) p.push("env.staging: namespace_id de limite igual ao da produção (os contadores se dividiriam)");
  return p;
}

/** #56 + #174: secrets do ambiente (nomes de `wrangler secret list` [--env staging] + vars). `ambiente`: "production" (padrão) ou "staging".
 *  Erros (travam o deploy): AUTH_PEPPER e KEK_V1 ausentes; Google com um dos dois só; produção sem as DUAS chaves do Turnstile (obrigatório
 *  em produção, plano 5.2) ou com uma só. No staging o Turnstile vira só aviso (ver `secretAvisos`). O wrangler não lê o VALOR de um secret:
 *  tamanho e valor de dev são conferidos pelo Worker ao subir (503 `config`) e a unicidade por ambiente vem de `scripts/segredos-gerar.mjs`. */
export function secretProblems(names, vars = {}, { ambiente = "production" } = {}) {
  const tem = (k) => names.includes(k) || k in vars;
  const st = ambiente === "staging", flag = st ? " --env staging" : "";
  const put = (k) => `\`node scripts/segredos-gerar.mjs --env ${st ? "staging" : "production"} --so ${k}\``;
  const p = [];
  if (!tem("AUTH_PEPPER")) p.push(`secret AUTH_PEPPER ausente: sem ele o login falha fechado (${put("AUTH_PEPPER")})`);
  if (!tem("KEK_V1")) p.push(`secret KEK_V1 ausente: sem ela o cofre de chaves de API fica desligado (${put("KEK_V1")})`);
  if (tem("GOOGLE_CLIENT_ID") !== tem("GOOGLE_CLIENT_SECRET")) p.push(`Google pela metade: defina GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET, ou nenhum dos dois (\`npx wrangler secret put <NOME> --cwd apps/worker${flag}\`)`);
  if (!st) {
    if (!tem("TURNSTILE_SITE_KEY") && !tem("TURNSTILE_SECRET")) p.push("Turnstile ausente: em produção as duas chaves são obrigatórias (TURNSTILE_SITE_KEY e TURNSTILE_SECRET; painel da Cloudflare → Turnstile)");
    else if (tem("TURNSTILE_SITE_KEY") !== tem("TURNSTILE_SECRET")) p.push("Turnstile pela metade: defina TURNSTILE_SITE_KEY e TURNSTILE_SECRET");
  }
  return p;
}

/** #174 Avisos (não travam): Turnstile faltando ou pela metade no staging; OWNER_SETUP_CODE ainda existindo (apague depois do 1º acesso; só o
 *  `segredos-gerar.mjs --so OWNER_SETUP_CODE` o cria, com 24 caracteres, porque o servidor exige ≥ 16 e o wrangler não deixa conferir o tamanho).
 *  `donoExiste`: true/false se se sabe; null = não sabe (o aviso vale do mesmo jeito). */
export function secretAvisos(names, vars = {}, { ambiente = "production", donoExiste = null } = {}) {
  const tem = (k) => names.includes(k) || k in vars;
  const st = ambiente === "staging", flag = st ? " --env staging" : "";
  const a = [];
  if (st && tem("TURNSTILE_SITE_KEY") !== tem("TURNSTILE_SECRET")) a.push("Turnstile pela metade no staging: defina as duas chaves ou nenhuma");
  else if (st && !tem("TURNSTILE_SITE_KEY")) a.push("staging sem Turnstile (aceito; em produção é obrigatório)");
  if (tem("OWNER_SETUP_CODE") && donoExiste !== false) {
    a.push(`OWNER_SETUP_CODE ainda existe${donoExiste ? " e o dono já existe" : ""}: apague depois do 1º acesso (\`npx wrangler secret delete OWNER_SETUP_CODE --cwd apps/worker${flag}\`). `
      + "Se for criar de novo, use `node scripts/segredos-gerar.mjs --so OWNER_SETUP_CODE` (24 caracteres; abaixo de 16 o botão do 1º acesso não aparece)");
  }
  return a;
}

/** #164 Config do deploy pelo CI: o wrangler.jsonc do git (placeholder) com o database_id real do ambiente (`staging` grava em
 *  env.staging, `production` no topo). O outro ambiente continua com o placeholder. Recusa id inválido ou de exemplo. */
export function configComDbId(cfg, id, alvo) {
  if (!["staging", "production"].includes(alvo)) throw new Error("ambiente do deploy: staging | production");
  const v = String(id ?? "").trim().toLowerCase();
  if (!UUID_RE.test(v) || PLACEHOLDER_RE.test(v)) throw new Error("D1_DATABASE_ID ausente ou inválido (secret do environment no GitHub; veja a issue H-02)");
  const novo = structuredClone(cfg);
  const dono = alvo === "staging" ? novo.env?.staging : novo;
  const db = (dono?.d1_databases ?? []).find((d) => d.binding === "DB");
  if (!db) throw new Error(`binding DB ausente em ${alvo === "staging" ? "env.staging" : "topo"} do wrangler.jsonc`);
  db.database_id = v;
  return novo;
}

/** #164 URL pública do ambiente, sem variável nova: a produção é o PUBLIC_ORIGIN; o staging mora no mesmo subdomínio workers.dev
 *  da conta, com o nome do Worker de staging (ciclo-staging.<conta>.workers.dev). */
export function urlDoAmbiente(cfg, alvo) {
  let o;
  try { o = new URL(cfg.vars?.PUBLIC_ORIGIN ?? ""); } catch { throw new Error("vars.PUBLIC_ORIGIN ausente ou inválido"); }
  if (alvo === "production") return o.origin;
  if (alvo !== "staging") throw new Error("ambiente: staging | production");
  const [primeiro, ...resto] = o.hostname.split(".");
  const st = cfg.env?.staging?.name;
  if (!st || primeiro !== cfg.name || resto.slice(-2).join(".") !== "workers.dev") throw new Error("não dá para deduzir a URL do staging do PUBLIC_ORIGIN (esperado https://<nome>.<conta>.workers.dev)");
  return `https://${st}.${resto.join(".")}`;
}

/** #164 N8: produção só sai pelo GitHub Actions. `npm run deploy` local só com CICLO_DEPLOY_LOCAL=1 (emergência). null = pode. */
/** Tudo o que o deploy de produção confere sem rede. #633 Inclui os textos legais publicados pela metade (core pendenciasDePublicacao). */
export function problemasDeProducao(cfg, migrations, textos = TEXTOS_LEGAIS) {
  return [...staticProblems(cfg, migrations), ...stagingProblems(cfg), ...pendenciasDePublicacao(CATALOGO, textos).map((x) => `textos legais: ${x}`)];
}

export function guardaDeployLocal(env = process.env) {
  if (env.CICLO_DEPLOY_LOCAL === "1") return null;
  return "Deploy local desligado: a produção sai pelo GitHub Actions (Actions → deploy → Run workflow, com a sua aprovação no environment production). "
    + "Passo a passo em docs/11-testar-antes-de-subir.md. Só em emergência: CICLO_DEPLOY_LOCAL=1 npm run deploy";
}

/** #699 O que vai ao ar é o que está no dist: só estes tipos (mais o `_headers` da raiz). Tipo novo no build entra aqui de propósito. */
const DIST_PERMITIDOS = /\.(html|js|mjs|css|json|txt|svg|png|webmanifest|woff2)$|^assets\/[^/]+\.wasm$/; // #572 .wasm só em assets/ (zxing do leitor, ADR-0025)
/** #699 Barrados mesmo com extensão permitida (ex.: "backup.json") e com motivo próprio na mensagem. */
const DIST_PROIBIDOS = [
  [/(^|\/)\./, "arquivo ou pasta oculta (.env, .dev.vars, .git…)"],
  [/\.map$/i, "source map"],
  [/\.(zip|tar|tgz|gz|7z|rar|bak)(\.|$)|backup/i, "backup ou compactado"],
  [/\.(sqlite3?|db)$/i, "banco de dados"],
  [/\.(pem|key|p12|pfx)$/i, "chave"],
];

/** #699 Trava do artefato publicado (o Worker serve tudo o que estiver em apps/web/dist). */
export function problemasDoDist(dir = `${ROOT}apps/web/dist`) {
  if (!existsSync(join(dir, "index.html"))) return ["apps/web/dist ausente: rode `npm run build`"];
  const p = [];
  const andar = (rel) => {
    for (const e of readdirSync(join(dir, rel), { withFileTypes: true })) {
      const nome = rel ? `${rel}/${e.name}` : e.name;
      const proibido = DIST_PROIBIDOS.find(([re]) => re.test(nome))?.[1];
      let motivo = proibido;
      if (!motivo && e.isDirectory()) { andar(nome); continue; }
      if (!motivo && !e.isFile()) motivo = "link ou arquivo especial";
      if (!motivo && nome !== "_headers" && !DIST_PERMITIDOS.test(nome)) motivo = "tipo fora da lista de permitidos (DIST_PERMITIDOS em scripts/predeploy.mjs)";
      if (!motivo && /\.(m?js|css)$/.test(nome) && /[#@] sourceMappingURL=data:/.test(readFileSync(join(dir, nome), "utf8"))) motivo = "source map embutido";
      if (motivo) p.push(`apps/web/dist/${nome}: não pode ir ao ar (${motivo})`);
    }
  };
  andar("");
  return p;
}

/** Valor de `--flag <valor>` nos argumentos (ou null). */
const argDe = (argv, flag) => { const i = argv.indexOf(flag); if (i < 0) return null; const v = argv[i + 1]; if (!v || v.startsWith("--")) throw new Error(`${flag} pede um valor`); return v; };

/** Nomes (nunca valores) de `wrangler secret list`; `env` = "staging" usa --env staging. null se não deu para listar. */
function listarSecrets(cfgPath, env) {
  try {
    return JSON.parse(execFileSync("npx", ["wrangler", "secret", "list", "--format", "json", "--config", cfgPath, ...(env ? ["--env", env] : [])],
      { cwd: `${ROOT}apps/worker`, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 60_000 })).map((s) => s.name);
  } catch { return null; }
}

export const readMigrations = () => readdirSync(`${ROOT}apps/worker/migrations`).filter((f) => f.endsWith(".sql")).sort()
  .map((name) => ({ name, sql: readFileSync(`${ROOT}apps/worker/migrations/${name}`, "utf8") }));

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const argv = process.argv.slice(2);
  const sair = (msg) => { console.error(`✖ ${msg}`); process.exit(1); };
  if (argv.includes("--guarda-local")) { // #164: 1º passo do `npm run deploy` (antes do gate, que demora)
    const m = guardaDeployLocal();
    if (m) sair(m);
    console.warn("⚠ CICLO_DEPLOY_LOCAL=1: deploy local de emergência. Depois, rode o deploy pelo Actions para a versão no ar voltar a ser um commit conferido.");
    process.exit(0);
  }
  let alvoArg, cfgArg;
  try { alvoArg = argDe(argv, "--gerar-config") ?? argDe(argv, "--url"); cfgArg = argDe(argv, "--config"); } catch (e) { sair(e.message); }
  if (argv.includes("--fixar-banco")) { // #780: na máquina do dono, depois de uma restauração; a saída do `d1 info` vem pela entrada
    try { writeFileSync(BANCO_PRODUCAO, JSON.stringify(fixarBanco(readFileSync(0, "utf8"), readWrangler())) + "\n"); } catch (e) { sair(e.message); }
    console.log("✔ scripts/banco-producao.json gravado (só o nome e a impressão do id): inclua no PR");
    process.exit(0);
  }
  if (argv.includes("--url")) { // #164: URL pública do ambiente (o CI passa para o smoke)
    try { console.log(urlDoAmbiente(readWrangler(), alvoArg)); } catch (e) { sair(e.message); }
    process.exit(0);
  }
  if (argv.includes("--gerar-config")) { // #164: só no CI, com o secret D1_DATABASE_ID do environment; o id nunca é impresso
    if (process.env.CI !== "true") sair("--gerar-config só roda no CI (GitHub Actions): o database_id real nunca fica num arquivo da sua máquina");
    try { writeFileSync(WRANGLER_DEPLOY, JSON.stringify(configComDbId(readWrangler(), process.env.D1_DATABASE_ID, alvoArg), null, 2) + "\n", { mode: 0o600 }); }
    catch (e) { sair(e.message); }
    console.log(`✔ config do deploy (${alvoArg}) gravada em apps/worker/wrangler.deploy.jsonc (fora do git)`);
    process.exit(0);
  }
  // #164: --config <arquivo> confere a config passada (a do CI, com o database_id injetado) em vez do wrangler.jsonc do git
  const cfgPath = cfgArg ? resolve(cfgArg) : WRANGLER_PADRAO;
  let cfg;
  try { cfg = readWrangler(readFileSync(cfgPath, "utf8")); } catch { sair(`não consegui ler a config ${cfgArg ?? "apps/worker/wrangler.jsonc"}`); }
  const idCurto = (id) => (process.env.CI ? "id injetado" : `${String(id ?? "?").slice(0, 8)}…`); // log do CI é público: nem o começo do id
  if (argv.includes("--staging")) { // #58: `npm run staging` — confere só o staging (o database_id de produção pode nem existir)
    const q = [...staticProblems(cfg, readMigrations()), ...stagingProblems(cfg)];
    const sdb = (cfg.env?.staging?.d1_databases ?? []).find((d) => d.binding === "DB");
    if (PLACEHOLDER_RE.test(sdb?.database_id ?? "0")) q.push("env.staging: database_id ainda é o de exemplo (no CI vem do secret D1_DATABASE_ID do environment staging; local, o `npm run staging` grava depois de criar o D1)");
    if (argv.includes("--with-build")) q.push(...problemasDoDist()); // #699
    // #174: os secrets do staging (`--env staging`); se não der para listar (Worker ainda não existe, token sem Workers Scripts), só avisa
    const nomes = argv.includes("--static") ? undefined : listarSecrets(cfgPath, "staging"); // --static: sem rede (testes)
    if (nomes === undefined) { /* conferência só estática */ }
    else if (nomes) { q.push(...secretProblems(nomes, cfg.env?.staging?.vars ?? {}, { ambiente: "staging" })); for (const w of secretAvisos(nomes, cfg.env?.staging?.vars ?? {}, { ambiente: "staging" })) console.warn(`⚠ ${w}`); }
    else console.warn("⚠ não deu para listar os secrets do staging (o Worker ainda não existe ou o token está sem Workers Scripts): confira AUTH_PEPPER e KEK_V1 à mão");
    if (q.length) { console.error("✖ Antes do staging:\n  - " + q.join("\n  - ")); process.exit(1); }
    console.log(`✔ pré-staging ok (D1 ${idCurto(sdb.database_id)}, ${readMigrations().length} migrations)`);
    process.exit(0);
  }
  const p = problemasDeProducao(cfg, readMigrations());
  const db = (cfg.d1_databases ?? []).find((d) => d.binding === "DB");
  const soEstatico = argv.includes("--static"); // deploy:dry: confere tudo menos o database_id (que só existe depois do cf:setup)
  if (!soEstatico && (!db || PLACEHOLDER_RE.test(db.database_id ?? ""))) p.push("database_id ainda é o de exemplo (no CI vem do secret D1_DATABASE_ID do environment production; local: `npx wrangler login` e `npm run cf:setup`)");
  if (!soEstatico) {
    const names = listarSecrets(cfgPath, null);
    if (!names) console.warn("⚠ não deu para listar os secrets (wrangler login? token sem Workers Scripts?): confira AUTH_PEPPER, KEK_V1 e as duas chaves do Turnstile à mão");
    else { p.push(...secretProblems(names, cfg.vars ?? {})); for (const w of secretAvisos(names, cfg.vars ?? {})) console.warn(`⚠ ${w}`); }
  }
  if (argv.includes("--with-build")) p.push(...problemasDoDist()); // #699
  if (p.length) { console.error("✖ Antes do deploy:\n  - " + p.join("\n  - ")); process.exit(1); }
  console.log(`✔ pré-deploy ok (D1 ${idCurto(db?.database_id)}, ${readMigrations().length} migrations). Secrets exigidos: AUTH_PEPPER, KEK_V1 e as duas chaves do Turnstile (Google: os dois ou nenhum); OWNER_SETUP_CODE e OWNER_EMAIL só no 1º acesso (apague o código depois; nunca no git); VAPID_* opcional → \`npx wrangler secret list --cwd apps/worker\``);
}
