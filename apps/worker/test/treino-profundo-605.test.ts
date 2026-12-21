// #605 "Gerar treino" profundo no Worker real sobre D1 em memória: lê o histórico numa leitura só (filtrada por user_id),
// devolve { week, etapas }, roda no ctx.waitUntil, não duplica a inbox, tem número fixo de consultas e não loga dor.
// Dados fictícios (contas "ana"/"bia", cargas e datas inventadas).
import { test } from "node:test";
import assert from "node:assert/strict";
import { EXERCISES, PAIN_REGIONS } from "@ciclo/core";
import { call, makeEnv, mcp } from "./fakes.ts";

const QUA = "2026-11-18", SAB = "2026-11-21";
const EQ = ["halteres", "banco", "polia", "barra"];
const DIAS = ["seg", "ter", "qui", "sex"];
const IDS = ["rotina", "historico", "volume", "cuidados", "escolha", "pronto"];
const naQuarta = (t: any) => t.mock.method(Date, "now", () => Date.parse(`${QUA}T15:00:00Z`));
const worker = (await import("../src/index.ts")).default as { fetch(r: Request, e: unknown, c?: unknown): Promise<Response> };

async function conta(env: any, user: string) {
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
  const r = await c("PUT", "/api/profile", { data: { level: 1, priorities: ["ombro", "biceps"], minutes: 60, daysTarget: 4, daysUsual: DIAS, prefs: {}, pinned: {}, avoid: [], goal: { id: "bracos_ombros", statement: "objetivo fictício" } } });
  assert.equal(r.status, 200, r.text);
  assert.equal((await c("PUT", "/api/gyms/acad1", { name: "Academia Exemplo", equipment: EQ })).status, 200);
  const uid = env.DB.raw.prepare("SELECT id FROM user WHERE email LIKE ?1").get(`${user}%`).id as string;
  return { c, uid };
}
/** Sessões fictícias nas 4 semanas antes de hoje (nada nesta semana): `n` exercícios por sessão, 3 séries cada. */
function historico(env: any, uid: string, ids: string[], semanas = 4) {
  let k = 0;
  for (let w = 1; w <= semanas; w++) for (const off of [0, 2]) {
    const date = new Date(Date.parse("2026-11-16T12:00:00Z") - w * 7 * 864e5 + off * 864e5).toISOString().slice(0, 10);
    const sid = `s-${uid.slice(0, 6)}-${k++}`, at = Date.parse(`${date}T18:00:00Z`);
    env.DB.raw.prepare("INSERT INTO session (user_id, id, date, plan, started_at, finished_at, closed_by) VALUES (?1, ?2, ?3, '{}', ?4, ?5, 'usuario')").run(uid, sid, date, at, at + 50 * 60e3);
    for (const id of ids) for (let s = 1; s <= 3; s++) {
      const ex = EXERCISES.find((e) => e.id === id)!;
      env.DB.raw.prepare("INSERT INTO set_log (user_id, session_id, exercise_id, muscle, set_no, kg, reps, rir, created_at) VALUES (?1, ?2, ?3, ?4, ?5, 12, 10, 2, ?6)").run(uid, sid, id, ex.m, s, at + s);
    }
  }
}
const pendentes = (env: any, uid: string) => env.DB.raw.prepare("SELECT COUNT(*) AS n FROM inbox WHERE user_id = ?1 AND action = 'revisar_treino' AND status = 'pendente'").get(uid).n;
const ombroValido = () => EXERCISES.filter((e) => e.m === "ombro" && !e.planOff && e.eq.every((q) => EQ.includes(q))).map((e) => e.id);

test("rota devolve { week, etapas } com as 6 etapas e usa o histórico real (o mais feito entra)", async (t) => {
  naQuarta(t);
  const env = makeEnv();
  const a = await conta(env, "ana");
  const [, , terceiro] = ombroValido();
  historico(env, a.uid, [terceiro]);
  const g = await a.c("POST", `/api/week/day/${QUA}/gerar-treino`, { today: QUA });
  assert.equal(g.status, 200, g.text);
  assert.deepEqual(g.data.etapas.map((e: any) => e.id), IDS);
  for (const e of g.data.etapas) assert.ok(typeof e.titulo === "string" && typeof e.achado === "string" && e.achado.length > 0);
  const ach = Object.fromEntries(g.data.etapas.map((e: any) => [e.id, e.achado]));
  assert.match(ach.historico, /^Mais feitos: /);
  const d = g.data.week.days.find((x: any) => x.date === QUA);
  assert.equal(d.plan.revisao, "pendente");
  assert.ok(g.data.week.days.some((x: any) => x.plan?.items?.some((i: any) => i.exerciseId === terceiro)), "o exercício mais feito entra");
  assert.equal(pendentes(env, a.uid), 1);
});

