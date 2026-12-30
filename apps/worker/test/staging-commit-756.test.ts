// #756 O staging não volta no tempo: decisão pura, comparação num repositório git temporário, leitura do /api/health com
// fetch falso, o CLI contra um servidor local e a ordem dos passos no deploy.yml. Tudo fictício, sem rede externa.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
// scripts JS (sem tipos)
import { conferir, decidir, lerPublicado, relacaoNoGit } from "../../../scripts/staging-commit.mjs";

const ROOT = new URL("../../../", import.meta.url);
const NOVO = "1".repeat(40), PUBLICADO = "2".repeat(40);
const SEGREDO = "segredo-ficticio-do-access-756";
// rodando dentro de um hook do git, essas variáveis levariam os commits do repositório temporário para o de verdade
for (const v of ["GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE", "GIT_COMMON_DIR", "GIT_OBJECT_DIRECTORY"]) delete process.env[v];

test("decisão: só recusa quando o commit novo é ancestral do publicado", () => {
  const casos: [string, string | null, boolean, string | null][] = [
    ["avanca", PUBLICADO, true, null],
    ["igual", NOVO, true, null],
    ["atrasado", PUBLICADO, false, "notice"],
    ["divergente", PUBLICADO, true, "warning"],
    ["desconhecido", PUBLICADO, true, "warning"],
    ["atrasado", null, true, "warning"], // sem commit publicado lido, a relação não importa
  ];
  for (const [relacao, publicado, publicar, nivel] of casos) {
    const d = decidir({ publicado, novo: NOVO, relacao });
    assert.deepEqual([d.publicar, d.nivel], [publicar, nivel], `${relacao} ${publicado}`);
    assert.match(d.mensagem, /1111111/);
  }
  const recusa = decidir({ publicado: PUBLICADO, novo: NOVO, relacao: "atrasado" }).mensagem;
  assert.match(recusa, /2222222/);
  assert.match(recusa, /Nada foi publicado/);
  assert.match(recusa, /Run workflow.*staging/, "a mensagem diz como voltar atrás");
});

/** Repositório temporário: a → b → c na main e `x`, um branch que sai de a. */
function repo() {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-756-"));
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=Teste", "-c", "user.email=teste@exemplo.invalid", "-c", "commit.gpgsign=false", "-c", "core.hooksPath=/dev/null", ...args], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  const commit = (m: string) => { git("commit", "--allow-empty", "-m", m); return git("rev-parse", "HEAD"); };
  git("init", "-b", "main");
  const a = commit("a"), b = commit("b"), c = commit("c");
  git("checkout", "-b", "outro", a);
  const x = commit("x");
  return { dir, git, a, b, c, x, apagar: () => rmSync(dir, { recursive: true, force: true }) };
}

test("git: ancestral, igual, atrasado, outro branch, desconhecido e valor que não é SHA", () => {
  const r = repo();
  try {
    assert.equal(relacaoNoGit(r.a, r.c, r.dir), "avanca");
    assert.equal(relacaoNoGit(r.b, r.b, r.dir), "igual");
    assert.equal(relacaoNoGit(r.c, r.b, r.dir), "atrasado");
    assert.equal(relacaoNoGit(r.x, r.c, r.dir), "divergente");
    assert.equal(relacaoNoGit("f".repeat(40), r.c, r.dir), "desconhecido");
    for (const ruim of ["HEAD", "main", r.c.slice(0, 7), `${r.c}\n`, "--help", ""]) assert.equal(relacaoNoGit(ruim, r.b, r.dir), "desconhecido", JSON.stringify(ruim));
  } finally { r.apagar(); }
});

test("git: clone raso não conhece o publicado e publica com aviso (por isso o job busca o histórico inteiro)", () => {
  const r = repo();
  const raso = mkdtempSync(join(tmpdir(), "ciclo-756-raso-"));
  try {
    execFileSync("git", ["clone", "--quiet", "--depth", "1", "--branch", "main", `file://${r.dir}`, raso], { stdio: "ignore" });
    assert.equal(relacaoNoGit(r.a, r.c, raso), "desconhecido");
  } finally { r.apagar(); rmSync(raso, { recursive: true, force: true }); }
});

type Resp = { status: number; json?: unknown } | null;
function fetchFalso(...respostas: Resp[]) {
  const chamadas: { url: string; init: any }[] = [];
  const f = async (url: string, init: any) => {
    chamadas.push({ url, init });
    const r = respostas[Math.min(chamadas.length, respostas.length) - 1];
    if (!r) throw new Error("rede");
    return { status: r.status, json: async () => { if (r.json === undefined) throw new Error("sem json"); return r.json; } };
  };
  return { f, chamadas };
}
const health = (version: unknown): Resp => ({ status: 200, json: { ok: true, version, ambiente: "staging" } });
const base = { url: "https://ciclo-staging.exemplo.workers.dev/", env: {}, sleep: async () => {} };

