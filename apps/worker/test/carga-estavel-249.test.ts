// #249 Mais carga só com o topo confirmado: o boot traz as últimas N sessões (com RIR e deload) por exercício, o MCP usa a mesma
// função do core (nextTarget) e tudo é por conta (user_id). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SESSOES_PARA_SUBIR } from "@ciclo/core";
import { call, makeEnv, mcp } from "./fakes.ts";

const EXT = "Leg_Extensions", HALT = "Dumbbell_Bicep_Curl"; // extensora: máquina, faixa 12–15, passo 5 · rosca: halter, faixa 8–12, passo 1
const PLAN = { name: "Inf. A", groups: ["inf"], items: [] };
const ok = async (p: Promise<{ status: number; text: string; data: any }>) => { const r = await p; assert.ok(r.status < 300, `${r.status} ${r.text}`); return r; };
const T0 = Date.parse("2026-11-01T10:00:00Z"), DIA = 864e5;
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

/** Sessão do dia `dia` de novembro (1 = dia 2) com 3 séries do exercício: kg, reps e RIR. */
async function sessao(env: any, user: string, gymId: string | null, dia: number, ex: string, kg: number, reps: number, rir?: number) {
  const id = uuid();
  await ok(call(env, "POST", "/api/sessions", { user, body: { id, date: `2026-11-${String(dia + 1).padStart(2, "0")}`, ...(gymId ? { gymId } : {}), plan: PLAN, startedAt: T0 + dia * DIA } }));
  for (let k = 1; k <= 3; k++) await ok(call(env, "POST", `/api/sessions/${id}/sets`, { user, body: { exerciseId: ex, setNo: k, kg, reps, ...(rir != null ? { rir } : {}) } }));
  env.DB.raw.prepare("UPDATE session SET started_at = ? WHERE id = ?").run(T0 + dia * DIA, id);
  env.DB.raw.prepare("UPDATE set_log SET created_at = ? WHERE session_id = ?").run(T0 + dia * DIA, id);
}
async function conta(env: any, user: string) {
  for (const g of ["centro", "bairro"]) await ok(call(env, "PUT", `/api/gyms/${g}`, { user, body: { name: `${user} ${g}`, equipment: ["extensora", "halteres"] } }));
}
const uidDe = (env: any, user: string) => env.DB.raw.prepare("SELECT user_id AS id FROM gym WHERE name LIKE ? LIMIT 1").get(`${user} %`).id as string;
const planoDeload = (env: any, user: string, semana: string, on: boolean) =>
  env.DB.raw.prepare("INSERT INTO week_plan (user_id, week_start, version, plan_json, source, created_at) VALUES (?, ?, 1, ?, 'auto', 1)").run(uidDe(env, user), semana, JSON.stringify({ progression: { deload: { on } } }));
const boot = async (env: any, user: string) => (await ok(call(env, "GET", "/api/state?date=2026-11-20", { user }))).data;
const tokenDe = async (env: any, user: string) => (await ok(call(env, "POST", "/api/account/tokens", { user, body: { label: "t" } }))).data.token as string;
const rodar = async (env: any, tok: string, tool: string, args: Record<string, unknown>) => JSON.parse((await mcp(env, tok, tool, args)).data.result.content[0].text);

test("a constante do core é a que o Worker usa para contar as sessões do boot", async () => {
  const env = makeEnv(); await conta(env, "ana");
  for (let d = 0; d < 4; d++) await sessao(env, "ana", "centro", d, HALT, 12, 12, 1);
  const st = await boot(env, "ana");
  assert.equal(st.historyRecent[HALT].length, SESSOES_PARA_SUBIR, "halter: as últimas N, não só a última");
  assert.deepEqual(st.historyRecent[HALT].map((s: any) => s.startedAt), [T0 + 3 * DIA, T0 + 2 * DIA], "da mais recente para trás");
  assert.deepEqual(st.history[HALT].map((x: any) => x.kg), [12, 12, 12], "history segue sendo a última (compatível)");
  assert.deepEqual(st.historyRecent[HALT][0].sets[0], { kg: 12, reps: 12, rir: 1 }, "o RIR vai junto");
  assert.equal(st.historyGym[HALT], undefined, "halter não entra no histórico por academia");
});

test("máquina: as últimas N de CADA academia, com a mais recente primeiro", async () => {
  const env = makeEnv(); await conta(env, "ana");
  await sessao(env, "ana", "centro", 0, EXT, 50, 15); await sessao(env, "ana", "centro", 1, EXT, 50, 15); await sessao(env, "ana", "centro", 2, EXT, 55, 15);
  await sessao(env, "ana", "bairro", 3, EXT, 35, 15); await sessao(env, "ana", "bairro", 4, EXT, 40, 15);
  const g = (await boot(env, "ana")).historyGym[EXT];
  assert.deepEqual(g.map((s: any) => [s.gymId, s.sets[0].kg]), [["bairro", 40], ["bairro", 35], ["centro", 55], ["centro", 50]]);
});

