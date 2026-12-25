// Pump em 5 níveis (#251): constante única, validação e limiar do ajuste de volume.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PUMP_NIVEIS, PUMP_VALORES, PUMP_BAIXO, pumpPorMusculo, pumpResumo, pumpValido, pumpRotulo, periodoDoPump, volumeDelta, MUSCLE_IDS, weekProgression, weeklyTargets, musculosDoPump } from "../src/index.ts";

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

test("pumpResumo: por músculo, agregado (rótulo × treinos, nunca o valor), e quem ficou com pump baixo (média < PUMP_BAIXO)", () => {
  const r = pumpResumo([{ pump: { peito: 0.5, triceps: 0 } }, { pump: { peito: 1, triceps: 1, ombro: 2 } }, { pump: { ombro: 0.3, peito: 0.5 } }]);
  assert.deepEqual(r.porMusculo, { peito: "fraco ×2 · normal ×1", triceps: "muito fraco ×1 · normal ×1", ombro: "muito forte ×1" });
  assert.deepEqual(r.baixo, ["peito", "triceps"], "peito (0,5+1+0,5)/3 ≈ 0,67 e tríceps 0,5 < 0,75");
  assert.deepEqual(pumpResumo([{ pump: { peito: 0.5 } }, { pump: { peito: 1 } }]).baixo, [], "média 0,75 não é baixo");
  assert.ok(!/[.,]\d/.test(JSON.stringify(r)), "nenhum valor 0,5/1,5 na saída");
  assert.deepEqual(pumpResumo([{ pump: { peito: 9 } }]), { porMusculo: {}, baixo: [] });
});

test("pumpResumo: o tamanho não cresce com o número de treinos (5 níveis por músculo no máximo)", () => {
  const todos = Object.fromEntries(MUSCLE_IDS.map((m) => [m, 2]));
  const t = (n: number) => JSON.stringify(pumpResumo(Array.from({ length: n }, (_, i) => ({ pump: Object.fromEntries(MUSCLE_IDS.map((m) => [m, PUMP_VALORES[i % 5]])) })))).length;
  assert.ok(t(200) <= t(5) + MUSCLE_IDS.length * 5, `200 treinos: ${t(200)} vs 5: ${t(5)}`);
  assert.equal(pumpResumo(Array.from({ length: 30 }, () => ({ pump: todos }))).porMusculo.peito, "muito forte ×30");
});

test("#341 período do pump: a semana inteira (seg–dom) de qualquer dia dela, para o estado e a revisão lerem igual", () => {
  const sem = { de: "2026-11-16", ate: "2026-11-22" };
  for (const d of ["2026-11-16", "2026-11-18", "2026-11-22"]) assert.deepEqual(periodoDoPump(d), sem, d);
  assert.deepEqual(periodoDoPump("2026-11-23"), { de: "2026-11-23", ate: "2026-11-29" });
});

test("#704 pump: só dos músculos com série registrada", () => {
  assert.deepEqual(musculosDoPump({ peito: 3 }), ["peito"]);
  assert.deepEqual(musculosDoPump({ biceps: 0, peito: 2, antebraco: 1 }), ["peito", "antebraco"]);
  assert.deepEqual(musculosDoPump({}), []);
});