test("health: lê o SHA com o service token do Access, sem seguir redirect", async () => {
  const ff = fetchFalso(health(PUBLICADO));
  assert.equal(await lerPublicado({ ...base, fetch: ff.f, env: { CF_ACCESS_CLIENT_ID: "id-ficticio.access", CF_ACCESS_CLIENT_SECRET: SEGREDO } }), PUBLICADO);
  assert.equal(ff.chamadas.length, 1);
  assert.equal(ff.chamadas[0].url, "https://ciclo-staging.exemplo.workers.dev/api/health");
  assert.equal(ff.chamadas[0].init.redirect, "manual");
  assert.equal(ff.chamadas[0].init.headers["CF-Access-Client-Secret"], SEGREDO);
});

test("health: fora do ar, login do Access, nunca publicado ou versão que não é SHA de 40 → null", async () => {
  const casos: [string, Resp][] = [
    ["sem rede", null], ["302", { status: 302 }], ["404", { status: 404 }], ["500", { status: 500 }], ["sem json", { status: 200 }],
    ["json null", { status: 200, json: null }], ["dev", health("dev")], ["curto", health("abc1234")], ["com comando", health(`${PUBLICADO}; id`)],
    ["quebra de linha", health(`${PUBLICADO}\n`)], ["maiúsculo", health("A".repeat(40))], ["número", health(1)], ["ausente", health(undefined)],
  ];
  for (const [nome, resp] of casos) assert.equal(await lerPublicado({ ...base, fetch: fetchFalso(resp).f }), null, nome);
});

test("health: tenta de novo antes de desistir", async () => {
  const ff = fetchFalso(null, { status: 503 }, health(PUBLICADO));
  assert.equal(await lerPublicado({ ...base, fetch: ff.f }), PUBLICADO);
  assert.equal(ff.chamadas.length, 3);
});

test("conferir: junta health e git (ultrapassado não publica; health fora do ar publica com aviso)", async () => {
  const r = repo();
  try {
    const rodar = (sha: string, resp: Resp) => conferir({ ...base, sha, cwd: r.dir, fetch: fetchFalso(resp).f });
    assert.equal((await rodar(r.b, health(r.c))).publicar, false);
    assert.equal((await rodar(r.c, health(r.b))).publicar, true);
    assert.equal((await rodar(r.c, health(r.c))).publicar, true, "rerun");
    const fora = await rodar(r.b, null);
    assert.deepEqual([fora.publicar, fora.nivel], [true, "warning"]);
  } finally { r.apagar(); }
});

