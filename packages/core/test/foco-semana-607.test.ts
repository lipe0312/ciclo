// #607 Anel "Foco da semana" da Hoje e a média das semanas anteriores (a semana sem registro não fica vazia). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { focoDaSemana, mediaSemanasAnteriores, mediasSemana, semanaPassadaDe, totaisAnteriores, volumeAnterior } from "../src/index.ts";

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

const ant = (total: Record<string, number>, ateHoje: Record<string, number> | null) => ({ total, ateHoje });

test("foco: compara com as séries REAIS da semana passada até o mesmo dia (quinta), não com projeção", () => {
  const pri = ["peito", "costas"], f = (feitas: Record<string, number>, a = ant({ peito: 10, costas: 7 }, { peito: 6, costas: 4 })) => focoDaSemana({ hoje: QUI, feitas, metas: METAS, prioridades: pri, anterior: a })!;
  const mais = f({ peito: 8, costas: 5 }); // 13 hoje contra 10 na quinta passada
  assert.equal(mais.comparacao?.delta, 3);
  assert.equal(mais.comparacao?.texto, "+3 séries vs semana passada");
  const menos = f({ peito: 4, costas: 3 });
  assert.equal(menos.comparacao?.delta, -3);
  assert.equal(menos.comparacao?.texto, "−3 séries vs semana passada");
  const igual = f({ peito: 6, costas: 4 });
  assert.equal(igual.comparacao?.delta, 0);
  assert.equal(igual.comparacao?.texto, "No ritmo da semana passada");
  assert.equal(f({ peito: 5 }, ant({ peito: 7 }, { peito: 4 })).comparacao?.texto, "+1 série vs semana passada");
});

test("foco: semana passada concentrada no fim (14 na sexta) não vira queda: 4 nesta quinta contra 0 até a quinta passada é +4", () => {
  const f = focoDaSemana({ hoje: QUI, feitas: { peito: 4 }, metas: METAS, prioridades: ["peito"], anterior: ant({ peito: 14 }, { peito: 0 }) })!;
  assert.equal(f.comparacao?.delta, 4);
  assert.equal(f.comparacao?.texto, "+4 séries vs semana passada");
});

test("foco: sem o dado por dia (cache antigo), nada de projeção: texto honesto com o total da semana passada", () => {
  const f = focoDaSemana({ hoje: QUI, feitas: { peito: 4 }, metas: METAS, prioridades: ["peito"], anterior: ant({ peito: 14, costas: 3 }, null) })!;
  assert.equal(f.comparacao?.delta, null);
  assert.equal(f.comparacao?.texto, "Semana passada: 14 séries"); // só o escopo do anel (peito)
});

test("foco: segunda sem nenhuma série na semana mostra a semana passada, rotulada e sem % (a meta daquela semana não existe)", () => {
  const f = focoDaSemana({ hoje: SEG, feitas: {}, metas: METAS, prioridades: ["peito", "costas"], anterior: ant({ peito: 12, costas: 5, quad: 9 }, { peito: 0, costas: 0 }) })!;
  assert.equal(f.fonte, "passada");
  assert.equal(f.pct, null);
  assert.equal(f.meta, null);
  assert.equal(f.feitas, 17); // sem teto: não há meta daquela semana; só o escopo do anel
  assert.equal(f.legenda, "séries na semana passada");
  assert.equal(f.comparacao, null);
  assert.match(f.rotulo, /Semana passada: 17 séries/);
});

test("foco: segunda com série em QUALQUER músculo (mesmo fora do foco) já é a semana em andamento; terça sem série não troca", () => {
  const a = ant({ peito: 10 }, { peito: 0 });
  const fora = focoDaSemana({ hoje: SEG, feitas: { quad: 3 }, metas: METAS, prioridades: ["peito"], anterior: a })!;
  assert.equal(fora.fonte, "semana"); assert.equal(fora.pct, 0);
  assert.equal(focoDaSemana({ hoje: SEG, feitas: { peito: 3 }, metas: METAS, prioridades: ["peito"], anterior: a })!.fonte, "semana");
  assert.equal(focoDaSemana({ hoje: "2026-11-10", feitas: {}, metas: METAS, prioridades: ["peito"], anterior: a })!.fonte, "semana");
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

test("semanaPassadaDe: total da semana passada e o que já tinha até o mesmo dia da semana (quinta = seg a qui)", () => {
  const raw = { sets: [
    { date: "2026-11-02", muscle: "peito", n: 4 }, { date: "2026-11-05", muscle: "peito", n: 3 }, { date: "2026-11-06", muscle: "peito", n: 7 }, // seg, qui, sex da semana passada
    { date: "2026-11-04", muscle: "costas", n: 5 }, { date: "2026-11-08", muscle: "costas", n: 2 }, // qua, dom
    { date: "2026-11-09", muscle: "peito", n: 99 }, { date: "2026-10-30", muscle: "peito", n: 99 }, // desta semana e da retrasada: fora
  ] };
  assert.deepEqual(semanaPassadaDe(raw, QUI), { total: { peito: 14, costas: 7 }, ateHoje: { peito: 7, costas: 5 } });
  assert.deepEqual(semanaPassadaDe(raw, SEG)?.ateHoje, { peito: 4 }); // segunda: só a segunda passada
  assert.equal(semanaPassadaDe({ sets: [{ date: "2026-11-09", muscle: "peito", n: 5 }] }, QUI), null);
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

// ---------- médias de proteína, água e sono com a semana de calendário vazia ----------
test("médias: semana de calendário sem registro devolve 'na semana' null e a média das semanas anteriores com registro (até 4)", () => {
  // hoje = quinta 12/11; a semana atual começou na segunda 09/11 e não tem nada
  const comida = [{ date: "2026-11-03", kcal: 2000, prot: 100 }, { date: "2026-11-04", kcal: 2000, prot: 120 }, { date: "2026-10-28", kcal: 2000, prot: 90 }, { date: "2026-10-05", kcal: 2000, prot: 300 }];
  const agua = [{ date: "2026-11-03", litros: 2 }, { date: "2026-11-12", litros: 3 }];
  const sono = [{ date: "2026-11-03", horas: 7 }, { date: "2026-10-20", horas: 8 }, { date: "2026-10-13", horas: 6 }];
  const m = Object.fromEntries(mediasSemana({ comida, agua, sono }, QUI, 140).map((x) => [x.id, x]));
  assert.equal(m.prot.naSemana, null);
  assert.equal(m.prot.historico, 100); // semanas de 02/11 (110) e 26/10 (90); 05/10 está além das 4 semanas
  assert.equal(m.agua.naSemana, 3); // tem registro nesta semana: não cai no histórico
  assert.equal(m.agua.historico, 2);
  assert.equal(m.sono.naSemana, null);
  assert.equal(m.sono.historico, 7); // 07/11 (7), 20/10 (8) e 13/10 (6) ⇒ semanas de 02/11, 19/10, 12/10: média 7
});

test("médias: sem nenhum registro anterior, historico null (nunca 0)", () => {
  const m = mediasSemana({ comida: [], agua: [], sono: [] }, QUI, 140);
  for (const x of m) { assert.equal(x.naSemana, null); assert.equal(x.historico, null); }
});
