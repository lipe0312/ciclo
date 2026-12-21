// #432 Apagar a conta em 2 toques continua com Face ID e com a confirmação que o servidor exige (teste de fonte).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/screens/conta/dados.tsx", import.meta.url), "utf8");
test("apagar a conta: Face ID + confirm APAGAR + BotaoPerigo, sem confirm() do navegador", () => {
  // #376 o re-aceite passa a conta da tela (X-Ciclo-Conta): o apagar continua com Face ID e a confirmação
  assert.match(src, /comFaceId\(\(\) => api\("DELETE", "\/api\/account", \{ confirm: "APAGAR" \}(, undefined, daTela)?\)\)/);
  assert.match(src, /<BotaoPerigo/);
  assert.doesNotMatch(src, /[^.\w]confirm\(/);
});
