// #667 Worker real sobre D1 em memória: a meta da semana cabe na rotina, nasce com a semana, segue nas versões, é a mesma no
// contexto da IA e não depende de outra conta. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MUSCULOS_DO_PLANO, weeklyTargets } from "@ciclo/core";
import { call, makeEnv, mcp } from "./fakes.ts";

const SEG = "2026-11-16", TER = "2026-11-17", QUA = "2026-11-18";
const EQ = ["halteres", "banco", "polia", "barra", "puxador", "legpress", "extensora", "flexora"];
const PERFIL = { level: 0, priorities: [], minutes: 60, daysTarget: 2, daysUsual: ["seg", "qui"], prefs: {}, pinned: {}, avoid: [], goal: { statement: "objetivo fictício" } };
const em = (t: any, dia: string) => t.mock.method(Date, "now", () => Date.parse(`${dia}T13:00:00Z`));
const ALVO = weeklyTargets(0, []) as Record<string, number>;
const soma = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

async function conta(env: any, user: string) {
  const c = async (m: string, p: string, body?: unknown) => { const r = await call(env, m, p, { user, body }); assert.ok(r.status === 200 || r.status === 201, `${m} ${p}: ${r.status}`); return r.data; };
  await c("PUT", "/api/profile", { data: PERFIL });
  await c("PUT", "/api/gyms/acad1", { name: "Academia Exemplo", equipment: EQ });
  const semana = async (d: string) => (await c("GET", `/api/week?date=${d}`)).week;
  let tk: string | null = null;
  const token = async () => (tk ??= (await c("POST", "/api/account/tokens", { label: "teste" })).token as string);
  return { c, semana, token };
}
async function contextoIA(env: any, a: Awaited<ReturnType<typeof conta>>, date: string, pedido = "tempo") {
  const r = await mcp(env, await a.token(), "ciclo_contexto", { pedido, date });
  assert.equal(r.status, 200, r.text);
  assert.ok(!r.data.result.isError, r.text);
  return JSON.parse(r.data.result.content[0].text).volume as Record<string, string>;
}

test("a meta cabe em 2 × 60 min, segue nas versões e o contexto da IA mostra a mesma", async (t) => {
  em(t, SEG);
  const env = makeEnv(), a = await conta(env, "ana"), w = await a.semana(SEG);
  assert.ok(soma(w.meta.series) > 0 && soma(w.meta.series) <= 40, `${soma(w.meta.series)}`);
  assert.ok(soma(w.targets) > soma(w.meta.series), "o alvo recomendado não muda");
  assert.equal(w.closePct, 100);
  for (const [m, linha] of Object.entries(await contextoIA(env, a, SEG))) assert.equal(linha, `feito 0 · meta ${w.meta.series[m]} · alvo ${ALVO[m]} · 0×`, m);
  // extra: versão nova, mesmo total (os dias remontados podem trocar 2 séries de músculo, e cumprir tudo segue dando 100%); falta: a mesma meta
  await a.c("POST", `/api/week/day/${TER}`, { action: "extra", today: SEG });
  const x = await a.semana(SEG);
  assert.ok(x.version > w.version);
  assert.equal(soma(x.meta.series), soma(w.meta.series)); assert.equal(x.closePct, 100);
  const f = (await a.c("POST", `/api/week/day/${SEG}`, { action: "falta", resposta: "nao_fui", today: TER })).week;
  assert.deepEqual(f.meta, x.meta);
  assert.equal(f.closePct, 100, "o extra de hoje cobre a segunda perdida");
  // rotina nova + regenerar: a meta se refaz
  await a.c("PATCH", "/api/profile", { data: { daysTarget: 4, daysUsual: ["seg", "qua", "qui", "sab"] } });
  assert.deepEqual((await a.semana(TER)).meta, x.meta, "mudar o perfil sem refazer a semana não mexe na meta");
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
  const nova = await a.semana(SEG);
  assert.equal(soma(nova.meta.series), soma(w.meta.series)); assert.equal(nova.closePct, 100);
});

