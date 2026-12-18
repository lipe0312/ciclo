// #443 A Evolução leva a academia de cada linha de e1RM e do "antes" (recorde de máquina e polia por academia, §2.6), só da conta
// que pergunta. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv } from "./fakes.ts";

const AGORA = Date.parse("2026-11-20T15:00:00Z");
const EX = "Cable_Seated_Lateral_Raise";
const SID = (n: number) => `6d2e3f40-5b6c-4d7e-8f80-a1b2c3d4e6${String(n).padStart(2, "0")}`;
const ok = async (p: Promise<{ status: number; text: string; data: any }>) => { const r = await p; assert.ok(r.status >= 200 && r.status < 300, `${r.status} ${r.text}`); return r; };

test("evolução: e1RM e 'antes' saem separados por academia, e a academia de outra conta não aparece", async (t) => {
  t.mock.method(Date, "now", () => AGORA);
  const env = makeEnv(), c = (u: string, m: string, p: string, body?: unknown) => call(env, m, p, { user: u, body });
  let n = 0;
  const sessao = async (user: string, date: string, gym: string | null, kg: number) => {
    const id = SID(++n);
    await ok(c(user, "POST", "/api/sessions", { id, date, plan: { name: "t", items: [] } }));
    const uid = env.DB.raw.prepare("SELECT user_id FROM session WHERE id = ?").get(id).user_id;
    if (gym) {
      env.DB.raw.prepare("INSERT OR IGNORE INTO gym (id, user_id, name, kind, created_at) VALUES (?, ?, ?, 'academia', 1)").run(gym, uid, `Academia ${gym}`);
      env.DB.raw.prepare("UPDATE session SET gym_id = ? WHERE id = ? AND user_id = ?").run(gym, id, uid);
    }
    env.DB.raw.prepare("INSERT INTO set_log (user_id, session_id, exercise_id, muscle, set_no, kg, reps, created_at) VALUES (?, ?, ?, 'ombro', 1, ?, 10, 1)").run(uid, id, EX, kg);
  };
  await sessao("ana", "2026-10-05", "gym-a-443", 20);
  await sessao("ana", "2026-10-06", "gym-b-443", 60);
  await sessao("ana", "2026-11-10", "gym-a-443", 30);
  await sessao("bia", "2026-10-07", "gym-bia-443", 90);
  const r = (await ok(c("ana", "GET", "/api/evolucao?de=2026-11&ate=2026-11"))).data.evolucao;
  const r1 = (x: number) => Math.round(x * 10) / 10;
  assert.deepEqual(r.e1rm.map((x: any) => [x.exerciseId, x.gymId, r1(x.e1rm)]), [[EX, "gym-a-443", 40]]);
  assert.deepEqual(r.recordeAntes.map((x: any) => [x.gymId, r1(x.e1rm)]).sort(), [["gym-a-443", 26.7], ["gym-b-443", 80]]);
});
