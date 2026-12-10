// #199 Fonte única dos registros do dia: presença (attendance), cardio (cardio_log; passos no checkout), água (checkout) e
// sono (check-in). A mesma entrada dá o mesmo número no Diário, na Saúde da semana (MCP), em Hoje e na Evolução, e a regra
// da migration 0251 (cópias antigas divergentes) é a mesma daqui. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  aguaPorDia, cardioDoCheckout, cardioMinutos, cardioPorDia, checkoutCardioEntry, checkoutCardioJson, diasTreinados, healthWeek, mediasSemana,
  passosDoCheckout, presencaAoResponder, presencaUnificada, resumoTreino, sonoPorDia, treinosPorDia, treinouDaPresenca, weekDates,
} from "../src/index.ts";
import type { CheckoutLite } from "../src/index.ts";
import { evolucao, janelaEvolucao } from "../src/evolucao.ts";
import type { EvolucaoRaw } from "../src/evolucao.ts";
import { REGRAS_MEDIAS_PADRAO } from "../src/comida-medias.ts";

const W = weekDates("2026-11-09"); // seg..dom
const DOM = W[6];
const CO_NULO: Omit<CheckoutLite, "date" | "waterMl"> = { alcohol: null, smoke: null, smokeQty: null, caffeineLate: null, cardioMin: null, steps: null, mood: null };

// ---------- presença ----------
test("presença: o Treinou? do dia é derivado do status (folga = não treinou; sem registro = sem resposta)", () => {
  assert.deepEqual(["fui", "nao_fui", "folga", undefined, null, "outro"].map((s) => treinouDaPresenca(s as string)), [true, false, false, null, null, null]);
});

test("presença: responder o Treinou? grava na presença sem apagar folga nem o treino gravado", () => {
  assert.equal(presencaAoResponder(null, true), "fui");
  assert.equal(presencaAoResponder(null, false), "nao_fui");
  assert.equal(presencaAoResponder({ status: "fui", source: "app" }, null), null, "sem resposta não mexe");
  assert.equal(presencaAoResponder({ status: "fui", source: "app" }, true), null, "já diz isso: não troca a origem");
  assert.equal(presencaAoResponder({ status: "folga", source: "app" }, false), null, "folga já é 'não treinou'");
  assert.equal(presencaAoResponder({ status: "fui", source: "fim" }, false), null, "treino terminado no app vence o 'não'");
  assert.equal(presencaAoResponder({ status: "fui", source: "app" }, false), "nao_fui");
  assert.equal(presencaAoResponder({ status: "nao_fui", source: "claude" }, true), "fui");
  assert.equal(presencaAoResponder({ status: "folga", source: "app" }, true), "fui");
  // relato do Chat só completa o dia vazio
  assert.equal(presencaAoResponder(null, true, "completar"), "fui");
  assert.equal(presencaAoResponder({ status: "nao_fui", source: "app" }, true, "completar"), null);
  // checkout salvo sem resposta desfaz a presença marcada à mão; nunca a do treino gravado; resumo/recap sem resposta não mexe
  assert.equal(presencaAoResponder({ status: "fui", source: "app" }, null, "checkout"), "apagar");
  assert.equal(presencaAoResponder({ status: "folga", source: "claude" }, null, "checkout"), "apagar");
  assert.equal(presencaAoResponder({ status: "fui", source: "inicio" }, null, "checkout"), null);
  assert.equal(presencaAoResponder(null, null, "checkout"), null);
  assert.equal(presencaAoResponder({ status: "fui", source: "app" }, null, "substituir"), null);
  assert.equal(presencaAoResponder({ status: "fui", source: "app" }, false, "checkout"), "nao_fui");
});

