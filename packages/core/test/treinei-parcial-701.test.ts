// #701 "Treinei" e séries parciais no mesmo dia: o crédito do dia é, por músculo, o MAIOR entre o treino planejado e as séries
// registradas. Registrar uma série a mais nunca derruba o fechamento da semana. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EQUIPMENT, MUSCULOS_DO_PLANO, comMeta, semanaComGerador, weekDates, weekView, weeklyTargets } from "../src/index.ts";
import type { MuscleId, Sets, WeekInput, WeekPlan } from "../src/index.ts";

const MON = "2026-09-21", D = weekDates(MON);
const ACADEMIA = EQUIPMENT.map((e) => e.id);
const DIAS: Record<number, string[]> = { 2: ["seg", "qui"], 3: ["seg", "qua", "sex"], 4: ["seg", "ter", "qui", "sex"], 5: ["seg", "ter", "qua", "qui", "sex"] };
const entrada = (dias: number, minutos: number, nivel: 0 | 1 | 2 | 3 = 0, prios: MuscleId[] = []): WeekInput => ({
  weekStart: MON, today: MON, sets: {}, attendance: {}, targets: weeklyTargets(nivel, prios),
  profile: { daysUsual: DIAS[dias], daysTarget: dias, minutes: minutos, priorities: prios, dayGym: {}, gyms: [{ id: "g", equipment: ACADEMIA }] },
});
const gerar = (inp: WeekInput) => semanaComGerador(inp, { sexo: null, nivel: 0 }).plan;
/** O que o Worker faz a cada leitura: regera com a versão anterior e guarda a meta dela. */
const seguir = (inp: WeekInput, antes: WeekPlan) => { const q = comMeta(inp, gerar({ ...inp, prev: antes }), antes); return weekView({ ...inp, prev: antes }, q); };
const umaSerie = (p: WeekPlan, date: string): Sets => { const m = MUSCULOS_DO_PLANO.find((x) => (p.days.find((d) => d.date === date)?.plan?.perMuscle[x] ?? 0) > 0)!; return { [m]: 1 }; };

test("o caso da revisão: dia planejado com Treinei + 1 série não cai abaixo de só Treinei", () => {
  const inp0 = entrada(3, 60), p = comMeta(inp0, gerar(inp0), null);
  const so = seguir({ ...inp0, today: D[1], attendance: { [D[0]]: "fui" } }, p);
  const comSerie = seguir({ ...inp0, today: D[1], attendance: { [D[0]]: "fui" }, sets: { [D[0]]: umaSerie(p, D[0]) }, marcouTreinei: [D[0]] }, p);
  assert.ok(so.closePct > 0);
  assert.ok(comSerie.closePct >= so.closePct, `${comSerie.closePct}% < ${so.closePct}%`);
  // o planejado de segunda conta inteiro (o crédito do Treinei) e a série registrada não o apaga
  for (const m of MUSCULOS_DO_PLANO) assert.ok((comSerie.projected.done[m] ?? 0) >= (so.projected.done[m] ?? 0), m);
});

test("folga com Treinei + 1 série: o treino extra do dia continua contando", () => {
  const inp0 = entrada(3, 60), p = comMeta(inp0, gerar(inp0), null);
  const so = seguir({ ...inp0, today: D[2], attendance: { [D[1]]: "fui" } }, p);
  const serie: Sets = { [MUSCULOS_DO_PLANO[0]]: 1 };
  const comSerie = seguir({ ...inp0, today: D[2], attendance: { [D[1]]: "fui" }, sets: { [D[1]]: serie }, marcouTreinei: [D[1]] }, p);
  assert.ok(comSerie.closePct >= so.closePct, `${comSerie.closePct}% < ${so.closePct}%`);
});

test("propriedade: cada série a mais no dia do Treinei nunca derruba o fechamento", () => {
  for (const dias of [2, 3, 4, 5]) for (const min of [30, 60, 90]) for (const [nivel, prios] of [[0, []], [1, ["ombro"]], [3, ["quad", "costas"]]] as [0 | 1 | 3, MuscleId[]][]) {
    const inp0 = entrada(dias, min, nivel, prios), p = comMeta(inp0, gerar(inp0), null), dia = p.days.find((d) => d.kind === "treino")!;
    const plano = dia.plan!.perMuscle, base = { ...inp0, today: D[6], attendance: { [dia.date]: "fui" as const }, marcouTreinei: [dia.date] };
    let antes = seguir(base, p).closePct, sets: Sets = {};
    for (const m of MUSCULOS_DO_PLANO) for (let k = 0; k < (plano[m] ?? 0) + 1; k++) {
      sets = { ...sets, [m]: (sets[m] ?? 0) + 1 };
      const agora = seguir({ ...base, sets: { [dia.date]: sets } }, p).closePct;
      assert.ok(agora >= antes, `${dias}d ${min}min n${nivel}: ${m} ${sets[m]} séries derrubou de ${antes}% para ${agora}%`);
      antes = agora;
    }
  }
});

test("quem registra tudo (Terminar) ou só marca Treinei: a semana não muda", () => {
  for (const dias of [2, 3, 5]) {
    const inp0 = entrada(dias, 60), p = comMeta(inp0, gerar(inp0), null), dia = p.days.find((d) => d.kind === "treino")!;
    const tudo = { [dia.date]: { ...dia.plan!.perMuscle } }, feitos: Record<string, number> = {};
    for (const it of dia.plan!.items) if (!it.prehab) feitos[it.exerciseId] = (feitos[it.exerciseId] ?? 0) + it.sets;
    // registrou o treino inteiro: o Treinei marcado à mão não acrescenta nada
    const comTreinei = seguir({ ...inp0, today: D[6], attendance: { [dia.date]: "fui" }, sets: tudo, feitos: { [dia.date]: feitos }, marcouTreinei: [dia.date] }, p);
    const soTerminar = seguir({ ...inp0, today: D[6], attendance: { [dia.date]: "fui" }, sets: tudo, feitos: { [dia.date]: feitos } }, p);
    assert.equal(comTreinei.closePct, soTerminar.closePct);
    assert.deepEqual(comTreinei.projected, soTerminar.projected);
    // Terminar com séries parciais (presença do próprio treino): o registrado é a verdade, como antes
    const parcial = { [dia.date]: umaSerie(p, dia.date) };
    const terminar = seguir({ ...inp0, today: D[6], attendance: { [dia.date]: "fui" }, sets: parcial }, p);
    const semPresenca = seguir({ ...inp0, today: D[6], sets: parcial }, p);
    assert.deepEqual(terminar.projected, semPresenca.projected);
  }
});

test("Treinei explícito sobre a presença do próprio treino (Terminar/registro): passa a ser da pessoa; o relato do Chat não troca", async () => {
  const { presencaAoResponder } = await import("../src/index.ts");
  for (const modo of ["substituir", "checkout"] as const) {
    assert.equal(presencaAoResponder({ status: "fui", source: "fim" }, true, modo), "fui", modo);
    assert.equal(presencaAoResponder({ status: "fui", source: "inicio" }, true, modo), "fui", modo);
  }
  assert.equal(presencaAoResponder({ status: "fui", source: "fim" }, true, "completar"), null);
  assert.equal(presencaAoResponder({ status: "fui", source: "app" }, true), null, "já é da pessoa: não regrava");
  assert.equal(presencaAoResponder({ status: "fui", source: "fim" }, false), null, "o 'não' segue sem vencer o treino gravado");
});
