// #414 A Evolução usa o mesmo filtro de série que vale para recorde do core (≥ 2,5 kg, reps inteiro de 1 a 12, sem tempo),
// no período e no "antes". Cada filtro tem um caso que falha sem ele. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv } from "./fakes.ts";

const AGORA = Date.parse("2026-11-20T15:00:00Z");
const EX = "Cable_Seated_Lateral_Raise";
const SID = (n: number) => `5c1d2e3f-4a5b-4c6d-8e7f-90a1b2c3d5${String(n).padStart(2, "0")}`;
const ok = async (p: Promise<{ status: number; text: string; data: any }>) => { const r = await p; assert.ok(r.status >= 200 && r.status < 300, `${r.status} ${r.text}`); return r; };
// série que não vale, cada uma sozinha num exercício: sem o filtro dela o exercício apareceria na Evolução
const INVALIDAS: Record<string, { kg: number; reps: number; segundos?: number }> = {
  kgBaixo: { kg: 2, reps: 10 }, kgMeio: { kg: 0.5, reps: 8 }, repsAltas: { kg: 60, reps: 13 }, repsZero: { kg: 50, reps: 0 },
  repsFracionada: { kg: 40, reps: 8.5 }, porTempo: { kg: 50, reps: 10, segundos: 30 },
};

test("evolução: e1RM e recorde de antes só com série que vale (carga baixa, reps fora de 1 a 12, fracionada e tempo ficam fora)", async (t) => {
  t.mock.method(Date, "now", () => AGORA);
  const env = makeEnv(), c = (m: string, p: string, body?: unknown) => call(env, m, p, { user: "ana", body });
  let n = 0;
  const sessao = async (date: string, sets: [string, number, number, number?][]) => {
    const id = SID(++n);
    await ok(c("POST", "/api/sessions", { id, date, plan: { name: "t", items: [] } }));
    const uid = env.DB.raw.prepare("SELECT user_id FROM session WHERE id = ?").get(id).user_id;
    sets.forEach(([ex, kg, reps, seg], i) => env.DB.raw.prepare("INSERT INTO set_log (user_id, session_id, exercise_id, muscle, set_no, kg, reps, segundos, created_at) VALUES (?, ?, ?, 'ombro', ?, ?, ?, ?, 1)").run(uid, id, ex, i + 1, kg, reps, seg ?? null));
  };
  const lixo = (data: string) => Object.entries(INVALIDAS).map(([k, s]): [string, number, number, number?] => [`Invalida_${k}_${data}`, s.kg, s.reps, s.segundos]);
  // antes do período: só 20 × 10 vale (26,7); no período: só 30 × 10 vale (40,0). Séries que venceriam o MAX ficam fora (100 × 12 por tempo, 100 × 13).
  await sessao("2026-10-05", [[EX, 20, 10], [EX, 100, 13], [EX, 100, 12, 30], [EX, 1, 1], ...lixo("antes")]);
  await sessao("2026-11-10", [[EX, 30, 10], [EX, 100, 13], [EX, 100, 12, 30], [EX, 100, 8.5], [EX, 1, 1], ...lixo("periodo")]);
  const r = (await ok(c("GET", "/api/evolucao?de=2026-11&ate=2026-11"))).data.evolucao;
  assert.deepEqual(r.e1rm.map((x: any) => [x.exerciseId, Math.round(x.e1rm * 10) / 10]), [[EX, 40]]);
  assert.deepEqual(r.recordeAntes.map((x: any) => [x.exerciseId, Math.round(x.e1rm * 10) / 10]), [[EX, 26.7]]);
});
