// #522 Treino em segundo plano: os cronômetros vêm de carimbos de tempo (início, fim do descanso e pausa), nunca de um contador
// acumulado. Minimizar, trocar de tela ou recarregar não muda nada; relógio que volta não estica nem zera o que falta. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { adjustRest, pauseRest, resumeRest, restLeftMs, resumoFundo, tempoDeTreino } from "../src/index.ts";
import type { Rest } from "../src/index.ts";

const T0 = Date.parse("2026-12-17T13:00:00Z");
const MIN = 60_000;
const rest = (inicio: number, seg: number, extra: Partial<Rest> = {}): Rest => ({ until: inicio + seg * 1000, fired: false, total: seg * 1000, ex: "Supino", serie: 0, ...extra });

test("tempo de treino = agora − início, de qualquer tela e depois de recarregar", () => {
  assert.equal(tempoDeTreino(T0, T0 + 12 * MIN + 30_000), 12 * MIN + 30_000);
  // recarregar não zera: a conta usa só os carimbos
  const depois = T0 + 40 * MIN;
  assert.equal(tempoDeTreino(T0, depois), tempoDeTreino(T0, depois));
});

test("troca de dia à meia-noite não zera o tempo", () => {
  const inicio = Date.parse("2026-12-17T23:50:00-03:00"), agora = Date.parse("2026-12-18T00:20:00-03:00");
  assert.equal(tempoDeTreino(inicio, agora), 30 * MIN);
  const r = rest(agora - 20_000, 90);
  assert.equal(restLeftMs(r, agora), 70_000);
});

test("relógio que volta: tempo nunca negativo; descanso nunca passa do total", () => {
  assert.equal(tempoDeTreino(T0, T0 - 5 * MIN), 0);
  const r = rest(T0, 90);
  // o relógio do aparelho voltou 1 h: até − agora daria 1 h 1 min 30 s
  assert.equal(restLeftMs(r, T0 - 60 * MIN), 90_000);
  assert.equal(restLeftMs(r, T0 + 30_000), 60_000);
  assert.equal(restLeftMs(r, T0 + 120_000), 0);
});

test("descanso: pausa congela, retomada continua de onde parou", () => {
  let r = rest(T0, 90);
  r = pauseRest(r, T0 + 30_000);
  assert.equal(restLeftMs(r, T0 + 30_000), 60_000);
  assert.equal(restLeftMs(r, T0 + 10 * MIN), 60_000, "pausado não corre, nem minimizado");
  r = resumeRest(r, T0 + 10 * MIN);
  assert.equal(restLeftMs(r, T0 + 10 * MIN + 15_000), 45_000);
  const mais = adjustRest(r, 15_000, T0 + 10 * MIN + 15_000)!;
  assert.equal(restLeftMs(mais, T0 + 10 * MIN + 15_000), 60_000);
});

test("mini-barra: exercício atual, série, tempo e descanso; descanso acabado avisa", () => {
  const s = {
    startedAt: T0, cur: 1, rest: rest(T0 + 9 * MIN, 60, { ex: "Remada" }),
    plan: { items: [{ exerciseId: "Supino", nm: "Supino reto", sets: 3 }, { exerciseId: "Remada", nm: "Remada curvada", sets: 3 }] },
    logs: { Supino: [{ done: true }, { done: true }, { done: true }], Remada: [{ done: true }, { done: false }, { done: false }] },
  };
  assert.deepEqual(resumoFundo(s, T0 + 9 * MIN + 20_000), { exercicio: "Remada curvada", serie: 2, series: 3, tempoMs: 9 * MIN + 20_000, descansoMs: 40_000, descansoAcabou: false, pausado: false });
  const fim = resumoFundo(s, T0 + 11 * MIN);
  assert.equal(fim.descansoMs, 0);
  assert.equal(fim.descansoAcabou, true);
  // sem descanso: só o tempo
  assert.equal(resumoFundo({ ...s, rest: null }, T0 + MIN).descansoMs, null);
  // todas as séries feitas: sem "série N"
  assert.equal(resumoFundo({ ...s, logs: { ...s.logs, Remada: [{ done: true }, { done: true }, { done: true }] } }, T0 + MIN).serie, null);
  // índice fora do plano não quebra
  assert.equal(resumoFundo({ ...s, cur: 9 }, T0 + MIN).exercicio, "Remada curvada");
  // pausado: congela e diz
  const p = resumoFundo({ ...s, rest: pauseRest(s.rest, T0 + 9 * MIN + 10_000) }, T0 + 30 * MIN);
  assert.deepEqual([p.descansoMs, p.pausado, p.descansoAcabou], [50_000, true, false]);
});

test("relógio que volta: pausar não ganha tempo (o congelado nunca passa do total)", () => {
  const r = rest(T0, 90);
  const p = pauseRest(r, T0 - 60 * MIN); // pausou com o relógio 1 h atrás: até − agora daria 1 h 1 min 30 s
  assert.equal(restLeftMs(p, T0 + 5 * MIN), 90_000);
  // e o +15 num descanso com o relógio voltado também parte do limite
  const mais = adjustRest(r, 15_000, T0 - 60 * MIN)!;
  assert.equal(restLeftMs(mais, T0 - 60 * MIN), 105_000);
});
