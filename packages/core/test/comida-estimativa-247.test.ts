// #247 Estimativa do app ("Não lembro", recap) só tapa refeição sem registro: com registro real na mesma refeição do dia,
// ela sai da conta. Uma regra só, usada por todo total do dia. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dayTotals, ehEstimativa, ehRegistroReal, foodAverages, kcalEstimativasDaRefeicao, registrosQueContam } from "../src/index.ts";
import type { FoodEntry } from "../src/index.ts";

const D = "2026-11-10", D2 = "2026-11-11";
const est = (date: string, meal: FoodEntry["meal"], kcal: number, prot = 10): FoodEntry => ({ date, meal, kcal, prot, confidence: "estimativa", text: "Não lembro (estimativa)" });
const real = (date: string, meal: FoodEntry["meal"], kcal: number, prot = 30): FoodEntry => ({ date, meal, kcal, prot, confidence: "media", text: "arroz e frango" });

test("estimativa + registro real na mesma refeição: conta só o real", () => {
  const rows = [est(D, "jantar", 900), real(D, "jantar", 650)];
  assert.deepEqual(registrosQueContam(rows), [rows[1]]);
  assert.deepEqual(dayTotals(rows, D), { date: D, kcal: 650, prot: 30, logged: true });
});

test("estimativa sozinha na refeição: conta", () => {
  const rows = [est(D, "jantar", 900), real(D, "almoco", 700)];
  assert.equal(registrosQueContam(rows).length, 2);
  assert.equal(dayTotals(rows, D).kcal, 1600);
});

test("refeições diferentes e dias diferentes: somam; a regra é por dia + refeição", () => {
  const rows = [est(D, "cafe", 300), real(D, "almoco", 700), est(D2, "almoco", 800), real(D2, "cafe", 250)];
  assert.equal(dayTotals(rows, D).kcal, 1000);
  assert.equal(dayTotals(rows, D2).kcal, 1050);
});

test("o que é real e o que é estimativa: edição manual, bebida e substituída", () => {
  assert.equal(ehEstimativa(est(D, "jantar", 1)), true);
  assert.equal(ehEstimativa({ ...est(D, "jantar", 1), manual: true }), false, "a pessoa editou à mão: é dela, conta");
  assert.equal(ehRegistroReal({ ...est(D, "jantar", 1), manual: true }), true);
  assert.equal(ehRegistroReal({ date: D, meal: "jantar", bebida: true }), false, "bebida não é a refeição");
  assert.equal(ehRegistroReal({ date: D, meal: "jantar", confidence: null }), true, "registro do app");
  // bebida no jantar não derruba a estimativa do jantar
  const bebida = [est(D, "jantar", 900), { date: D, meal: "jantar" as const, kcal: 200, prot: 0, bebida: true }];
  assert.equal(dayTotals(bebida, D).kcal, 1100);
  // já marcada como substituída: nunca conta, nem sozinha
  const sub = { date: D, meal: "jantar" as const, kcal: null, prot: null, confidence: "substituida" };
  assert.deepEqual(registrosQueContam([sub]), []);
  // edição manual nunca sai, mesmo com outro registro na refeição
  const man = [{ ...est(D, "jantar", 900), manual: true }, real(D, "jantar", 650)];
  assert.equal(dayTotals(man, D).kcal, 1550);
});

test("prévia: quanto de estimativa a refeição perde; médias usam a mesma regra", () => {
  const rows = [est(D, "jantar", 900), est(D, "jantar", 100), real(D, "almoco", 700)];
  assert.equal(kcalEstimativasDaRefeicao(rows, D, "jantar"), 1000);
  assert.equal(kcalEstimativasDaRefeicao(rows, D, "almoco"), 0);
  const media = foodAverages([est(D, "jantar", 900), real(D, "jantar", 650)], D, { kcal: 2000, protein: 100 }, 1);
  assert.equal(media.avgKcal, 650);
  assert.deepEqual(media.byMeal, [{ meal: "jantar", kcal: 650, share: 100 }]);
});

test("recap com descrição (\"arroz e feijão\") é registro real, mesmo com a confiança da estimativa local; só o \"Não lembro\" é estimativa", () => {
  const descrito: FoodEntry = { date: D, meal: "almoco", kcal: 340, prot: 13, confidence: "estimativa", text: "arroz e feijão" };
  assert.equal(ehEstimativa(descrito), false);
  assert.equal(ehRegistroReal(descrito), true);
  const fruta = real(D, "almoco", 90);
  assert.equal(dayTotals([descrito, fruta], D).kcal, 430, "a fruta do app não apaga o arroz e feijão do recap");
  // e o recap descrito troca o "Não lembro" da mesma refeição
  assert.equal(dayTotals([est(D, "almoco", 700), descrito], D).kcal, 340);
});
