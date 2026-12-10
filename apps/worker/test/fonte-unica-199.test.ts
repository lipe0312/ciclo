// #199 Fonte única dos registros do dia, no Worker real (D1 em memória): a migration 0251 move as cópias antigas para a
// tabela dona (presença → attendance, cardio → cardio_log) sem apagar registro e com a regra do core para as divergências;
// depois, Diário, Hoje, Evolução e MCP mostram o mesmo número para o mesmo dia, e a outra conta nunca entra na conta.
// Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { presencaUnificada } from "@ciclo/core";
import { call, fakeD1, makeEnv, mcp } from "./fakes.ts";

const MIG = "0251_199_fonte_unica_dia.sql";
const D = ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13", "2026-11-14"];

test("migration: presença e cardio antigos (duplicados e divergentes) vão para a tabela dona, por conta, sem perder registro", () => {
  const DB = fakeD1(MIG), db = DB.raw;
  for (const u of ["ana", "bia"]) db.prepare("INSERT INTO user (id, email, created_at) VALUES (?, ?, 1)").run(u, `${u}@example.invalid`);
  const co = db.prepare("INSERT INTO checkout (user_id, date, trained, cardio_json, water_ml, source, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)");
  const att = db.prepare("INSERT INTO attendance (user_id, date, status, reason, source, updated_at) VALUES (?, ?, ?, ?, ?, ?)");
  const ca = db.prepare("INSERT INTO cardio_log (user_id, id, date, type, minutes, intensity, created_at) VALUES (?, ?, ?, ?, ?, ?, 1)");
  // presença: [checkout.trained, updated_at] × [attendance status, source, updated_at]
  const casos: [string, number | null, number, [string, string, number] | null][] = [
    [D[0], 1, 5, null], // só no checkout
    [D[1], 0, 9, ["folga", "app", 1]], // compatível
    [D[2], 0, 9, ["fui", "fim", 1]], // treino gravado vence
    [D[3], 0, 9, ["fui", "app", 1]], // divergente: o checkout é mais recente
    [D[4], 1, 1, ["nao_fui", "claude", 9]], // divergente: a presença é mais recente
    [D[5], null, 5, ["fui", "app", 1]], // checkout sem resposta
  ];
  const cardio: Record<string, string | null> = {
    [D[0]]: JSON.stringify({ type: "Rope_Jumping", minutes: 30, steps: 5000 }), // linha ck apagada da lista: volta
    [D[1]]: JSON.stringify({ type: "Trail_Running_Walking", minutes: 40, intensity: "zona2" }), // diverge da ck: a ck vence
    [D[2]]: JSON.stringify({ steps: 8000 }), [D[3]]: null, [D[4]]: null, [D[5]]: null,
  };
  for (const [d, trained, up, a] of casos) {
    co.run("ana", d, trained, cardio[d], 2000, "app", up);
    if (a) att.run("ana", d, a[0], "motivo fictício", a[1], a[2]);
  }
  ca.run("ana", `ck-${D[1]}`, D[1], "Trail_Running_Walking", 35, "moderado");
  ca.run("ana", "treino-1", D[0], "Running_Treadmill", 25, "zona2");
  // a Bia tem o mesmo dia com outra resposta: nada dela pode virar presença ou cardio da Ana (e vice-versa)
  co.run("bia", D[3], 1, JSON.stringify({ type: "Rope_Jumping", minutes: 12 }), 7700, "resumo", 2);
  db.exec(readFileSync(new URL(`../migrations/${MIG}`, import.meta.url), "utf8"));

  const presenca = db.prepare("SELECT status, source, updated_at FROM attendance WHERE user_id = ? AND date = ?");
  for (const [d, trained, up, a] of casos) {
    const esperado = presencaUnificada(a && { status: a[0] as "fui", source: a[1], updatedAt: a[2] }, { trained: trained == null ? null : trained === 1, source: "app", updatedAt: up });
    const r = presenca.get("ana", d) as { status: string; source: string; updated_at: number } | undefined;
    assert.deepEqual(r && { status: r.status, source: r.source, updatedAt: r.updated_at }, esperado ?? undefined, `ana ${d}`);
  }
  assert.deepEqual({ ...presenca.get("bia", D[3]) }, { status: "fui", source: "resumo", updated_at: 2 });
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM attendance WHERE user_id = 'bia'").get()!.n, 1);
  assert.equal(db.prepare("SELECT reason FROM attendance WHERE user_id = 'ana' AND date = ?").get(D[3])!.reason, null, "o motivo da presença trocada sai");
  assert.equal(db.prepare("SELECT reason FROM attendance WHERE user_id = 'ana' AND date = ?").get(D[2])!.reason, "motivo fictício");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM checkout WHERE trained IS NOT NULL").get()!.n, 0, "a cópia sai do checkout");

  const linhas = db.prepare("SELECT user_id, id, date, type, minutes, intensity FROM cardio_log ORDER BY user_id, date, id").all().map((r) => ({ ...r }));
  assert.deepEqual(linhas, [
    { user_id: "ana", id: `ck-${D[0]}`, date: D[0], type: "Rope_Jumping", minutes: 30, intensity: "moderado" },
    { user_id: "ana", id: "treino-1", date: D[0], type: "Running_Treadmill", minutes: 25, intensity: "zona2" },
    { user_id: "ana", id: `ck-${D[1]}`, date: D[1], type: "Trail_Running_Walking", minutes: 35, intensity: "moderado" },
    { user_id: "bia", id: `ck-${D[3]}`, date: D[3], type: "Rope_Jumping", minutes: 12, intensity: "moderado" },
  ]);
  const json = db.prepare("SELECT date, cardio_json, water_ml FROM checkout WHERE user_id = 'ana' ORDER BY date").all().map((r) => [r.date, r.cardio_json, r.water_ml]);
  assert.deepEqual(json, [[D[0], '{"steps":5000}', 2000], [D[1], null, 2000], [D[2], '{"steps":8000}', 2000], [D[3], null, 2000], [D[4], null, 2000], [D[5], null, 2000]]);
  // UNIQUE: um cardio do checkout e uma presença por conta e dia
  assert.throws(() => ca.run("ana", `ck-${D[0]}-2`, D[0], "Rope_Jumping", 5, "moderado"), /UNIQUE/);
  assert.throws(() => att.run("ana", D[0], "fui", null, "app", 1), /UNIQUE|PRIMARY/);
  ca.run("ana", "treino-2", D[0], "Running_Treadmill", 10, "zona2"); // o do treino pode ser mais de um no dia
  db.close();
});

