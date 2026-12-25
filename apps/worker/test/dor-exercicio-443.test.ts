// #443 O exercício que a pessoa aponta na dor ("Em qual exercício?" no app, `exerciseId` no MCP) sai do treino em qualquer
// intensidade, só na conta dela. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EXERCISE_BY_ID } from "@ciclo/core";
import { call, makeEnv, mcp } from "./fakes.ts";

const QUA = "2026-11-18";
const EQ = ["halteres", "banco", "polia", "barra", "extensora", "flexora", "legpress"];
async function conta(env: any, user: string) {
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
  assert.equal((await c("PUT", "/api/profile", { data: { level: 1, priorities: ["quad"], minutes: 90, daysTarget: 4, daysUsual: ["seg", "ter", "qui", "sex"], prefs: {}, pinned: {}, avoid: [], goal: { statement: "objetivo fictício" } } })).status, 200);
  assert.equal((await c("PUT", "/api/gyms/acad1", { name: "Academia Exemplo", equipment: EQ })).status, 200);
  const token = (await c("POST", "/api/account/tokens", { label: "teste" })).data.token as string;
  return { c, token };
}
/** Ids do treino que o app gera para a quarta (gerador sobre as dores salvas). */
async function gerado(a: Awaited<ReturnType<typeof conta>>): Promise<string[]> {
  const g = await a.c("POST", `/api/week/day/${QUA}/gerar-treino`, { today: QUA });
  assert.equal(g.status, 200, g.text);
  return g.data.week.days.find((x: any) => x.date === QUA).plan.items.map((i: any) => i.exerciseId);
}
const planejado = async (env: any, token: string): Promise<string[]> => {
  const r = await mcp(env, token, "ciclo_planejar_dia", { date: QUA, daysLeft: 2, focus: ["quad"] });
  assert.ok(!r.data.result.isError, r.text);
  return JSON.parse(r.data.result.content[0].text).itens.map((i: any) => i.id);
};
const naQuarta = (t: any) => t.mock.method(Date, "now", () => Date.parse(`${QUA}T15:00:00Z`));

const dor = (c: Awaited<ReturnType<typeof conta>>["c"], nm: string) => c("POST", "/api/pains", { region: "cervical", intensity: 1, context: `durante exercício · ${nm}` });

test("app: o exercício escolhido no campo sai do treino do dia; a outra conta não muda", async (t) => {
  naQuarta(t);
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  const id = (await planejado(env, a.token))[0];
  assert.equal((await dor(a.c, EXERCISE_BY_ID[id].nm)).status, 201);
  assert.ok(!(await planejado(env, a.token)).includes(id), id);
  assert.ok((await planejado(env, b.token)).includes(id), "a dor da ana não vale para a bia");
});

test("app: o exercício escolhido também sai do Gerar treino", async (t) => {
  naQuarta(t);
  const env = makeEnv(), a = await conta(env, "ana");
  const id = (await gerado(a))[0];
  env.DB.raw.exec("DELETE FROM day_plan; DELETE FROM week_plan; DELETE FROM inbox"); // mesma conta e dia: mesma semente
  assert.equal((await dor(a.c, EXERCISE_BY_ID[id].nm)).status, 201);
  assert.ok(!(await gerado(a)).includes(id), id);
});

test("MCP: exerciseId vai para o contexto da dor e tira o exercício; id fora do catálogo é recusado", async (t) => {
  naQuarta(t);
  const env = makeEnv(), a = await conta(env, "ana");
  const id = (await planejado(env, a.token))[0];
  const ruim = await mcp(env, a.token, "ciclo_registrar_dor", { region: "cervical", intensity: 1, exerciseId: "nao_existe" });
  assert.ok(ruim.data.result.isError, ruim.text);
  const bom = await mcp(env, a.token, "ciclo_registrar_dor", { region: "cervical", intensity: 1, exerciseId: id, context: "pontada" });
  assert.ok(!bom.data.result.isError, bom.text);
  const [p] = (await a.c("GET", `/api/state?date=${QUA}`)).data.week.pains;
  assert.equal(p.context, `${EXERCISE_BY_ID[id].nm} · pontada`);
  assert.ok(!(await planejado(env, a.token)).includes(id));
});

const registrar = async (a: Awaited<ReturnType<typeof conta>>, context?: string) =>
  assert.equal((await a.c("POST", "/api/pains", { region: "cervical", intensity: 1, context })).status, 201, context);
const abertas = async (a: Awaited<ReturnType<typeof conta>>) => (await a.c("GET", `/api/state?date=${QUA}`)).data.week.pains;

test("registrar de novo a mesma região soma os exercícios; só saem da lista quando a dor passa", async (t) => {
  naQuarta(t);
  const env = makeEnv(), a = await conta(env, "ana");
  const [x, y] = await planejado(env, a.token);
  await registrar(a, `durante exercício · ${EXERCISE_BY_ID[x].nm}`);
  await registrar(a, `durante exercício · ${EXERCISE_BY_ID[y].nm}`);
  await registrar(a, "depois do treino · nota fictícia");
  await registrar(a);
  const fora = await planejado(env, a.token);
  assert.ok(!fora.includes(x), x);
  assert.ok(!fora.includes(y), y);
  const [p] = await abertas(a);
  assert.equal(p.context, "depois do treino · nota fictícia", "o texto é o do último registro");
  assert.equal((await a.c("POST", `/api/pains/${p.id}/resolve`)).status, 200);
  await registrar(a, "nota fictícia nova");
  assert.deepEqual(JSON.parse((await abertas(a))[0].exercicios ?? "[]"), [], "dor nova começa sem os antigos");
  assert.ok((await planejado(env, a.token)).includes(x), x);
});

test("o filtro de dado pessoal corta o nome do exercício no texto, mas o exercício sai assim mesmo", async (t) => {
  naQuarta(t);
  const env = makeEnv(), a = await conta(env, "ana");
  const id = (await planejado(env, a.token))[0], nm = EXERCISE_BY_ID[id].nm;
  // nome fictício da conta igual a uma palavra do exercício: o filtro tira a palavra do texto livre
  env.DB.raw.prepare("UPDATE user SET name = ?").run(nm.split(/\s+/).sort((p, q) => q.length - p.length)[0]);
  await registrar(a, `durante exercício · ${nm}`);
  const [p] = await abertas(a);
  assert.ok(!p.context.includes(nm), `o texto continua filtrado: ${p.context}`);
  assert.deepEqual(JSON.parse(p.exercicios), [id]);
  assert.ok(!(await planejado(env, a.token)).includes(id), id);
  assert.ok(!(await gerado(a)).includes(id), id);
});
