// #667 A meta da semana cabe na rotina (dias × minutos × aparelhos) e quem cumpre a semana gerada chega a 100%. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EQUIPMENT, MUSCLE_IDS, PESO_CORPORAL, applyDayAction, capDeSeries, comMeta, deloadTargets, empurrarTreinos, focoDaSemana, fraseDaMeta, metaDaSemana, planWeek,
  semanaComGerador, seriesDaSemana, weekDates, weekView, weeklyTargets,
} from "../src/index.ts";
import type { DayAction, MetaSemana, MuscleId, Sets, WeekInput, WeekPlan } from "../src/index.ts";

const MON = "2026-09-21", D = weekDates(MON);
const ACADEMIA = EQUIPMENT.map((e) => e.id);
const DIAS: Record<number, string[]> = { 1: ["qua"], 2: ["seg", "qui"], 3: ["seg", "qua", "sex"], 4: ["seg", "ter", "qui", "sex"], 5: ["seg", "ter", "qua", "qui", "sex"], 6: ["seg", "ter", "qua", "qui", "sex", "sab"], 7: ["seg", "ter", "qua", "qui", "sex", "sab", "dom"] };
const soma = (s: Partial<Record<string, number>> | undefined) => Object.values(s ?? {}).reduce((a: number, b) => a + (b ?? 0), 0);
const entrada = (dias = 2, minutos = 60, o: { eq?: string[]; nivel?: 0 | 1 | 2 | 3; prios?: MuscleId[] } = {}, x: Partial<WeekInput> = {}): WeekInput => ({
  weekStart: MON, today: MON, sets: {}, attendance: {}, targets: weeklyTargets(o.nivel ?? 0, o.prios ?? []),
  profile: { daysUsual: DIAS[dias], daysTarget: dias, minutes: minutos, priorities: o.prios ?? [], dayGym: {}, gyms: [{ id: "g", equipment: o.eq ?? ACADEMIA }] }, ...x,
});
const gerar = (inp: WeekInput, nivel: 0 | 1 | 2 | 3 = 0) => semanaComGerador(inp, { sexo: null, nivel }).plan;
const nascer = (inp: WeekInput, o: { primeira?: boolean } = {}) => comMeta(inp, gerar(inp), null, o);
/** Cumpre os dias de treino da semana (os que passam no filtro), exatamente como o plano pede. */
const cumprir = (p: WeekPlan, quais: (date: string) => boolean = () => true): Record<string, Sets> =>
  Object.fromEntries(p.days.filter((d) => d.kind === "treino" && d.plan && quais(d.date)).map((d) => [d.date, { ...d.plan!.perMuscle }]));
const feitas = (sets: Record<string, Sets>) => { const out: Record<string, number> = {}; for (const s of Object.values(sets)) for (const [m, v] of Object.entries(s)) out[m] = (out[m] ?? 0) + (v ?? 0); return out; };
const pct = (sets: Record<string, Sets>, metas: Record<string, number>) => seriesDaSemana(feitas(sets), metas)?.pct ?? null;

test("o caso da issue: iniciante com 2 dias de 60 min; quem cumpre a semana chega a 100%", () => {
  for (const [eq, max] of [[ACADEMIA, 40], [[...PESO_CORPORAL], 40]] as const) {
    const inp = entrada(2, 60, { eq: [...eq] }), p = nascer(inp), meta = p.meta!.series;
    assert.ok(soma(meta) > 0 && soma(meta) <= max, `meta ${soma(meta)} cabe em 2 × 60 min`);
    assert.ok(soma(inp.targets) > soma(meta), "o alvo recomendado continua maior");
    const s = seriesDaSemana(feitas(cumprir(p)), meta)!;
    assert.equal(s.pct, 100);
    assert.equal(s.dica.texto, "Semana fechada");
    assert.equal(weekView(inp, p).closePct, 100);
  }
});

