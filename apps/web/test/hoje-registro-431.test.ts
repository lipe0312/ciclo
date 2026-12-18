// #431 Regras puras do registro rápido da folha de métrica (água e sono). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AGUA_MAX_ML, aguaNoCheckout, cabeAgua, sonoNoCheckin } from "../src/screens/hoje/registro.ts";

const vazio = (date: string) => ({ date, trained: null, cardio: null, waterMl: null, alcohol: null, smoke: null, smokeQty: null, caffeineLate: null, mood: null, sleptWell: null, note: null, motivoFalta: null });

test("água: soma 250 ml no checkout relido sem mexer nas outras respostas", () => {
  const co = { ...vazio("2026-12-10"), waterMl: 1500, mood: 4, alcohol: true, alcoholReported: true, note: "nota fictícia" };
  assert.deepEqual(aguaNoCheckout(co, vazio("2026-12-10"), { resposta: undefined, dia: undefined }), { ...co, waterMl: 1750 });
});

test("água: dia sem checkout leva a resposta de álcool que já existe; sem resposta, usa o 'não' do dia; senão, sem resposta", () => {
  const v = vazio("2026-12-10");
  assert.equal(aguaNoCheckout(undefined, v, { resposta: false, dia: false })!.alcoholReported, false);
  assert.equal(aguaNoCheckout(undefined, v, { resposta: true, dia: true })!.alcohol, true);
  assert.equal(aguaNoCheckout(undefined, v, { resposta: undefined, dia: false })!.alcoholReported, false);
  assert.equal(aguaNoCheckout(undefined, v, { resposta: undefined, dia: true })!.alcoholReported, null, "bebida da Comida já marca o dia; a água não inventa resposta");
  assert.equal(aguaNoCheckout(undefined, v, { resposta: undefined, dia: undefined })!.waterMl, 250);
});

test("água: o limite do servidor (10 L) vale no toque", () => {
  const v = vazio("2026-12-10");
  assert.equal(aguaNoCheckout({ ...v, waterMl: AGUA_MAX_ML }, v, { resposta: null, dia: null }), null);
  assert.equal(aguaNoCheckout({ ...v, waterMl: AGUA_MAX_ML - 250 }, v, { resposta: null, dia: null })!.waterMl, AGUA_MAX_ML);
  assert.equal(cabeAgua({ ...v, waterMl: 9800 }), false); assert.equal(cabeAgua(undefined), true);
});

test("sono: troca só as horas do check-in do Diário (a nota fica); sem o do Diário ou fora de 5 a 9 h, não grava", () => {
  const ci = { sleepH: 7, energy: 2, soreness: 1, stress: 2, food: 0, weightKg: null, note: "dormi mal (fictício)" };
  assert.deepEqual(sonoNoCheckin(ci, 8), { ...ci, sleepH: 8 });
  assert.equal(sonoNoCheckin(undefined, 8), null);
  assert.equal(sonoNoCheckin(ci, 10), null); assert.equal(sonoNoCheckin(ci, 4), null);
});