// ---------- o mesmo número em todo lugar ----------
const HOJE = "2026-11-12"; // quinta
const conta = async (env: ReturnType<typeof makeEnv>, user: string) => {
  const ok = async (m: string, p: string, body?: unknown) => { const r = await call(env, m, p, { user, body }); assert.ok(r.status < 300, `${m} ${p}: ${r.status} ${r.text}`); return r.data; };
  const token = (await ok("POST", "/api/account/tokens", { label: "teste" })).token as string;
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await mcp(env, token, name, args);
    assert.ok(!r.data.result.isError, r.text);
    return JSON.parse(r.data.result.content[0].text);
  };
  return { ok, tool };
};

test("Diário, Hoje, Evolução e MCP: mesma presença, cardio, água, sono e comida no dia; a outra conta não entra (falha sem user_id)", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${HOJE}T15:00:00Z`));
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  await a.ok("PUT", `/api/checkout/${HOJE}`, { trained: true, cardio: { type: "Rope_Jumping", minutes: 20, steps: 7000 }, waterMl: 2500 });
  await a.ok("POST", "/api/cardio", { date: HOJE, type: "Running_Treadmill", minutes: 25, intensity: "zona2" });
  await a.ok("PUT", `/api/checkin/${HOJE}`, { sleepH: 8, energy: 2, soreness: 0, stress: 1, food: 0 });
  await a.ok("POST", "/api/food", { date: HOJE, text: "almoço fictício", kcal: 600, protein: 40, meal: "almoco" });
  // a Bia, no mesmo dia, com outra ordem de grandeza e outra resposta
  await b.ok("PUT", `/api/checkout/${HOJE}`, { trained: false, cardio: { type: "Rope_Jumping", minutes: 33 }, waterMl: 7700 });
  await b.ok("POST", "/api/cardio", { date: HOJE, type: "Running_Treadmill", minutes: 77, intensity: "zona2" });
  await b.ok("PUT", `/api/checkin/${HOJE}`, { sleepH: 5, energy: 1, soreness: 2, stress: 3, food: -1 });
  await b.ok("POST", "/api/food", { date: HOJE, text: "festa fictícia", kcal: 4321, protein: 10, meal: "almoco" });

  const ler = async () => {
    const dia = (await a.ok("GET", `/api/diario?from=${HOJE}&to=${HOJE}`)).checkouts[0];
    const home = (await a.ok("GET", `/api/home?date=${HOJE}`)).home;
    const evo = (await a.ok("GET", "/api/evolucao?de=2026-11&ate=2026-11")).evolucao;
    const estado = await a.tool("ciclo_estado", { date: HOJE });
    const diario = (await a.tool("ciclo_diario", { from: HOJE, to: HOJE })).checkouts[0];
    return { dia, home, evo, estado, diario };
  };
  let { dia, home, evo, estado, diario } = await ler();
  // presença: o Treinou? do Diário é a presença que Hoje, Evolução e MCP contam
  assert.equal(dia.trained, true);
  assert.equal(diario.trained, true);
  assert.deepEqual(evo.presenca, [{ date: HOJE, status: "fui" }]);
  assert.deepEqual(estado.presenca.map((p: any) => [p.date, p.status]), [[HOJE, "fui"]]);
  assert.equal(home.treino.semana.atual.dias, 1);
  // cardio: o do checkout (20) é uma linha de cardio_log; o total do dia (20 + 25) é o mesmo em todo lugar
  assert.deepEqual(dia.cardio, { type: "Rope_Jumping", minutes: 20, intensity: "moderado", steps: 7000 });
  assert.deepEqual(diario.cardio, dia.cardio);
  assert.deepEqual(evo.cardio, [{ date: HOJE, minutes: 45 }]);
  assert.equal(home.treino.semana.atual.cardioMin, 45);
  assert.equal(home.series.cardio.at(-1), 45);
  assert.equal(estado.saude.cardioMin, 45);
  // água e sono
  assert.equal(dia.waterMl, 2500); assert.equal(diario.waterMl, 2500);
  assert.deepEqual(evo.agua, [{ date: HOJE, litros: 2.5 }]);
  assert.equal(home.medias.find((m: any) => m.id === "agua").media, 2.5);
  assert.match(estado.saude.texto, /água 2500 ml\/dia/);
  assert.deepEqual(evo.sono, [{ date: HOJE, horas: 8 }]);
  assert.equal(home.medias.find((m: any) => m.id === "sono").media, 8);
  assert.equal(estado.saude.sonoMedio, 8);
  // comida: o total do dia
  assert.equal(home.comida.hoje.kcal, 600);
  assert.equal(evo.refeicoes.filter((x: any) => x.date === HOJE).reduce((s: number, x: any) => s + x.kcal, 0), 600);

  // apagar o cardio do checkout da lista de cardio: some do Diário e de todos os totais de uma vez
  await a.ok("DELETE", `/api/cardio/ck-${HOJE}`);
  ({ dia, home, evo, estado } = await ler());
  assert.deepEqual(dia.cardio, { steps: 7000 });
  assert.deepEqual(evo.cardio, [{ date: HOJE, minutes: 25 }]);
  assert.equal(home.treino.semana.atual.cardioMin, 25);
  assert.equal(estado.saude.cardioMin, 25);

  // "Treinei"/"Não treinei" da Semana e o Treinou? do Diário são a mesma resposta
  await a.ok("PUT", `/api/checkout/${HOJE}`, { trained: false, waterMl: 2500 });
  ({ dia, evo, estado } = await ler());
  assert.equal(dia.trained, false);
  assert.deepEqual(evo.presenca, [{ date: HOJE, status: "nao_fui" }]);
  assert.deepEqual(estado.faltas.faltas.map((f: any) => f.date), [HOJE]);

  // a resposta da Ana parte da presença DELA: a folga da Bia num dia vazio da Ana não muda nada
  const QUA = "2026-11-11";
  await b.ok("PUT", `/api/attendance/${QUA}`, { status: "folga" });
  await a.ok("PUT", `/api/checkout/${QUA}`, { trained: false });
  await a.ok("POST", "/api/diario/resumo", { dias: [{ date: "2026-11-10", trained: true }] });
  const semana = (await a.ok("GET", "/api/evolucao?de=2026-11&ate=2026-11")).evolucao.presenca.map((p: any) => [p.date, p.status]).sort();
  assert.deepEqual(semana, [["2026-11-10", "fui"], [QUA, "nao_fui"], [HOJE, "nao_fui"]]);

  // a Bia vê só os dela
  const bd = (await b.ok("GET", `/api/diario?from=${HOJE}&to=${HOJE}`)).checkouts[0];
  assert.equal(bd.trained, false);
  assert.equal(bd.cardio.minutes, 33);
  assert.equal((await b.tool("ciclo_estado", { date: HOJE })).saude.cardioMin, 110);
});
