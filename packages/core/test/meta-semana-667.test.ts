// #667 A meta da semana cabe na rotina (dias × minutos × aparelhos) e quem cumpre a semana gerada chega a 100%. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EQUIPMENT, MUSCULOS_DO_PLANO, PESO_CORPORAL, applyDayAction, capDeSeries, comMeta, deloadTargets, empurrarTreinos, focoDaSemana, fraseDaMeta, metaDaSemana, planWeek,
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
      for (const m of MUSCULOS_DO_PLANO) assert.ok(meta[m] <= inp.targets[m], `${onde} ${m}: meta ${meta[m]} > alvo ${inp.targets[m]}`);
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
  for (const dias of [2, 3, 4]) { const p = nascer(entrada(dias, 45)); for (const m of MUSCULOS_DO_PLANO) assert.ok(p.meta!.series[m] === 0 || p.meta!.series[m] >= 2, `${dias}d ${m}`); }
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
  // os dias remontados podem trocar 2 séries de músculo: o total é o mesmo e cumprir tudo segue dando 100%
  assert.equal(soma(q.meta!.series), soma(p.meta!.series)); assert.equal(weekView(ex, q).closePct, 100);
  assert.ok(soma(comMeta(ex, planWeek({ ...ex, prev: q }), q, { mudou: true }).meta!.series) <= soma(p.meta!.series));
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
    const inp = { ...inp0, ...acao(inp0, p) }, q = comMeta(inp, planWeek({ ...inp, prev: p }), p, { mudou: true }), meta = q.meta!.series;
    assert.equal(pct(cumprir(q), meta), 100, onde);
    assert.equal(weekView(inp, q).closePct, 100, onde);
    for (const m of MUSCULOS_DO_PLANO) assert.ok(meta[m] <= inp.targets[m], `${onde} ${m} passou do alvo`);
    assert.ok(soma(meta) > 0 && soma(meta) <= Math.max(soma(p.meta!.series), nome.startsWith("gerar com") || nome === "outro" ? 2 * capDeSeries(min) : 0), `${onde}: dia a mais não sobe a meta`);
    // com a segunda já feita, o que foi feito não sai da conta e o progresso não vira zero
    const f0 = { ...inp0, today: D[1], sets: cumprir(p, (d) => d === D[0]) }, f = { ...f0, ...acao(f0, p) };
    const qf = comMeta(f, planWeek({ ...f, prev: p }), p, { mudou: true });
    for (const m of MUSCULOS_DO_PLANO) assert.ok(qf.meta!.series[m] >= Math.min(f.targets[m], feitas(f.sets)[m] ?? 0), `${onde} ${m}: o feito saiu da conta`);
    assert.equal(pct({ ...cumprir(qf, (d) => d > D[0]), ...f.sets }, qf.meta!.series), 100, `${onde}, com a segunda feita`);
  }
});

