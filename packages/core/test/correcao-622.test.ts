// #622 "Era um erro": o que trocar nas cópias (perfil de treino e histórico) ao corrigir peso, altura ou nascimento. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { camposComValorAntigo, trocasDaConta, trocasDoPerfil } from "../src/index.ts";

const DIAS = ["2026-03-10", "2026-12-22"];

test("peso e altura: troca o valor antigo pelo novo, só o que mudou", () => {
  const antes = { pesoKg: 720.5, alturaCm: 170, nascimento: null };
  assert.deepEqual(trocasDaConta(antes, { pesoKg: 72.5, alturaCm: 170 }, DIAS), [{ campo: "weightKg", de: 720.5, para: 72.5 }]);
  assert.deepEqual(trocasDaConta(antes, { alturaCm: 180 }, DIAS), [{ campo: "heightCm", de: 170, para: 180 }]);
});

test("sem valor antigo ou campo fora do pedido: nada a trocar", () => {
  assert.deepEqual(trocasDaConta({ pesoKg: null, alturaCm: null, nascimento: null }, { pesoKg: 70, alturaCm: 170, nascimento: "1990-05-05" }, DIAS), []);
  assert.deepEqual(trocasDaConta({ pesoKg: 70, alturaCm: 170, nascimento: "1990-05-05" }, { nome: "Ana" }, DIAS), []);
});

test("apagar o valor, ou valor fora da faixa do perfil de treino, tira da cópia (para: null)", () => {
  const antes = { pesoKg: 70, alturaCm: 170, nascimento: null };
  assert.deepEqual(trocasDaConta(antes, { pesoKg: null }, DIAS), [{ campo: "weightKg", de: 70, para: null }]);
  assert.deepEqual(trocasDaConta(antes, { pesoKg: 27, alturaCm: 110 }, DIAS), [{ campo: "weightKg", de: 70, para: null }, { campo: "heightCm", de: 170, para: null }]);
});

test("nascimento vira idade: a idade calculada do nascimento errado em cada dia do histórico", () => {
  const t = trocasDaConta({ nascimento: "1980-06-15" }, { nascimento: "1990-06-15" }, DIAS);
  assert.deepEqual(t, [{ campo: "age", de: 45, para: 35 }, { campo: "age", de: 46, para: 36 }]);
  assert.deepEqual(trocasDaConta({ nascimento: "1980-06-15" }, { nascimento: null }, ["2026-12-22"]), [{ campo: "age", de: 46, para: null }]);
  // mesma idade (só o dia mudou): nada a trocar
  assert.deepEqual(trocasDaConta({ nascimento: "1990-06-15" }, { nascimento: "1990-06-14" }, ["2026-12-22"]), []);
});

test("MCP: só peso, altura e idade que o patch de fato muda", () => {
  const atual = { weightKg: 720, heightCm: 170, age: 30, minutes: 60 };
  assert.deepEqual(trocasDoPerfil(atual, { weightKg: 72, heightCm: 170, minutes: 45, age: null }), [{ campo: "weightKg", de: 720, para: 72 }]);
  assert.deepEqual(trocasDoPerfil(null, { weightKg: 72 }), []);
});

test("a tela pergunta só quando um valor que já existia ganha outro (apagar não é correção)", () => {
  const salvo = { nome: "Ana", pesoKg: 70, alturaCm: null, nascimento: "1990-06-15" };
  assert.deepEqual(camposComValorAntigo(salvo, { nome: "Bia", pesoKg: 71, alturaCm: 170, nascimento: null }), ["o peso"]);
  assert.deepEqual(camposComValorAntigo(salvo, { pesoKg: 71, nascimento: "1991-06-15" }), ["o peso", "o nascimento"]);
  assert.deepEqual(camposComValorAntigo(salvo, { nome: "Bia" }), []);
});
