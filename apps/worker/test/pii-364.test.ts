// #364 item 2: a revisão da IA do treino gerado (`revisarTreino`, aqui num sábado) grava na caixa a resposta já filtrada,
// pelos dois caminhos do MCP (ciclo_revisar_treino e ciclo_responder_pedido do pedido revisar_treino). Nomes inventados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv, mcp } from "./fakes.ts";

const QUA = "2026-11-18", SAB = "2026-11-21", DOM = "2026-11-22";
const RESPOSTA = "Revisado. A Sra. zuleica quintanilha e Marcos Quintanilha: pediram menos volume. Supino 3x10.";
async function conta(env: any, user: string) {
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
  assert.equal((await c("PUT", "/api/profile", { data: { level: 1, priorities: ["ombro"], minutes: 60, daysTarget: 4, daysUsual: ["seg", "ter", "qui", "sex"], prefs: {}, pinned: {}, avoid: [], goal: { statement: "objetivo fictício" } } })).status, 200);
  assert.equal((await c("PUT", "/api/gyms/acad1", { name: "Academia Exemplo", equipment: ["halteres", "banco", "polia", "barra"] })).status, 200);
  return { token: (await c("POST", "/api/account/tokens", { label: "teste" })).data.token as string, c };
}
async function tool(env: unknown, token: string, name: string, args: Record<string, unknown>) {
  const r = await mcp(env, token, name, args);
  assert.equal(r.status, 200, r.text); assert.equal(!!r.data.result.isError, false, r.text);
  return JSON.parse(r.data.result.content[0].text);
}
/** A resposta gravada no pedido revisar_treino daquele dia: com o marcador, sem os nomes, com o resto. */
function filtrada(env: any, dia: string) {
  const { response } = env.DB.raw.prepare("SELECT response FROM inbox WHERE action = 'revisar_treino' AND substr(text, 1, 27) = ?1").get(`[revisar_treino ${dia}]`);
  const tudo = String(response).toLowerCase();
  for (const w of ["zuleica", "quintanilha", "marcos"]) assert.ok(!tudo.includes(w), `${dia}: "${w}" chegou ao D1: ${response}`);
  assert.ok(response.includes("[nome removido]") && response.includes("Supino 3x10"), response);
}

test("revisão do treino gerado no fim de semana: a resposta da IA chega filtrada à caixa (os dois caminhos do MCP)", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${QUA}T15:00:00Z`));
  const env = makeEnv();
  const a = await conta(env, "ana");
  for (const dia of [SAB, DOM]) assert.equal((await a.c("POST", `/api/week/day/${dia}/gerar-treino`, { today: QUA })).status, 200);
  const r1 = await tool(env, a.token, "ciclo_revisar_treino", { date: SAB, aplicar: true, resposta: RESPOSTA });
  assert.equal(r1.date, SAB);
  filtrada(env, SAB);
  const id = env.DB.raw.prepare("SELECT id FROM inbox WHERE action = 'revisar_treino' AND status = 'pendente'").get().id;
  await tool(env, a.token, "ciclo_responder_pedido", { id, resposta: RESPOSTA });
  filtrada(env, DOM);
});
