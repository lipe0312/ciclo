// #701 Worker real sobre D1 em memória: "Treinei" marcado e depois uma série registrada no mesmo dia não derrubam o fechamento
// da semana (vale o maior entre o planejado e o registrado). Terminar sem "Treinei" segue valendo o registrado. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv, mcp } from "./fakes.ts";

const SEG = "2026-11-16", TER = "2026-11-17";
const EQ = ["halteres", "banco", "polia", "barra", "puxador", "legpress", "extensora", "flexora"];
const PERFIL = { level: 0, priorities: [], minutes: 60, daysTarget: 2, daysUsual: ["seg", "qui"], prefs: {}, pinned: {}, avoid: [], goal: { statement: "objetivo fictício" } };
const em = (t: any, dia: string) => t.mock.method(Date, "now", () => Date.parse(`${dia}T13:00:00Z`));

async function conta(env: any, user: string) {
  const c = async (m: string, p: string, body?: unknown) => { const r = await call(env, m, p, { user, body }); assert.ok(r.status === 200 || r.status === 201, `${m} ${p}: ${r.status}`); return r.data; };
  await c("PUT", "/api/profile", { data: PERFIL });
  await c("PUT", "/api/gyms/acad1", { name: "Academia Exemplo", equipment: EQ });
  const semana = async (d: string) => (await c("GET", `/api/week?date=${d}`)).week;
  /** Uma série do 1º exercício do plano de segunda, numa sessão terminada. */
  const umaSerie = async (plan: any) => {
    const s = await c("POST", "/api/sessions", { date: SEG, plan });
    await c("POST", `/api/sessions/${s.id}/sets`, { exerciseId: plan.items[0].exerciseId, setNo: 1, kg: 20, reps: 10 });
    await c("POST", `/api/sessions/${s.id}/finish`, { feedback: {} });
  };
  return { c, semana, umaSerie };
}

test("Treinei + 1 série no dia planejado: o fechamento não cai; só Terminar com 1 série vale o registrado", async (t) => {
  em(t, SEG);
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  const planoA = (await a.semana(SEG)).days[0].plan, planoB = (await b.semana(SEG)).days[0].plan;
  em(t, TER);
  await a.c("PUT", `/api/attendance/${SEG}`, { status: "fui" });
  const soTreinei = (await a.semana(TER)).closePct;
  assert.equal(soTreinei, 100, "Treinei sem série credita o planejado");
  await a.umaSerie(planoA);
  const comSerie = await a.semana(TER);
  assert.ok(comSerie.closePct >= soTreinei, `registrar 1 série derrubou de ${soTreinei}% para ${comSerie.closePct}%`);
  assert.equal(comSerie.days[0].status, "feito");
  // bia não marcou Treinei: Terminar grava a presença do treino e o registrado é a verdade (como antes)
  await b.umaSerie(planoB);
  const soTerminar = await b.semana(TER);
  assert.ok(soTerminar.closePct < soTreinei, `${soTerminar.closePct}%`);
});

test("registro pelo Chat e depois Treinei pelo Diário, com série parcial: o fechamento não cai", async (t) => {
  em(t, SEG);
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  const plano = (await b.semana(SEG)).days[0].plan;
  await a.semana(SEG);
  em(t, TER);
  await a.c("PUT", `/api/attendance/${SEG}`, { status: "fui" });
  const soTreinei = (await a.semana(TER)).closePct;
  const token = (await b.c("POST", "/api/account/tokens", { label: "teste" })).token as string;
  const r = await mcp(env, token, "ciclo_treino_registrar", { date: SEG, exercicioId: plano.items[0].exerciseId, series: [{ kg: 20, reps: 10 }] });
  assert.equal(r.status, 200, r.text); assert.ok(!r.data.result.isError, r.text);
  const soRegistro = (await b.semana(TER)).closePct;
  assert.ok(soRegistro < soTreinei, "só o registro: vale o registrado");
  await b.c("PUT", `/api/checkout/${SEG}`, { trained: true });
  const depois = (await b.semana(TER)).closePct;
  assert.ok(depois >= soTreinei, `Treinei pelo Diário depois do registro ficou em ${depois}% (só Treinei: ${soTreinei}%)`);
});
