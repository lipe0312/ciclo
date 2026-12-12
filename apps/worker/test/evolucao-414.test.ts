// #414 A Evolução usa o mesmo filtro de série que vale para recorde do core (≥ 2,5 kg, 1 a 12 reps, sem tempo),
// no período e no "antes". Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv } from "./fakes.ts";

const AGORA = Date.parse("2026-11-20T15:00:00Z");
const EX = "Cable_Seated_Lateral_Raise";
const SID = (n: number) => `5c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d5${String(n).padStart(2, "0")}`;
const ok = async (p: Promise<{ status: number; text: string; data: any }>) => { const r = await p; assert.ok(r.status >= 200 && r.status < 300, `${r.status} ${r.text}`); return r; };

test("evolução: e1RM e recorde de antes só com série que vale (1 kg × 1, 0,5 kg × 8, 13 reps e tempo ficam fora)", async (t) => {
  t.mock.method(Date, "now", () => AGORA);
  const env = makeEnv(), c = (m: string, p: string, body?: unknown) => call(env, m, p, { user: "ana", body });
  const sessao = async (n: number, date: string, sets: [number, number][]) => {
    await ok(c("POST", "/api/sessions", { id: SID(n), date, plan: { name: "t", items: [] } }));
    for (const [i, [kg, reps]] of sets.entries()) await ok(c("POST", `/api/sessions/${SID(n)}/sets`, { exerciseId: EX, setNo: i + 1, kg, reps }));
  };
  await sessao(1, "2026-10-05", [[0.5, 8], [1, 1], [60, 13], [20, 10]]); // antes do período: só 20 × 10 vale (26,7)
  await sessao(2, "2026-11-10", [[1, 1], [0.5, 8], [30, 10]]); // no período: só 30 × 10 vale (40,0)
  const r = (await ok(c("GET", "/api/evolucao?de=2026-11&ate=2026-11"))).data.evolucao;
  assert.deepEqual(r.e1rm.map((x: any) => [x.exerciseId, Math.round(x.e1rm * 10) / 10]), [[EX, 40]]);
  assert.deepEqual(r.recordeAntes.map((x: any) => [x.exerciseId, Math.round(x.e1rm * 10) / 10]), [[EX, 26.7]]);
});