test("CLI: grava publicar= no GITHUB_OUTPUT, avisa, sai 0 e não imprime corpo nem segredo", async () => {
  const r = repo();
  let version = r.c;
  const CORPO = "corpo-que-nao-pode-aparecer";
  const srv = createServer((_, res) => { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ ok: true, version, extra: CORPO })); });
  await new Promise<void>((ok) => srv.listen(0, "127.0.0.1", ok));
  const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}`;
  const rodar = (args: string[]) => new Promise<{ status: number | null; saida: string; output: string; resumo: string }>((fim) => {
    const output = join(r.dir, "output"), resumo = join(r.dir, "resumo");
    writeFileSync(output, ""); writeFileSync(resumo, "");
    const p = spawn(process.execPath, [fileURLToPath(new URL("scripts/staging-commit.mjs", ROOT)), ...args], { cwd: r.dir, env: { ...process.env, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: resumo, CF_ACCESS_CLIENT_ID: "id-ficticio.access", CF_ACCESS_CLIENT_SECRET: SEGREDO } });
    let saida = "";
    p.stdout.on("data", (d) => (saida += d)); p.stderr.on("data", (d) => (saida += d));
    p.on("close", (status) => fim({ status, saida, output: readFileSync(output, "utf8"), resumo: readFileSync(resumo, "utf8") }));
  });
  try {
    const antigo = await rodar([url, "--sha", r.b]);
    assert.equal(antigo.status, 0, antigo.saida);
    assert.equal(antigo.output, "publicar=false\n");
    assert.match(antigo.saida, /^::notice::commit [0-9a-f]{7} ultrapassado/m);
    assert.match(antigo.resumo, /ultrapassado/);
    for (const proibido of [CORPO, SEGREDO, "id-ficticio.access"]) assert.ok(!(antigo.saida + antigo.resumo).includes(proibido), proibido);

    version = r.a;
    const novo = await rodar([url, "--sha", r.b]);
    assert.equal(novo.output, "publicar=true\n", novo.saida);

    version = "::error::injetado";
    const ruim = await rodar([url, "--sha", r.b]);
    assert.equal(ruim.output, "publicar=true\n");
    assert.match(ruim.saida, /^::warning::/m);
    assert.ok(!ruim.saida.includes("injetado"));

    const semArgs = await rodar([]);
    assert.deepEqual([semArgs.status, semArgs.output], [0, "publicar=true\n"], "a conferência nunca trava o staging");
  } finally { await new Promise((ok) => srv.close(ok)); r.apagar(); }
});

const workflow = readFileSync(new URL(".github/workflows/deploy.yml", ROOT), "utf8").split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
const job = (nome: string) => workflow.split(new RegExp(`^  ${nome}:$`, "m"))[1].split(/^  [\w-]+:$/m)[0];
const passos = (nome: string) => job(nome).split(/^ {6}- /m).slice(1);
const indice = (lista: string[], re: RegExp) => { const i = lista.findIndex((p) => re.test(p)); assert.ok(i >= 0, String(re)); return i; };

test("workflow: a conferência vem antes de migrations e deploy, no grupo de concorrência, com o histórico inteiro", () => {
  const p = passos("staging");
  const conf = indice(p, /scripts\/staging-commit\.mjs "\$URL" --sha "\$SHA"/);
  assert.match(p[conf], /id: conferencia/);
  assert.match(p[conf], /if: github\.event_name == 'push'/, "o disparo manual publica mesmo sendo mais antigo");
  assert.match(p[conf], /CF_ACCESS_CLIENT_ID: \$\{\{ secrets\.CF_ACCESS_CLIENT_ID \}\}/);
  assert.match(p[conf], /CF_ACCESS_CLIENT_SECRET: \$\{\{ secrets\.CF_ACCESS_CLIENT_SECRET \}\}/);
  assert.ok(!/CLOUDFLARE_API_TOKEN/.test(p[conf]));
  assert.ok(indice(p, /actions\/checkout@/) < conf);
  assert.match(p[indice(p, /actions\/checkout@/)], /ref: \$\{\{ inputs\.ref \|\| github\.sha \}\}\n\s+fetch-depth: 0/);
  for (const re of [/run: npm ci/, /d1 migrations apply/, /wrangler deploy/, /smoke\.mjs/]) assert.ok(conf < indice(p, re), String(re));
  // tudo depois da conferência respeita a recusa (a limpeza da config roda sempre)
  for (const passo of p.slice(conf + 1)) {
    if (/if: always\(\)/.test(passo)) continue;
    if (/run: npm run check/.test(passo)) { assert.match(passo, /if: github\.event_name == 'workflow_dispatch'/); continue; }
    assert.match(passo, /if: steps\.conferencia\.outputs\.publicar != 'false'/, passo.split("\n")[0]);
  }
  assert.match(job("staging"), /concurrency:\n\s+group: deploy-staging\n\s+cancel-in-progress: false\n\s+queue: max\n/, "a fila não descarta o deploy do commit mais novo");
});

test("workflow: disparo manual do staging só com ref da main; produção com a aprovação e as conferências de sempre", () => {
  assert.match(workflow, /ambiente:\n(?: {8}.*\n)*? {8}type: choice\n {8}options: \[production, staging\]\n {8}default: production\n/);
  const s = job("staging");
  assert.match(s, /needs: ci\n/);
  assert.match(s, /if: \$\{\{ !cancelled\(\) && github\.repository == 'lipe0312\/ciclo' && \(\(github\.event_name == 'push' && needs\.ci\.result == 'success'\) \|\| \(github\.event_name == 'workflow_dispatch' && inputs\.ambiente == 'staging'\)\) \}\}/);
  const ps = passos("staging");
  const naMain = indice(ps, /merge-base --is-ancestor HEAD origin\/main/);
  assert.match(ps[naMain], /if: github\.event_name == 'workflow_dispatch'/);
  assert.match(ps[naMain], /exit 1/);
  assert.ok(naMain < indice(ps, /run: npm ci/));
  assert.match(s, /--var "APP_VERSION:\$SHA"/, "no manual sobe o ref pedido, não o commit do workflow");
  assert.match(s, /smoke\.mjs "\$URL" --sha "\$SHA" --ambiente staging/);

  const prod = job("production");
  assert.match(prod, /if: github\.event_name == 'workflow_dispatch' && inputs\.ambiente == 'production' && github\.repository == 'lipe0312\/ciclo'\n/);
  assert.match(prod, /environment: production\n/);
  assert.ok(!/staging-commit|conferencia/.test(prod));
  const pp = passos("production");
  const ordem = [/merge-base --is-ancestor HEAD origin\/main/, /run: npm run check/, /predeploy\.mjs --with-build/, /time-travel info ciclo-db/, /d1 migrations apply ciclo-db --remote/, /wrangler deploy --config/, /smoke\.mjs/].map((re) => indice(pp, re));
  assert.deepEqual(ordem, [...ordem].sort((a, b) => a - b));
  for (const i of ordem) assert.ok(!/^\s*if:/m.test(pp[i]), "nenhuma conferência da produção virou condicional");
});
