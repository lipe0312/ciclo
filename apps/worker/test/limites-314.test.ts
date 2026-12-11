// #314 Limites do histórico: o corte é por exercício E academia (nunca some um exercício nem a academia pedida) e o teto de
// exercícios do boot é documentado; sempre por conta (user_id). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EXERCISES, historicoPorLocal } from "@ciclo/core";
import { call, makeEnv } from "./fakes.ts";
import { sessoesDeCarga } from "../src/db.ts";

const MAQ = EXERCISES.filter((e: any) => historicoPorLocal(e.id)).map((e: any) => e.id as string);
const ok = async (p: Promise<{ status: number; text: string; data: any }>) => { const r = await p; assert.ok(r.status < 300, `${r.status} ${r.text}`); return r; };
const DIA = 864e5, T0 = Date.parse("2026-11-01T10:00:00Z");
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
async function conta(env: any, user: string, gyms = ["centro"]) {
  for (const g of gyms) await ok(call(env, "PUT", `/api/gyms/${g}`, { user, body: { name: `${user} ${g}`, equipment: ["extensora", "polia"] } }));
  return env.DB.raw.prepare("SELECT user_id AS id FROM gym WHERE name = ?").get(`${user} ${gyms[0]}`).id as string;
}
/** Insere direto no banco falso: `sessoes` sessões terminadas do exercício na academia, 12 séries cada. `ini` = dia (relativo a T0) da primeira. */
function enche(env: any, uid: string, ex: string, gym: string, sessoes: number, kg: (i: number) => number, ini = 0) {
  for (let i = 0; i < sessoes; i++) {
    const id = uuid(), st = T0 + ini * DIA + i * 3600e3, dia = new Date(st).toISOString().slice(0, 10);
    env.DB.raw.prepare("INSERT INTO session (id, user_id, date, gym_id, plan, started_at, finished_at) VALUES (?, ?, ?, ?, '{}', ?, ?)").run(id, uid, dia, gym, st, st + 36e5);
    for (let s = 1; s <= 12; s++) env.DB.raw.prepare("INSERT INTO set_log (user_id, session_id, exercise_id, muscle, set_no, kg, reps, created_at) VALUES (?, ?, ?, 'quad', ?, ?, 12, ?)").run(uid, id, ex, s, kg(i), st);
  }
}
const ultimas = async (env: any, user: string, ids: string[], q = "", n = 5) => (await ok(call(env, "GET", `/api/history/last?ids=${ids.join(",")}&n=${n}${q}`, { user }))).data;

test("/api/history/last: 20 exercícios de máquina em 3 academias passam de 5000 linhas e nenhum some", async () => {
  assert.ok(MAQ.length >= 20);
  const ids = MAQ.slice(0, 20), env = makeEnv(), uid = await conta(env, "ana", ["a", "b", "c"]);
  for (const ex of ids) for (const g of ["a", "b", "c"]) enche(env, uid, ex, g, 10, () => 30);
  // 20 × 3 × 10 sessões × 12 séries = 7200 linhas: o LIMIT 5000 antigo cortava os últimos exercícios da ordem
  const r = await ultimas(env, "ana", ids, "&gymId=a", 10);
  for (const ex of ids) assert.equal(r.history[ex].length, 10, `${ex} completo`);
});

test("/api/history/last: muitas sessões em outra academia não excluem a academia pedida", async () => {
  const env = makeEnv(), uid = await conta(env, "ana", ["a", "b"]), ex = MAQ[0];
  enche(env, uid, ex, "a", 1, () => 25, 0);
  enche(env, uid, ex, "b", 80, () => 60, 1);
  const r = await ultimas(env, "ana", [ex], "&gymId=a");
  assert.deepEqual(r.history[ex].map((s: any) => s[0].kg), [25], "a academia pedida tem a sua sessão");
  assert.equal(r.outra[ex], undefined, "não cai na estimativa de outra academia");
});

test("/api/history/last: o corte não vaza entre contas", async () => {
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia"), ex = MAQ[0];
  enche(env, a, ex, "centro", 3, () => 20); enche(env, b, ex, "centro", 30, () => 99.5, 10);
  const r = await ultimas(env, "ana", [ex], "&gymId=centro");
  assert.equal(r.history[ex].length, 3);
  assert.ok(!JSON.stringify(r).includes("99.5"), "nada da conta B");
});

test("boot: maxEx vale em cada consulta (janela e antiga): teto real 2 × maxEx, os mais recentes ficam; só da própria conta", async () => {
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  const [X, Y, V] = MAQ;
  enche(env, a, X, "centro", 1, () => 10, 0);    // na janela, mais antigo
  enche(env, a, Y, "centro", 1, () => 20, 5);    // na janela, mais recente
  enche(env, a, V, "centro", 1, () => 30, -300); // antes da janela
  enche(env, b, MAQ[3], "centro", 1, () => 77.5, 8);
  const por = await sessoesDeCarga(env, a, null, "2026-11-20", 3, 1);
  assert.deepEqual([...por.keys()].sort(), [V, Y].sort(), "1 na janela (o mais recente) + 1 antigo: 2 × maxEx");
  assert.ok(!JSON.stringify([...por]).includes("77.5"));
  assert.equal((await sessoesDeCarga(env, a, null, "2026-11-20")).size, 3, "no teto padrão nada some");
});
