// #607 Anel "Foco da semana" da Hoje e a média das semanas anteriores (a semana sem registro não fica vazia). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { focoDaSemana, mediaSemanasAnteriores, totaisAnteriores, volumeAnterior } from "../src/index.ts";

const QUI = "2026-11-12"; // quinta (dia 3 da semana, seg = 0)
const SEG = "2026-11-09";
const METAS = { peito: 10, costas: 10, biceps: 8, quad: 12 };

test("foco: séries dos prioritários ÷ meta deles, com o teto de cada músculo", () => {
  const f = focoDaSemana({ hoje: QUI, feitas: { peito: 6, costas: 14, biceps: 2, quad: 12 }, metas: METAS, prioridades: ["peito", "costas"], anterior: null })!;
  assert.equal(f.escopo, "prioritarios");
  assert.equal(f.feitas, 16); // peito 6 + costas (14 corta em 10); bíceps e quad ficam de fora
  assert.equal(f.meta, 20);
  assert.equal(f.pct, 80);
  assert.equal(f.fonte, "semana");
  assert.equal(f.comparacao, null); // sem semana passada, sem comparação inventada
});

test("foco: sem prioridades (ou nenhuma com meta) conta todos os músculos", () => {
  const f = focoDaSemana({ hoje: QUI, feitas: { peito: 10, quad: 6 }, metas: METAS, prioridades: [], anterior: null })!;
  assert.equal(f.escopo, "todos");
  assert.equal(f.meta, 40);
  assert.equal(f.feitas, 16);
  assert.equal(f.pct, 40);
  assert.equal(focoDaSemana({ hoje: QUI, feitas: { peito: 10 }, metas: METAS, prioridades: ["ombro"], anterior: null })!.escopo, "todos");
});

test("foco: compara com o mesmo ponto da semana passada (quinta = 4 de 7 dias)", () => {
  const anterior = { peito: 10, costas: 7 }; // 17 no total da semana passada; esperado até quinta = 17 × 4/7 ≈ 10
  const mais = focoDaSemana({ hoje: QUI, feitas: { peito: 8, costas: 5 }, metas: METAS, prioridades: ["peito", "costas"], anterior })!;
  assert.equal(mais.comparacao?.delta, 3);
  assert.equal(mais.comparacao?.texto, "+3 séries vs semana passada");
  const menos = focoDaSemana({ hoje: QUI, feitas: { peito: 4, costas: 3 }, metas: METAS, prioridades: ["peito", "costas"], anterior })!;
  assert.equal(menos.comparacao?.delta, -3);
  assert.equal(menos.comparacao?.texto, "−3 séries vs semana passada");
  const igual = focoDaSemana({ hoje: QUI, feitas: { peito: 6, costas: 4 }, metas: METAS, prioridades: ["peito", "costas"], anterior })!;
  assert.equal(igual.comparacao?.delta, 0);
  assert.equal(igual.comparacao?.texto, "No ritmo da semana passada");
  assert.equal(focoDaSemana({ hoje: QUI, feitas: { peito: 5 }, metas: METAS, prioridades: ["peito"], anterior: { peito: 7 } })!.comparacao?.texto, "+1 série vs semana passada");
});

test("foco: segunda sem série mostra a semana passada, rotulada", () => {
  const f = focoDaSemana({ hoje: SEG, feitas: {}, metas: METAS, prioridades: ["peito", "costas"], anterior: { peito: 10, costas: 5 } })!;
  assert.equal(f.fonte, "passada");
  assert.equal(f.pct, 75); // 15 de 20
  assert.equal(f.legenda, "semana passada");
  assert.equal(f.comparacao, null);
  // segunda COM série volta a ser a semana em andamento; terça sem série não troca
  assert.equal(focoDaSemana({ hoje: SEG, feitas: { peito: 3 }, metas: METAS, prioridades: ["peito", "costas"], anterior: { peito: 10 } })!.fonte, "semana");
  assert.equal(focoDaSemana({ hoje: "2026-11-10", feitas: {}, metas: METAS, prioridades: ["peito"], anterior: { peito: 10 } })!.fonte, "semana");
});

test("foco: sem histórico e sem série fica em 0%; sem meta nenhuma não há anel", () => {
  const f = focoDaSemana({ hoje: SEG, feitas: {}, metas: METAS, prioridades: [], anterior: null })!;
  assert.equal(f.pct, 0);
  assert.equal(f.fonte, "semana");
  assert.equal(f.legenda, "foco da semana");
  assert.equal(focoDaSemana({ hoje: QUI, feitas: { peito: 3 }, metas: {}, prioridades: [], anterior: null }), null);
  assert.equal(focoDaSemana({ hoje: QUI, feitas: { peito: 3 }, metas: null, prioridades: [], anterior: null }), null);
});

test("foco: entrada suja não quebra (NaN, negativo, meta 0)", () => {
  const f = focoDaSemana({ hoje: QUI, feitas: { peito: Number.NaN, costas: -4, biceps: 4 }, metas: { peito: 10, costas: 0, biceps: 8, quad: Number.NaN }, prioridades: [], anterior: null })!;
  assert.equal(f.meta, 18);
  assert.equal(f.feitas, 4);
  assert.equal(f.pct, 22);
});

// ---------- média das semanas anteriores ----------
const sets = (...xs: [string, number][]) => xs.map(([date, n]) => ({ date, muscle: "peito", n }));

test("média das semanas anteriores: ignora semana sem registro e a semana atual", () => {
  // semanas antes de 2026-11-09 (seg): 11-02, 10-26, 10-19, 10-12; a de 11-09 em diante não conta
  const raw = { sets: sets(["2026-11-03", 12], ["2026-11-05", 8], ["2026-10-27", 10], ["2026-10-13", 6], ["2026-11-10", 99]) };
  // 11-02: 20 · 10-26: 10 · 10-19: vazia (ignorada) · 10-12: 6  → (20 + 10 + 6) ÷ 3 = 12
  assert.deepEqual(mediaSemanasAnteriores(raw, QUI), { media: 12, semanas: 3 });
  assert.deepEqual(mediaSemanasAnteriores(raw, QUI, 1), { media: 20, semanas: 1 });
});

test("média das semanas anteriores: sem histórico, null (nunca 0)", () => {
  assert.equal(mediaSemanasAnteriores({ sets: [] }, QUI), null);
  assert.equal(mediaSemanasAnteriores({ sets: sets(["2026-11-10", 9], ["2026-08-01", 9]) }, QUI), null); // só a atual e uma fora das 4
  assert.equal(mediaSemanasAnteriores({ sets: sets(["2026-11-03", 0], ["2026-11-04", Number.NaN]) }, QUI), null);
});

test("média: as semanas e o volume do anel vêm da série da Home (a última é a semana atual)", () => {
  const series = { volume: { peito: [4, 0, 6, 5], costas: [2, 0, 4, 3] }, volumeExtra: { volume: { quad: [0, 0, 5, 1] } } };
  assert.deepEqual(totaisAnteriores(series), [6, 0, 15]); // sem a semana atual (índice 3)
  assert.deepEqual(volumeAnterior(series), { peito: 6, costas: 4, quad: 5 });
  assert.equal(volumeAnterior({ volume: {} }), null);
  assert.deepEqual(totaisAnteriores({ volume: {} }), []);
});
