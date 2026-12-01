import { validarSchema } from "../src/mcp.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { alcoolPorDia, kcalBebida, resumoAlcool } from "../src/alcool.ts";

test("álcool consolida checkout e Comida por data e respeita quantidades ausentes", () => {
  const dias = alcoolPorDia([
    { date: "2026-11-01", alcohol: true }, { date: "2026-11-02", alcohol: false },
    { date: "2026-11-03", alcohol: false }, { date: "2026-11-04", alcohol: null },
  ], [
    { date: "2026-11-02", ml: 150, kcal: kcalBebida(150, 14.5) },
    { date: "2026-11-02", ml: 150, kcal: kcalBebida(150, 45) },
    { date: "2026-11-05", ml: null, kcal: null },
  ]);
  assert.deepEqual(dias.map(d => [d.alcohol, d.ml, d.kcal]), [
    [true, null, null], [true, 300, 493], [false, null, null], [null, null, null], [true, null, null],
  ]);
  assert.equal(kcalBebida(150, 14.5), 120);
  assert.equal(kcalBebida(150, 45), 373);
  assert.equal(kcalBebida(150, null), null, "o volume sem teor não informa energia");
  assert.deepEqual(resumoAlcool(dias), { alcoolDias: 3, alcoolMl: 300, alcoolKcal: 493 });
});

test("schema do relato aceita booleano e inteiros legados na faixa", () => {
  const schema = { anyOf: [{ type: "boolean" as const }, { type: "integer" as const, minimum: 0, maximum: 30 }] };
  for (const valor of [true, false, 0, 30]) assert.deepEqual(validarSchema(schema, valor), []);
  for (const valor of [31, -1, "sim", 1.5]) assert.ok(validarSchema(schema, valor, "alcohol").length);
});
