// #702 Evolução de carga na revisão: o corte (no máximo 6 linhas) garante um exercício por músculo treinado antes de repetir músculo
// e diz quantos ficaram de fora. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PROFILE, EXERCISES, MUSCLE_IDS, TETO_TOKENS, contexto, estimarTokens } from "../src/index.ts";
import type { EstadoContexto, MuscleId } from "../src/index.ts";

const D = "2026-11-12";
const perfil = { ...DEFAULT_PROFILE, priorities: ["ombro", "biceps"] as MuscleId[], goal: { ...DEFAULT_PROFILE.goal, statement: "objetivo fictício" } };
const de = (m: MuscleId, k: number) => EXERCISES.filter((e) => e.m === m).slice(0, k).map((e) => e.id);
/** Melhor série de cada exercício nesta semana e na anterior (carga subiu 2 kg). */
function estado(ids: string[]): EstadoContexto {
  const series = ids.flatMap((id) => {
    const m = EXERCISES.find((e) => e.id === id)!.m;
    return [{ date: "2026-11-10", exerciseId: id, muscle: m, kg: 22, reps: 10 }, { date: "2026-11-03", exerciseId: id, muscle: m, kg: 20, reps: 10 }];
  });
  return {
    data: D, perfil, dia: null, aparelhos: [], academiaCheia: false, dores: [],
    semana: { inicio: "2026-11-09", diasRestantes: 3, minutos: 45, alvo: Object.fromEntries(MUSCLE_IDS.map((m) => [m, 12])), feito: {}, freq: {}, presenca: { fui: 2, meta: 4 }, checkins: 5 },
    series,
  } as EstadoContexto;
}
const musculoDe = (linha: string) => EXERCISES.find((e) => linha.startsWith(`${e.id}:`))?.m;

test("seis exercícios da 1ª prioridade não tiram a 2ª nem o músculo sem prioridade", () => {
  const ids = [...de("ombro", 7), ...de("biceps", 1), ...de("quad", 1), ...de("peito", 1)];
  assert.equal(ids.length, 10);
  const cargas = (contexto("revisao", estado(ids)) as unknown as { cargas: string[] }).cargas;
  assert.ok(cargas.length <= 6, `${cargas.length} linhas`);
  const vistos = new Set(cargas.map(musculoDe));
  for (const m of ["ombro", "biceps", "quad", "peito"]) assert.ok(vistos.has(m as MuscleId), `${m} sumiu: ${cargas.join(" | ")}`);
  assert.equal(musculoDe(cargas[0]), "ombro", "a 1ª prioridade continua na frente");
  assert.match(cargas.at(-1)!, /^\+5 exercícios fora do corte$/);
});

test("mais músculos do que linhas: diz quantos exercícios e músculos ficaram de fora, no mesmo tamanho", () => {
  const ms: MuscleId[] = ["ombro", "biceps", "peito", "costas", "post", "triceps", "quad", "gluteo"]; // prioridades, depois a ordem do catálogo
  const ids = ms.flatMap((m) => de(m, 2));
  const cargas = (contexto("revisao", estado(ids)) as unknown as { cargas: string[] }).cargas;
  assert.equal(cargas.length, 6);
  assert.deepEqual(cargas.slice(0, 5).map(musculoDe), ms.slice(0, 5), "um por músculo, prioridades primeiro");
  assert.match(cargas[5], /^\+11 exercícios fora do corte \(3 músculos sem linha\)$/);
  assert.ok(estimarTokens(JSON.stringify(contexto("revisao", estado(ids)))) <= TETO_TOKENS.revisao);
});

test("tudo cabe: sem linha de corte", () => {
  const cargas = (contexto("revisao", estado([...de("ombro", 2), ...de("quad", 1)])) as unknown as { cargas: string[] }).cargas;
  assert.equal(cargas.length, 3);
  assert.ok(cargas.every((l) => !/fora do corte/.test(l)));
});
