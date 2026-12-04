// #198 digitar água: parse estrito (só dígitos, vírgula ou ponto) e visor com até 2 casas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLitros, fmtLitros, decidirLitros } from "../src/lib/ui/litros.ts";

test("parseLitros aceita só número simples dentro dos limites", () => {
  assert.equal(parseLitros("2,5", 0, 10), 2.5);
  assert.equal(parseLitros(" 2.25 ", 0, 10), 2.25);
  assert.equal(parseLitros("0", 0, 10), 0);
  assert.equal(parseLitros("10", 0, 10), 10);
  for (const x of ["", "0xA", "1e1", "11", "-1", "2,", ",5", "2,5,1", "abc", "1 0"]) assert.equal(parseLitros(x, 0, 10), null, x);
});
test("fmtLitros mostra até 2 casas com vírgula", () => {
  assert.equal(fmtLitros(0.25), "0,25");
  assert.equal(fmtLitros(2.5), "2,5");
  assert.equal(fmtLitros(2), "2");
  assert.equal(fmtLitros(0.75), "0,75");
});

// #254 bordas: limite depois do arredondamento; 3 casas viram 2 (como o visor); confirmar sem mudar grava quando não há valor salvo.
test("parseLitros confere o limite depois de arredondar a 2 casas", () => {
  assert.equal(parseLitros("10,0004", 0, 10), 10);
  assert.equal(parseLitros("10,004", 0, 10), 10);
  assert.equal(parseLitros("10,006", 0, 10), null);
  assert.equal(parseLitros("2,333", 0, 10), 2.33);
  assert.equal(Math.round(parseLitros("2,333", 0, 10)! * 1000), 2330);
});
test("decidirLitros: texto igual ao inicial só grava no Enter quando confirma (sem valor salvo)", () => {
  const o = { min: 0, max: 10 };
  assert.deepEqual(decidirLitros("2,5", "2,5", { ...o, confirma: false, enter: true }), { acao: "nada" });
  assert.deepEqual(decidirLitros("0", "0", { ...o, confirma: true, enter: true }), { acao: "grava", n: 0 });
  assert.deepEqual(decidirLitros("2", "2", { ...o, confirma: true, enter: true }), { acao: "grava", n: 2 });
  assert.deepEqual(decidirLitros("2", "2", { ...o, confirma: true, enter: false }), { acao: "nada" }); // blur sem digitar não vira registro
  assert.deepEqual(decidirLitros("3", "2", { ...o, confirma: false, enter: false }), { acao: "grava", n: 3 });
  assert.deepEqual(decidirLitros("11", "2", { ...o, confirma: false, enter: true }), { acao: "invalido" });
});
