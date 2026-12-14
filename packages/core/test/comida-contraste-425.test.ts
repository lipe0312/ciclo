// #425 Contraste dos pares novos da Comida (anel da proporção, cartão da refeição) nos 5 temas × claro e escuro.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TEMAS, paresComida } from "../src/index.ts";

test("pares da Comida passam nos 5 temas, claro e escuro (texto ≥ 4,5:1, peça ≥ 3:1)", () => {
  let n = 0;
  for (const t of TEMAS) for (const modo of ["escuro", "claro"] as const) {
    for (const l of paresComida(t, modo)) { n++; assert.ok(l.ok, `${t.id} ${modo}: ${l.nome} = ${l.razao.toFixed(2)} (mín. ${l.minimo})`); }
  }
  assert.equal(n, 5 * 2 * 10);
});
