// #424 Evolução por músculo: agregação (total, meta, 1× ou 2×, 1ª e 2ª vez, tendência do e1RM), recordes por semana e o último
// treino série a série com o recorte por academia. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { REGIOES_MUSCULO, SEMANAS_MUSCULO, degrauMapa, musculoDaRegiao, regioesDoMusculo, recordesPorSemana, resumoMusculo, tendenciaE1rm, ultimosTreinos, parearSeries } from "../src/evolucao-musculo.ts";
import { MUSCLE_IDS, REGION_BY_ID } from "../src/index.ts";
import { eixoNice } from "../src/grafico.ts";
import type { SessaoLugar, SetLog } from "../src/index.ts";

const MAQ = "Leg_Extensions", BARRA = "Barbell_Curl";
const sess = (gymId: string | null, startedAt: number, dia: string, ...sets: [number, number][]): SessaoLugar<SetLog[]> => ({ gymId, startedAt, dia, sets: sets.map(([kg, reps]) => ({ kg, reps })) });

test("resumo: 2× quando a 2ª vez tem séries; 1× quando só a 1ª", () => {
  const dois = resumoMusculo({ volume: [8, 9, 10, 9, 10, 11], volume2: [3, 4, 5, 4, 5, 5], meta: 10 });
  assert.equal(dois.total, 11); assert.equal(dois.meta, 10); assert.equal(dois.vezes, 2);
  assert.equal(dois.primeira, 6); assert.equal(dois.segunda, 5);
  const um = resumoMusculo({ volume: [4, 6], volume2: [0, 0], meta: 8 });
  assert.equal(um.vezes, 1); assert.equal(um.primeira, 6); assert.equal(um.segunda, 0);
  assert.equal(resumoMusculo({ volume: [0, 0], volume2: [0, 0], meta: 8 }).vezes, 0);
});

test("resumo: as últimas 6 semanas, 1ª vez = total − 2ª vez, e a 2ª nunca passa do total", () => {
  const r = resumoMusculo({ volume: [1, 2, 3, 4, 5, 6, 7, 8], volume2: [0, 0, 1, 1, 2, 2, 3, 99], meta: 6 });
  assert.equal(r.semanas.length, SEMANAS_MUSCULO);
  assert.deepEqual(r.semanas.map((s) => s.primeira + s.segunda), [3, 4, 5, 6, 7, 8]);
  assert.deepEqual(r.semanas[r.semanas.length - 1], { primeira: 0, segunda: 8, total: 8 });
  const sem2 = resumoMusculo({ volume: [5, 6], meta: 6 }); // cache antigo, sem volume2: não afirma 2×
  assert.equal(sem2.vezes, null);
});

test("resumo: a janela não recua para antes do 1º registro", () => {
  const r = resumoMusculo({ volume: [0, 0, 0, 4, 5, 6, 7], volume2: [0, 0, 0, 1, 1, 2, 2], meta: 6, inicio: 3 });
  assert.equal(r.semanas.length, 4);
  assert.equal(r.semanas[0].total, 4);
});

test("tendência do e1RM: ícone + texto pelo 1º e pelo último valor medido; abaixo de 1% é estável", () => {
  assert.deepEqual(tendenciaE1rm([68.4, null, 70, 76]), { tipo: "subiu", pct: 11, texto: "subiu 11%" });
  assert.deepEqual(tendenciaE1rm([80, 76]), { tipo: "caiu", pct: 5, texto: "caiu 5%" });
  assert.deepEqual(tendenciaE1rm([80, 80.4]), { tipo: "igual", pct: 0, texto: "estável" });
  assert.deepEqual(tendenciaE1rm([80]), { tipo: "sem", pct: 0, texto: "sem comparação" });
  assert.deepEqual(tendenciaE1rm([]), { tipo: "sem", pct: 0, texto: "sem comparação" });
});

test("recordes: só passa o maior de antes; o 1º valor cria a base e não é recorde", () => {
  assert.deepEqual(recordesPorSemana([60, 62, 61, 62, 64.5, null, 64.4]), [false, true, false, false, true, false, false]);
  assert.deepEqual(recordesPorSemana([null, 50, 50]), [false, false, false], "o 1º valor cria a base; igual não é recorde");
  assert.deepEqual(recordesPorSemana([]), []);
});

test("mapa: 4 degraus do neutro ao destaque pelo volume contra a meta", () => {
  assert.equal(degrauMapa(0, 10), 0);
  assert.equal(degrauMapa(3, 10), 1);
  assert.equal(degrauMapa(6, 10), 2);
  assert.equal(degrauMapa(10, 10), 3);
  assert.equal(degrauMapa(14, 10), 3);
  assert.equal(degrauMapa(5, 0), 0, "sem meta não pinta");
});