test("propriedade: a meta nunca passa do alvo nem do tempo, e a semana gerada cumprida fecha em 100%", () => {
  for (const dias of [1, 2, 3, 4, 5, 6, 7]) for (const min of [20, 30, 45, 60, 90, 180]) for (const eq of [ACADEMIA, [...PESO_CORPORAL], ["halteres", "banco"]])
    for (const [nivel, prios] of [[0, []], [1, ["ombro", "biceps"]], [3, ["quad", "gluteo", "costas"]]] as [0 | 1 | 3, MuscleId[]][]) {
      const inp = entrada(dias, min, { eq, nivel, prios }), plan = gerar(inp, nivel), p = comMeta(inp, plan), meta = p.meta!.series, onde = `${dias}d ${min}min n${nivel} eq${eq.length}`;
      for (const m of MUSCLE_IDS) assert.ok(meta[m] <= inp.targets[m], `${onde} ${m}: meta ${meta[m]} > alvo ${inp.targets[m]}`);
      assert.ok(soma(meta) <= plan.days.reduce((a, d) => a + (d.plan?.setsTotal ?? 0), 0), `${onde}: meta maior que a semana gerada`);
      // com 1 dia curto o planWeek já passa um pouco do tempo (regra dele, fora daqui); com 2 ou mais o gerador respeita
      if (dias >= 2) assert.ok(soma(meta) <= dias * capDeSeries(min), `${onde}: ${soma(meta)} séries não cabem`);
      if (soma(meta)) assert.equal(pct(cumprir(p), meta), 100, onde);
      // a meta não entra no gerador: com ela guardada, o treino gerado é o mesmo
      assert.deepEqual(gerar({ ...inp, prev: p }, nivel).days, plan.days, onde);
      assert.deepEqual(p.targets, inp.targets, `${onde}: o alvo não muda`);
    }
});

test("com tempo de sobra a meta é o próprio alvo e não há frase", () => {
  const inp = entrada(5, 90), p = nascer(inp);
  assert.ok(soma(p.meta!.series) >= soma(inp.targets) * 0.9);
  assert.equal(p.meta!.ajuda, null);
  assert.equal(fraseDaMeta(p.meta), null);
});

test("2× por músculo antes do volume: todo músculo na meta de uma semana cheia tem 2 ou mais séries", () => {
  for (const dias of [2, 3, 4]) { const p = nascer(entrada(dias, 45)); for (const m of MUSCLE_IDS) assert.ok(p.meta!.series[m] === 0 || p.meta!.series[m] >= 2, `${dias}d ${m}`); }
});

// ---------- a meta não oscila: nasce com a semana e segue nas versões ----------
const seguir = (inp: WeekInput, antes: WeekPlan) => comMeta(inp, planWeek({ ...inp, prev: antes }), antes);

test("falta e folga: a meta fica igual (o dia que passou não vira dívida em dobro nem some)", () => {
  const p = nascer(entrada(2, 60));
  for (const att of ["nao_fui", "folga"] as const) {
    const inp = entrada(2, 60, {}, { today: D[1], attendance: { [D[0]]: att } }), q = seguir(inp, p);
    assert.deepEqual(q.meta, p.meta);
    const v = weekView(inp, q);
    assert.ok(v.closePct < 100 && v.closePct > 0, `${att}: ${v.closePct}`);
    for (const d of q.days) assert.ok((d.plan?.setsTotal ?? 0) <= capDeSeries(60), "nenhum dia dobra");
  }
});

test("treino extra não aumenta a meta, nem depois de regenerar ou de trocar outro dia", () => {
  const inp0 = entrada(2, 60), p = nascer(inp0);
  const extra = applyDayAction(p, {}, { type: "extra", date: D[1] }, inp0);
  assert.ok("overrides" in extra);
  const ex = { ...inp0, overrides: extra.overrides }, q = seguir(ex, p);
  assert.deepEqual(q.meta, p.meta);
  for (const mudou of ["conteudo", "rotina"] as const) assert.ok(soma(comMeta(ex, planWeek({ ...ex, prev: q }), q, { mudou }).meta!.series) <= soma(p.meta!.series), mudou);
});

