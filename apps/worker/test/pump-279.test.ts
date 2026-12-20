// #279 Pump por músculo no MCP (ciclo_estado, ciclo_historico tipo pump) e na revisão (ciclo_contexto revisao): só rótulo do core,
// nunca número; só da conta do token. Pump gravado fora dos 5 níveis (dado antigo/corrompido) é descartado em silêncio,
// sem quebrar a leitura nem entrar na média da semana (semana.ts → pumpPorMusculo). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MCP_ORCAMENTO_BYTES, MUSCLE_IDS, periodoDoPump } from "@ciclo/core";
import { call, makeEnv, mcp } from "./fakes.ts";
import { pumpDoPeriodo } from "../src/semana.ts";

const SEG = "2026-11-16", TER = "2026-11-17", QUA = "2026-11-18";
async function tool(env: unknown, token: string, name: string, args: Record<string, unknown> = {}) {
  const r = await mcp(env, token, name, args);
  assert.equal(r.status, 200, r.text);
  const txt = r.data.result.content[0].text as string;
  assert.ok(!r.data.result.isError, txt);
  return JSON.parse(txt);
}
async function conta(env: any, user: string) {
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
  assert.equal((await c("PUT", "/api/profile", { data: { level: 1, priorities: ["ombro"], minutes: 60, daysTarget: 4, daysUsual: ["seg", "ter", "qui", "sex"], prefs: {}, pinned: {}, avoid: [], goal: { statement: "objetivo fictício" } } })).status, 200);
  const t = await c("POST", "/api/account/tokens", { label: "teste" });
  return { token: t.data.token as string, c };
}
async function treino(c: (m: string, p: string, b?: unknown) => Promise<any>, id: string, date: string, pump: Record<string, number>) {
  assert.equal((await c("POST", "/api/sessions", { id, date, plan: { name: "x", groups: ["sup"], items: [] }, startedAt: Date.parse(`${date}T10:00:00Z`) })).status, 201);
  const r = await c("POST", `/api/sessions/${id}/finish`, { feedback: { pump } });
  assert.equal(r.status, 200, r.text);
}

test("MCP e revisão: pump por músculo em rótulo, só da conta do token; valor fora dos 5 níveis some", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${QUA}T20:00:00Z`));
  const env = makeEnv();
  const ana = await conta(env, "ana"), bia = await conta(env, "bia");
  await treino(ana.c, "0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c01", SEG, { ombro: 0.5, triceps: 1 });
  await treino(ana.c, "0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c02", TER, { ombro: 0, biceps: 1.5 });
  // dado gravado antes da validação de hoje (fora dos 5 níveis e músculo inexistente): entra direto no banco
  await treino(ana.c, "0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c03", QUA, { peito: 1 });
  const uidAna = env.DB.raw.prepare("SELECT user_id FROM session WHERE id = ?").get("0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c03").user_id;
  env.DB.raw.prepare("UPDATE session SET feedback = ? WHERE id = ? AND user_id = ?").run(JSON.stringify({ pump: { peito: 0.25, costas: 3, pescoco: 1, quad: "1" } }), "0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c03", uidAna);
  // 250 treinos mais recentes sem pump (QUA, depois dos com pump): não podem ocupar o limite e esconder os que têm pump
  const ins = env.DB.raw.prepare("INSERT INTO session (id, user_id, date, plan, started_at, finished_at, feedback) VALUES (?, ?, ?, '{}', ?, ?, ?)");
  for (let i = 0; i < 250; i++) ins.run(`semp-${i}`, uidAna, QUA, Date.parse(`${QUA}T12:00:00Z`) + i, Date.parse(`${QUA}T12:30:00Z`) + i, JSON.stringify({ effort: 2 }));
  // a conta B tem pump forte em tudo: nada disso pode aparecer para a A
  await treino(bia.c, "1c8d7b3f-2e30-4b4c-9d0e-1f2a3b4c5d01", SEG, { peito: 2, costas: 2, quad: 2 });

  const esperado = { porMusculo: { ombro: "muito fraco ×1 · fraco ×1", biceps: "forte ×1", triceps: "normal ×1" }, baixo: ["ombro"] };
  const estado = await tool(env, ana.token, "ciclo_estado", { date: QUA });
  assert.deepEqual(estado.pump, esperado);
  assert.ok(!/[.,]\d/.test(JSON.stringify(estado.pump)), "rótulo, nunca o valor");

  const rev = await tool(env, ana.token, "ciclo_contexto", { pedido: "revisao", date: QUA });
  assert.deepEqual(rev.pump, esperado);

  const hist = await tool(env, ana.token, "ciclo_historico", { tipo: "pump", de: SEG, ate: QUA });
  assert.deepEqual(hist.itens, [
    { date: TER, pump: { ombro: "muito fraco", biceps: "forte" } },
    { date: SEG, pump: { ombro: "fraco", triceps: "normal" } },
  ], JSON.stringify(hist));
  assert.equal(hist.proximo, null);
  const pag = await tool(env, ana.token, "ciclo_historico", { tipo: "pump", de: SEG, ate: QUA, limite: 1 });
  assert.deepEqual([pag.itens[0].date, pag.proximo], [TER, "1"], "pagina: 1 por vez, com cursor");
  assert.equal((await tool(env, ana.token, "ciclo_historico", { tipo: "pump", de: SEG, ate: QUA, limite: 1, cursor: "1" })).itens[0].date, SEG);

  const doB = await tool(env, bia.token, "ciclo_estado", { date: QUA });
  assert.deepEqual(doB.pump, { porMusculo: { peito: "muito forte ×1", costas: "muito forte ×1", quad: "muito forte ×1" }, baixo: [] });
});

test("#341 estado e revisão leem o pump no mesmo período, com date no meio da semana (treino depois de `date` entra nos dois)", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${QUA}T20:00:00Z`));
  const env = makeEnv();
  const ana = await conta(env, "ana");
  await treino(ana.c, "0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c11", SEG, { ombro: 1 });
  await treino(ana.c, "0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c12", TER, { ombro: 1 });
  await treino(ana.c, "0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c13", "2026-11-20", { ombro: 0 }); // sexta, depois de `date` (quarta)
  const uid = env.DB.raw.prepare("SELECT user_id FROM session WHERE id = ?").get("0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c13").user_id;
  // fora da semana: não entra em nenhum dos dois
  env.DB.raw.prepare("INSERT INTO session (id, user_id, date, plan, started_at, finished_at, feedback) VALUES (?, ?, ?, '{}', ?, ?, ?)")
    .run("fora-1", uid, "2026-11-23", Date.parse("2026-11-23T10:00:00Z"), Date.parse("2026-11-23T10:30:00Z"), JSON.stringify({ pump: { ombro: 0 } }));
  const estado = await tool(env, ana.token, "ciclo_estado", { date: QUA });
  const rev = await tool(env, ana.token, "ciclo_contexto", { pedido: "revisao", date: QUA });
  // (1 + 1 + 0) / 3 = 0,67 < 0,75: baixo; só dá esse resultado se a sexta entrar (sem ela a média seria 1)
  assert.deepEqual(estado.pump, { porMusculo: { ombro: "muito fraco ×1 · normal ×2" }, baixo: ["ombro"] });
  assert.deepEqual(rev.pump, estado.pump);
});

