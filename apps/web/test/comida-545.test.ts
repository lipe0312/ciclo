// #545 Comida, 2ª rodada: a rolagem ao fim sai de cena quando o app rola de propósito. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { aoPararRolagemAoFim, pararRolagemAoFim } from "../src/screens/comida/rolagem.ts";

test("pararRolagemAoFim avisa quem registrou, uma vez cada, e o cancelamento tira o aviso", () => {
  let a = 0, b = 0;
  const fora = aoPararRolagemAoFim(() => { a++; });
  const fora2 = aoPararRolagemAoFim(() => { b++; });
  pararRolagemAoFim();
  assert.deepEqual([a, b], [1, 1]);
  fora();
  pararRolagemAoFim();
  assert.deepEqual([a, b], [1, 2], "quem cancelou não é avisado");
  fora2();
  pararRolagemAoFim();
  assert.deepEqual([a, b], [1, 2]);
});

test("quem se cancela dentro do aviso não quebra a volta", () => {
  let n = 0;
  const fora = aoPararRolagemAoFim(() => { n++; fora(); });
  pararRolagemAoFim(); pararRolagemAoFim();
  assert.equal(n, 1);
});
