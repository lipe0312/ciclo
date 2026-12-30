// #654 A conta de séries que cabem no tempo saiu de dentro do planDay para a cena da semana usar a mesma.
import { test } from "node:test";
import assert from "node:assert/strict";
import { capDeSeries } from "../src/index.ts";

test("capDeSeries: 3 min por série, desconta o fortalecimento, nunca menos de 4 e sem teto", () => {
  assert.equal(capDeSeries(45), 15);
  assert.equal(capDeSeries(45, 8), 12);
  assert.equal(capDeSeries(20), 6);
  assert.equal(capDeSeries(10), 4);
  assert.equal(capDeSeries(180), 60);
});