test("#341 ciclo_estado de uma semana cheia (7 treinos, pump em todos os músculos) cabe em MCP_ORCAMENTO_BYTES", async (t) => {
  t.mock.method(Date, "now", () => Date.parse("2026-11-22T20:00:00Z"));
  const env = makeEnv();
  const ana = await conta(env, "ana");
  const dias = ["2026-11-16", "2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20", "2026-11-21", "2026-11-22"];
  for (const [i, date] of dias.entries()) {
    // níveis variados por dia e por músculo: o pior caso do rótulo (até 5 níveis por músculo) com 7 treinos
    const pump = Object.fromEntries(MUSCLE_IDS.map((m, j) => [m, [0, 0.5, 1, 1.5, 2][(i + j) % 5]]));
    await treino(ana.c, `0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4d0${i}`, date, pump);
  }
  const r = await mcp(env, ana.token, "ciclo_estado", { date: "2026-11-22" });
  assert.equal(r.status, 200, r.text);
  const txt = r.data.result.content[0].text as string;
  assert.ok(!r.data.result.isError, txt);
  const estado = JSON.parse(txt);
  assert.equal(Object.keys(estado.pump.porMusculo).length, MUSCLE_IDS.length, "todos os músculos com pump");
  assert.ok(Buffer.byteLength(txt) <= MCP_ORCAMENTO_BYTES, `ciclo_estado: ${Buffer.byteLength(txt)} bytes de ${MCP_ORCAMENTO_BYTES}`);
});

test("#362 isolamento A/B: o pump da semana inteira (seg-dom, inclusive dia depois de `date`) da conta A não aparece para a B, em pumpDoPeriodo e no MCP", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${QUA}T20:00:00Z`));
  const env = makeEnv();
  const ana = await conta(env, "ana"), bia = await conta(env, "bia");
  const SEX = "2026-11-20";
  await treino(ana.c, "0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4d01", SEG, { ombro: 0 });
  await treino(ana.c, "0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4d02", SEX, { triceps: 0 }); // sexta: fora de seg-qua, dentro da semana
  await treino(bia.c, "1c8d7b3f-2e30-4b4c-9d0e-1f2a3b4c5e01", SEG, { peito: 2 });
  const uid = (id: string) => (env.DB.raw.prepare("SELECT user_id FROM session WHERE id = ?").get(id) as { user_id: string }).user_id;
  const uidA = uid("0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4d01"), uidB = uid("1c8d7b3f-2e30-4b4c-9d0e-1f2a3b4c5e01");
  assert.notEqual(uidA, uidB);
  const { de, ate } = periodoDoPump(QUA);
  const chaves = async (u: string) => Object.keys(((await pumpDoPeriodo(env as any, u, de, ate)) as any).porMusculo).sort();
  assert.deepEqual(await chaves(uidA), ["ombro", "triceps"]);
  assert.deepEqual(await chaves(uidB), ["peito"]);
  // o caminho do MCP (estado e revisão pedida na quarta): B só vê o dela
  const estB = await tool(env, bia.token, "ciclo_estado", { date: QUA });
  const revB = await tool(env, bia.token, "ciclo_contexto", { pedido: "revisao", date: QUA });
  assert.deepEqual(Object.keys(estB.pump.porMusculo), ["peito"]);
  assert.deepEqual(Object.keys(revB.pump.porMusculo), ["peito"]);
});