test("isolamento: a conta B não vê as séries da A (sem o filtro por user_id, B herdaria o histórico da A)", async (t) => {
  naQuarta(t);
  const env = makeEnv();
  const a = await conta(env, "ana"), b = await conta(env, "bia");
  historico(env, a.uid, ombroValido().slice(0, 3));
  env.DB.raw.prepare("INSERT INTO day_plan (user_id, date, plan, source, created_at) VALUES (?1, '2026-11-10', ?2, 'manual', 1)")
    .run(a.uid, JSON.stringify({ items: [{ exerciseId: ombroValido()[2], muscle: "ombro", sets: 3 }] }));
  const gb = await b.c("POST", `/api/week/day/${QUA}/gerar-treino`, { today: QUA });
  assert.equal(gb.status, 200, gb.text);
  const ach = Object.fromEntries(gb.data.etapas.map((e: any) => [e.id, e.achado]));
  assert.match(ach.rotina, /^Primeiro treino por aqui/, "B não tem treino nenhum");
  assert.match(ach.historico, /^Sem histórico ainda/, "B não herda séries nem treinos da A");
  assert.equal(pendentes(env, a.uid), 0, "nada na caixa da A");
  const ga = await a.c("POST", `/api/week/day/${QUA}/gerar-treino`, { today: QUA });
  assert.match(ga.data.etapas[1].achado, /^Mais feitos: /);
});

test("duas chamadas seguidas para o mesmo dia não duplicam day_plan nem o pedido na inbox", async (t) => {
  naQuarta(t);
  const env = makeEnv();
  const a = await conta(env, "ana");
  const [r1, r2] = await Promise.all([1, 2].map(() => a.c("POST", `/api/week/day/${QUA}/gerar-treino`, { today: QUA })));
  for (const r of [r1, r2]) assert.ok(r.status === 200 || r.status === 409, r.text);
  assert.ok(r1.status === 200 || r2.status === 200);
  assert.equal(pendentes(env, a.uid), 1, "um pedido só");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM day_plan WHERE user_id = ?1 AND date = ?2").get(a.uid, QUA).n, 1);
  // repetir depois de pronto: o dia já tem treino
  assert.equal((await a.c("POST", `/api/week/day/${QUA}/gerar-treino`, { today: QUA })).status, 409);
  assert.equal(pendentes(env, a.uid), 1);
});

test("número de consultas por geração é constante (não cresce com o histórico); tempo da rota medido", async (t) => {
  naQuarta(t);
  const contar = (env: any) => {
    const db = env.DB, n = { prepare: 0, batch: 0 };
    env.DB = { ...db, raw: db.raw, prepare: (s: string) => { n.prepare++; return db.prepare(s); }, batch: (st: unknown[]) => { n.batch++; return db.batch(st); } };
    return n;
  };
  const medidas: { n: { prepare: number; batch: number }; ms: number }[] = [];
  for (const ids of [ombroValido().slice(0, 1), EXERCISES.filter((e) => !e.planOff && e.eq.every((q) => EQ.includes(q))).slice(0, 24).map((e) => e.id)]) {
    const env = makeEnv();
    const a = await conta(env, "ana");
    historico(env, a.uid, ids);
    await a.c("GET", `/api/week?date=${QUA}`); // a semana já existe nas duas contas
    const n = contar(env);
    const t0 = performance.now();
    const g = await a.c("POST", `/api/week/day/${SAB}/gerar-treino`, { today: QUA });
    medidas.push({ n, ms: performance.now() - t0 });
    assert.equal(g.status, 200, g.text);
  }
  assert.deepEqual(medidas[0].n, medidas[1].n, "mesmo número de consultas com 1 ou 24 exercícios no histórico");
  t.diagnostic(`gerar-treino: ${medidas.map((m) => `${Math.round(m.ms)} ms`).join(" · ")} (1 e 24 exercícios × 8 sessões); ${medidas[1].n.prepare} prepares, ${medidas[1].n.batch} batches`);
  assert.ok(medidas[1].ms < 10_000, "abaixo de 10 s (senão, abrir issue para fila)");
});