// ---------- trocar o conteúdo refaz a meta: quem cumpre a semana nova chega a 100% ----------
const IDS = (p: WeekPlan, i: number) => p.days[i].plan!;
/** A IA (ou a pessoa) salva no dia um treino só de bíceps e tríceps, do mesmo tamanho. */
const salvo = (p: WeekPlan, i: number, source: "claude" | "manual") => {
  const plan = IDS(p, i), itens = plan.items.slice(0, 2).map((it, k) => ({ ...it, exerciseId: ["Incline_Dumbbell_Curl", "Cable_Rope_Overhead_Triceps_Extension"][k], muscle: (["biceps", "triceps"] as const)[k], sets: 6 }));
  return { [D[i]]: { plan: { ...plan, items: itens }, source } };
};
const ACOES: Record<string, (inp: WeekInput, p: WeekPlan) => Partial<WeekInput>> = {
  outro: (inp, p) => over(inp, p, { type: "outro", date: D[3], geracao: { estilo: "livre" } }),
  "outro, mais leve": (inp, p) => over(inp, p, { type: "outro", date: D[3], geracao: { leve: true } }),
  "gerar com foco": (inp, p) => over(inp, p, { type: "gerar", date: D[3], opts: { focus: ["biceps"] } }),
  "gerar mais curto": (inp, p) => over(inp, p, { type: "gerar", date: D[3], opts: { minutes: 20 } }),
  "gerar num dia livre": (inp, p) => over(inp, p, { type: "gerar", date: D[5], opts: {} }),
  mover: (inp, p) => over(inp, p, { type: "mover", date: D[3], to: D[4] }),
  trocar: (inp, p) => over(inp, p, { type: "trocar", date: D[3], to: D[5] }),
  empurrar: (inp, p) => { const e = empurrarTreinos(inp, p); assert.ok("plan" in e); return { overrides: e.overrides, fixed: e.fixed }; },
  "treino salvo pela IA": (_i, p) => ({ fixed: salvo(p, 3, "claude") }),
  "treino editado à mão": (_i, p) => ({ fixed: salvo(p, 3, "manual") }),
};
function over(inp: WeekInput, p: WeekPlan, a: DayAction): Partial<WeekInput> { const r = applyDayAction(p, inp.overrides ?? {}, a, inp); assert.ok("overrides" in r, JSON.stringify(r)); return { overrides: r.overrides }; }
const CASOS: [number, 0 | 1, MuscleId[]][] = [[60, 1, ["ombro"]], [45, 1, ["ombro"]], [60, 0, []], [90, 1, ["biceps", "quad"]]];
for (const [nome, acao] of Object.entries(ACOES)) test(`${nome}: a meta acompanha a semana nova e cumprir tudo dá 100%`, () => {
  for (const [min, nivel, prios] of CASOS) {
    const inp0 = entrada(2, min, { nivel, prios }), p = comMeta(inp0, gerar(inp0, nivel)), onde = `${nome} ${min}min`;
    const inp = { ...inp0, ...acao(inp0, p) }, q = comMeta(inp, planWeek({ ...inp, prev: p }), p, { mudou: "conteudo" }), meta = q.meta!.series;
    assert.equal(pct(cumprir(q), meta), 100, onde);
    assert.equal(weekView(inp, q).closePct, 100, onde);
    for (const m of MUSCLE_IDS) assert.ok(meta[m] <= inp.targets[m], `${onde} ${m} passou do alvo`);
    assert.ok(soma(meta) > 0 && soma(meta) <= Math.max(soma(p.meta!.series), nome.startsWith("gerar com") || nome === "outro" ? 2 * capDeSeries(min) : 0), `${onde}: dia a mais não sobe a meta`);
    // com a segunda já feita, o que foi feito não sai da conta e o progresso não vira zero
    const f0 = { ...inp0, today: D[1], sets: cumprir(p, (d) => d === D[0]) }, f = { ...f0, ...acao(f0, p) };
    const qf = comMeta(f, planWeek({ ...f, prev: p }), p, { mudou: "conteudo" });
    for (const m of MUSCLE_IDS) assert.ok(qf.meta!.series[m] >= Math.min(f.targets[m], feitas(f.sets)[m] ?? 0), `${onde} ${m}: o feito saiu da conta`);
    assert.equal(pct({ ...cumprir(qf, (d) => d > D[0]), ...f.sets }, qf.meta!.series), 100, `${onde}, com a segunda feita`);
  }
});

test("trocas em sequência: sem falta, cumprir a semana dá sempre 100% e a meta cabe nos treinos dela", () => {
  let s = 11; const r = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  const nomes = Object.keys(ACOES).filter((n) => !/salvo|editado|empurrar/.test(n));
  for (let k = 0; k < 120; k++) {
    const dias = 2 + Math.floor(r() * 3), min = [30, 45, 60][Math.floor(r() * 3)];
    let inp = entrada(dias, min, { nivel: 1, prios: ["ombro"] }), p = comMeta(inp, gerar(inp, 1));
    const feito: string[] = [];
    for (let i = 0; i < 4; i++) {
      const nome = nomes[Math.floor(r() * nomes.length)];
      let x: Partial<WeekInput>;
      try { x = ACOES[nome](inp, p); } catch { continue; } // ação que não vale para o dia de agora (ex.: mover uma folga)
      feito.push(nome); inp = { ...inp, ...x }; p = comMeta(inp, planWeek({ ...inp, prev: p }), p, { mudou: "conteudo" });
      const meta = p.meta!.series, onde = `${dias}d ${min}min ${feito.join(" > ")}`;
      assert.equal(pct(cumprir(p), meta), 100, onde);
      const pede = feitas(cumprir(p));
      for (const m of MUSCLE_IDS) assert.ok(meta[m] >= 0 && meta[m] <= Math.min(inp.targets[m], pede[m] ?? 0), `${onde} ${m}: meta ${meta[m]}, semana ${pede[m] ?? 0}`);
    }
  }
});

