// #399 Pílula: 4 destinos + Mais, Chat dentro de Mais, item marcado por tela. Dados fictícios (só nomes de destinos).
import { test } from "node:test";
import assert from "node:assert/strict";
import { BARRA, ITEM_MAIS, MAIS, PILULA, PRINCIPAL, indicePilula } from "../src/nav.ts";

test("a pílula tem 4 destinos + Mais, sem o Chat", () => {
  assert.deepEqual(PILULA.map((d) => d.id), ["hoje", "treino", "diario", "comida", "mais"]);
  assert.equal(BARRA.length, 4);
  assert.ok(!PILULA.some((d) => d.id === "chat"));
});

test("nenhum destino some: os 4 da pílula + Mais cobrem a barra antiga (o Chat sai para Mais, testado em primeiros-passos.test.ts)", () => {
  const antes = PRINCIPAL.map((d) => d.id).sort();
  assert.deepEqual([...BARRA.map((d) => d.id), "chat"].sort(), antes);
});

test("indicePilula marca o item certo, com Semana no Treino e o Chat em Mais", () => {
  assert.equal(indicePilula("hoje"), 0);
  assert.equal(indicePilula("treino"), 1);
  assert.equal(indicePilula("semana"), 1);
  assert.equal(indicePilula("evolucao"), 1, "#424 a Evolução é do Treino: a pílula não marca Mais");
  assert.equal(indicePilula("diario"), 2);
  assert.equal(indicePilula("comida"), 3);
  const mais = PILULA.findIndex((d) => d.id === ITEM_MAIS.id);
  for (const s of ["mais", "chat", "claude", ...MAIS.map((d) => d.id).filter((id) => id !== "evolucao")]) assert.equal(indicePilula(s), mais, s);
  assert.equal(indicePilula("primeiros-passos"), -1);
});