test("a geração roda numa promessa do ctx.waitUntil e o treino fica salvo", async (t) => {
  naQuarta(t);
  const env = makeEnv();
  const a = await conta(env, "ana");
  const espera: Promise<unknown>[] = [];
  const ctx = { waitUntil: (p: Promise<unknown>) => { espera.push(p); }, passThroughOnException() {} };
  const r = await worker.fetch(new Request(`http://localhost:8791/api/week/day/${QUA}/gerar-treino`, {
    method: "POST", headers: { "x-dev-user": "ana", "Content-Type": "application/json" }, body: JSON.stringify({ today: QUA }),
  }), env, ctx);
  assert.equal(r.status, 200, await r.clone().text());
  // a promessa da geração resolve com as etapas (a do subirVersaoDepois não): sem o waitUntil da geração, isto falha
  const valores = await Promise.all(espera);
  assert.ok(valores.some((v) => Array.isArray(v) && v.length === 6 && v[0]?.id === "rotina"), "a geração foi registrada no waitUntil");
  const row = env.DB.raw.prepare("SELECT source, plan FROM day_plan WHERE user_id = ?1 AND date = ?2").get(a.uid, QUA);
  assert.equal(row.source, "claude");
  assert.equal(JSON.parse(row.plan).revisao, "pendente");
});

test("canário: erro ao gerar dá mensagem em português com tentar de novo e nenhum texto de dor nos logs", async (t) => {
  naQuarta(t);
  const env = makeEnv();
  const a = await conta(env, "ana");
  assert.equal((await a.c("POST", "/api/pains", { region: "ombro_e", intensity: 2, context: "dor fictícia canário" })).status, 201);
  const logs: string[] = [];
  for (const k of ["log", "error", "warn", "info", "debug"] as const) t.mock.method(console, k, (...x: unknown[]) => { logs.push(x.map(String).join(" ")); });
  // sucesso com dor: não loga nada da dor
  const ok = await a.c("POST", `/api/week/day/${QUA}/gerar-treino`, { today: QUA });
  assert.equal(ok.status, 200, ok.text);
  assert.equal(ok.data.etapas.find((e: any) => e.id === "cuidados").achado, "1 cuidado aplicado");
  // falha na leitura do histórico: 503 com a frase da pessoa
  const db = env.DB;
  env.DB = { ...db, raw: db.raw, prepare: db.prepare, batch: (st: { sql: string }[]) => (st.some((s) => /FROM set_log l JOIN session s/.test(s.sql) && /exercise_skip/.test(st.map((x) => x.sql).join())) ? Promise.reject(new Error("falha fictícia ombro_e dor fictícia canário")) : db.batch(st)) };
  const r = await a.c("POST", `/api/week/day/${SAB}/gerar-treino`, { today: QUA });
  assert.equal(r.status, 503, r.text);
  assert.match(r.data.error, /^Não deu para gerar agora\. Tente de novo\.$/);
  const regiao = PAIN_REGIONS.find((x) => x.id === "ombro_e")!;
  for (const l of logs) for (const x of ["ombro_e", regiao.nm, "canário", "fictícia"]) assert.ok(!l.includes(x), `log com "${x}": ${l}`);
});

test("MCP ciclo_semana_gerar continua igual (contrato sem mudança)", async (t) => {
  naQuarta(t);
  const env = makeEnv();
  const a = await conta(env, "ana");
  const token = (await a.c("POST", "/api/account/tokens", { label: "teste" })).data.token as string;
  const r = await mcp(env, token, "ciclo_semana_gerar", { dia: SAB, foco: ["ombro"] });
  assert.equal(r.status, 200, r.text);
  assert.ok(!r.data.result.isError, r.data.result.content[0].text);
});

test("dia que ganhou plano da IA no meio da geração: o pedido explícito substitui e há um pedido de revisão só", async (t) => {
  naQuarta(t);
  const env = makeEnv();
  const a = await conta(env, "ana");
  const db = env.DB;
  // o Chat salva o dia depois da conferência e antes da gravação (corrida): a gravação substitui qualquer source
  env.DB = { ...db, raw: db.raw, prepare: db.prepare, batch: (st: { sql: string }[]) => {
    if (st.some((s) => /exercise_skip/.test(s.sql))) db.raw.prepare("INSERT INTO day_plan (user_id, date, plan, source, created_at) VALUES (?1, ?2, ?3, 'claude', 1)")
      .run(a.uid, QUA, JSON.stringify({ name: "Do Chat", items: [] }));
    return db.batch(st);
  } };
  const g = await a.c("POST", `/api/week/day/${QUA}/gerar-treino`, { today: QUA });
  assert.equal(g.status, 200, g.text);
  const row = db.raw.prepare("SELECT source, plan FROM day_plan WHERE user_id = ?1 AND date = ?2").get(a.uid, QUA);
  assert.equal(row.source, "claude");
  assert.equal(JSON.parse(row.plan).revisao, "pendente", "o plano novo foi gravado");
  assert.ok(JSON.parse(row.plan).items.length > 0);
  assert.equal(pendentes(env, a.uid), 1);
});

