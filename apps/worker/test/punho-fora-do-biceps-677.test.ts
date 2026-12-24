// #677 Série de exercício com foco no antebraço (rosca de punho, caminhada do fazendeiro) não toma série do bíceps:
// quem registra punho segue com o mesmo bíceps no resto da semana. Worker real, dados fictícios.
import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { EQUIPMENT, creditoMusculos, resumirDia, sanitizarEspelho, volumeSubpartes } from "@ciclo/core";
import { evolucao, janelaEvolucao } from "@ciclo/core/evolucao";
import { call, makeEnv, mcp } from "./fakes.ts";

const SEG = "2026-11-16", TER = "2026-11-17", QUA = "2026-11-18";
const PUNHO = "Palms-Up_Barbell_Wrist_Curl_Over_A_Bench", CAMINHADA = "Farmers_Walk", SUPINO = "Barbell_Bench_Press_-_Medium_Grip";
const PERFIL = {
  level: 2, priorities: ["biceps"], minutes: 60, daysTarget: 4, daysUsual: ["seg", "ter", "qui", "sex"], prefs: {}, pinned: {}, avoid: [],
  goal: { id: "massa_geral", statement: "objetivo fictício" }, meta: { confirmed: true },
};

/** Uma conta que treinou segunda e terça; `punho` soma 8 séries de rosca de punho na segunda e caminhada na terça. */
async function semana(t: TestContext, punho: boolean) {
  let agora = Date.parse(`${SEG}T15:00:00Z`);
  t.mock.method(Date, "now", () => agora);
  const env = makeEnv();
  const c = async (m: string, p: string, body?: unknown) => { const r = await call(env, m, p, { user: "ana", body }); assert.ok(r.status < 300, `${m} ${p}: ${r.text}`); return r.data; };
  await c("PUT", "/api/profile", { data: PERFIL });
  await c("PUT", "/api/gyms/acad1", { name: "Academia fictícia", equipment: EQUIPMENT.map((e) => e.id) });
  const dia = async (data: string, sid: string, series: [string, number, Record<string, unknown>][]) => {
    agora = Date.parse(`${data}T15:00:00Z`);
    await c("POST", "/api/sessions", { id: sid, date: data, plan: { name: "Treino", groups: ["sup"], items: [] }, startedAt: agora });
    for (const [exerciseId, n, serie] of series) for (let setNo = 1; setNo <= n; setNo++) await c("POST", `/api/sessions/${sid}/sets`, { exerciseId, setNo, muscle: "biceps", ...serie });
    await c("POST", `/api/sessions/${sid}/finish`, { feedback: {} });
  };
  await dia(SEG, "0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c5d", [[SUPINO, 4, { kg: 40, reps: 8 }], ...(punho ? [[PUNHO, 8, { kg: 10, reps: 15 }] as [string, number, Record<string, unknown>]] : [])]);
  await dia(TER, "1c8d7b3f-2e30-4b4c-9d0e-1f2a3b4c5d6e", [[SUPINO, 4, { kg: 40, reps: 8 }], ...(punho ? [[CAMINHADA, 3, { segundos: 30 }] as [string, number, Record<string, unknown>]] : [])]);
  agora = Date.parse(`${QUA}T15:00:00Z`);
  const week = (await c("GET", `/api/week?date=${QUA}`)).week;
  const hoje = (await c("POST", "/api/plan-day", { date: QUA, daysLeft: 2 }));
  return { env, week, hoje, c };
}

test("8 séries de punho + caminhada: o bíceps que resta e o treino de quinta não mudam", async (t) => {
  const sem = await semana(t, false), com = await semana(t, true);
  const planos = (w: any) => w.days.filter((d: any) => d.date > QUA).map((d: any) => [d.dow, d.plan?.items.map((i: any) => [i.exerciseId, i.sets]), d.plan?.perMuscle]);
  assert.deepEqual(planos(com.week), planos(sem.week));
  assert.ok(planos(sem.week)[0][2].biceps > 0, "quinta tem bíceps");
  assert.deepEqual([com.hoje.input.done, com.hoje.input.freq], [sem.hoje.input.done, sem.hoje.input.freq]);
  assert.deepEqual(com.hoje.plan.items, sem.hoje.plan.items);
  assert.deepEqual(com.week.meta, sem.week.meta, "meta da semana");
  // Hoje e Evolução (volume por músculo e "2× na semana") saem iguais
  const opts = { hoje: QUA, prioridades: ["biceps"], diasMeta: 4 };
  const volume = async (conta: typeof com) => {
    const h = (await conta.c("GET", `/api/home?date=${QUA}`)).home.series;
    const raw = (await conta.c("GET", "/api/evolucao?de=2026-11&ate=2026-11")).evolucao;
    const janela = janelaEvolucao("semana", QUA);
    assert.ok(janela.ok);
    const ev = evolucao(janela.j, [raw], { ...opts, objetivo: { bracoCm: 0, cinturaCm: 0, pesoKg: 0 }, metaProteina: 0, metaKcal: 0 });
    return [h.volume, h.freq2, ev.treino.freq2, ev.musculos.linhas.map((m) => [m.muscle, m.total])];
  };
  assert.deepEqual(await volume(com), await volume(sem));
  // segunda e terça continuam como dias treinados, com as séries no histórico
  for (const d of [SEG, TER]) assert.equal(com.week.days.find((x: any) => x.date === d).status, "feito", d);
  assert.equal((await com.c("GET", "/api/sessions")).sessions.reduce((a: number, s: any) => a + s.sets, 0), 19);
  // o mapa (subparte) continua contando o antebraço
  assert.equal(volumeSubpartes({ [PUNHO]: 8 }).antebraco, 8);
  // o espelho da conta não descarta as séries
  const exportado = (await call(com.env, "GET", "/api/account/export", { user: "ana" })).data;
  assert.equal(sanitizarEspelho(exportado).espelho.set_log.length, 19);
});

