// #248 Histórico de carga por academia: máquina e polia só enxergam as sessões da academia do treino; halter vale em qualquer
// lugar; sem histórico na academia, a de outra vira estimativa; sempre por conta (user_id). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv, mcp } from "./fakes.ts";

const EXT = "Leg_Extensions", HALT = "Dumbbell_Bicep_Curl", POLIA = "Cable_Crossover";
const PLAN = { name: "Inf. A", groups: ["inf"], items: [] };
const ok = async (p: Promise<{ status: number; text: string; data: any }>) => { const r = await p; assert.ok(r.status < 300, `${r.status} ${r.text}`); return r; };
const T0 = Date.parse("2026-11-01T10:00:00Z"), DIA = 864e5;
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

/** Uma sessão numa academia (ou sem: gymId null) com uma série por exercício. */
async function sessao(env: any, user: string, gymId: string | null, dia: number, series: [string, number][]) {
  const id = uuid();
  await ok(call(env, "POST", "/api/sessions", { user, body: { id, date: `2026-11-${String(dia + 1).padStart(2, "0")}`, ...(gymId ? { gymId } : {}), plan: PLAN, startedAt: T0 + dia * DIA } }));
  for (const [ex, kg] of series) await ok(call(env, "POST", `/api/sessions/${id}/sets`, { user, body: { exerciseId: ex, setNo: 1, kg, reps: 12 } }));
  // o servidor aceita só início recente: o dia do histórico é gravado direto no banco falso
  env.DB.raw.prepare("UPDATE session SET started_at = ? WHERE id = ?").run(T0 + dia * DIA, id);
  env.DB.raw.prepare("UPDATE set_log SET created_at = ? WHERE session_id = ?").run(T0 + dia * DIA, id);
  return id;
}
async function conta(env: any, user: string, tag: string) {
  for (const g of ["centro", "bairro"]) await ok(call(env, "PUT", `/api/gyms/${g}`, { user, body: { name: `${tag} ${g}`, equipment: ["extensora", "halteres", "polia"] } }));
}
async function cena() {
  const env = makeEnv();
  await conta(env, "ana", "Ana"); await conta(env, "bia", "Bia");
  // ana: extensora 50 (centro, dia 1) → 35 (bairro, dia 2) → 55 (centro, dia 3) → 30 (sem academia, dia 0); halter 12 (centro) → 14 (bairro)
  await sessao(env, "ana", null, 0, [[EXT, 30]]);
  await sessao(env, "ana", "centro", 1, [[EXT, 50], [HALT, 12]]);
  await sessao(env, "ana", "bairro", 2, [[EXT, 35], [HALT, 14], [POLIA, 20]]);
  await sessao(env, "ana", "centro", 3, [[EXT, 55]]);
  // bia usa os MESMOS ids de academia (cada conta tem as suas): 77.5 kg que nunca podem aparecer para a ana
  await sessao(env, "bia", "centro", 4, [[EXT, 77.5], [HALT, 77.5]]);
  return env;
}
const kgs = (r: any) => r.data.sessions.map((s: any) => s.sets[0].kg);

test("/api/exercises/:id/history: máquina filtra por academia; halter ignora o filtro; sem filtro traz todas com o gymId", async () => {
  const env = await cena(), h = (ex: string, q = "") => ok(call(env, "GET", `/api/exercises/${ex}/history${q}`, { user: "ana" }));
  assert.deepEqual(kgs(await h(EXT, "?gymId=centro")), [55, 50]);
  assert.deepEqual(kgs(await h(EXT, "?gymId=bairro")), [35]);
  assert.deepEqual(kgs(await h(EXT, "?semAcademia=1")), [30], "gym_id nulo é um lugar próprio");
  assert.deepEqual(kgs(await h(EXT, "?gymId=nova")), []);
  const todas = await h(EXT);
  assert.deepEqual(todas.data.sessions.map((s: any) => [s.gymId, s.sets[0].kg]), [["centro", 55], ["bairro", 35], ["centro", 50], [null, 30]]);
  assert.equal(todas.data.porLocal, true);
  const halt = await h(HALT, "?gymId=centro");
  assert.equal(halt.data.porLocal, false);
  assert.deepEqual(kgs(halt), [14, 12], "halter: o mesmo em qualquer academia");
  assert.ok(!JSON.stringify(todas.data).includes("77.5"), "nada da conta B");
  assert.equal((await call(env, "GET", `/api/exercises/${EXT}/history?gymId=${encodeURIComponent("x'; DROP TABLE session;--")}`, { user: "ana" })).status, 400);
});

