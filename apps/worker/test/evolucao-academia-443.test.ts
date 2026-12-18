// #443 A Evolução leva a academia de cada linha de e1RM e do "antes" (recorde de máquina e polia por academia, §2.6) e marca os
// personalizados de máquina/polia (`porLocal`), só da conta que pergunta. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EQUIPMENT } from "@ciclo/core";
import { call, makeEnv } from "./fakes.ts";

const AGORA = Date.parse("2026-11-20T15:00:00Z");
const EX = "Cable_Seated_Lateral_Raise", CUS = "cus_maq0000000443", CUS_LIVRE = "cus_livre000000443";
const MAQ = EQUIPMENT.find((e) => e.cat === "maquinas")!.id, LIVRE = EQUIPMENT.find((e) => e.cat !== "maquinas" && e.cat !== "cabos" && e.cat !== "cardio")!.id;
const SID = (n: number) => `6d2e3f40-5b6c-4d7e-8f80-a1b2c3d4e6${String(n).padStart(2, "0")}`;
const ok = async (p: Promise<{ status: number; text: string; data: any }>) => { const r = await p; assert.ok(r.status >= 200 && r.status < 300, `${r.status} ${r.text}`); return r; };
const r1 = (x: number) => Math.round(x * 10) / 10;

function montar(t: { mock: { method: (o: object, n: string, f: () => number) => void } }) {
  t.mock.method(Date, "now", () => AGORA);
  const env = makeEnv(), c = (u: string, m: string, p: string, body?: unknown) => call(env, m, p, { user: u, body });
  let n = 0;
  const sessao = async (user: string, date: string, gym: string | null, series: [string, number][]) => {
    const id = SID(++n);
    await ok(c(user, "POST", "/api/sessions", { id, date, plan: { name: "t", items: [] } }));
    let uid = env.DB.raw.prepare("SELECT user_id FROM session WHERE id = ?").get(id)?.user_id as string | undefined;
    if (!uid) { // a API junta duas sessões do mesmo dia: a 2ª (outra academia) entra direto, como lançamento retroativo
      uid = env.DB.raw.prepare("SELECT user_id FROM session WHERE date = ? ORDER BY rowid LIMIT 1").get(date).user_id as string;
      env.DB.raw.prepare("INSERT INTO session (id, user_id, date, plan, started_at) VALUES (?, ?, ?, '{\"name\":\"t\",\"items\":[]}', 2)").run(id, uid, date);
    }
    if (gym) {
      env.DB.raw.prepare("INSERT OR IGNORE INTO gym (id, user_id, name, kind, created_at) VALUES (?, ?, ?, 'academia', 1)").run(gym, uid, `Academia ${gym}`);
      env.DB.raw.prepare("UPDATE session SET gym_id = ? WHERE id = ? AND user_id = ?").run(gym, id, uid);
    }
    series.forEach(([ex, kg], i) => env.DB.raw.prepare("INSERT INTO set_log (user_id, session_id, exercise_id, muscle, set_no, kg, reps, created_at) VALUES (?, ?, ?, 'ombro', ?, ?, 10, 1)").run(uid, id, ex, i + 1, kg));
  };
  return { env, c, sessao };
}

test("evolução: e1RM e 'antes' saem separados por academia, com duas academias no MESMO dia; a academia de outra conta não aparece", async (t) => {
  const { c, sessao } = montar(t);
  await sessao("ana", "2026-10-05", "gym-a-443", [[EX, 20]]);
  await sessao("ana", "2026-10-06", "gym-b-443", [[EX, 60]]);
  // mesmo dia, duas academias: sem `s.gym_id` no GROUP BY elas virariam uma linha só
  await sessao("ana", "2026-11-10", "gym-a-443", [[EX, 30]]);
  await sessao("ana", "2026-11-10", "gym-b-443", [[EX, 45]]);
  await sessao("bia", "2026-10-07", "gym-bia-443", [[EX, 90]]);
  const r = (await ok(c("ana", "GET", "/api/evolucao?de=2026-11&ate=2026-11"))).data.evolucao;
  assert.deepEqual(r.e1rm.map((x: any) => [x.date, x.exerciseId, x.gymId, r1(x.e1rm)]).sort(), [["2026-11-10", EX, "gym-a-443", 40], ["2026-11-10", EX, "gym-b-443", 60]]);
  assert.deepEqual(r.recordeAntes.map((x: any) => [x.gymId, r1(x.e1rm)]).sort(), [["gym-a-443", 26.7], ["gym-b-443", 80]]);
  assert.ok(!JSON.stringify(r).includes("gym-bia-443"));
});

test("evolução: o máximo antigo por exercício e academia nunca é cortado (muitos exercícios no 'antes')", async (t) => {
  const { c, sessao } = montar(t);
  const muitos = Array.from({ length: 1200 }, (_, i): [string, number] => [`Exercicio_Ficticio_${i}`, 20 + (i % 7)]);
  await sessao("ana", "2026-01-05", "gym-a-443", muitos);
  await sessao("ana", "2026-01-06", "gym-a-443", [[EX, 99]]); // o último na ordem do GROUP BY: um corte o perderia
  const r = (await ok(c("ana", "GET", "/api/evolucao?de=2026-11&ate=2026-11"))).data.evolucao;
  assert.equal(r.recordeAntes.length, 1201);
  assert.equal(r1(r.recordeAntes.find((x: any) => x.exerciseId === EX).e1rm), 132);
});

test("evolução: `porLocal` traz só os personalizados de máquina ou polia da própria conta", async (t) => {
  const { env, c, sessao } = montar(t);
  await sessao("ana", "2026-10-05", null, [[EX, 20]]);
  await sessao("bia", "2026-10-05", null, [[EX, 20]]);
  const uids = env.DB.raw.prepare("SELECT DISTINCT user_id FROM session ORDER BY rowid").all().map((x: any) => x.user_id) as string[];
  const [ana, bia] = uids;
  const ins = (uid: string, id: string, ap: string, nome: string) => env.DB.raw.prepare("INSERT INTO exercicio_personalizado (user_id, id, nome, musculo, aparelho, descricao, criado_por, created_at, updated_at) VALUES (?, ?, ?, 'ombro', ?, 'descrição fictícia', 'usuario', 1, 1)").run(uid, id, nome, ap);
  ins(ana, CUS, MAQ, "Máquina fictícia"); ins(ana, CUS_LIVRE, LIVRE, "Livre fictício"); ins(bia, "cus_da_bia000000443", MAQ, "Da Bia");
  const r = (await ok(c("ana", "GET", "/api/evolucao?de=2026-11&ate=2026-11"))).data.evolucao;
  assert.deepEqual(r.porLocal, [CUS]);
});