test("presença: regra da migration para as cópias antigas (checkout.trained × attendance)", () => {
  const att = (status: "fui" | "nao_fui" | "folga", source: string, updatedAt: number) => ({ status, source, updatedAt });
  const co = (trained: boolean | null, updatedAt: number, source = "app") => ({ trained, source, updatedAt });
  assert.equal(presencaUnificada(null, null), null);
  assert.equal(presencaUnificada(null, co(null, 5)), null, "checkout sem resposta não cria presença");
  assert.deepEqual(presencaUnificada(null, co(true, 5, "resumo")), att("fui", "resumo", 5), "só no checkout: 'sim' vira presença");
  assert.equal(presencaUnificada(null, co(false, 5)), null, "'não' sem presença não vira falta (desfazer o Treinei deixava 0 com o dia pendente)");
  // havendo presença, ela vence sempre (o updated_at do checkout é da linha inteira: água ou nota também o mudam)
  assert.deepEqual(presencaUnificada(att("fui", "app", 1), co(false, 9)), att("fui", "app", 1));
  assert.deepEqual(presencaUnificada(att("folga", "app", 1), co(true, 9)), att("folga", "app", 1));
  assert.deepEqual(presencaUnificada(att("nao_fui", "claude", 1), co(true, 9)), att("nao_fui", "claude", 1));
});

test("Treinou? por dia: sessão ou 'fui' = sim (sessão vence 'não fui'); não fui/folga = não; sem nada = fora", () => {
  assert.deepEqual(treinosPorDia([W[2], W[3]], [{ date: W[0], status: "fui" }, { date: W[1], status: "folga" }, { date: W[3], status: "nao_fui" }, { date: W[4], status: "nao_fui" }]),
    [{ date: W[0], treinou: true }, { date: W[1], treinou: false }, { date: W[2], treinou: true }, { date: W[3], treinou: true }, { date: W[4], treinou: false }]);
});

test("dias treinados = sessões ∪ 'fui' (nao_fui e folga não contam), sem repetir o dia", () => {
  const d = diasTreinados([W[0], W[0], W[2]], [{ date: W[0], status: "fui" }, { date: W[1], status: "fui" }, { date: W[3], status: "nao_fui" }, { date: W[4], status: "folga" }]);
  assert.deepEqual([...d].sort(), [W[0], W[1], W[2]]);
});

// ---------- cardio ----------
test("cardio: soma por dia (o do checkout e o do treino), ignora inválidos; total por intervalo", () => {
  const rows = [
    { date: W[1], minutes: 30 }, { date: W[1], minutes: 15 }, { date: W[0], minutes: 20 }, { date: W[2], minutes: 0 }, { date: W[3], minutes: Number.NaN },
  ];
  assert.deepEqual(cardioPorDia(rows), [{ date: W[0], minutes: 20 }, { date: W[1], minutes: 45 }]);
  assert.equal(cardioMinutos(cardioPorDia(rows), W[0], W[6]), 65);
  assert.equal(cardioMinutos(cardioPorDia(rows), W[1], W[1]), 45);
  assert.equal(cardioMinutos([], W[0], W[6]), 0);
});

test("cardio do checkout: tipo/minutos/intensidade vêm do registro de cardio; passos, do checkout", () => {
  const e = checkoutCardioEntry(W[1], { type: "Rope_Jumping", minutes: 12 })!;
  assert.deepEqual(cardioDoCheckout(8000, e), { type: "Rope_Jumping", minutes: 12, intensity: "moderado", steps: 8000 });
  assert.deepEqual(cardioDoCheckout(null, e), { type: "Rope_Jumping", minutes: 12, intensity: "moderado" });
  assert.deepEqual(cardioDoCheckout(6000, null), { steps: 6000 });
  assert.equal(cardioDoCheckout(null, null), null);
  // o checkout grava só os passos (o cardio com tipo mora em cardio_log)
  assert.equal(checkoutCardioJson({ type: "Rope_Jumping", minutes: 12, steps: 8000 }), JSON.stringify({ steps: 8000 }));
  assert.equal(checkoutCardioJson({ type: "Rope_Jumping", minutes: 12 }), null);
  assert.equal(checkoutCardioJson(null), null);
  assert.equal(passosDoCheckout({ steps: 9000, minutes: 40 }), 9000);
  assert.equal(passosDoCheckout({ minutes: 40 }), null);
  assert.equal(passosDoCheckout(null), null);
  assert.equal(passosDoCheckout({ steps: -1 }), null);
});