test("/api/history/last: uma consulta para vários; máquina só da academia; sem histórico lá, `outra` com a mais recente de outra", async () => {
  const env = await cena(), url = (q: string) => `/api/history/last?ids=${EXT},${HALT},${POLIA}&n=5${q}`;
  const centro = (await ok(call(env, "GET", url("&gymId=centro"), { user: "ana" }))).data;
  assert.deepEqual(centro.history[EXT].map((s: any) => s[0].kg), [55, 50]);
  assert.deepEqual(centro.history[HALT].map((s: any) => s[0].kg), [14, 12], "halter: de todas as academias");
  assert.deepEqual(centro.history[POLIA], [], "a polia só foi feita no bairro");
  assert.equal(centro.outra[POLIA].gymId, "bairro");
  assert.equal(centro.outra[POLIA].sets[0].kg, 20);
  assert.equal(centro.outra[EXT], undefined, "com histórico aqui não há estimativa de fora");
  assert.equal(centro.outra[HALT], undefined);
  const bairro = (await ok(call(env, "GET", url("&gymId=bairro"), { user: "ana" }))).data;
  assert.deepEqual(bairro.history[EXT].map((s: any) => s[0].kg), [35]);
  const nova = (await ok(call(env, "GET", url("&gymId=nova"), { user: "ana" }))).data;
  assert.deepEqual(nova.history[EXT], []);
  assert.equal(nova.outra[EXT].gymId, "centro", "a mais recente de qualquer outra academia");
  assert.equal(nova.outra[EXT].sets[0].kg, 55);
  assert.deepEqual(nova.history[HALT].map((s: any) => s[0].kg), [14, 12]);
  const sem = (await ok(call(env, "GET", url("&semAcademia=1"), { user: "ana" }))).data;
  assert.deepEqual(sem.history[EXT].map((s: any) => s[0].kg), [30]);
  const antigo = (await ok(call(env, "GET", url(""), { user: "ana" }))).data; // sem lugar: como antes, todas as academias
  assert.deepEqual(antigo.history[EXT].map((s: any) => s[0].kg), [55, 35, 50, 30]);
  assert.deepEqual(antigo.outra, {});
  assert.ok(!JSON.stringify([centro, bairro, nova, sem, antigo]).includes("77.5"), "nada da conta B");
  // a sessão da B no mesmo id de academia é MAIS recente: sem o filtro user_id ela roubaria a vaga do n=1 da A
  const um = (await ok(call(env, "GET", `/api/history/last?ids=${EXT},${HALT}&n=1&gymId=centro`, { user: "ana" }))).data;
  assert.deepEqual(um.history[EXT].map((s: any) => s[0].kg), [55]);
  assert.deepEqual(um.history[HALT].map((s: any) => s[0].kg), [14]);
});

test("boot /api/state: history = a mais recente; historyGym = a última de cada academia, só nos aparelhos", async () => {
  const env = await cena();
  const st = (await ok(call(env, "GET", "/api/state?date=2026-11-10", { user: "ana" }))).data;
  assert.deepEqual(st.history[EXT].map((x: any) => x.kg), [55]);
  assert.deepEqual(st.history[HALT].map((x: any) => x.kg), [14]);
  assert.deepEqual(st.historyGym[EXT].map((g: any) => [g.gymId, g.sets[0].kg]), [["centro", 55], ["bairro", 35], ["centro", 50], [null, 30]]); // #249 as últimas N de cada academia
  assert.equal(st.historyGym[HALT], undefined, "halter tem um histórico só");
  assert.equal(st.historyGym[POLIA].length, 1);
  assert.ok(!JSON.stringify(st.history).includes("77.5") && !JSON.stringify(st.historyGym).includes("77.5"), "nada da conta B");
  const bia = (await ok(call(env, "GET", "/api/state?date=2026-11-10", { user: "bia" }))).data;
  assert.deepEqual(bia.historyGym[EXT].map((g: any) => g.sets[0].kg), [77.5]);
  assert.equal(JSON.stringify(bia.history).includes("55"), false, "a conta B não vê a carga da A");
});

test("resumo ao terminar: recorde e 'última vez' de máquina contam só a mesma academia", async () => {
  const env = await cena();
  const sid = await sessao(env, "ana", "bairro", 5, [[EXT, 40], [HALT, 15]]);
  const r = (await ok(call(env, "POST", `/api/sessions/${sid}/finish`, { user: "ana", body: {} }))).data.summary;
  const ext = r.perExercise.find((x: any) => x.exerciseId === EXT), halt = r.perExercise.find((x: any) => x.exerciseId === HALT);
  assert.equal(ext.lastAvgKg, 35, "extensora: a última foi a do bairro (35), não a do centro (55)");
  assert.equal(halt.lastAvgKg, 14, "halter: a última de qualquer academia");
  assert.ok(r.prs.some((p: any) => p.exerciseId === EXT && p.kind === "e1rm" && p.prev === 49 && p.value === 56), JSON.stringify(r.prs));
});

