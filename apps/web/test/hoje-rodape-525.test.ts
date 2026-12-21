// #525 O rodapé do box da Hoje é curto e em minúscula (preview d01: "faltam 44 g", "acima da média"); o texto completo segue no aria-label.
import { test } from "node:test";
import assert from "node:assert/strict";
import { rodapeCaixa } from "../src/screens/hoje/met-texto.ts";

test("rodapé do box: minúscula, sem a unidade que já está no valor, sem 'da semana' no fim", () => {
  assert.equal(rodapeCaixa("Faltam 65 g"), "faltam 65 g");
  assert.equal(rodapeCaixa("Faltam 1.847 kcal"), "faltam 1.847");
  assert.equal(rodapeCaixa("Acima da média da semana"), "acima da média");
  assert.equal(rodapeCaixa("Na média da semana"), "na média");
  assert.equal(rodapeCaixa("Média da semana: 6,8 h"), "abaixo da média");
  assert.equal(rodapeCaixa("120 kcal acima da meta"), "120 kcal acima da meta");
  assert.equal(rodapeCaixa("Sem registro hoje"), "sem registro hoje");
  assert.equal(rodapeCaixa(""), "");
});