// ---------- trocar o conteúdo refaz a meta (rota real) ----------
/** Séries por músculo de tudo o que a semana pede (dias de treino). */
const pedido = (w: any) => { const o: Record<string, number> = {}; for (const d of w.days) if (d.kind === "treino") for (const [m, v] of Object.entries(d.plan?.perMuscle ?? {})) o[m] = (o[m] ?? 0) + (v as number); return o; };
const fecha = (w: any, onde: string) => {
  const p = pedido(w);
  for (const m of MUSCULOS_DO_PLANO) { assert.ok(w.meta.series[m] <= (p[m] ?? 0), `${onde} ${m}: meta ${w.meta.series[m]}, semana ${p[m] ?? 0}`); assert.ok(w.meta.series[m] <= w.targets[m], `${onde} ${m}: passou do alvo`); }
  assert.equal(w.closePct, 100, onde);
};
const QUI = "2026-11-19", SEX = "2026-11-20", SAB = "2026-11-21";
for (const [nome, agir] of Object.entries({
  outro: (a) => a.c("POST", `/api/week/day/${QUI}`, { action: "outro", today: SEG, opts: { estilo: "livre" } }),
  "gerar com foco": (a) => a.c("POST", `/api/week/day/${QUI}`, { action: "gerar", today: SEG, opts: { focus: ["biceps"] } }),
  mover: (a) => a.c("POST", `/api/week/day/${QUI}`, { action: "mover", to: SEX, today: SEG }),
  trocar: (a) => a.c("POST", `/api/week/day/${QUI}`, { action: "trocar", to: SAB, today: SEG }),
  empurrar: (a) => a.c("POST", "/api/week/empurrar", { today: SEG, apply: true }),
  "treino salvo pela IA": async (a, env) => {
    const r = await mcp(env, await a.token(), "ciclo_salvar_treino_do_dia", { date: QUI, motivo: "teste fictício", itens: [{ id: "Incline_Dumbbell_Curl", sets: 6 }, { id: "Pushups", sets: 4 }] });
    assert.ok(!r.data.result?.isError, r.text);
  },
} as Record<string, (a: Awaited<ReturnType<typeof conta>>, env: any) => Promise<unknown>>)) test(`${nome}: cumprir a semana nova fecha em 100%`, async (t) => {
  em(t, SEG);
  const env = makeEnv(), a = await conta(env, "ana");
  await a.c("PATCH", "/api/profile", { data: { level: 1, priorities: ["ombro"] } });
  const antes = await a.semana(SEG);
  await agir(a, env);
  const w = await a.semana(SEG);
  assert.ok(w.version > antes.version);
  assert.notDeepEqual(w.days.map((d: any) => d.plan?.perMuscle ?? null), antes.days.map((d: any) => d.plan?.perMuscle ?? null), "a semana mudou");
  fecha(w, nome);
});

test("contexto da IA só lê: não cria nem ajusta a semana; sem meta, fica o recomendado", async (t) => {
  em(t, SEG);
  const env = makeEnv() as any, a = await conta(env, "ana");
  const linhas = () => JSON.stringify(env.DB.raw.prepare("SELECT user_id, week_start, version, plan_json FROM week_plan ORDER BY 1, 2, 3").all());
  for (const p of ["gerar", "tempo", "revisao"]) assert.equal((await contextoIA(env, a, SEG, p)).peito, `feito 0 · alvo ${ALVO.peito} · 0×`, p);
  assert.equal(linhas(), "[]", "nenhuma semana nasceu da leitura");
  const w = await a.semana(SEG);
  // presença marcada fora do app: na leitura do app a semana se reorganizaria; o contexto não mexe nela
  env.DB.raw.prepare("INSERT INTO attendance (user_id, date, status, source, updated_at) SELECT id, ?, 'nao_fui', 'app', 1 FROM user").run(SEG);
  const antes = linhas();
  for (const p of ["gerar", "tempo", "revisao"]) assert.equal((await contextoIA(env, a, SEG, p)).peito, `feito 0 · meta ${w.meta.series.peito} · alvo ${ALVO.peito} · 0×`, p);
  assert.equal(linhas(), antes);
  // semana guardada antes da meta: calculada sem gravar; guardado quebrado: o pedido responde com o recomendado
  env.DB.raw.prepare("UPDATE week_plan SET plan_json = json_remove(plan_json, '$.plan.meta')").run();
  const semMeta = linhas();
  assert.match((await contextoIA(env, a, SEG)).peito, /^feito 0 · meta \d+ · alvo/);
  assert.equal(linhas(), semMeta);
  env.DB.raw.prepare(`UPDATE week_plan SET plan_json = '{"plan":{"days":7}}'`).run();
  for (const p of ["gerar", "tempo", "revisao"]) assert.equal((await contextoIA(env, a, SEG, p)).peito, `feito 0 · alvo ${ALVO.peito} · 0×`, p);
});

