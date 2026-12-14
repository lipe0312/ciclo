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

/** Sessão do dia `dia` de novembro (1 = dia 2) com 3 séries do exercício: kg, reps e RIR. Terminada, salvo `o.aberta` (em andamento,
 *  começou agora) e `o.iniciou` (dia em que foi lançada: retroativo = `started_at` depois do dia do treino). */
async function sessao(env: any, user: string, gymId: string | null, dia: number, ex: string, kg: number, reps: number, rir?: number, o: { aberta?: boolean; iniciou?: number; seg?: number; data?: string } = {}) {
  // `o.data` (YYYY-MM-DD): o dia do treino em data real (relativa a hoje), para o que depende do relógio; senão o dia de novembro de 2026 acima
  const data = o.data ?? `2026-11-${String(dia + 1).padStart(2, "0")}`, ini = o.data ? Date.parse(o.data + "T10:00:00Z") : T0 + (o.iniciou ?? dia) * DIA;
  const id = uuid();
  await ok(call(env, "POST", "/api/sessions", { user, body: { id, date: data, ...(gymId ? { gymId } : {}), plan: PLAN, startedAt: ini } }));
  for (let k = 1; k <= 3; k++) await ok(call(env, "POST", `/api/sessions/${id}/sets`, { user, body: { exerciseId: ex, setNo: k, kg, reps: o.seg ? undefined : reps, ...(o.seg ? { segundos: o.seg } : {}), ...(rir != null ? { rir } : {}) } }));
  env.DB.raw.prepare("UPDATE session SET started_at = ?, finished_at = ? WHERE id = ?").run(o.aberta ? Date.now() - 60e3 : ini, o.aberta ? null : ini + 36e5, id);
  env.DB.raw.prepare("UPDATE set_log SET created_at = ? WHERE session_id = ?").run(ini, id);
}
async function conta(env: any, user: string) {
  for (const g of ["centro", "bairro"]) await ok(call(env, "PUT", `/api/gyms/${g}`, { user, body: { name: `${user} ${g}`, equipment: ["extensora", "halteres"] } }));
}
const uidDe = (env: any, user: string) => env.DB.raw.prepare("SELECT user_id AS id FROM gym WHERE name LIKE ? LIMIT 1").get(`${user} %`).id as string;
const planoDeload = (env: any, user: string, semana: string, on: boolean) =>
  env.DB.raw.prepare("INSERT INTO week_plan (user_id, week_start, version, plan_json, source, created_at) VALUES (?, ?, 1, ?, 'auto', 1)").run(uidDe(env, user), semana, JSON.stringify({ progression: { deload: { on } } }));
const boot = async (env: any, user: string, dia = "2026-11-20") => (await ok(call(env, "GET", `/api/state?date=${dia}`, { user }))).data;
const tokenDe = async (env: any, user: string) => (await ok(call(env, "POST", "/api/account/tokens", { user, body: { label: "t" } }))).data.token as string;
const rodar = async (env: any, tok: string, tool: string, args: Record<string, unknown>) => JSON.parse((await mcp(env, tok, tool, args)).data.result.content[0].text);

test("a constante do core é a que o Worker usa para contar as sessões do boot", async () => {
  const env = makeEnv(); await conta(env, "ana");
  for (let d = 0; d < 4; d++) await sessao(env, "ana", "centro", d, HALT, 12, 12, 1);
  const st = await boot(env, "ana");
  assert.equal(st.historyRecent[HALT].length, SESSOES_PARA_SUBIR, "halter: as últimas N, não só a última");
  assert.deepEqual(st.historyRecent[HALT].map((s: any) => s.startedAt), [T0 + 3 * DIA, T0 + 2 * DIA], "da mais recente para trás");
  assert.deepEqual(st.history[HALT].map((x: any) => x.kg), [12, 12, 12], "history segue sendo a última (compatível)");
  assert.deepEqual(st.historyRecent[HALT][0].sets[0], { n: 1, kg: 12, reps: 12, rir: 1 }, "o RIR vai junto");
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
  // por local: o centro tem as 2 seguidas (a do bairro nem entra) → sobe 5 kg; o bairro tem só 1 → mantém. Sempre com a academia.
  const ext = e.proximasCargas.filter((x: any) => x.id === EXT).map((x: any) => [x.academia, x.porAcademia, /subir para 55 kg × 12/.test(x.carga), /Topo 1 de 2/.test(x.carga)]);
  assert.deepEqual(ext, [["centro", true, true, false], ["bairro", true, false, true]]);
  const so = await rodar(env, await tokenDe(env, "ana"), "ciclo_historico", { tipo: "cargas", exercicioId: EXT, gymId: "bairro", de: "2026-11-01", ate: "2026-11-30" });
  assert.equal(so.proximaCarga.kg, 30); assert.match(so.proximaCarga.motivo, /Topo 1 de 2/);
});

