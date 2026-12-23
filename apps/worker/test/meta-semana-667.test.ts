// #667 Worker real sobre D1 em memória: a meta da semana cabe na rotina, nasce com a semana, segue nas versões, é a mesma no
// contexto da IA e não depende de outra conta. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv, mcp } from "./fakes.ts";

const SEG = "2026-11-16", TER = "2026-11-17", QUA = "2026-11-18";
const EQ = ["halteres", "banco", "polia", "barra", "puxador", "legpress", "extensora", "flexora"];
const PERFIL = { level: 0, priorities: [], minutes: 60, daysTarget: 2, daysUsual: ["seg", "qui"], prefs: {}, pinned: {}, avoid: [], goal: { statement: "objetivo fictício" } };
const em = (t: any, dia: string) => t.mock.method(Date, "now", () => Date.parse(`${dia}T13:00:00Z`));
const soma = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

async function conta(env: any, user: string) {
  const c = async (m: string, p: string, body?: unknown) => { const r = await call(env, m, p, { user, body }); assert.ok(r.status === 200 || r.status === 201, `${m} ${p}: ${r.status}`); return r.data; };
  await c("PUT", "/api/profile", { data: PERFIL });
  await c("PUT", "/api/gyms/acad1", { name: "Academia Exemplo", equipment: EQ });
  const semana = async (d: string) => (await c("GET", `/api/week?date=${d}`)).week;
  return { c, semana };
}
async function contextoIA(env: any, a: Awaited<ReturnType<typeof conta>>, date: string) {
  const { token } = await a.c("POST", "/api/account/tokens", { label: "teste" });
  const r = await mcp(env, token, "ciclo_contexto", { pedido: "tempo", date });
  assert.equal(r.status, 200, r.text);
  return JSON.parse(r.data.result.content[0].text).volume as Record<string, string>;
}

test("a meta cabe em 2 × 60 min, segue nas versões e o contexto da IA mostra a mesma", async (t) => {
  em(t, SEG);
  const env = makeEnv(), a = await conta(env, "ana"), w = await a.semana(SEG);
  assert.ok(soma(w.meta.series) > 0 && soma(w.meta.series) <= 40, `${soma(w.meta.series)}`);
  assert.ok(soma(w.targets) > soma(w.meta.series), "o alvo recomendado não muda");
  assert.equal(w.closePct, 100);
  for (const [m, linha] of Object.entries(await contextoIA(env, a, SEG))) assert.ok(linha.startsWith(`0/${w.meta.series[m]} `), `${m}: ${linha}`);
  // extra e falta: versão nova, mesma meta
  await a.c("POST", `/api/week/day/${TER}`, { action: "extra", today: SEG });
  const x = await a.semana(SEG);
  assert.ok(x.version > w.version);
  assert.deepEqual(x.meta, w.meta);
  const f = (await a.c("POST", `/api/week/day/${SEG}`, { action: "falta", resposta: "nao_fui", today: TER })).week;
  assert.deepEqual(f.meta, w.meta);
  assert.ok(f.closePct < 100);
  // rotina nova + regenerar: a meta se refaz
  await a.c("PATCH", "/api/profile", { data: { daysTarget: 4, daysUsual: ["seg", "qua", "qui", "sab"] } });
  assert.deepEqual((await a.semana(TER)).meta, w.meta, "mudar o perfil sem refazer a semana não mexe na meta");
  await a.c("POST", "/api/week/regenerate", { date: TER, reset: true, apply: true });
  assert.ok(soma((await a.semana(TER)).meta.series) > soma(w.meta.series));
});

test("1ª semana da conta: a meta começa no dia em que ela chega; a semana de outra conta não interfere", async (t) => {
  em(t, "2026-11-09");
  const env = makeEnv(), a = await conta(env, "ana");
  await a.semana("2026-11-09"); // ana já usa desde a semana passada
  em(t, QUA);
  const b = await conta(env, "bia"), wb = await b.semana(QUA), wa = await a.semana(QUA);
  assert.equal(wb.meta.desde, QUA, "bia chegou hoje: a segunda não é falta (sem o filtro por conta, a semana da ana mudaria isto)");
  assert.equal(wa.meta.desde, SEG);
  assert.ok(soma(wa.meta.series) > soma(wb.meta.series));
  assert.equal(wb.closePct, 100);
});

test("semana guardada antes da meta: é calculada na leitura, sem gravar, e passa a valer na próxima versão", async (t) => {
  em(t, SEG);
  const env = makeEnv() as any, a = await conta(env, "ana"), w = await a.semana(SEG);
  env.DB.raw.prepare("UPDATE week_plan SET plan_json = json_remove(plan_json, '$.plan.meta')").run();
  const velha = await a.semana(SEG);
  assert.equal(velha.version, w.version);
  assert.deepEqual(velha.meta, w.meta);
  await a.c("POST", `/api/week/day/${TER}`, { action: "extra", today: SEG });
  assert.deepEqual((await a.semana(SEG)).meta, w.meta);
});
