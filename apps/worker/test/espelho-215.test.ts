// #215 Espelho completo no staging: diário, medidas, comida, metas, modelos e dor entram com os números do dono e sem nenhum
// nome, e-mail, CPF, telefone, nascimento ou texto livre; só a conta da sessão é tocada (inclusive nas tabelas novas); espelho
// grande vai em lotes (mesma rota, um batch por lote); o espelho 1 continua entrando. Tudo fictício (espelho-fixture.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { lotesDoEspelho, sanitizarEspelho } from "@ciclo/core";
import { call } from "./fakes.ts";
import { contaPorConvite, dono, envConta, treino } from "./conta-helpers.ts";
import { CANARIO, FID1, PII, exportCanario } from "../../../packages/core/test/espelho-fixture.ts";

const P = "/api/dev/espelho";
const staging = () => envConta({ ENVIRONMENT: "staging", AUTH_PEPPER: "p".repeat(32) });
const NOVAS = ["checkout", "measurement", "food_log", "diet_target_history", "meal_template", "pain"];
const TABS = ["profile", "gym", "gym_weekday", "day_plan", "session", "set_log", "exercise_skip", "attendance", "checkin", "week_plan", "day_override", "cardio_log", ...NOVAS];
const contar = (env: any, uid: string) => Object.fromEntries(TABS.map((t) => [t, env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`).get(uid).n]));
const dump = (env: any, uid: string) => JSON.stringify(TABS.map((t) => env.DB.raw.prepare(`SELECT * FROM ${t} WHERE user_id = ? ORDER BY rowid`).all(uid)));
const uidDe = async (env: any, cookie: string) => (await call(env, "GET", "/api/account", { user: cookie })).data.id ?? (await call(env, "GET", "/api/account/export", { user: cookie })).data.user.id;
function semIdentidade(s: string, onde: string) {
  for (const p of [CANARIO, PII.nome, "Fulano", PII.email, PII.cpf, PII.cpf.replace(/\D/g, ""), PII.tel, "98765", PII.nascimento, "meu nome"])
    assert.ok(!s.toLowerCase().includes(p.toLowerCase()), `${onde}: "${p}" sobrou`);
}
/** Conta de treino da dona com o espelho autorizado (#234) + uma conta B com dados nas tabelas novas. */
async function cenario() {
  const env = staging();
  const d = await treino(env);
  const uidD = await uidDe(env, d.cookie);
  assert.equal((await call(env, "PUT", `/api/account/people/${uidD}/espelho`, { user: d.admin.cookie, body: { autorizado: true } })).status, 200);
  const b = await contaPorConvite(env, d.admin.cookie, "Bia Fictícia");
  const uidB = await uidDe(env, b.cookie);
  const T0 = Date.parse("2026-09-01T12:00:00Z"), db = env.DB.raw;
  for (const uid of [uidB, uidD]) { // a dona também tem dados antigos: o espelho os substitui
    const s = uid === uidB ? "b" : "d";
    db.prepare("INSERT INTO checkout (user_id, date, water_ml, note, source, updated_at) VALUES (?, '2026-09-01', 1500, 'nota fictícia', 'app', ?)").run(uid, T0);
    db.prepare("INSERT INTO measurement (user_id, date, arm_cm, waist_cm, updated_at) VALUES (?, '2026-09-01', 35, 85, ?)").run(uid, T0);
    db.prepare("INSERT INTO food_log (user_id, id, date, raw_text, kcal, created_at) VALUES (?, ?, '2026-09-01', 'pão fictício', 300, ?)").run(uid, `${s}0000000-0000-4000-8000-000000000001`, T0);
    db.prepare("INSERT INTO pain (user_id, id, region, intensity, created_at) VALUES (?, ?, 'lombar', 1, ?)").run(uid, `${s}0000000-0000-4000-8000-000000000002`, T0);
    db.prepare("INSERT INTO meal_template (user_id, id, name, text, created_at) VALUES (?, ?, 'Café', 'pão', ?)").run(uid, `${s}0000000-0000-4000-8000-000000000003`, T0);
    db.prepare("INSERT INTO diet_target_history (user_id, id, date, kcal_before, kcal_after, adjust, code, reason, created_at) VALUES (?, ?, '2026-09-01', 2000, 2000, 0, 'ok', 'x', ?)").run(uid, `${s}0000000-0000-4000-8000-000000000004`, T0);
  }
  return { env, d, b, uidD, uidB, antesB: dump(env, uidB) };
}

test("fora do staging a rota não existe (404), também com lote", async () => {
  for (const ENVIRONMENT of [undefined, "production", "development"]) {
    const env = envConta({ ENVIRONMENT, AUTH_PEPPER: "p".repeat(32) });
    const d = await dono(env);
    for (const path of [P, `${P}?lote=2&de=2`]) assert.equal((await call(env, "POST", path, { user: d.cookie, body: exportCanario() })).status, 404);
  }
});

test("import: diário, água, sono, álcool, medidas, comida, metas, modelos e dor com os números; nenhum nome, e-mail, CPF ou texto livre no banco nem na resposta; a conta B não muda", async () => {
  const { env, d, b, uidD, uidB, antesB } = await cenario();
  const r = await call(env, "POST", P, { user: d.cookie, body: { ...exportCanario(), user_id: uidB } });
  assert.equal(r.status, 200, r.text);
  semIdentidade(r.text, "resposta");
  assert.deepEqual(Object.fromEntries(NOVAS.map((t) => [t, r.data.linhas[t]])), { checkout: 2, measurement: 2, food_log: 5, diet_target_history: 1, meal_template: 1, pain: 1 });
  assert.deepEqual(Object.fromEntries(NOVAS.map((t) => [t, contar(env, uidD)[t]])), r.data.linhas && Object.fromEntries(NOVAS.map((t) => [t, r.data.linhas[t]])), "os dados antigos da dona saíram");
  const db = env.DB.raw;
  assert.deepEqual({ ...db.prepare("SELECT water_ml, sleep_ok, alcohol_yes, mood, note, motivo_falta FROM checkout WHERE user_id = ? AND date = '2026-10-05'").get(uidD) },
    { water_ml: 2500, sleep_ok: 1, alcohol_yes: 1, mood: 4, note: null, motivo_falta: null });
  assert.deepEqual({ ...db.prepare("SELECT arm_cm, waist_cm, shoulder_cm FROM measurement WHERE user_id = ? AND date = '2026-10-05'").get(uidD) }, { arm_cm: 38.1, waist_cm: 81.2, shoulder_cm: 120.3 });
  const f = db.prepare("SELECT raw_text, kcal, protein, items, raw_original, antes FROM food_log WHERE user_id = ? AND id = ?").get(uidD, FID1);
  assert.deepEqual([f.kcal, f.protein, f.raw_original, f.antes], [346, 43.3, null, null]);
  assert.match(f.raw_text, /Alimento 1$/);
  assert.deepEqual(JSON.parse(f.items).map((i: any) => [i.g, i.kcal, i.prot, i.qtd]), [[100, 146, 13.3, null], [120, 200, 30, null]]);
  assert.deepEqual({ ...db.prepare("SELECT ml, teor FROM (SELECT bebida_ml AS ml, bebida_teor AS teor FROM food_log WHERE user_id = ? AND bebida = 1)").get(uidD) }, { ml: 350, teor: 5 });
  assert.deepEqual({ ...db.prepare("SELECT region, intensity, kind, context FROM pain WHERE user_id = ?").get(uidD) }, { region: "ombro_e", intensity: 2, kind: null, context: null });
  assert.deepEqual({ ...db.prepare("SELECT name, text, kcal FROM meal_template WHERE user_id = ?").get(uidD) }, { name: "Modelo 1", text: "Modelo 1", kcal: 450 });
  assert.deepEqual({ ...db.prepare("SELECT kcal_after, reason FROM diet_target_history WHERE user_id = ?").get(uidD) }, { kcal_after: 2300, reason: "" });
  for (const t of [...TABS, "user"]) semIdentidade(JSON.stringify(db.prepare(`SELECT * FROM ${t} WHERE ${t === "user" ? "id" : "user_id"} = ?`).all(uidD)), t);
  // o app lê o espelho sem erro e sem identidade
  for (const p of ["/api/diario?from=2026-10-01&to=2026-10-12", "/api/food?from=2026-10-01&to=2026-10-12", "/api/diet?date=2026-10-12", "/api/food-metricas?date=2026-10-12", "/api/account/export"]) {
    const x = await call(env, "GET", p, { user: d.cookie });
    assert.equal(x.status, 200, `${p}: ${x.text}`);
    semIdentidade(x.text.replace(/"email":"[^"]*"/, ""), p); // o e-mail da conta de teste do staging é dela, não do espelho
  }
  assert.equal(dump(env, uidB), antesB, "a conta B não mudou (import e substituição só com o user_id da sessão)");
  // DELETE limpa só a dona, inclusive as tabelas novas
  assert.equal((await call(env, "DELETE", P, { user: d.cookie })).status, 200);
  assert.ok(Object.values(contar(env, uidD)).every((n) => n === 0));
  assert.equal(dump(env, uidB), antesB, "a conta B continua igual depois do DELETE");
  assert.equal((await call(env, "DELETE", P, { user: b.cookie })).status, 403);
});

test("lotes: espelho grande vai em lotes (mesma rota); o 1º substitui, os seguintes só inserem; lote repetido 409; lote inválido 400; B intacta", async () => {
  const { env, d, uidD, uidB, antesB } = await cenario();
  const e = exportCanario() as Record<string, any>;
  const f0 = e.food_log[0];
  e.food_log = Array.from({ length: 300 }, (_, i) => ({ ...f0, id: `${i.toString(16).padStart(8, "0")}-0000-4000-8000-000000000000`, date: "2026-10-05" }));
  const s = sanitizarEspelho(e);
  assert.ok(s.ok);
  if (!s.ok) return;
  const lotes = lotesDoEspelho(s.espelho, 60_000);
  assert.ok(lotes.length >= 3, `${lotes.length}`);
  for (const [i, l] of lotes.entries()) {
    const r = await call(env, "POST", `${P}?lote=${i + 1}&de=${lotes.length}`, { user: d.cookie, body: l });
    assert.equal(r.status, 200, `lote ${i + 1}: ${r.text}`);
    assert.equal(r.data.descartados.linhas, 0, `lote ${i + 1}`);
  }
  const c = contar(env, uidD);
  for (const t of TABS) assert.equal(c[t], s.relatorio.linhas[t as keyof typeof s.relatorio.linhas], t);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM session WHERE user_id = ? AND gym_id IS NOT NULL").get(uidD).n, 2, "academias referidas seguem");
  const ultimo = await call(env, "POST", `${P}?lote=${lotes.length}&de=${lotes.length}`, { user: d.cookie, body: lotes[lotes.length - 1] });
  assert.equal(ultimo.status, 409, ultimo.text);
  assert.equal(contar(env, uidD).food_log, 300, "o lote repetido não gravou nada");
  for (const q of ["lote=0&de=1", "lote=3&de=2", "lote=x&de=2", "lote=1", "lote=100&de=100"]) assert.equal((await call(env, "POST", `${P}?${q}`, { user: d.cookie, body: lotes[0] })).status, 400, q);
  assert.equal(dump(env, uidB), antesB, "a conta B não mudou com os lotes");
});

test("formatos: espelho 1 (antigo) entra; formato desconhecido é recusado e nada muda", async () => {
  const { env, d, uidD } = await cenario();
  const s = sanitizarEspelho(exportCanario());
  assert.ok(s.ok);
  if (!s.ok) return;
  const v1: Record<string, unknown> = JSON.parse(JSON.stringify(s.espelho));
  for (const k of ["gerado_em", "versao_app", "contagens", ...NOVAS]) delete v1[k];
  v1.formato = "ciclo-espelho-1";
  const r = await call(env, "POST", P, { user: d.cookie, body: v1 });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.linhas.set_log, 3);
  assert.equal(contar(env, uidD).food_log, 0, "o espelho 1 não tem comida: a da conta foi substituída por nada");
  const antes = dump(env, uidD);
  for (const formato of ["ciclo-espelho-9", CANARIO]) {
    const x = await call(env, "POST", P, { user: d.cookie, body: { ...s.espelho, formato } });
    assert.equal(x.status, 400);
    assert.ok(!x.text.includes(CANARIO));
  }
  assert.equal(dump(env, uidD), antes);
});