test("deload: a sessão feita numa semana de deload sai marcada; a de outra semana e a de outra conta, não", async () => {
  const env = makeEnv(); await conta(env, "ana"); await conta(env, "bia");
  await sessao(env, "ana", "centro", 7, HALT, 12, 12, 1);  // domingo 2026-11-08: semana de 2026-11-02 (deload)
  await sessao(env, "ana", "centro", 8, HALT, 12, 12, 1);  // segunda 2026-11-09: semana sem deload
  await sessao(env, "ana", "centro", 3, HALT, 12, 12, 1);  // quarta 2026-11-04: a mesma semana de deload
  planoDeload(env, "ana", "2026-11-02", true); planoDeload(env, "ana", "2026-11-09", false);
  planoDeload(env, "bia", "2026-11-09", true); // a semana da outra conta não vale para a ana
  await sessao(env, "bia", "centro", 8, HALT, 99, 12, 1);
  const por = (await boot(env, "ana")).historyRecent[HALT];
  assert.deepEqual(por.map((s: any) => [s.startedAt, s.deload === true]), [[T0 + 8 * DIA, false], [T0 + 7 * DIA, true]]);
  const bia = (await boot(env, "bia")).historyRecent[HALT];
  assert.deepEqual(bia.map((s: any) => [s.sets[0].kg, s.deload === true]), [[99, true]]);
  assert.equal(JSON.stringify(por).includes("99"), false, "nada da conta B");
});

test("MCP ciclo_historico (cargas + exercício): 1 sessão no topo mantém; 2 seguidas sobem; só da conta do token", async () => {
  const env = makeEnv(); await conta(env, "ana"); await conta(env, "bia");
  await sessao(env, "ana", "centro", 1, HALT, 12, 12, 1);
  await sessao(env, "bia", "centro", 1, HALT, 77, 12, 1); await sessao(env, "bia", "centro", 2, HALT, 77, 12, 1);
  const pedido = { tipo: "cargas", exercicioId: HALT, de: "2026-11-01", ate: "2026-11-30" };
  const um = await rodar(env, await tokenDe(env, "ana"), "ciclo_historico", pedido);
  assert.equal(um.proximaCarga.kg, 12); assert.equal(um.proximaCarga.sobe, false);
  assert.equal(um.proximaCarga.motivo, "Topo 1 de 2: repita a carga para confirmar");
  await sessao(env, "ana", "bairro", 2, HALT, 12, 12, 2); // halter: outra academia conta junto
  const dois = await rodar(env, await tokenDe(env, "ana"), "ciclo_historico", pedido);
  assert.equal(dois.proximaCarga.kg, 13); assert.equal(dois.proximaCarga.sobe, true);
  assert.equal(JSON.stringify(dois).includes("77"), false, "nada da conta B");
  const bia = await rodar(env, await tokenDe(env, "bia"), "ciclo_historico", pedido);
  assert.equal(bia.proximaCarga.kg, 78);
  const semEx = await rodar(env, await tokenDe(env, "ana"), "ciclo_historico", { tipo: "cargas", de: "2026-11-01", ate: "2026-11-30" });
  assert.equal(semEx.proximaCarga, undefined, "só com exercício");
});

test("MCP ciclo_estado: proximasCargas pela mesma regra; máquina só conta a academia", async () => {
  const env = makeEnv(); await conta(env, "ana");
  await sessao(env, "ana", "centro", 1, EXT, 50, 15, 1); await sessao(env, "ana", "bairro", 2, EXT, 30, 15, 1); await sessao(env, "ana", "centro", 3, EXT, 50, 15, 1);
  const e = await rodar(env, await tokenDe(env, "ana"), "ciclo_estado", { date: "2026-11-10" });
  // a academia da sessão mais recente é a do centro: as 2 do centro (a do bairro nem entra) → sobe 5 kg
  assert.match(e.proximasCargas[EXT], /subir para 55 kg × 12/);
  const so = await rodar(env, await tokenDe(env, "ana"), "ciclo_historico", { tipo: "cargas", exercicioId: EXT, gymId: "bairro", de: "2026-11-01", ate: "2026-11-30" });
  assert.equal(so.proximaCarga.kg, 30); assert.match(so.proximaCarga.motivo, /Topo 1 de 2/);
});

test("MCP contexto revisão: proximasCargas das prioridades", async () => {
  const env = makeEnv(); await conta(env, "ana");
  await ok(call(env, "PUT", "/api/profile", { user: "ana", body: { data: { level: 1, priorities: ["biceps"], minutes: 60, daysTarget: 4 } } }));
  await sessao(env, "ana", "centro", 8, HALT, 12, 12, 1); await sessao(env, "ana", "centro", 9, HALT, 12, 12, 1);
  const r = await rodar(env, await tokenDe(env, "ana"), "ciclo_contexto", { pedido: "revisao", date: "2026-11-11" });
  assert.deepEqual(r.proximasCargas, [`${HALT}: subir para 13 kg × 8 · Bateu 12 em 2 treinos seguidos: +1 kg.`]);
});