test("a falta continua contando depois de trocar um dia, sem ser cobrada em dobro", () => {
  const inp0 = entrada(2, 60, { nivel: 1, prios: ["ombro"] }), p = comMeta(inp0, gerar(inp0, 1)), total = soma(p.meta!.series);
  const falta = { ...inp0, today: D[1], attendance: { [D[0]]: "nao_fui" as const } }, q = seguir(falta, p);
  const outro = { ...falta, ...ACOES.outro(falta, q) }, r = comMeta(outro, planWeek({ ...outro, prev: q }), q, { mudou: "conteudo" });
  assert.ok(soma(r.meta!.series) <= total && soma(r.meta!.series) >= total - 4, `${total} → ${soma(r.meta!.series)}`);
  assert.ok(pct(cumprir(r, (d) => d > D[0]), r.meta!.series)! < 70);
  // folga num dia e depois gerar de novo nele: volta à mesma meta, não soma as duas
  const fg = { ...inp0, ...over(inp0, p, { type: "folga", date: D[3] }) }, s1 = seguir(fg, p);
  const volta = { ...fg, ...over(fg, s1, { type: "gerar", date: D[3], opts: {} }) }, s2 = comMeta(volta, planWeek({ ...volta, prev: s1 }), s1, { mudou: "conteudo" });
  assert.equal(soma(s1.meta!.series), total);
  assert.ok(soma(s2.meta!.series) <= total, `${soma(s2.meta!.series)}`);
  assert.equal(pct(cumprir(s2), s2.meta!.series), 100);
});

test("deload: a meta segue o alvo menor da semana e continua fechando em 100%", () => {
  const inp = entrada(4, 60, {}, { targets: deloadTargets(weeklyTargets(0, [])) }), p = nascer(inp);
  assert.ok(soma(p.meta!.series) <= soma(inp.targets));
  assert.ok(soma(p.meta!.series) < soma(nascer(entrada(4, 60)).meta!.series));
  assert.equal(pct(cumprir(p), p.meta!.series), 100);
});

test("dias já passados: na 1ª semana da pessoa a meta começa no dia em que ela chega; nas outras, o dia perdido conta", () => {
  const inp = entrada(2, 60, {}, { today: D[2] }), plan = gerar(inp); // chegou na quarta, treina seg e qui
  const novo = comMeta(inp, plan, null, { primeira: true }), antigo = comMeta(inp, plan);
  assert.equal(novo.meta!.desde, D[2]);
  assert.equal(pct(cumprir(novo, (d) => d >= D[2]), novo.meta!.series), 100, "cumprir só a quinta fecha a semana");
  assert.ok(soma(antigo.meta!.series) > soma(novo.meta!.series));
  // regenerar depois não faz o dia de antes virar falta
  assert.equal(comMeta({ ...inp, today: D[3] }, plan, novo, { mudou: "rotina" }).meta!.desde, D[2]);
  // chegou depois do último treino: vale a meta da rotina, nunca zero
  const dom = entrada(2, 60, {}, { today: D[6] });
  const domP = comMeta(dom, gerar(dom), null, { primeira: true });
  assert.ok(soma(domP.meta!.series) > 0);
  // e, se gera um treino no próprio domingo, a meta passa a ser esse treino
  const g = { ...dom, ...over(dom, domP, { type: "gerar", date: D[6], opts: {} }) }, dg = comMeta(g, planWeek({ ...g, prev: domP }), domP, { mudou: "conteudo" });
  assert.equal(pct(cumprir(dg, (d) => d === D[6]), dg.meta!.series), 100);
});