test("MCP contexto revisão: proximasCargas das prioridades", async () => {
  const env = makeEnv(); await conta(env, "ana");
  await ok(call(env, "PUT", "/api/profile", { user: "ana", body: { data: { level: 1, priorities: ["biceps"], minutes: 60, daysTarget: 4 } } }));
  await sessao(env, "ana", "centro", 8, HALT, 12, 12, 1); await sessao(env, "ana", "centro", 9, HALT, 12, 12, 1);
  const r = await rodar(env, await tokenDe(env, "ana"), "ciclo_contexto", { pedido: "revisao", date: "2026-11-11" });
  assert.deepEqual(r.proximasCargas, [`${HALT}: subir para 13 kg × 8 · Bateu 12 em 2 treinos seguidos: +1 kg.`], "halter vale em qualquer lugar: sem academia na linha");
});

const rel = (dias: number) => new Date(Date.now() - dias * DIA).toISOString().slice(0, 10); // dia relativo a hoje: o teste não quebra com o tempo

test("só sessão TERMINADA conta: a em andamento, com 1 série no topo, não confirma", async () => {
  const env = makeEnv(); await conta(env, "ana");
  await sessao(env, "ana", "centro", 0, HALT, 12, 12, 1, { data: rel(3) });
  await sessao(env, "ana", "centro", 0, HALT, 12, 12, 1, { data: rel(1), aberta: true });
  const st = await boot(env, "ana", rel(0));
  assert.deepEqual(st.historyRecent[HALT].map((s: any) => s.dia), [rel(3)], "boot: só a terminada");
  const r = await rodar(env, await tokenDe(env, "ana"), "ciclo_historico", { tipo: "cargas", exercicioId: HALT, de: rel(10), ate: rel(0) });
  assert.equal(r.proximaCarga.kg, 12, "mantém: 1 de 2");
  assert.match(r.proximaCarga.motivo, /Topo 1 de 2/);
});

test("ordem pelo dia do treino: lançamento retroativo (started_at novo) não vira a mais recente", async () => {
  const env = makeEnv(); await conta(env, "ana");
  await sessao(env, "ana", "centro", 10, HALT, 14, 12, 1);                  // treino do dia 11, lançado no dia
  await sessao(env, "ana", "centro", 7, HALT, 12, 12, 1, { iniciou: 12 });  // treino do dia 8, lançado depois (retroativo)
  const por = (await boot(env, "ana")).historyRecent[HALT];
  assert.deepEqual(por.map((s: any) => [s.dia, s.sets[0].kg]), [["2026-11-11", 14], ["2026-11-08", 12]]);
});

test("revisão com data: só conta sessão até a data pedida (e o histórico respeita o `ate`)", async () => {
  const env = makeEnv(); await conta(env, "ana");
  await ok(call(env, "PUT", "/api/profile", { user: "ana", body: { data: { level: 1, priorities: ["biceps"], minutes: 60, daysTarget: 4 } } }));
  await sessao(env, "ana", "centro", 8, HALT, 12, 12, 1); await sessao(env, "ana", "centro", 9, HALT, 12, 12, 1); // dias 9 e 10: 2 seguidas
  await sessao(env, "ana", "centro", 12, HALT, 20, 12, 1);                                                          // dia 13: depois da data
  const tok = await tokenDe(env, "ana");
  const r = await rodar(env, tok, "ciclo_contexto", { pedido: "revisao", date: "2026-11-11" });
  assert.deepEqual(r.proximasCargas, [`${HALT}: subir para 13 kg × 8 · Bateu 12 em 2 treinos seguidos: +1 kg.`], "o treino de 20 kg, do dia 13, nem existia");
  const h = await rodar(env, tok, "ciclo_historico", { tipo: "cargas", exercicioId: HALT, de: "2026-11-01", ate: "2026-11-11" });
  assert.equal(h.proximaCarga.kg, 13);
});

