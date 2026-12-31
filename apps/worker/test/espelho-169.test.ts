// #169 Espelho da conta do dono no staging: a rota só existe com ENVIRONMENT=staging (fora: 404), exige dono + Face ID
// recente, corpo ≤ 2 MB, refaz a allowlist no servidor, só toca a conta da sessão e o DELETE limpa. O script grava em
// .espelho/ (fora do git) e só imprime contagens. Tudo fictício (export com o canário: packages/core/test/espelho-fixture.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { call } from "./fakes.ts";
import { contaPorConvite, dono, envConta, treino, doDono } from "./conta-helpers.ts";
import { CANARIO, EX, LAT, SID1, exportCanario } from "../../../packages/core/test/espelho-fixture.ts";

const ROOT = new URL("../../../", import.meta.url);
const P = "/api/dev/espelho";
const staging = (extra: Record<string, unknown> = {}) => envConta({ ENVIRONMENT: "staging", AUTH_PEPPER: "p".repeat(32), ...extra });
const as = (env: any, cookie: string, m: string, body?: unknown) => call(env, m, P, { user: cookie, body });
/** Tabelas espelhadas: linhas por conta. */
const TABS = ["profile", "gym", "gym_weekday", "day_plan", "session", "set_log", "exercise_skip", "attendance", "checkin", "week_plan", "day_override", "cardio_log"];
const linhas = (env: any, uid: string) => Object.fromEntries(TABS.map((t) => [t, env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`).get(uid).n]));
const uidDe = async (env: any, cookie: string) => (await call(env, "GET", "/api/account", { user: cookie })).data.id ?? (await call(env, "GET", "/api/account/export", { user: cookie })).data.user.id;
/** #234 O espelho vai para a conta de treino da dona com espelho_autorizado (ligado pela conta de administração, com Face ID). */
async function autorizada(env: any) {
  const t = await treino(env);
  doDono(env, await uidDe(env, t.cookie));
  const r = await call(env, "PUT", `/api/account/people/${await uidDe(env, t.cookie)}/espelho`, { user: t.admin.cookie, body: { autorizado: true } });
  assert.equal(r.status, 200, r.text);
  return t;
}
const dumpConta = (env: any, uid: string) => JSON.stringify(TABS.map((t) => env.DB.raw.prepare(`SELECT * FROM ${t} WHERE user_id = ? ORDER BY rowid`).all(uid)));

test("fora do staging a rota não existe: ENVIRONMENT ausente, production ou development → 404 (POST e DELETE), mesmo para o dono", async () => {
  for (const ENVIRONMENT of [undefined, "production", "development", "Staging", ""]) {
    const env = envConta({ ENVIRONMENT, AUTH_PEPPER: "p".repeat(32) });
    const d = await dono(env);
    for (const m of ["POST", "DELETE"]) {
      const r = await as(env, d.cookie, m, exportCanario());
      assert.equal(r.status, 404, `${ENVIRONMENT} ${m}: ${r.text}`);
      assert.equal(r.data.error, "rota não encontrada");
    }
    assert.equal(linhas(env, await uidDe(env, d.cookie)).session, 0);
  }
  // dev local (usuário de dev) também não tem a rota
  const dev = (await import("./fakes.ts")).makeEnv();
  assert.equal((await call(dev, "POST", P, { user: "ana", body: exportCanario() })).status, 404);
});

test("staging: sem sessão 401; administração e conta sem a marca 403; conta autorizada sem Face ID recente recusa (reauth); outro método 404", async (t) => {
  const env = staging();
  const d = await autorizada(env);
  const b = await contaPorConvite(env, d.admin.cookie, "Bia Fictícia");
  assert.equal((await call(env, "POST", P, { body: exportCanario() })).status, 401);
  // #234 a conta de administração nunca recebe o espelho; conta de treino sem a marca também não
  for (const c of [d.admin.cookie, b.cookie]) for (const m of ["POST", "DELETE"]) assert.equal((await as(env, c, m, exportCanario())).status, 403, m);
  for (const m of ["POST", "DELETE"]) {
    const r = await as(env, b.cookie, m, exportCanario());
    assert.equal(r.status, 403, r.text);
  }
  assert.equal((await as(env, d.cookie, "GET")).status, 404);
  const agora = Date.now();
  t.mock.method(Date, "now", () => agora + 6 * 60_000); // Face ID de 6 min atrás (a janela é 5)
  for (const m of ["POST", "DELETE"]) {
    const r = await as(env, d.cookie, m, exportCanario());
    assert.equal(r.status, 403, r.text);
    assert.equal(r.data.code, "reauth");
  }
  assert.equal(linhas(env, await uidDe(env, d.cookie)).session, 0, "nada gravado");
});

test("staging: corpo acima de 2 MB → 413 (pelo Content-Length e pelo tamanho real)", async () => {
  const env = staging();
  const d = await autorizada(env);
  const grande = new TextEncoder().encode(JSON.stringify({ formato: "ciclo-export-1", x: "a".repeat(2 * 1024 * 1024) }));
  const r = await call(env, "POST", P, { user: d.cookie, raw: grande, ct: "application/json" });
  assert.equal(r.status, 413, r.text);
  const r2 = await call(env, "POST", P, { user: d.cookie, body: { formato: "ciclo-export-1", x: "a".repeat(2 * 1024 * 1024) } });
  assert.equal(r2.status, 413, r2.text);
  assert.equal((await call(env, "POST", P, { user: d.cookie, body: { formato: "outro" } })).status, 400);
});

test("staging: import refaz a allowlist (export cru com o canário → nada dele no banco), só toca a conta da sessão (2 contas) e o DELETE limpa", async () => {
  const env = staging();
  const d = await autorizada(env);
  const b = await contaPorConvite(env, d.admin.cookie, "Bia Fictícia");
  const uidD = await uidDe(env, d.cookie), uidB = await uidDe(env, b.cookie);
  // a B tem dados próprios; o dono tem um check-in antigo que o espelho substitui
  for (const [cookie, data] of [[b.cookie, "2026-09-01"], [d.cookie, "2026-09-02"]] as const)
    assert.equal((await call(env, "PUT", `/api/checkin/${data}`, { user: cookie, body: { sleepH: 6, energy: 1, soreness: 0, stress: 1, food: 0 } })).status < 300, true);
  assert.equal((await call(env, "PUT", "/api/gyms/acadb", { user: b.cookie, body: { name: "Academia da Bia", equipment: ["halteres"] } })).status < 300, true);
  const antesB = dumpConta(env, uidB);

  // o corpo tenta apontar outra conta: ignorado (o user_id é o da sessão)
  const r = await as(env, d.cookie, "POST", { ...exportCanario(), user_id: uidB, user: { id: uidB } });
  assert.equal(r.status, 200, r.text);
  assert.ok(!/canario/i.test(r.text), "a resposta só tem contagens");
  assert.equal(r.data.linhas.set_log, 3);
  assert.ok(r.data.descartados.desconhecidos > 0);
  assert.deepEqual(linhas(env, uidD), { profile: 1, gym: 2, gym_weekday: 2, day_plan: 1, session: 2, set_log: 3, exercise_skip: 1, attendance: 2, checkin: 1, week_plan: 1, day_override: 1, cardio_log: 1 });
  assert.equal(dumpConta(env, uidB), antesB, "a conta B não mudou");
  // nada do canário nem das coordenadas em lugar nenhum do banco
  for (const t of TABS) {
    const s = JSON.stringify(env.DB.raw.prepare(`SELECT * FROM ${t}`).all());
    assert.ok(!/canario/i.test(s) && !s.includes(String(LAT)), `${t} guardou o canário`);
  }
  assert.ok(!/canario/i.test(JSON.stringify(env.DB.raw.prepare("SELECT * FROM user").all())));
  // #215 o id da sessão gravado é derivado da conta de destino: a série acha a sessão pelo dia
  const kg = env.DB.raw.prepare("SELECT s.kg, s.reps FROM set_log s JOIN session x ON x.user_id = s.user_id AND x.id = s.session_id WHERE s.user_id = ? AND x.date = '2026-10-05' AND s.exercise_id = ? ORDER BY s.set_no").all(uidD, EX.id);
  assert.ok(!JSON.stringify(env.DB.raw.prepare("SELECT id FROM session WHERE user_id = ?").all(uidD)).includes(SID1), "o id de produção da sessão não chega ao staging");
  assert.deepEqual(kg.map((x: any) => [x.kg, x.reps]), [[20, 10], [22.5, 8]], "cargas e repetições idênticas");
  // o app lê o espelho sem erro
  for (const p of ["/api/sessions", "/api/gyms", "/api/account/export", `/api/week?date=2026-10-05`]) {
    const x = await call(env, "GET", p, { user: d.cookie });
    assert.equal(x.status, 200, `${p}: ${x.text}`);
    assert.ok(!/canario/i.test(x.text), p);
  }
  // reimportar substitui (não duplica)
  assert.equal((await as(env, d.cookie, "POST", exportCanario())).status, 200);
  assert.equal(linhas(env, uidD).set_log, 3);

  // a B (não-dona) não apaga o espelho do dono
  assert.equal((await as(env, b.cookie, "DELETE")).status, 403);
  assert.equal(linhas(env, uidD).session, 2);
  const del = await as(env, d.cookie, "DELETE");
  assert.equal(del.status, 200, del.text);
  assert.ok(Object.values(linhas(env, uidD)).every((n) => n === 0), "DELETE limpou tudo do espelho");
  assert.equal(dumpConta(env, uidB), antesB, "a conta B continua igual");
  assert.equal((await call(env, "GET", "/api/account", { user: d.cookie })).status, 200, "a conta do dono continua");
});

test("script: grava .espelho/espelho.json (600) sem o canário e só imprime contagens; .espelho/ está no .gitignore", () => {
  assert.ok(readFileSync(new URL(".gitignore", ROOT), "utf8").split("\n").includes(".espelho/"), ".espelho/ fora do git");
  const dir = mkdtempSync(join(tmpdir(), "espelho-"));
  try {
    const exp = join(dir, "export.json");
    writeFileSync(exp, JSON.stringify(exportCanario()));
    const out = execFileSync(process.execPath, ["--no-warnings", new URL("scripts/espelho.mjs", ROOT).pathname, exp, "--saida", join(dir, "saida")], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    assert.ok(!out.includes(CANARIO) && !/canario/i.test(out), "o script imprimiu conteúdo");
    assert.ok(!out.includes(String(LAT)) && !out.includes(EX.id), "só contagens");
    assert.match(out, /set_log\s+3/);
    assert.match(out, /aviso: \d+ campo/);
    const arq = join(dir, "saida", "espelho.json");
    assert.ok(!/canario/i.test(readFileSync(arq, "utf8")));
    assert.equal(statSync(arq).mode & 0o777, 0o600);
    // a pasta de saída fica 700 mesmo se já existia aberta
    chmodSync(join(dir, "saida"), 0o755);
    execFileSync(process.execPath, ["--no-warnings", new URL("scripts/espelho.mjs", ROOT).pathname, exp, "--saida", join(dir, "saida")], { stdio: "ignore" });
    assert.equal(statSync(join(dir, "saida")).mode & 0o777, 0o700);
    // --saida dentro do repositório fora de .espelho/ é recusada (nada é gravado)
    for (const ruim of [new URL("./", ROOT).pathname, new URL("docs/", ROOT).pathname, new URL(".espelhox/", ROOT).pathname]) {
      let code = 0;
      try { execFileSync(process.execPath, ["--no-warnings", new URL("scripts/espelho.mjs", ROOT).pathname, exp, "--saida", ruim], { stdio: "ignore" }); } catch (e: any) { code = e.status; }
      assert.equal(code, 1, `--saida ${ruim} devia ser recusada`);
      assert.ok(!existsSync(join(ruim, "espelho.json")), "nada gravado");
    }
    // arquivo ruim: erro fixo, sem eco
    writeFileSync(exp, `{"formato":"${CANARIO}"}`);
    let err = "";
    try { execFileSync(process.execPath, ["--no-warnings", new URL("scripts/espelho.mjs", ROOT).pathname, exp, "--saida", join(dir, "saida")], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); }
    catch (e: any) { err = String(e.stderr) + String(e.stdout); }
    assert.ok(err.length > 0 && !/canario/i.test(err), "erro sem eco do arquivo");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
