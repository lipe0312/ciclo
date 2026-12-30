// #198 água: o digitar e o visor viraram o campo único (#652, testes em packages/core/test/campo-numero-652.test.ts).
import { test } from "node:test";
import assert from "node:assert/strict";

test("loadDiario busca desde C.diarioDesde (não uma janela fixa)", async () => {
  const { readFileSync } = await import("node:fs");
  assert.match(readFileSync(new URL("../src/lib/diario/estado.ts", import.meta.url), "utf8"), /const from = C\.diarioDesde\(today\)/);
});