test("faixa do plano, não só a do catálogo: a mesma que a tela usa", async () => {
  const env = makeEnv(); await conta(env, "ana");
  await sessao(env, "ana", "centro", 1, HALT, 12, 10, 1); await sessao(env, "ana", "centro", 2, HALT, 12, 10, 1); // 10 reps: catálogo 8–12 = não é topo
  const tok = await tokenDe(env, "ana"), pedido = { tipo: "cargas", exercicioId: HALT, de: "2026-11-01", ate: "2026-11-30" };
  assert.match((await rodar(env, tok, "ciclo_historico", pedido)).proximaCarga.motivo, /Mesma carga/);
  const item = { exerciseId: HALT, nm: "Rosca", muscle: "biceps", kind: "isolado", sets: 3, reps: [6, 10], rest: 60, alts: [] }; // o plano do dia: 6–10
  const semana = { plan: { days: [{ date: "2026-11-30", kind: "treino", plan: { name: "x", groups: ["sup"], items: [item] } }] } }; // week_plan já existente (segunda 2026-11-30)
  env.DB.raw.prepare("INSERT INTO week_plan (user_id, week_start, version, plan_json, source, created_at) VALUES (?, '2026-11-30', 1, ?, 'auto', 1)").run(uidDe(env, "ana"), JSON.stringify(semana));
  const c = (await rodar(env, tok, "ciclo_historico", pedido)).proximaCarga;
  assert.deepEqual([c.kg, c.sobe, c.faixa], [13, true, [6, 10]]);
});

test("ciclo_estado: máquina por academia com o local; halter com academia null; nunca a carga de uma academia sem dizer onde", async () => {
  const env = makeEnv(); await conta(env, "ana");
  await sessao(env, "ana", "centro", 1, EXT, 50, 15, 1); await sessao(env, "ana", "bairro", 2, EXT, 30, 15, 1);
  await sessao(env, "ana", "centro", 3, HALT, 12, 12, 1); await sessao(env, "ana", "bairro", 4, HALT, 12, 12, 1);
  const e = (await rodar(env, await tokenDe(env, "ana"), "ciclo_estado", { date: "2026-11-10" })).proximasCargas;
  for (const x of e) assert.ok("academia" in x && typeof x.porAcademia === "boolean", JSON.stringify(x));
  assert.deepEqual(e.filter((x: any) => x.id === EXT).map((x: any) => x.academia).sort(), ["bairro", "centro"]);
  const halt = e.filter((x: any) => x.id === HALT);
  assert.deepEqual(halt.map((x: any) => [x.academia, x.porAcademia, x.sobe]), [[null, false, true]], "halter: uma só, sem academia; as 2 sessões (centro e bairro) contam juntas");
});

test("exercício por tempo (prancha) fica fora da progressão por reps", async () => {
  const env = makeEnv(); await conta(env, "ana");
  await sessao(env, "ana", null, 1, "Plank", 0, 0, undefined, { seg: 60 }); await sessao(env, "ana", null, 2, "Plank", 0, 0, undefined, { seg: 60 });
  const tok = await tokenDe(env, "ana");
  const r = await rodar(env, tok, "ciclo_historico", { tipo: "cargas", exercicioId: "Plank", de: "2026-11-01", ate: "2026-11-30" });
  assert.equal(r.proximaCarga, undefined);
  assert.deepEqual((await rodar(env, tok, "ciclo_estado", { date: "2026-11-10" })).proximasCargas.filter((x: any) => x.id === "Plank"), []);
});