test("último treino série a série: o último e o anterior, na academia do recorte (máquina)", () => {
  const sessoes = [
    sess("A", 3, "2026-12-08", [60, 8], [60, 8], [57.5, 8]),
    sess("B", 4, "2026-12-10", [100, 10]),
    sess("A", 1, "2026-12-01", [57.5, 8], [57.5, 8]),
  ];
  const r = ultimosTreinos(MAQ, sessoes, "A");
  assert.equal(r.origem, "aqui");
  assert.equal(r.ultimo?.dia, "2026-12-08");
  assert.deepEqual(r.ultimo?.sets.map((s) => [s.kg, s.reps]), [[60, 8], [60, 8], [57.5, 8]]);
  assert.equal(r.anterior?.dia, "2026-12-01");
  const outra = ultimosTreinos(MAQ, sessoes, "C");
  assert.equal(outra.origem, "outra"); assert.equal(outra.ultimo, null, "carga de outra academia não entra como o último treino daqui");
});

test("último treino: halter e barra valem em qualquer academia; a ordem é pelo dia", () => {
  const sessoes = [sess("A", 9, "2026-12-01", [30, 10]), sess("B", 2, "2026-12-09", [32.5, 10], [32.5, 9])];
  const r = ultimosTreinos(BARRA, sessoes, "A");
  assert.equal(r.ultimo?.dia, "2026-12-09"); assert.equal(r.anterior?.dia, "2026-12-01");
  assert.equal(ultimosTreinos(BARRA, [], "A").ultimo, null);
});

test("último treino: marca a série que bateu o recorde (e1RM contra as anteriores) e a melhor série", () => {
  const sessoes = [sess("A", 2, "2026-12-09", [60, 8], [62.5, 8], [60, 6]), sess("A", 1, "2026-12-02", [60, 8], [60, 8])];
  const r = ultimosTreinos(BARRA, sessoes, "A", undefined, true);
  assert.deepEqual(r.ultimo?.sets.map((s) => s.recorde), [false, true, false]);
  assert.deepEqual(r.ultimo?.sets.map((s) => s.melhor), [false, true, false]);
  assert.equal(r.ultimo?.melhor?.kg, 62.5);
  const primeira = ultimosTreinos(BARRA, [sessoes[1]], "A", undefined, true);
  assert.deepEqual(primeira.ultimo?.sets.map((s) => s.recorde), [false, false], "1ª vez só cria base");
  assert.equal(primeira.anterior, null);
});

test("mapa: toda região pintada existe no cadastro (nos dois lados) e cada uma é de um só músculo", () => {
  const vistas = new Set<string>();
  for (const m of MUSCLE_IDS) {
    assert.ok(REGIOES_MUSCULO[m]?.length, `${m} sem região`);
    for (const id of regioesDoMusculo(m)) { assert.ok(REGION_BY_ID[id], `região sem cadastro: ${id}`); assert.equal(vistas.has(id), false, `${id} em dois músculos`); vistas.add(id); assert.equal(musculoDaRegiao(id), m); }
  }
  assert.deepEqual(regioesDoMusculo("peito"), ["peito-superior-d", "peito-superior-e", "peito-inferior-d", "peito-inferior-e"]);
  assert.equal(musculoDaRegiao("ombro_d"), null, "articulação não é músculo");
  assert.equal(musculoDaRegiao("deltoide-posterior-e"), "post");
});

test("eixo de contagem (séries, dias) usa marcas inteiras, nunca 2,5", () => {
  assert.deepEqual(eixoNice(0, 5, { zero: true }).ticks, [0, 2.5, 5], "sem `inteiro` segue como antes");
  for (const max of [2, 3, 4, 5, 7, 9, 12, 14]) assert.ok(eixoNice(0, max, { zero: true, inteiro: true }).ticks.every(Number.isInteger), `máx ${max}`);
  assert.deepEqual(eixoNice(0, 5, { zero: true, inteiro: true }).ticks, [0, 3, 6]);
});

test("último treino: sem série que vale recorde (16 reps), a melhor é a mais pesada, sem e1RM nem recorde", () => {
  const r = ultimosTreinos(BARRA, [sess("A", 1, "2026-12-09", [5, 16], [7.5, 14], [5, 15])], "A");
  assert.deepEqual(r.ultimo?.melhor, { kg: 7.5, reps: 14, e1rm: null });
  assert.deepEqual(r.ultimo?.sets.map((s) => [s.melhor, s.recorde]), [[false, false], [true, false], [false, false]]);
  assert.equal(ultimosTreinos(BARRA, [{ gymId: "A", startedAt: 1, sets: [] }], "A").ultimo, null, "sessão sem série não é treino");
});

