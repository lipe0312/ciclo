// #198 digitar água: parse estrito (só dígitos, vírgula ou ponto) e visor com até 2 casas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLitros, fmtLitros } from "../src/lib/ui/litros.ts";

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