// ---------- água e sono ----------
test("água e sono por dia: um valor por dia, sem dia vazio, faixa válida", () => {
  assert.deepEqual(aguaPorDia([{ date: W[1], waterMl: 2500 }, { date: W[0], waterMl: null }, { date: W[2], waterMl: 0 }, { date: W[3], waterMl: 99999 }]),
    [{ date: W[1], litros: 2.5 }, { date: W[2], litros: 0 }]);
  assert.deepEqual(sonoPorDia([{ date: W[2], sleepH: 7 }, { date: W[0], sleepH: null }, { date: W[1], sleepH: 8 }]), [{ date: W[1], horas: 8 }, { date: W[2], horas: 7 }]);
});

// ---------- mesmo número em todo lugar ----------
test("mesma entrada → mesmo número na Saúde da semana (MCP), em Hoje e na Evolução", () => {
  const cardioLog = [
    checkoutCardioEntry(W[1], { type: "Rope_Jumping", minutes: 20 })!, // do checkout
    { id: "treino-1", date: W[1], type: "Running_Treadmill", minutes: 25, intensity: "zona2" as const, distanceKm: null },
    { id: "treino-2", date: W[4], type: "Running_Treadmill", minutes: 30, intensity: "zona2" as const, distanceKm: null },
  ];
  const checkouts = [{ date: W[0], waterMl: 2000 }, { date: W[1], waterMl: 3000 }, { date: W[2], waterMl: null }, { date: W[5], waterMl: 2500 }];
  const checkins = [{ date: W[0], sleepH: 7 }, { date: W[1], sleepH: 8 }, { date: W[3], sleepH: 6 }];
  const sessoes = [W[0], W[2]];
  const presenca = [{ date: W[0], status: "fui" }, { date: W[1], status: "fui" }, { date: W[3], status: "nao_fui" }, { date: W[5], status: "folga" }];

  const cardio = cardioPorDia(cardioLog), agua = aguaPorDia(checkouts), sono = sonoPorDia(checkins);
  // Saúde da semana (Diário e MCP)
  const saude = healthWeek(W, sono.map((s) => ({ date: s.date, sleepH: s.horas })), checkouts.map((c) => ({ ...CO_NULO, ...c })), cardioMinutos(cardio, W[0], W[6]));
  // Hoje
  const fui = presenca.filter((p) => p.status === "fui").map((p) => p.date);
  const hoje = resumoTreino({ sets: [], sessoes, presenca: fui, cardio }, { hoje: DOM, diasMeta: 4 }).semana.atual;
  const medias = mediasSemana({ comida: [], agua, sono }, DOM, null);
  // Evolução
  const r = janelaEvolucao("semana", DOM);
  assert.ok(r.ok);
  const raw: EvolucaoRaw = {
    de: "2026-11", ate: "2026-11", sets: [], e1rm: [], sessoes, presenca, cardio, refeicoes: [], naoComi: [], bebida: [], agua, sono, alcool: [],
    peso: [], medidas: [], recordeAntes: [], primeiro: W[0], comecoCorpo: { peso: null, braco: null, cintura: null, ombro: null }, regrasMedias: REGRAS_MEDIAS_PADRAO,
  };
  const evo = evolucao(r.j, [raw], { hoje: DOM, prioridades: [], diasMeta: 4, objetivo: { bracoCm: 0, cinturaCm: 0, pesoKg: 0 }, metaProteina: 0, metaKcal: 0 });

  // cardio: 75 min em todo lugar
  assert.equal(saude.cardioMin, 75);
  assert.equal(hoje.cardioMin, 75);
  assert.equal(evo.treino.cardio.valor, 75);
  // dias treinados: sessões ∪ fui = seg, ter, qua
  assert.equal(diasTreinados(sessoes, presenca).size, 3);
  assert.equal(hoje.dias, 3);
  assert.equal(evo.treino.dias.valor, 3);
  // água (média dos dias registrados, inclusive 0): 2,5 L
  assert.equal(saude.waterAvgMl, 2500);
  assert.equal(medias.find((m) => m.id === "agua")!.media, 2.5);
  assert.equal(evo.saude.agua.valor, 2.5);
  // sono: 7 h
  assert.equal(saude.sleepAvg, 7);
  assert.equal(medias.find((m) => m.id === "sono")!.media, 7);
  assert.equal(evo.saude.sono.valor, 7);
});