test("MCP ciclo_historico: cada linha traz a academia e porAcademia; filtra por gymId; só da conta do token", async () => {
  const env = await cena();
  const tok = (await ok(call(env, "POST", "/api/account/tokens", { user: "ana", body: { label: "t" } }))).data.token as string;
  const de = "2026-11-01", ate = "2026-11-30";
  const rodar = async (args: Record<string, unknown>) => JSON.parse((await mcp(env, tok, "ciclo_historico", { de, ate, ...args })).data.result.content[0].text);
  const cargas = await rodar({ tipo: "cargas", exercicioId: EXT });
  assert.deepEqual(cargas.itens?.map?.((x: any) => [x.academia, x.kgMax, x.porAcademia]) ?? cargas.linhas.map((x: any) => [x.academia, x.kgMax, x.porAcademia]),
    [["centro", 55, true], ["bairro", 35, true], ["centro", 50, true], [null, 30, true]]);
  const so = await rodar({ tipo: "series", exercicioId: EXT, gymId: "bairro" });
  assert.deepEqual((so.itens ?? so.linhas).map((x: any) => [x.academia, x.kg]), [["bairro", 35]]);
  const halt = await rodar({ tipo: "cargas", exercicioId: HALT });
  assert.ok((halt.itens ?? halt.linhas).every((x: any) => x.porAcademia === undefined && x.academia), "halter não é por academia");
  assert.ok(!JSON.stringify([cargas, so, halt]).includes("77.5"), "nada da conta B");
});

test("isolamento: a conta A pede o gymId de uma academia que só a B tem → nada da B em nenhuma rota", async () => {
  const env = await cena();
  await ok(call(env, "PUT", "/api/gyms/so_bia", { user: "bia", body: { name: "Bia Exclusiva", equipment: ["extensora"] } }));
  await sessao(env, "bia", "so_bia", 6, [[EXT, 88.5], [HALT, 88.5]]);
  const tok = (await ok(call(env, "POST", "/api/account/tokens", { user: "ana", body: { label: "t" } }))).data.token as string;
  const tem = (x: unknown) => JSON.stringify(x).includes("88.5") || JSON.stringify(x).includes("so_bia");
  const h = (await ok(call(env, "GET", `/api/exercises/${EXT}/history?gymId=so_bia`, { user: "ana" }))).data;
  assert.deepEqual(h.sessions, [], "histórico do exercício");
  const last = (await ok(call(env, "GET", `/api/history/last?ids=${EXT},${HALT}&n=5&gymId=so_bia`, { user: "ana" }))).data;
  assert.deepEqual(last.history[EXT], []);
  assert.equal(last.outra[EXT].gymId, "centro", "a estimativa vem das sessões da própria A");
  assert.equal(last.outra[EXT].sets[0].kg, 55);
  assert.deepEqual(last.history[HALT].map((s: any) => s[0].kg), [14, 12], "halter: só as da A");
  assert.equal(tem(last), false, "history/last");
  const st = (await ok(call(env, "GET", "/api/state?date=2026-11-10", { user: "ana" }))).data;
  assert.equal(tem([st.history, st.historyGym]), false, "boot");
  const m = async (args: Record<string, unknown>) => JSON.parse((await mcp(env, tok, "ciclo_historico", { de: "2026-11-01", ate: "2026-11-30", gymId: "so_bia", ...args })).data.result.content[0].text);
  for (const tipo of ["series", "cargas"]) { const r = await m({ tipo, exercicioId: EXT }); assert.deepEqual(r.itens ?? r.linhas, [], `MCP ${tipo}`); assert.equal(tem(r), false); }
  const ruim = await mcp(env, tok, "ciclo_historico", { tipo: "cargas", gymId: "x'; DROP TABLE session;--" });
  assert.ok(ruim.data.error || ruim.data.result?.isError, "gymId fora do padrão é recusado no MCP");
});

test("revisão onda 6: as duas respostas de histórico devolvem o número real da série (série 2 pulada não desloca a 3)", async () => {
  const env = makeEnv(), id = uuid();
  await ok(call(env, "POST", "/api/sessions", { user: "ana", body: { id, date: "2026-11-02", plan: PLAN, startedAt: T0 } }));
  for (const [setNo, kg] of [[1, 40], [3, 50]]) await ok(call(env, "POST", `/api/sessions/${id}/sets`, { user: "ana", body: { exerciseId: HALT, setNo, kg, reps: 10 } }));
  await ok(call(env, "POST", `/api/sessions/${id}/finish`, { user: "ana", body: { feedback: {} } }));
  const ult = (await ok(call(env, "GET", `/api/history/last?ids=${HALT}&n=5`, { user: "ana" }))).data.history[HALT][0];
  assert.deepEqual(ult.map((x: any) => [x.n, x.kg]), [[1, 40], [3, 50]]);
  const est = (await ok(call(env, "GET", "/api/state?date=2026-11-03", { user: "ana" }))).data;
  const sets = (est.historyRecent[HALT] ?? est.historyGym[HALT])[0].sets;
  assert.deepEqual(sets.map((x: any) => [x.n, x.kg]), [[1, 40], [3, 50]]);
});