test("trocas em sequência: sem falta, cumprir a semana dá sempre 100% e a meta cabe nos treinos dela", () => {
  let s = 11; const r = () => (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 2147483648;
  const nomes = Object.keys(ACOES).filter((n) => !/salvo|editado|empurrar/.test(n));
  for (let k = 0; k < 120; k++) {
    const dias = 2 + Math.floor(r() * 3), min = [30, 45, 60][Math.floor(r() * 3)];
    let inp = entrada(dias, min, { nivel: 1, prios: ["ombro"] }), p = comMeta(inp, gerar(inp, 1));
    const feito: string[] = [];
    for (let i = 0; i < 4; i++) {
      const nome = nomes[Math.floor(r() * nomes.length)];
      let x: Partial<WeekInput>;
      try { x = ACOES[nome](inp, p); } catch { continue; } // ação que não vale para o dia de agora (ex.: mover uma folga)
      feito.push(nome); inp = { ...inp, ...x }; p = comMeta(inp, planWeek({ ...inp, prev: p }), p, { mudou: true });
      const meta = p.meta!.series, onde = `${dias}d ${min}min ${feito.join(" > ")}`;
      assert.equal(pct(cumprir(p), meta), 100, onde);
      const pede = feitas(cumprir(p));
      for (const m of MUSCULOS_DO_PLANO) assert.ok(meta[m] >= 0 && meta[m] <= Math.min(inp.targets[m], pede[m] ?? 0), `${onde} ${m}: meta ${meta[m]}, semana ${pede[m] ?? 0}`);
    }
  }
});

test("a falta continua contando depois de trocar um dia, sem ser cobrada em dobro", () => {
  const inp0 = entrada(2, 60, { nivel: 1, prios: ["ombro"] }), p = comMeta(inp0, gerar(inp0, 1)), total = soma(p.meta!.series);
  const falta = { ...inp0, today: D[1], attendance: { [D[0]]: "nao_fui" as const } }, q = seguir(falta, p);
  const outro = { ...falta, ...ACOES.outro(falta, q) }, r = comMeta(outro, planWeek({ ...outro, prev: q }), q, { mudou: true });
  assert.ok(soma(r.meta!.series) <= total && soma(r.meta!.series) >= total - 4, `${total} → ${soma(r.meta!.series)}`);
  assert.ok(pct(cumprir(r, (d) => d > D[0]), r.meta!.series)! < 70);
  // folga num dia e depois gerar de novo nele: volta à mesma meta, não soma as duas
  const fg = { ...inp0, ...over(inp0, p, { type: "folga", date: D[3] }) }, s1 = seguir(fg, p);
  const volta = { ...fg, ...over(fg, s1, { type: "gerar", date: D[3], opts: {} }) }, s2 = comMeta(volta, planWeek({ ...volta, prev: s1 }), s1, { mudou: true });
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
  assert.equal(comMeta({ ...inp, today: D[3] }, plan, novo, { mudou: true }).meta!.desde, D[2]);
  // chegou depois do último treino: vale a meta da rotina, nunca zero
  const dom = entrada(2, 60, {}, { today: D[6] });
  const domP = comMeta(dom, gerar(dom), null, { primeira: true });
  assert.ok(soma(domP.meta!.series) > 0);
  // e, se gera um treino no próprio domingo, a meta passa a ser esse treino
  const g = { ...dom, ...over(dom, domP, { type: "gerar", date: D[6], opts: {} }) }, dg = comMeta(g, planWeek({ ...g, prev: domP }), domP, { mudou: true });
  assert.equal(pct(cumprir(dg, (d) => d === D[6]), dg.meta!.series), 100);
});

test("regenerar: falta continua contando, rotina nova refaz a meta e o que foi feito nunca sai da conta", () => {
  const inp0 = entrada(4, 60), p = nascer(inp0);
  const inp = { ...inp0, today: D[2], sets: cumprir(p, (d) => d === D[0]) }; // fez seg, perdeu ter
  const r = comMeta(inp, planWeek({ ...inp, prev: p }), p, { mudou: true });
  assert.ok(soma(r.meta!.series) > soma(feitas(inp.sets)) + capDeSeries(60), "a terça perdida segue na meta");
  assert.ok(weekView(inp, r).closePct < 100);
  const menos = { ...inp, profile: { ...inp.profile, daysUsual: ["seg", "sex"], daysTarget: 2 } };
  const m = comMeta(menos, planWeek({ ...menos, prev: p }), p, { mudou: true }).meta!;
  assert.ok(soma(m.series) < soma(p.meta!.series), "menos dias, meta menor");
  for (const k of MUSCULOS_DO_PLANO) assert.ok(m.series[k] >= Math.min(inp.targets[k], feitas(inp.sets)[k] ?? 0), k);
});

test("semana de quem já usa (guardada sem meta): o progresso nunca cai em relação ao alvo de antes", () => {
  let s = 7; const r = () => (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 2147483648;
  for (let k = 0; k < 300; k++) {
    const dias = 2 + Math.floor(r() * 5), inp0 = entrada(dias, [30, 45, 60, 90][Math.floor(r() * 4)], { eq: r() < 0.3 ? [...PESO_CORPORAL] : ACADEMIA }), p = gerar(inp0);
    const sets: Record<string, Sets> = {};
    for (const d of D.slice(0, 4)) if (r() < 0.6) sets[d] = Object.fromEntries(MUSCULOS_DO_PLANO.filter(() => r() < 0.4).map((m) => [m, 1 + Math.floor(r() * 9)]));
    const inp = { ...inp0, today: D[4], sets };
    const meta = weekView(inp, planWeek({ ...inp, prev: p })).meta.series, feito = feitas(sets);
    const conta = (alvo: Record<string, number>) => { const t = soma(alvo); return t ? MUSCULOS_DO_PLANO.reduce((a, m) => a + Math.min(alvo[m], feito[m] ?? 0), 0) / t : 1; };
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
  // sem equipamento (#664): em semana curta o limite é o tempo; quando o peso do corpo já rendeu tudo, é o aparelho
  const casa = { eq: [...PESO_CORPORAL] };
  for (const min of [30, 60]) {
    assert.equal(nascer(entrada(2, min, casa)).meta!.ajuda, "tempo");
    assert.ok(total(entrada(2, min + 15, casa)) > total(entrada(2, min, casa)));
  }
  assert.equal(nascer(entrada(4, 60, casa)).meta!.ajuda, "aparelho", "mais tempo não mudaria nada sem aparelho");
  assert.equal(total(entrada(4, 75, casa)), total(entrada(4, 60, casa)));
  assert.ok(total(entrada(4, 60, { eq: ["halteres"] })) > total(entrada(4, 60, casa)));
  const dor = entrada(2, 60, { eq: [...PESO_CORPORAL] });
  dor.profile.pains = [{ region: "ombro_dir", intensity: 3 }];
  assert.equal(nascer(dor).meta!.ajuda, null, "com dor, nada de pedir mais");
  const dorNaAcademia = entrada(2, 60);
  dorNaAcademia.profile.pains = [{ region: "joelho_e", intensity: 1 }];
  assert.equal(nascer(dorNaAcademia).meta!.ajuda, null, "com dor, nem mais tempo, mesmo com aparelho");
  for (const ajuda of ["tempo", "minutos", "dia", "aparelho"] as MetaSemana["ajuda"][]) {
    const t = fraseDaMeta({ ajuda, series: nascer(entrada(2, 60)).meta!.series })!;
    assert.ok(t.length < 150 && !/falh|deveria|precisa|pouco|insuficiente|!/i.test(t), t);
  }
  assert.equal(fraseDaMeta(null), null);
  assert.equal(fraseDaMeta(metaDaSemana(entrada(2, 60), { days: [] })), null, "semana sem treino: nada a dizer");
});

// ---------- a pessoa muda a rotina (dias, minutos, aparelhos, prioridades) no meio da semana ----------
/** Muda o perfil sem regenerar: só a próxima ação enxerga (como o PATCH do perfil). */
const comPerfil = (inp: WeekInput, dias: number, min: number, prios = inp.profile.priorities): WeekInput =>
  ({ ...inp, targets: weeklyTargets(1, prios), profile: { ...inp.profile, daysUsual: DIAS[dias], daysTarget: dias, minutes: min, priorities: prios } });
/** Regenerar do zero (reset): sem escolhas. */
const zerar = (inp: WeekInput, p: WeekPlan) => { const x = { ...inp, overrides: {}, fixed: {} }; return comMeta(x, planWeek({ ...x, prev: p }), p, { mudou: true }); };

test("mudou dias ou minutos e depois deu folga, extra ou outro: regenerar dá a mesma meta de quem só regenerou", () => {
  const ROTINAS: [number, number][] = [[2, 60], [4, 60], [2, 30], [4, 30], [3, 45]];
  for (const [d0, m0] of ROTINAS) for (const [d1, m1] of ROTINAS) {
    const a = entrada(d0, m0, { nivel: 1 }), p = comMeta(a, gerar(a, 1)), b = comPerfil(a, d1, m1), controle = zerar(b, p);
    const livre = D.find((d) => p.days.find((x) => x.date === d)!.kind === "folga")!, treino = p.days.filter((x) => x.kind === "treino").at(-1)!.date;
    for (const [nome, acao, mudou] of [["folga num dia livre", { type: "folga", date: livre }, false], ["folga num treino", { type: "folga", date: treino }, false], ["extra", { type: "extra", date: livre }, false],
      ["outro", { type: "outro", date: treino, geracao: { estilo: "livre" } }, true], ["gerar num dia livre", { type: "gerar", date: livre, opts: {} }, true]] as [string, DayAction, boolean][]) {
      const onde = `${d0}×${m0} → ${d1}×${m1}, ${nome}`, x = { ...b, ...over(b, p, acao) }, q = comMeta(x, planWeek({ ...x, prev: p }), p, { mudou });
      if (nome !== "folga num treino") assert.equal(pct(cumprir(q), q.meta!.series), 100, onde);
      assert.deepEqual(zerar(b, q).meta!.series, controle.meta!.series, onde);
      assert.equal(weekView(b, zerar(b, q)).closePct, 100, onde);
    }
  }
});

test("propriedade: perfil, falta, folga, extra, outro, gerar, mover e regenerar em qualquer ordem", () => {
  let s = 7; const r = () => (s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff) / 2147483648, um = <T,>(l: readonly T[]): T => l[Math.floor(r() * l.length)];
  let semFalta = 0, comFalta = 0;
  for (let k = 0; k < 250; k++) {
    let inp = entrada(um([2, 3, 4, 5]), um([30, 45, 60]), { nivel: 1, prios: um([[], ["ombro"]] as MuscleId[][]) }), p = comMeta(inp, gerar(inp, 1)), perdeu = 0, refez = false;
    const onde: string[] = [`#${k} ${inp.profile.daysTarget}×${inp.profile.minutes}`];
    const passo = (x: WeekInput, mudou: boolean) => { inp = x; p = comMeta(inp, planWeek({ ...inp, prev: p }), p, { mudou }); refez = mudou; };
    for (let i = 0; i < 9; i++) {
      refez = false;
      const aberto = p.days.filter((d) => d.date >= inp.today && inp.attendance[d.date] == null && !soma(inp.sets[d.date])), hoje = p.days.find((d) => d.date === inp.today)!;
      const acao = um(["perfil", "treinar", "treinar", "faltar", "folga", "extra", "outro", "gerar", "mover", "regenerar"]);
      const agir = (a: DayAction, mudou: boolean) => { const o = applyDayAction(p, inp.overrides ?? {}, a, inp); if (!("overrides" in o)) return; onde.push(`${a.type} ${a.date.slice(8)}`); passo({ ...inp, overrides: o.overrides }, mudou); };
      if (acao === "perfil") { const d = um([2, 3, 4, 5]), m = um([30, 45, 60]); inp = comPerfil(inp, d, m, um([[], ["ombro"]] as MuscleId[][])); onde.push(`perfil ${d}×${m}`); continue; }
      if (acao === "regenerar") { const reset = r() < 0.5; onde.push(`regenerar ${reset}`); passo(reset ? { ...inp, overrides: {} } : inp, true); }
      else if ((acao === "treinar" || acao === "faltar") && aberto.includes(hoje) && inp.today < D[6]) {
        const amanha = D[D.indexOf(inp.today) + 1];
        if (hoje.kind === "treino" && acao === "faltar") { perdeu++; onde.push("faltou"); passo({ ...inp, today: amanha, attendance: { ...inp.attendance, [hoje.date]: "nao_fui" } }, false); }
        else if (hoje.kind === "treino") { onde.push("treinou"); inp = { ...inp, today: amanha, attendance: { ...inp.attendance, [hoje.date]: "fui" }, sets: { ...inp.sets, [hoje.date]: hoje.plan!.perMuscle } }; }
        else if (hoje.kind === "folga") { onde.push("descansou"); inp = { ...inp, today: amanha }; } else continue;
      }
      else if (!aberto.length) continue;
      else if (acao === "folga") { const d = um(aberto); if (d.kind === "treino") perdeu++; agir({ type: "folga", date: d.date }, false); }
      else if (acao === "extra") agir({ type: "extra", date: um(aberto).date }, false);
      else if (acao === "outro") agir({ type: "outro", date: um(aberto).date, geracao: { estilo: "livre" } }, true);
      else if (acao === "gerar") agir({ type: "gerar", date: um(aberto).date, opts: { minutes: um([20, 45, 60]) } }, true);
      else if (acao === "mover" && aberto.length > 1) agir({ type: "mover", date: um(aberto).date, to: um(aberto).date }, true);
      else continue;
      const meta = p.meta!.series, t = onde.join(" > "), feito = feitas(inp.sets);
      const todas = { ...cumprir(p, (d) => d >= inp.today && inp.attendance[d] == null && !soma(inp.sets[d])), ...inp.sets };
      for (const m of MUSCULOS_DO_PLANO) {
        assert.ok(meta[m] <= p.targets[m], `${t}: ${m} passou do alvo`); // o alvo da versão guardada
        if (refez) assert.ok(meta[m] >= Math.min(inp.targets[m], feito[m] ?? 0), `${t}: o feito em ${m} saiu da conta`);
      }
      if (soma(meta) && !perdeu) { semFalta++; assert.equal(pct(todas, meta), 100, t); }
      else comFalta++;
      // regenerar não depende do caminho: a mesma semana, sem a meta guardada, dá a mesma meta
      const semMeta = { ...p, meta: undefined };
      assert.deepEqual(zerar(inp, p).meta!.series, zerar(inp, semMeta).meta!.series, `${t}: regenerar depende do histórico`);
      // e o que se perdeu conta uma vez só: a meta cabe nos dias da rotina
      const tam = Math.max(capDeSeries(inp.profile.minutes), ...p.days.map((d) => Math.max(d.plan?.setsTotal ?? 0, soma(inp.sets[d.date]))));
      // (quem já treinou mais dias que a rotina nova: as séries feitas a mais seguem na conta)
      const aMais = p.days.filter((d) => d.kind === "treino").length > inp.profile.daysTarget ? soma(feito) : 0;
      if (refez) assert.ok(soma(meta) <= inp.profile.daysTarget * tam + aMais, `${t}: ${soma(meta)} em ${inp.profile.daysTarget} dias de ${tam}`);
    }
  }
  assert.ok(semFalta > 100 && comFalta > 100, `${semFalta}/${comFalta}`);
});

test("falta real é cobrada uma vez só, antes e depois de mudar a rotina", () => {
  const a = entrada(2, 60, { nivel: 1 }), p = comMeta(a, gerar(a, 1)), total = soma(p.meta!.series);
  const f = { ...a, today: D[1], attendance: { [D[0]]: "nao_fui" as const } }, q = seguir(f, p);
  for (const w of [q, zerar(f, q), zerar(f, zerar(f, q))]) {
    assert.ok(Math.abs(soma(w.meta!.series) - total) <= 2, `${total} → ${soma(w.meta!.series)}`);
    const feito = pct(cumprir(w, (d) => d > D[0]), w.meta!.series)!;
    assert.ok(feito >= 45 && feito <= 60, `${feito}%`);
  }
  // 4 → 2 dias com a segunda perdida: cobra a segunda e a quinta, não os 4 dias de antes
  const b = entrada(4, 60, { nivel: 1 }), pb = comMeta(b, gerar(b, 1)), m = comPerfil({ ...b, today: D[1], attendance: { [D[0]]: "nao_fui" as const } }, 2, 60);
  assert.ok(soma(zerar(m, seguir(m, pb)).meta!.series) <= 2 * capDeSeries(60));
});

test("meta guardada fora do formato é refeita, nunca NaN nem erro", () => {
  const inp = entrada(2, 60), p = nascer(inp);
  for (const ruim of [{}, 7, "x", [], { series: { peito: "x" } }, { ...p.meta, series: { ...p.meta!.series, peito: -1 } }, { ...p.meta, desde: 3 }, { ...p.meta, folgas: 5 }]) {
    const q = { ...p, meta: ruim as unknown as MetaSemana }, v = weekView(inp, q);
    assert.equal(v.closePct, 100, JSON.stringify(ruim)); assert.deepEqual(v.meta.series, p.meta!.series);
    const s = seguir(inp, q); assert.equal(soma(s.meta!.series), soma(p.meta!.series)); assert.equal(weekView(inp, s).closePct, 100);
  }
});

test("folga guardada encolhe com a rotina: 3 × 60 com folga, depois 30 min", () => {
  const a = entrada(3, 60, { nivel: 1 }), p = comMeta(a, gerar(a, 1)), f = { ...a, ...over(a, p, { type: "folga", date: D[2] }) }, q = seguir(f, p), b = comPerfil(f, 3, 30);
  const w = comMeta(b, planWeek({ ...b, prev: q }), q, { mudou: true }), tam = Math.max(...w.days.map((d) => d.plan?.setsTotal ?? 0));
  assert.ok(soma(w.meta!.series) <= 3 * tam && tam < 20, `${soma(w.meta!.series)} em 3 dias de ${tam}`);
});
