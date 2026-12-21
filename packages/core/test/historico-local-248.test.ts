// #248 Histórico de carga por academia: máquina e polia têm o peso de cada aparelho; halter, barra, peso do corpo e
// elástico valem em qualquer lugar. Sem histórico na academia → estimativa da outra, com aviso. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AVISO_OUTRA_ACADEMIA, escolherHistorico, historicoPorLocal, sugerirDeOutraAcademia } from "../src/index.ts";
import type { SessaoLugar } from "../src/index.ts";

const EXTENSORA = "Leg_Extensions", POLIA = "Cable_Crossover", HALTER = "Dumbbell_Bicep_Curl", BARRA = "Barbell_Curl", FIXA = "Pullups";
const s = (gymId: string | null, startedAt: number, kg: number): SessaoLugar<{ kg: number; reps: number }[]> => ({ gymId, startedAt, sets: [{ kg, reps: 12 }] });
// duas academias e uma sessão sem academia, da mais recente para trás
const SESSOES = [s("centro", 400, 50), s("bairro", 300, 35), s("centro", 200, 45), s(null, 100, 30)];

test("1) máquina e polia são por academia; halter, barra, peso do corpo e desconhecido não", () => {
  assert.equal(historicoPorLocal(EXTENSORA), true);
  assert.equal(historicoPorLocal(POLIA), true);
  for (const id of [HALTER, BARRA, FIXA, "Id_Que_Nao_Existe"]) assert.equal(historicoPorLocal(id), false, id);
});

test("2) exercício personalizado segue o aparelho que a pessoa escolheu", () => {
  const meus = { cus_maq00000001: { aparelho: "extensora" }, cus_hal00000001: { aparelho: "halteres" }, cus_cor00000001: { aparelho: null } };
  assert.equal(historicoPorLocal("cus_maq00000001", meus), true);
  assert.equal(historicoPorLocal("cus_hal00000001", meus), false);
  assert.equal(historicoPorLocal("cus_cor00000001", meus), false);
  assert.equal(historicoPorLocal("cus_outra0000001", meus), false, "de outra conta: nunca é da lista");
});

test("3) máquina em duas academias: só as sessões da academia atual", () => {
  const r = escolherHistorico(EXTENSORA, SESSOES, "centro");
  assert.equal(r.origem, "aqui");
  assert.deepEqual(r.sessoes.map((x) => x.sets[0].kg), [50, 45]);
  assert.equal(r.ultima?.sets[0].kg, 50);
  const b = escolherHistorico(EXTENSORA, SESSOES, "bairro");
  assert.deepEqual(b.sessoes.map((x) => x.sets[0].kg), [35]);
});

test("4) sem academia (gym_id nulo) é um lugar próprio", () => {
  const r = escolherHistorico(POLIA, SESSOES, null);
  assert.equal(r.origem, "aqui");
  assert.deepEqual(r.sessoes.map((x) => x.sets[0].kg), [30]);
  assert.equal(escolherHistorico(POLIA, SESSOES, undefined).origem, "aqui", "undefined = sem academia");
});

test("5) halter: todas as sessões, em qualquer academia, da mais recente para trás", () => {
  for (const g of ["centro", "bairro", "nova", null]) {
    const r = escolherHistorico(HALTER, SESSOES, g);
    assert.equal(r.origem, "aqui");
    assert.deepEqual(r.sessoes.map((x) => x.sets[0].kg), [50, 35, 45, 30], `halter em ${g}`);
  }
});

test("6) primeira vez na academia: a última de outra academia vira estimativa", () => {
  const r = escolherHistorico(EXTENSORA, SESSOES, "nova");
  assert.equal(r.origem, "outra");
  assert.deepEqual(r.sessoes, [], "o histórico da academia nova continua vazio");
  assert.equal(r.ultima, null);
  assert.equal(r.outra?.gymId, "centro", "a mais recente das outras");
  assert.equal(r.outra?.sets[0].kg, 50);
});

test("7) sem nenhuma sessão: nada", () => {
  assert.deepEqual(escolherHistorico(EXTENSORA, [], "centro"), { origem: "nenhuma", sessoes: [], ultima: null, outra: null });
});

test("8) estimativa de outra academia: carga conservadora, source familia e o aviso", () => {
  const sl = sugerirDeOutraAcademia(EXTENSORA, [{ kg: 50, reps: 12 }, { kg: 50, reps: 10 }], 15);
  assert.ok(sl);
  assert.equal(sl.source, "familia");
  assert.equal(sl.note, AVISO_OUTRA_ACADEMIA);
  assert.equal(AVISO_OUTRA_ACADEMIA, "Carga de outra academia: confira na 1ª série");
  assert.ok(sl.kg! > 0 && sl.kg! <= 50, `estimativa ${sl.kg} não passa da carga de lá`);
  assert.equal(sl.kg! % 5, 0, "arredonda no passo da extensora (5 kg)");
  assert.equal(sugerirDeOutraAcademia(EXTENSORA, [], 15), null);
  assert.equal(sugerirDeOutraAcademia(EXTENSORA, [{ kg: 0, reps: 0, segundos: 45 }], 15), null, "série por tempo não estima carga");
});
