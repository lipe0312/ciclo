// #626 Saída que ficou por terminar: o que conta como "já saiu".
import { test } from "node:test";
import assert from "node:assert/strict";
import { saidaConcluida } from "../src/saida.ts";

test("só 2xx com ok:true do servidor termina a saída; 401 (nunca respondido nessa rota), rede, 5xx, 429 e portal cativo seguem pendentes", () => {
  assert.equal(saidaConcluida(200, true), true);
  for (const [status, ok] of [[200, undefined], [200, false], [401, undefined], [401, true], [500, true], [502, undefined], [503, undefined], [429, undefined], [403, undefined], [415, undefined]] as const)
    assert.equal(saidaConcluida(status, ok), false, `${status} ${ok}`);
});
