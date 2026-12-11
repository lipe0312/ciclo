// Pump em 5 níveis (#251): constante única, validação e limiar do ajuste de volume.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PUMP_NIVEIS, PUMP_VALORES, PUMP_BAIXO, pumpPorMusculo, pumpResumo, pumpValido, pumpRotulo, volumeDelta, weekProgression, weeklyTargets } from "../src/index.ts";

test("5 níveis: valor e rótulo, em meios de 0 a 2", () => {
  assert.deepEqual(PUMP_NIVEIS.map((n) => n.valor), [0, 0.5, 1, 1.5, 2]);
  assert.deepEqual(PUMP_NIVEIS.map((n) => n.rotulo), ["muito fraco", "fraco", "normal", "forte", "muito forte"]);
  assert.deepEqual([...PUMP_VALORES], [0, 0.5, 1, 1.5, 2]);
});

test("só os 5 valores valem; o resto não", () => {
  for (const v of [0, 0.5, 1, 1.5, 2]) assert.equal(pumpValido(v), true);
  for (const v of [0.25, 3, -1, "1", null, undefined, NaN, true]) assert.equal(pumpValido(v), false);
});

test("rótulo do valor; antigo 0/1/2 mantém o sentido; fora da escala vira null", () => {
  assert.equal(pumpRotulo(0), "muito fraco");
  assert.equal(pumpRotulo(1), "normal");
  assert.equal(pumpRotulo(2), "muito forte");
  assert.equal(pumpRotulo(0.5), "fraco");
  assert.equal(pumpRotulo(0.3), null);
});

test("limiar: fraco soma série, normal não; média de antigos e novos", () => {
  const sinal = (pump: number) => volumeDelta({ pump, soreness: 0, perf: null, freq: 2 }).delta;
  assert.equal(PUMP_BAIXO, 0.75);
  assert.equal(sinal(0), 1);
  assert.equal(sinal(0.5), 1);
  assert.equal(sinal(1), 0);
  assert.equal(sinal(1.5), 0);
  assert.equal(sinal(0.5), 1);
});

// A média sai das sessões da semana passada: weekProgression recebe os pumps de cada treino (antigos 0/1/2 e novos em meios).
test("média das sessões: [0, 1] soma série, [0,5, 1] não, [0,5, 0,5, 1] soma", () => {
  const base = weeklyTargets(1, []);
  const rodar = (pump: number[]) => weekProgression({ base, prevWeeks: [{ offsets: {} }], checkinsByWeek: [], pump: { triceps: pump }, freq: { triceps: 2 }, e1rm: [] });
  const soma = rodar([0, 1]);
  assert.equal(soma.targets.triceps, base.triceps + 1);
  assert.deepEqual(soma.changes.map((c) => c.text), ["+1 série de tríceps: pump baixo"]);
  const nao = rodar([0.5, 1]);
  assert.equal(nao.targets.triceps, base.triceps);
  assert.deepEqual(nao.changes, []);
  assert.equal(rodar([0.5, 0.5, 1]).targets.triceps, base.triceps + 1);
  assert.equal(rodar([1, 1.5, 2]).targets.triceps, base.triceps);
});

// #279 leitura do pump gravado (sessão.feedback): fonte única do Worker (ajuste da semana, MCP e revisão).
// Valor fora dos 5 níveis (0,25, 3, "1", null…) ou músculo fora do catálogo é descartado em silêncio, sem quebrar a leitura.
test("pumpPorMusculo: junta os valores válidos das sessões e descarta o resto", () => {
  const fbs: unknown[] = [
    { pump: { peito: 0.5, ombro: 0.25, triceps: "1" } },
    { pump: { peito: 2, costas: 3, pescoco: 1 } },
    { effort: 2 }, null, "texto", { pump: [1] }, { pump: null },
    { pump: { peito: 1, biceps: 0, costas: -1 } },
  ];
  assert.deepEqual(pumpPorMusculo(fbs), { peito: [0.5, 2, 1], biceps: [0] });
  assert.deepEqual(pumpPorMusculo([]), {});
});

test("pumpResumo: rótulos por músculo (nunca número) e quem ficou com pump baixo", () => {
  const r = pumpResumo([{ pump: { peito: 0.5, triceps: 0 } }, { pump: { peito: 1, triceps: 1, ombro: 2 } }, { pump: { ombro: 0.3 } }]);
  assert.deepEqual(r.porMusculo, { peito: ["fraco", "normal"], triceps: ["muito fraco", "normal"], ombro: ["muito forte"] });
  assert.deepEqual(r.baixo, ["triceps"], "média 0,5 < 0,75 soma série; peito 0,75 não");
  assert.ok(Object.values(r.porMusculo).flat().every((x) => typeof x === "string"));
  assert.deepEqual(pumpResumo([{ pump: { peito: 9 } }]), { porMusculo: {}, baixo: [] });
});
