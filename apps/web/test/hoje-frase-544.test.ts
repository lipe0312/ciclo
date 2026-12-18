// #544 A frase-resumo do cartão que cresce do box da Hoje (preview d01: "Café 28 g · almoço 42 g · lanche 26 g."). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fraseDoBox, refeicoesDoDia } from "../src/screens/hoje/met-frase.ts";

const rows = [
  { meal: "almoco", kcal: 680, prot: 42 }, { meal: "cafe", kcal: 420, prot: 28 }, { meal: "cafe", kcal: 100, prot: 0 },
  { meal: "lanche", kcal: 1210, prot: 26 }, { meal: null, kcal: 50, prot: 1 }, { meal: "jantar", kcal: null, prot: null },
] as const;

test("refeições do dia: soma por refeição, na ordem do dia, sem refeição vazia nem sem refeição", () => {
  assert.deepEqual(refeicoesDoDia(rows), [
    { nome: "Café", kcal: 520, prot: 28 }, { nome: "Almoço", kcal: 680, prot: 42 }, { nome: "Lanche", kcal: 1210, prot: 26 }]);
  assert.deepEqual(refeicoesDoDia([]), []);
});

test("dado ausente (null) não vira 0: a refeição sem proteína sai da frase de proteína, mas fica na de kcal", () => {
  const r = refeicoesDoDia([{ meal: "cafe", kcal: 300, prot: null }, { meal: "almoco", kcal: 700, prot: 40 }]);
  assert.deepEqual(r, [{ nome: "Café", kcal: 300, prot: null }, { nome: "Almoço", kcal: 700, prot: 40 }]);
  assert.equal(fraseDoBox({ id: "prot", valor: "40 g", dica: "Faltam 100 g", media: null, refeicoes: r }), "Almoço 40 g. Faltam 100 g.");
  assert.equal(fraseDoBox({ id: "kcal", valor: "1.000", dica: "Faltam 1.200 kcal", media: null, refeicoes: r }), "Café 300 · almoço 700 kcal. Faltam 1.200 kcal.");
  assert.equal(fraseDoBox({ id: "prot", valor: "0 g", dica: "Faltam 140 g", media: null, refeicoes: refeicoesDoDia([{ meal: "cafe", kcal: 300, prot: null }]) }), "Faltam 140 g.");
});

test("frase de proteína: as refeições com gramas e o que falta", () => {
  const r = refeicoesDoDia(rows);
  assert.equal(fraseDoBox({ id: "prot", valor: "96 g", dica: "Faltam 44 g", media: null, refeicoes: r }), "Café 28 g · almoço 42 g · lanche 26 g. Faltam 44 g.");
  assert.equal(fraseDoBox({ id: "prot", valor: null, dica: "Sem registro hoje", media: null, refeicoes: [] }), "Nada registrado hoje.");
  assert.equal(fraseDoBox({ id: "prot", valor: "96 g", dica: "Faltam 44 g", media: null, refeicoes: [] }), "Faltam 44 g.", "sem as refeições à mão, fica a dica");
});

test("frase de kcal: as refeições com kcal (milhar com ponto) e a dica", () => {
  assert.equal(fraseDoBox({ id: "kcal", valor: "1.310", dica: "Faltam 890 kcal", media: null, refeicoes: refeicoesDoDia(rows) }),
    "Café 520 · almoço 680 · lanche 1.210 kcal. Faltam 890 kcal.");
});

test("frase de água: o volume registrado em L (nunca copos arredondados) e a média; sem registro, só a média", () => {
  assert.equal(fraseDoBox({ id: "agua", valor: "1,5 L", litros: 1.5, dica: "Média da semana: 2 L", media: "2 L", refeicoes: [] }), "1,5 L registrados hoje. Média da semana: 2 L.");
  assert.equal(fraseDoBox({ id: "agua", valor: "0,4 L", litros: 0.4, dica: "", media: null, refeicoes: [] }), "0,4 L registrados hoje.");
  assert.equal(fraseDoBox({ id: "agua", valor: "0,3 L", litros: 0.25, dica: "", media: null, refeicoes: [] }), "0,25 L registrados hoje.");
  assert.equal(fraseDoBox({ id: "agua", valor: null, dica: "Sem registro hoje", media: "2 L", refeicoes: [] }), "Nada registrado hoje. Média da semana: 2 L.");
});

test("frase de sono: o que dormiu, a meta e a média; sem check-in, diz isso", () => {
  assert.equal(fraseDoBox({ id: "sono", valor: "7h12", dica: "Ok", media: "7h05", refeicoes: [] }), "Dormiu 7h12, meta 8h. Ok. Média da semana: 7h05.");
  assert.equal(fraseDoBox({ id: "sono", valor: "6h00", dica: "Faltam 2 h", media: "7h05", refeicoes: [] }), "Dormiu 6h00, meta 8h. Faltam 2 h. Média da semana: 7h05.");
  assert.equal(fraseDoBox({ id: "sono", valor: null, dica: "Sem registro hoje", media: "6h48", refeicoes: [] }), "Sem check-in hoje. Média da semana: 6h48.");
  assert.equal(fraseDoBox({ id: "sono", valor: null, dica: "Sem registro hoje", media: null, refeicoes: [] }), "Sem check-in hoje.");
});
