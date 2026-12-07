import test from "node:test";
import assert from "node:assert/strict";
import { mesclarMedida } from "../src/alcool.ts";

const cur = { ml: 500, teor: 5 };

test("campo ausente preserva a medida salva; valor e null explícito substituem", () => {
  assert.deepEqual(mesclarMedida(cur, { ml: 300 }), { ml: 300, teor: 5 });
  assert.deepEqual(mesclarMedida(cur, { teor: 12 }), { ml: 500, teor: 12 });
  assert.deepEqual(mesclarMedida(cur, { teor: null }), { ml: 500, teor: null });
  assert.deepEqual(mesclarMedida(cur, { ml: null }), { ml: null, teor: null });
  assert.deepEqual(mesclarMedida(cur, {}), cur);
  assert.deepEqual(mesclarMedida({ ml: null, teor: null }, { teor: 4 }), { ml: null, teor: 4 });
});
