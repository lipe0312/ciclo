// #443 (da #414) O recorde da Evolução segue o recorte do §2.6: máquina e polia só contra o "antes" da MESMA academia; barra, halter e
// peso do corpo contra o "antes" de qualquer uma. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { evolucao, janelaEvolucao } from "../src/evolucao.ts";
import type { EvolucaoOpts, EvolucaoRaw } from "../src/evolucao.ts";
import { REGRAS_MEDIAS_PADRAO } from "../src/comida-medias.ts";

const POLIA = "Cable_Seated_Lateral_Raise", BARRA = "Barbell_Curl";
const jr = janelaEvolucao("mes", "2026-11-20", { primeiro: "2026-01-05" });
assert.ok(jr.ok);
const MES = jr.ok ? jr.j : (undefined as never);
const OPTS: EvolucaoOpts = { hoje: "2026-11-20", prioridades: ["ombro", "biceps"], diasMeta: 3, objetivo: { bracoCm: 1.5, cinturaCm: 0, pesoKg: 1.5 }, metaProteina: 150, metaKcal: 2500 };
const raw = (x: Partial<EvolucaoRaw>): EvolucaoRaw => ({
  de: "2026-11", ate: "2026-11", sets: [], e1rm: [], sessoes: [], presenca: [], cardio: [], refeicoes: [], naoComi: [], bebida: [], agua: [], sono: [], alcool: [],
  peso: [], medidas: [], recordeAntes: [], primeiro: "2026-01-05", comecoCorpo: { peso: null, braco: null, cintura: null, ombro: null }, regrasMedias: REGRAS_MEDIAS_PADRAO, ...x,
});
/** Duas medições no mês (o exercício só vira "chave" com 2 dias), a 2ª na academia `g` com o e1RM `v`. */
const mes = (ex: string, g: string | null, v: number): EvolucaoRaw["e1rm"] => [
  { date: "2026-11-04", exerciseId: ex, muscle: "ombro", e1rm: 10, gymId: g }, { date: "2026-11-18", exerciseId: ex, muscle: "ombro", e1rm: v, gymId: g },
];
const recorde = (ex: string, e1rm: EvolucaoRaw["e1rm"], antes: EvolucaoRaw["recordeAntes"]) =>
  evolucao(MES, [raw({ e1rm, recordeAntes: antes })], OPTS).treino.e1rm.find((x) => x.exerciseId === ex)?.recorde;

test("polia: o recorde compara com o 'antes' da mesma academia, não com o de outra", () => {
  const antes = [{ exerciseId: POLIA, e1rm: 50, gymId: "gA" }, { exerciseId: POLIA, e1rm: 80, gymId: "gB" }];
  assert.equal(recorde(POLIA, mes(POLIA, "gA", 60), antes), true, "60 supera os 50 daqui, mesmo abaixo dos 80 de lá");
  assert.equal(recorde(POLIA, mes(POLIA, "gB", 60), antes), false, "na B, 60 não supera os 80 de lá");
});

test("polia sem nenhum 'antes' na academia: só cria a base, nunca bate", () => {
  assert.equal(recorde(POLIA, mes(POLIA, "gC", 60), [{ exerciseId: POLIA, e1rm: 20, gymId: "gA" }]), false);
});

test("polia: o 'antes' também vem das medições anteriores do período, por academia", () => {
  const e1rm = [{ date: "2026-10-30", exerciseId: POLIA, muscle: "ombro", e1rm: 70, gymId: "gB" }, ...mes(POLIA, "gA", 60)];
  assert.equal(recorde(POLIA, e1rm, [{ exerciseId: POLIA, e1rm: 50, gymId: "gA" }]), true);
});

test("barra: o recorde vale contra o 'antes' de qualquer academia", () => {
  const antes = [{ exerciseId: BARRA, e1rm: 80, gymId: "gB" }];
  assert.equal(recorde(BARRA, mes(BARRA, "gA", 60), antes), false, "80 na outra academia ainda é o recorde da barra");
  assert.equal(recorde(BARRA, mes(BARRA, "gA", 90), antes), true);
});

test("sem gymId (linhas antigas) segue o comportamento de antes: um recorte só", () => {
  assert.equal(recorde(POLIA, [{ date: "2026-11-04", exerciseId: POLIA, muscle: "ombro", e1rm: 10 }, { date: "2026-11-18", exerciseId: POLIA, muscle: "ombro", e1rm: 60 }], [{ exerciseId: POLIA, e1rm: 50 }]), true);
});