test("janela e corte: sessão com mais de 180 dias fica de fora; o corte é por exercício, com a sessão inteira", async () => {
  const env = makeEnv(); await conta(env, "ana");
  const id = uuid();
  await ok(call(env, "POST", "/api/sessions", { user: "ana", body: { id, date: "2026-11-02", gymId: "centro", plan: PLAN, startedAt: T0 } }));
  for (let k = 1; k <= 12; k++) await ok(call(env, "POST", `/api/sessions/${id}/sets`, { user: "ana", body: { exerciseId: HALT, setNo: k, kg: 12, reps: 12, rir: 1 } }));
  env.DB.raw.prepare("UPDATE session SET finished_at = started_at + 1 WHERE id = ?").run(id);
  const velha = uuid(); // 2025-01: bem fora dos 180 dias do boot de 2026-11-20
  env.DB.raw.prepare("INSERT INTO session (user_id, id, date, gym_id, plan, started_at, finished_at) VALUES (?, ?, '2025-01-05', 'centro', '{}', 1, 2)").run(uidDe(env, "ana"), velha);
  env.DB.raw.prepare("INSERT INTO set_log (user_id, session_id, exercise_id, muscle, set_no, kg, reps, created_at) VALUES (?, ?, ?, 'biceps', 1, 99, 12, 1)").run(uidDe(env, "ana"), velha, HALT);
  const por = (await boot(env, "ana")).historyRecent[HALT];
  assert.equal(por.length, 1, "a de 2025 não entra");
  assert.equal(por[0].sets.length, 12, "a sessão vem inteira, com as 12 séries");
});

test("as ferramentas de leitura não gravam: sem plano da semana, ciclo_estado e ciclo_historico usam o catálogo e não criam week_plan", async () => {
  const env = makeEnv(); await conta(env, "ana");
  await ok(call(env, "PUT", "/api/profile", { user: "ana", body: { data: { level: 1, priorities: ["biceps"], minutes: 60, daysTarget: 4 } } }));
  await sessao(env, "ana", "centro", 1, HALT, 12, 12, 1); await sessao(env, "ana", "centro", 2, HALT, 12, 12, 1);
  const n = () => env.DB.raw.prepare("SELECT COUNT(*) AS n FROM week_plan").get().n as number, tok = await tokenDe(env, "ana");
  assert.equal(n(), 0);
  const e = await rodar(env, tok, "ciclo_estado", { date: "2026-11-10" });
  assert.equal(e.proximasCargas.find((x: any) => x.id === HALT).faixa[1], 12, "catálogo (8–12)");
  const h = await rodar(env, tok, "ciclo_historico", { tipo: "cargas", exercicioId: HALT, de: "2026-11-01", ate: "2026-11-30" });
  assert.deepEqual(h.proximaCarga.faixa, [8, 12]);
  await rodar(env, tok, "ciclo_contexto", { pedido: "revisao", date: "2026-11-11" });
  assert.equal(n(), 0, "nenhuma semana gerada por leitura");
});

test("a janela de 180 dias não apaga a última carga usada: a referência continua (mesmo antiga); só limita a contagem", async () => {
  const env = makeEnv(); await conta(env, "ana");
  await sessao(env, "ana", "centro", 0, HALT, 12, 12, 1, { data: "2025-01-05" }); await sessao(env, "ana", "centro", 0, HALT, 12, 12, 1, { data: "2025-01-07" });
  await sessao(env, "ana", "centro", 0, EXT, 50, 15, 1, { data: "2025-01-06" });
  const st = await boot(env, "ana", "2026-11-20");
  assert.deepEqual(st.historyRecent[HALT].map((s: any) => s.dia), ["2025-01-07"], "só a mais recente (a outra está fora da janela)");
  assert.equal(st.history[HALT][0].kg, 12, "a 'última vez' vem");
  assert.deepEqual(st.historyGym[EXT].map((s: any) => s.dia), ["2025-01-06"]);
  const r = await rodar(env, await tokenDe(env, "ana"), "ciclo_historico", { tipo: "cargas", exercicioId: HALT, de: "2026-11-01", ate: "2026-11-30" });
  assert.equal(r.proximaCarga.kg, 12); assert.match(r.proximaCarga.motivo, /Topo 1 de 2|Mesma carga/, "1 sessão: não confirma o topo");
});

