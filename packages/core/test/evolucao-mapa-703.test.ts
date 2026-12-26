// #703 Mapa de músculos: série no período pinta, mesmo quando a média semanal arredonda para 0. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { degrauNoPeriodo } from "../src/evolucao-musculo.ts";

test("#703 uma série em 26 semanas (média 0,0) pinta no tom mais fraco", () => {
  assert.equal(degrauNoPeriodo("biceps", 1, 0, 10), 1);
  assert.equal(degrauNoPeriodo("antebraco", 1, 0, 0), 1);
});

test("#703 músculo sem série no período continua apagado", () => {
  assert.equal(degrauNoPeriodo("biceps", 0, 0, 10), 0);
  assert.equal(degrauNoPeriodo("antebraco", 0, 0, 0), 0);
});

test("#703 acima do mínimo, o degrau segue a média contra a meta", () => {
  assert.equal(degrauNoPeriodo("biceps", 130, 5, 10), 2);
  assert.equal(degrauNoPeriodo("biceps", 260, 10, 10), 3);
});
