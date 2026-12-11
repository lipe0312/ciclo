// #314 Limites do histórico: o corte é por EXERCÍCIO (nunca some um exercício inteiro calado) e o teto de exercícios do boot é
// documentado; sempre por conta (user_id). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv } from "./fakes.ts";
import { TETO_SESSOES_POR_EX, sessoesDeCarga } from "../src/db.ts";

const A = "Cable_Crossover", Z = "Leg_Extensions"; // A vem antes de Z na ordem alfabética (o ORDER BY antigo cortava o fim)
const ok = async (p: Promise<{ status: number; text: string; data: any }>) => { const r = await p; assert.ok(r.status < 300, `${r.status} ${r.text}`); return r; };
const DIA = 864e5, T0 = Date.parse("2026-11-01T10:00:00Z");
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
async function conta(env: any, user: string) {
  await ok(call(env, "PUT", "/api/gyms/centro", { user, body: { name: `${user} centro`, equipment: ["extensora", "polia"] } }));
  return env.DB.raw.prepare("SELECT user_id AS id FROM gym WHERE name = ?").get(`${user} centro`).id as string;
}
/** Insere direto no banco falso: `sessoes` sessões terminadas do exercício, 12 séries cada. */
function enche(env: any, uid: string, ex: string, sessoes: number, kg: (i: number) => number, ini = 0) {
  for (let i = 0; i < sessoes; i++) {
    const id = uuid(), st = T0 + ini * DIA + i * 3600e3, dia = new Date(st).toISOString().slice(0, 10);
    env.DB.raw.prepare("INSERT INTO session (id, user_id, date, gym_id, plan, started_at, finished_at) VALUES (?, ?, ?, 'centro', '{}', ?, ?)").run(id, uid, dia, st, st + 36e5);
    for (let s = 1; s <= 12; s++) env.DB.raw.prepare("INSERT INTO set_log (user_id, session_id, exercise_id, muscle, set_no, kg, reps, created_at) VALUES (?, ?, ?, 'quad', ?, ?, 12, ?)").run(uid, id, ex, s, kg(i), st);
  }
}
const ultimas = async (env: any, user: string, ids: string[], q = "") => (await ok(call(env, "GET", `/api/history/last?ids=${ids.join(",")}&n=5${q}`, { user }))).data;

test("/api/history/last: um exercício com muita sessão não tira o seguinte da resposta e traz as mais recentes", async () => {
  const env = makeEnv(), uid = await conta(env, "ana");
  enche(env, uid, A, TETO_SESSOES_POR_EX + 20, (i) => 20 + i); // passa do teto por exercício
  enche(env, uid, Z, 3, () => 40, 1);
  const r = await ultimas(env, "ana", [A, Z], "&gymId=centro");
  assert.equal(r.history[Z].length, 3, "o exercício que vem depois na ordem não some calado");
  assert.equal(r.history[A].length, 5);
  assert.equal(r.history[A][0][0].kg, 20 + TETO_SESSOES_POR_EX + 19, "a mais recente primeiro");
});

test("/api/history/last: o corte por exercício não vaza entre contas", async () => {
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  enche(env, a, A, 3, () => 20); enche(env, b, A, TETO_SESSOES_POR_EX + 5, () => 99.5, 10);
  const r = await ultimas(env, "ana", [A]);
  assert.equal(r.history[A].length, 3);
  assert.ok(!JSON.stringify(r).includes("99.5"), "nada da conta B");
});

test("boot: o teto de exercícios (maxEx) deixa de fora o treinado há mais tempo, nunca o recente, e só da própria conta", async () => {
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  enche(env, a, A, 1, () => 10, 0);   // o mais antigo
  enche(env, a, Z, 1, () => 20, 5);   // o mais recente
  enche(env, b, "Dumbbell_Bicep_Curl", 1, () => 77.5, 8);
  const por = await sessoesDeCarga(env, a, null, "2026-11-20", 3, 1);
  assert.deepEqual([...por.keys()], [Z], "com teto 1 fica o exercício de treino mais recente");
  assert.ok(!JSON.stringify([...por]).includes("77.5"));
  const todos = await sessoesDeCarga(env, a, null, "2026-11-20");
  assert.deepEqual([...todos.keys()].sort(), [A, Z].sort(), "no teto padrão nada some");
});