test("dia só de punho continua sendo dia treinado", async (t) => {
  let agora = Date.parse(`${SEG}T15:00:00Z`);
  t.mock.method(Date, "now", () => agora);
  const env = makeEnv(), sid = "0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c5d";
  const c = async (m: string, p: string, body?: unknown) => (await call(env, m, p, { user: "ana", body })).data;
  await c("PUT", "/api/profile", { data: PERFIL });
  await c("PUT", "/api/gyms/acad1", { name: "Academia fictícia", equipment: EQUIPMENT.map((e) => e.id) });
  await c("POST", "/api/sessions", { id: sid, date: SEG, plan: { name: "Treino", groups: ["sup"], items: [] }, startedAt: Date.now() });
  await c("POST", `/api/sessions/${sid}/sets`, { exerciseId: PUNHO, setNo: 1, kg: 10, reps: 15 });
  agora = Date.parse(`${TER}T15:00:00Z`);
  const dia = (await c("GET", `/api/week?date=${TER}`)).week.days.find((x: any) => x.date === SEG);
  assert.equal(dia.status, "feito");
});

test("plano salvo com punho: ocupa o treino, mas não conta como bíceps", () => {
  const item = (exerciseId: string, sets: number) => ({ exerciseId, nm: exerciseId, muscle: "biceps" as const, kind: "livre" as const, sets, reps: [8, 12] as [number, number], rest: 60, alts: [] });
  const r = resumirDia({ items: [item("Incline_Dumbbell_Curl", 3), item(PUNHO, 4)], prehab: [] });
  assert.deepEqual([r.perMuscle, r.setsTotal], [{ biceps: 3 }, 7]);
  assert.deepEqual(creditoMusculos({ Incline_Dumbbell_Curl: 3, [PUNHO]: 4, [CAMINHADA]: 2 }), { biceps: 3 });
});

test("registrado pelo MCP também fica fora do bíceps", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${SEG}T15:00:00Z`));
  const env = makeEnv();
  await call(env, "PUT", "/api/profile", { user: "ana", body: { data: PERFIL } });
  await call(env, "PUT", "/api/gyms/acad1", { user: "ana", body: { name: "Academia fictícia", equipment: EQUIPMENT.map((e) => e.id) } });
  const token = (await call(env, "POST", "/api/account/tokens", { user: "ana", body: { label: "teste" } })).data.token;
  const r = await mcp(env, token, "ciclo_treino_registrar", { date: SEG, exercicioId: PUNHO, series: [{ kg: 10, reps: 15 }] });
  assert.ok(!r.data.result?.isError, r.text);
  const hoje = (await call(env, "POST", "/api/plan-day", { user: "ana", body: { date: SEG, daysLeft: 2 } })).data;
  assert.equal(hoje.input.done.biceps ?? 0, 0);
});

test("ciclo_catalogo marca os de escolha manual e diz o foco do antebraço", async () => {
  const env = makeEnv();
  await call(env, "PUT", "/api/profile", { user: "ana", body: { data: PERFIL } });
  const token = (await call(env, "POST", "/api/account/tokens", { user: "ana", body: { label: "teste" } })).data.token;
  const r = await mcp(env, token, "ciclo_catalogo", { muscle: "biceps", limite: 60 });
  const lista = JSON.parse(r.data.result.content[0].text).itens as { id: string; manual?: boolean; foco?: string }[];
  const punho = lista.find((e) => e.id === PUNHO)!, rosca = lista.find((e) => e.id === "Incline_Dumbbell_Curl")!;
  assert.deepEqual([punho.manual, punho.foco], [true, "antebraco"]);
  assert.deepEqual([rosca.manual, rosca.foco], [undefined, undefined]);
});