test("saúde do perfil (gestação) entra no gerador: a etapa de cuidados conta e o aviso aparece", async (t) => {
  naQuarta(t);
  const env = makeEnv();
  const a = await conta(env, "ana");
  env.DB.raw.prepare("UPDATE profile SET data = json_set(data, '$.saude', json('[\"gestacao\"]')) WHERE user_id = ?1").run(a.uid);
  assert.deepEqual(JSON.parse(env.DB.raw.prepare("SELECT data FROM profile WHERE user_id = ?1").get(a.uid).data).saude, ["gestacao"]);
  const g = await a.c("POST", `/api/week/day/${QUA}/gerar-treino`, { today: QUA });
  assert.equal(g.status, 200, g.text);
  assert.equal(g.data.etapas.find((e: any) => e.id === "cuidados").achado, "1 cuidado aplicado");
});

test("revisão da IA valida contra os limites do profundo (minutos do histórico e desconto)", async (t) => {
  naQuarta(t);
  const env = makeEnv();
  const a = await conta(env, "ana");
  historico(env, a.uid, [ombroValido()[0]]); // 8 sessões de 50 min → o dia cabe em 55 min
  const g = await a.c("POST", `/api/week/day/${QUA}/gerar-treino`, { today: QUA });
  assert.equal(g.status, 200, g.text);
  const plano = g.data.week.days.find((x: any) => x.date === QUA).plan;
  assert.ok(plano.items.reduce((s: number, i: any) => s + i.sets, 0) * 3 <= 55, "o dia já sai dentro dos 55 min");
  const token = (await a.c("POST", "/api/account/tokens", { label: "teste" })).data.token as string;
  const itens = plano.items.map((i: any) => ({ id: i.exerciseId, sets: Math.min(6, i.sets + 1) }));
  const r = await mcp(env, token, "ciclo_revisar_treino", { date: QUA, itens });
  const out = JSON.parse(r.data.result.content[0].text);
  assert.equal(out.aplicado, false, JSON.stringify(out));
  assert.ok(out.violacoes.some((v: string) => /min|falta na semana|passa de/.test(v)), JSON.stringify(out.violacoes));
  // e a revisão igual ao gerado (dentro dos limites) é aceita
  const igual = plano.items.map((i: any) => ({ id: i.exerciseId, sets: i.sets }));
  await a.c("POST", `/api/week/day/${SAB}/gerar-treino`, { today: QUA });
  const sab = (await a.c("GET", `/api/week?date=${QUA}`)).data.week.days.find((x: any) => x.date === SAB).plan;
  const ok = JSON.parse((await mcp(env, token, "ciclo_revisar_treino", { date: SAB, itens: sab.items.map((i: any) => ({ id: i.exerciseId, sets: i.sets })) })).data.result.content[0].text);
  assert.equal(ok.aplicado, true, JSON.stringify(ok));
  void igual;
});

test("Gerar outro (action outro) usa o gerador profundo: 6 etapas, histórico respeitado e as respostas como restrição", async (t) => {
  naQuarta(t);
  const env = makeEnv();
  const a = await conta(env, "ana");
  const [, , terceiro] = ombroValido();
  historico(env, a.uid, [terceiro]);
  const r = await a.c("POST", `/api/week/day/${QUA}`, { action: "outro", today: QUA, opts: { ocupados: ["polia"], leve: true } });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.data.etapas.map((e: any) => e.id), IDS);
  assert.match(r.data.etapas[1].achado, /^Mais feitos: /);
  const d = r.data.week.days.find((x: any) => x.date === QUA);
  assert.equal(d.plan.leve, true);
  for (const i of d.plan.items) { assert.ok(!EXERCISES.find((e) => e.id === i.exerciseId)!.eq.includes("polia"), `${i.exerciseId} usa polia`); assert.equal(i.rir, 3); }
  assert.ok(d.plan.items.some((i: any) => i.exerciseId === terceiro) || EXERCISES.find((e) => e.id === terceiro)!.eq.includes("polia"), "o mais feito entra");
  assert.equal(pendentes(env, a.uid), 1);
});