test("regenerar: falta continua contando, rotina nova refaz a meta e o que foi feito nunca sai da conta", () => {
  const inp0 = entrada(4, 60), p = nascer(inp0);
  const inp = { ...inp0, today: D[2], sets: cumprir(p, (d) => d === D[0]) }; // fez seg, perdeu ter
  const r = comMeta(inp, planWeek({ ...inp, prev: p }), p, { mudou: "rotina" });
  assert.ok(soma(r.meta!.series) > soma(feitas(inp.sets)) + capDeSeries(60), "a terça perdida segue na meta");
  assert.ok(weekView(inp, r).closePct < 100);
  const menos = { ...inp, profile: { ...inp.profile, daysUsual: ["seg", "sex"], daysTarget: 2 } };
  const m = comMeta(menos, planWeek({ ...menos, prev: p }), p, { mudou: "rotina" }).meta!;
  assert.ok(soma(m.series) < soma(p.meta!.series), "menos dias, meta menor");
  for (const k of MUSCLE_IDS) assert.ok(m.series[k] >= Math.min(inp.targets[k], feitas(inp.sets)[k] ?? 0), k);
});

test("semana de quem já usa (guardada sem meta): o progresso nunca cai em relação ao alvo de antes", () => {
  let s = 7; const r = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let k = 0; k < 300; k++) {
    const dias = 2 + Math.floor(r() * 5), inp0 = entrada(dias, [30, 45, 60, 90][Math.floor(r() * 4)], { eq: r() < 0.3 ? [...PESO_CORPORAL] : ACADEMIA }), p = gerar(inp0);
    const sets: Record<string, Sets> = {};
    for (const d of D.slice(0, 4)) if (r() < 0.6) sets[d] = Object.fromEntries(MUSCLE_IDS.filter(() => r() < 0.4).map((m) => [m, 1 + Math.floor(r() * 9)]));
    const inp = { ...inp0, today: D[4], sets };
    const meta = weekView(inp, planWeek({ ...inp, prev: p })).meta.series, feito = feitas(sets);
    const conta = (alvo: Record<string, number>) => { const t = soma(alvo); return t ? MUSCLE_IDS.reduce((a, m) => a + Math.min(alvo[m], feito[m] ?? 0), 0) / t : 1; };
    assert.ok(conta(meta) >= conta(inp.targets) - 1e-9, `caso ${k}`);
  }
});

test("Hoje: o anel do foco e as séries da semana usam a mesma meta e fecham juntos", () => {
  const prios: MuscleId[] = ["ombro"], inp = entrada(2, 45, { nivel: 1, prios }), p = nascer(inp), sets = feitas(cumprir(p));
  assert.equal(focoDaSemana({ hoje: D[5], feitas: sets, metas: p.meta!.series, prioridades: prios, anterior: null })!.pct, 100);
  assert.equal(seriesDaSemana(sets, p.meta!.series)!.pct, 100);
});

test("a frase diz o que ajuda de verdade: seguir a dica aumenta a meta", () => {
  const total = (i: WeekInput) => soma(nascer(i).meta!.series);
  for (const dias of [2, 3, 4]) for (const min of [30, 45, 60]) {
    const p = nascer(entrada(dias, min));
    if (p.meta!.ajuda !== "tempo") continue;
    const base = soma(p.meta!.series);
    assert.ok(total(entrada(dias + 1, min)) > base && total(entrada(dias, min + 15)) > base, `${dias}d ${min}min`);
  }
  assert.equal(nascer(entrada(2, 60)).meta!.ajuda, "tempo");
  for (const min of [30, 60]) assert.equal(nascer(entrada(2, min, { eq: [...PESO_CORPORAL] })).meta!.ajuda, "aparelho", "mais tempo não mudaria nada sem aparelho");
  assert.ok(total(entrada(2, 60, { eq: ["halteres"] })) > total(entrada(2, 60, { eq: [...PESO_CORPORAL] })));
  const dor = entrada(2, 60, { eq: [...PESO_CORPORAL] });
  dor.profile.pains = [{ region: "ombro_dir", intensity: 3 }];
  assert.equal(nascer(dor).meta!.ajuda, null, "com dor, nada de pedir mais");
  for (const ajuda of ["tempo", "minutos", "dia", "aparelho"] as MetaSemana["ajuda"][]) {
    const t = fraseDaMeta({ ajuda, series: nascer(entrada(2, 60)).meta!.series })!;
    assert.ok(t.length < 150 && !/falh|deveria|precisa|pouco|insuficiente|!/i.test(t), t);
  }
  assert.equal(fraseDaMeta(null), null);
  assert.equal(fraseDaMeta(metaDaSemana(entrada(2, 60), { days: [] })), null, "semana sem treino: nada a dizer");
});
