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

// #254 bordas: limite sobre o digitado; arredondamento em inteiros; 3 casas viram 2 (como o visor); confirmar sem valor salvo grava.
test("parseLitros: limite vale sobre o digitado (10,0004 é inválido), 10 e 10,00 passam", () => {
  assert.equal(parseLitros("10,0004", 0, 10), null);
  assert.equal(parseLitros("10,004", 0, 10), null);
  assert.equal(parseLitros("10,000", 0, 10), 10);
  assert.equal(parseLitros("10,00", 0, 10), 10);
  assert.equal(parseLitros("9,999", 0, 10), 10); // 9,999 está dentro; arredonda a 2 casas
});
test("parseLitros: o mínimo também vale sobre o digitado (0,499 com mín. 0,5 é inválido)", () => {
  assert.equal(parseLitros("0,499", 0.5, 10), null);
  assert.equal(parseLitros("0,5", 0.5, 10), 0.5);
});
test("loadDiario busca desde C.diarioDesde (não uma janela fixa)", async () => {
  const { readFileSync } = await import("node:fs");
  assert.match(readFileSync(new URL("../src/lib/diario/estado.ts", import.meta.url), "utf8"), /const from = C\.diarioDesde\(today\)/);
});
test("parseLitros: 3ª casa arredonda sem erro de float (1,005 → 1,01) e 2,333 → 2,33", () => {
  assert.equal(parseLitros("1,005", 0, 10), 1.01);
  assert.equal(parseLitros("1.004", 0, 10), 1);
  assert.equal(parseLitros("2,333", 0, 10), 2.33);
  assert.equal(parseLitros("0,005", 0, 10), 0.01);
  assert.equal(Math.round(parseLitros("2,333", 0, 10)! * 1000), 2330);
});
test("decidirLitros: Enter confirma sem valor salvo; blur só depois de digitar; blur sem digitar não grava", () => {
  const o = { min: 0, max: 10 };
  assert.deepEqual(decidirLitros("2,5", "2,5", { ...o, confirma: false, enter: true }), { acao: "nada" });
  assert.deepEqual(decidirLitros("0", "0", { ...o, confirma: true, enter: true }), { acao: "grava", n: 0 });
  assert.deepEqual(decidirLitros("2", "2", { ...o, confirma: true, enter: true }), { acao: "grava", n: 2 });
  assert.deepEqual(decidirLitros("2", "2", { ...o, confirma: true, enter: false }), { acao: "nada" });
  // blur→Salvar: redigitou "0" sem valor salvo e tocou em Salvar (o blur vem antes do clique)
  assert.deepEqual(decidirLitros("0", "0", { ...o, confirma: true, enter: false, tocou: true }), { acao: "grava", n: 0 });
  assert.deepEqual(decidirLitros("0", "0", { ...o, confirma: false, enter: false, tocou: true }), { acao: "nada" }); // com valor salvo igual: nada
  assert.deepEqual(decidirLitros("3", "2", { ...o, confirma: false, enter: false }), { acao: "grava", n: 3 });
  assert.deepEqual(decidirLitros("11", "2", { ...o, confirma: false, enter: true }), { acao: "invalido" });
});