test("MCP: sem week_plan, o day_plan salvo da data vale antes do catálogo (só lê); com week_plan, ele manda", async () => {
  const env = makeEnv(); await conta(env, "ana");
  await sessao(env, "ana", "centro", 1, HALT, 12, 10, 1); await sessao(env, "ana", "centro", 2, HALT, 12, 10, 1);
  const tok = await tokenDe(env, "ana"), pedido = { tipo: "cargas", exercicioId: HALT, de: "2026-11-01", ate: "2026-11-30" };
  const item = (reps: number[]) => ({ exerciseId: HALT, nm: "Rosca", muscle: "biceps", kind: "isolado", sets: 3, reps, rest: 60, alts: [] });
  const uid = uidDe(env, "ana"), n = (t: string) => env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n as number;
  env.DB.raw.prepare("INSERT INTO day_plan (user_id, date, gym_id, plan, source, created_at) VALUES (?, '2026-11-30', NULL, ?, 'manual', 1)").run(uid, JSON.stringify({ name: "x", groups: ["sup"], items: [item([6, 10])] }));
  assert.deepEqual((await rodar(env, tok, "ciclo_historico", pedido)).proximaCarga.faixa, [6, 10], "day_plan antes do catálogo");
  assert.equal(n("week_plan"), 0, "só leitura");
  const semana = { plan: { days: [{ date: "2026-11-30", kind: "treino", plan: { name: "y", groups: ["sup"], items: [item([8, 11])] } }] } };
  env.DB.raw.prepare("INSERT INTO week_plan (user_id, week_start, version, plan_json, source, created_at) VALUES (?, '2026-11-30', 1, ?, 'auto', 1)").run(uid, JSON.stringify(semana));
  assert.deepEqual((await rodar(env, tok, "ciclo_historico", pedido)).proximaCarga.faixa, [8, 11], "week_plan existente manda");
});

test("MCP: exercício por tempo do catálogo e sessão sem carga não sugerem subir", async () => {
  const env = makeEnv(); await conta(env, "ana");
  await sessao(env, "ana", null, 1, "Plank", 0, 0, undefined, { seg: 60 }); await sessao(env, "ana", null, 2, "Plank", 0, 0, undefined, { seg: 60 });
  env.DB.raw.prepare("UPDATE set_log SET segundos = NULL, reps = 12 WHERE exercise_id = 'Plank'").run(); // dado antigo: prancha com reps e sem segundos
  await sessao(env, "ana", "centro", 3, HALT, 0, 12, 1); await sessao(env, "ana", "centro", 4, HALT, 0, 12, 1); // rosca sem carga
  const tok = await tokenDe(env, "ana"), p = { de: "2026-11-01", ate: "2026-11-30" };
  assert.equal((await rodar(env, tok, "ciclo_historico", { tipo: "cargas", exercicioId: "Plank", ...p })).proximaCarga, undefined);
  assert.equal((await rodar(env, tok, "ciclo_historico", { tipo: "cargas", exercicioId: HALT, ...p })).proximaCarga, undefined, "sem carga de trabalho");
});

test("fora da janela: a referência é a última sessão antiga; halter em 2 academias não junta 2 antigas; máquina guarda a última de cada academia", async () => {
  const env = makeEnv(); await conta(env, "ana");
  await sessao(env, "ana", "centro", 0, HALT, 12, 12, 1, { data: "2025-01-05" }); await sessao(env, "ana", "bairro", 0, HALT, 12, 12, 1, { data: "2025-01-07" });
  await sessao(env, "ana", "centro", 0, EXT, 50, 15, 1, { data: "2025-01-05" }); await sessao(env, "ana", "bairro", 0, EXT, 30, 15, 1, { data: "2025-01-07" });
  await sessao(env, "ana", "centro", 0, EXT, 55, 15, 1, { data: "2026-11-10" });     // o centro tem sessão na janela; o bairro só antiga
  const st = await boot(env, "ana", "2026-11-20");
  assert.deepEqual(st.historyRecent[HALT].map((s: any) => s.dia), ["2025-01-07"], "halter: uma só, a mais recente, para não confirmar topo com sessões fora da janela");
  assert.deepEqual(st.historyGym[EXT].map((s: any) => [s.gymId, s.dia]), [["centro", "2026-11-10"], ["bairro", "2025-01-07"]], "centro: a da janela (a antiga do centro fica fora); bairro: a antiga, que é a referência dele");
});
