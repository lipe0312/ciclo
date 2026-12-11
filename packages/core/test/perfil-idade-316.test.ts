// #316 Idade do perfil de treino: o mínimo é o mesmo do cadastro (IDADE_MINIMA), com ou sem nascimento.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IDADE_MINIMA, nascimentoMaximo, nascimentoValido, validateProfilePatch } from "../src/index.ts";

test("perfil de treino: age abaixo de IDADE_MINIMA é recusada", () => {
  assert.equal(IDADE_MINIMA, 18);
  for (const age of [12, 15, IDADE_MINIMA - 1]) {
    const r = validateProfilePatch({ age });
    assert.equal(r.ok, false, `age ${age} deveria ser recusada`);
    if (!r.ok) assert.match(r.errors.join(), /age/);
  }
});

test("perfil de treino: age de IDADE_MINIMA a 90 continua valendo", () => {
  for (const age of [IDADE_MINIMA, 31, 90]) assert.equal(validateProfilePatch({ age }).ok, true, `age ${age}`);
  assert.equal(validateProfilePatch({ age: 91 }).ok, false);
});

test("nascimentoMaximo: hoje menos IDADE_MINIMA anos, o último dia que ainda passa", () => {
  assert.equal(nascimentoMaximo("2026-12-11"), "2008-12-11");
  assert.equal(nascimentoMaximo("2028-02-29"), "2010-02-28", "29/02 sem ano bissexto vira 28/02");
  for (const hoje of ["2026-12-11", "2028-02-29", "2026-01-01"]) {
    const max = nascimentoMaximo(hoje);
    assert.equal(nascimentoValido(max, hoje).ok, true, `${max} em ${hoje}`);
    const depois = new Date(`${max}T12:00:00Z`); depois.setUTCDate(depois.getUTCDate() + 1);
    assert.equal(nascimentoValido(depois.toISOString().slice(0, 10), hoje).ok, false, `dia seguinte a ${max} em ${hoje}`);
  }
});