test("recorde do último treino só quando o histórico está completo (o boot guarda só as 2 últimas sessões dos halteres e barras)", () => {
  // melhores e1RM: 80, 60 e 70: com as 3 sessões, 70 não é recorde; com só as 2 últimas, parece (e não pode marcar)
  const tres = [sess("A", 3, "2026-12-09", [52.5, 8]), sess("A", 2, "2026-12-02", [47.4, 8]), sess("A", 1, "2026-11-25", [63, 8])];
  const cortado = ultimosTreinos(BARRA, tres.slice(0, 2), "A");
  assert.ok(cortado.ultimo!.sets.every((s) => !s.recorde), "histórico cortado: sem recorde");
  const completo = ultimosTreinos(BARRA, tres, "A", undefined, true);
  assert.ok(completo.ultimo!.sets.every((s) => !s.recorde), "52,5×8 (66,5) não passa 63×8 (79,8)");
});

// #528 Último treino em barras pareadas: a barra de cada série é carga × reps, o último contra o anterior, na mesma escala.
test("parear: barra = carga × reps, escala única (a maior vale 100%) e tendência do volume total", () => {
  const ult = ultimosTreinos(BARRA, [sess("g1", 2, "2026-12-08", [60, 8], [60, 8], [57.5, 8]), sess("g1", 1, "2026-12-01", [57.5, 8], [57.5, 8], [55, 8])], "g1");
  const p = parearSeries(ult.ultimo!, ult.anterior);
  assert.equal(p.linhas.length, 3);
  assert.deepEqual(p.linhas[0], { n: 1, atual: { kg: 60, reps: 8, volume: 480, pc: 100 }, anterior: { kg: 57.5, reps: 8, volume: 460, pc: 95.8 } });
  assert.equal(p.linhas[2].atual!.pc, 95.8); assert.equal(p.linhas[2].anterior!.pc, 91.7);
  assert.equal(p.totalAtual, 1420); assert.equal(p.totalAnterior, 1360);
  assert.equal(p.tendencia.tipo, "subiu"); assert.equal(p.tendencia.texto, "subiu 4%");
});

test("parear: sem treino anterior só tem o último e a tendência diz 'sem comparação'", () => {
  const ult = ultimosTreinos(BARRA, [sess("g1", 1, "2026-12-08", [20, 10], [20, 8])], "g1");
  const p = parearSeries(ult.ultimo!, ult.anterior);
  assert.equal(p.totalAnterior, null); assert.equal(p.linhas[0].anterior, null); assert.equal(p.tendencia.tipo, "sem");
  assert.equal(p.linhas[1].atual!.pc, 80);
});

test("parear: o anterior com mais séries mantém as linhas dele (sem o último); peso do corpo usa as repetições", () => {
  const ult = ultimosTreinos(BARRA, [sess("g1", 2, "2026-12-08", [0, 12], [0, 10]), sess("g1", 1, "2026-12-01", [0, 10], [0, 10], [0, 8])], "g1");
  const p = parearSeries(ult.ultimo!, ult.anterior);
  assert.equal(p.linhas.length, 3); assert.equal(p.linhas[2].atual, null);
  assert.equal(p.linhas[0].atual!.volume, 12); assert.equal(p.linhas[0].atual!.pc, 100); assert.equal(p.linhas[2].anterior!.pc, 66.7);
});

test("parear: série sem carga (0 kg × 10) não zera nem é zerada por série com carga (5 kg × 5): volume = reps × (carga ou 1)", () => {
  const ult = ultimosTreinos(BARRA, [sess("g1", 2, "2026-12-08", [0, 10], [5, 5]), sess("g1", 1, "2026-12-01", [5, 5], [0, 10])], "g1");
  const p = parearSeries(ult.ultimo!, ult.anterior);
  assert.deepEqual(p.linhas[0].atual, { kg: 0, reps: 10, volume: 10, pc: 40 });
  assert.deepEqual(p.linhas[0].anterior, { kg: 5, reps: 5, volume: 25, pc: 100 });
  assert.equal(p.linhas[1].atual!.pc, 100); assert.equal(p.linhas[1].anterior!.pc, 40);
  assert.equal(p.totalAtual, 35); assert.equal(p.totalAnterior, 35); assert.equal(p.tendencia.tipo, "igual");
});