test("mudar dias ou minutos, agir num dia e regenerar: a mesma meta de quem só regenerou (rota real)", async (t) => {
  em(t, SEG);
  const dias = (n: number) => ({ daysTarget: n, daysUsual: n === 2 ? ["seg", "qui"] : ["seg", "qua", "qui", "sab"] });
  const DOM = "2026-11-22", folga = [DOM, { action: "folga" }] as const, extra = [TER, { action: "extra" }] as const, outro = [QUI, { action: "outro", opts: { estilo: "livre" } }] as const;
  let u = 0;
  const env = makeEnv(), rodar = async (de: object, para: object, passo?: readonly [string, object], reset = true) => {
    const a = await conta(env, `p${u++}`);
    await a.c("PATCH", "/api/profile", { data: de }); await a.semana(SEG);
    await a.c("PATCH", "/api/profile", { data: para });
    if (passo) await a.c("POST", `/api/week/day/${passo[0]}`, { ...passo[1], today: SEG });
    return (await a.c("POST", "/api/week/regenerate", { date: SEG, reset, apply: true })).week;
  };
  for (const [nome, de, para] of [["4 → 2 dias", dias(4), dias(2)], ["2 → 4 dias", dias(2), dias(4)], ["60 → 30 min", { minutes: 60 }, { minutes: 30 }], ["30 → 60 min", { minutes: 30 }, { minutes: 60 }]] as [string, object, object][]) {
    const controle = await rodar(de, para);
    for (const p of [folga, extra, outro]) {
      const w = await rodar(de, para, p), onde = `${nome}, ${JSON.stringify(p[1])}`;
      assert.deepEqual(w.meta.series, controle.meta.series, onde); fecha(w, onde);
    }
  }
  // "não treinei" na segunda, sem reset: cobra os 2 dias da rotina nova, uma vez cada
  const w = await rodar(dias(4), dias(2), [SEG, { action: "falta", resposta: "nao_fui" }], false);
  assert.ok(soma(w.meta.series) > 30 && soma(w.meta.series) <= 40, `${soma(w.meta.series)}`);
  assert.ok(w.closePct < 60, `a falta continua contando: ${w.closePct}%`);
});

test("meta guardada fora do formato: a semana abre e a meta é refeita", async (t) => {
  em(t, SEG);
  const env = makeEnv() as any, a = await conta(env, "ana"), certa = (await a.semana(SEG)).meta.series;
  for (const ruim of ["{}", "7", '{"series":{"peito":"x"}}']) {
    env.DB.raw.prepare("UPDATE week_plan SET plan_json = json_set(plan_json, '$.plan.meta', json(?))").run(ruim);
    const w = await a.semana(SEG);
    assert.deepEqual(w.meta.series, certa, ruim); assert.equal(w.closePct, 100, ruim);
    assert.equal((await contextoIA(env, a, SEG)).peito, `feito 0 · meta ${certa.peito} · alvo ${ALVO.peito} · 0×`, ruim);
  }
});

test("IA salva treino em semana futura numa conta sem semana: a meta vale a semana inteira", async (t) => {
  em(t, SEG);
  const env = makeEnv() as any, a = await conta(env, "ana"), b = await conta(env, "bia"), salvar = async (x: typeof a, date: string) => {
    const r = await mcp(env, await x.token(), "ciclo_salvar_treino_do_dia", { date, motivo: "teste fictício", itens: [{ id: "Incline_Dumbbell_Curl", sets: 6 }, { id: "Pushups", sets: 4 }] });
    assert.ok(!r.data.result?.isError, r.text);
  };
  await b.semana(SEG); // quem já tem semana guardada: a meta conta a semana toda
  for (const x of [a, b]) await salvar(x, "2026-11-26");
  const meta = (uid: string) => JSON.parse(env.DB.raw.prepare("SELECT plan_json FROM week_plan w JOIN user u ON u.id = w.user_id WHERE w.week_start = '2026-11-23' AND u.email LIKE ? ORDER BY version DESC LIMIT 1").get(`%${uid}%`).plan_json).plan.meta;
  assert.equal(meta("ana").desde, "2026-11-23");
  assert.deepEqual(meta("ana").series, meta("bia").series);
});
