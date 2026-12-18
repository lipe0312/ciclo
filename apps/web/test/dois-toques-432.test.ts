// #432 Perigo em 2 toques: arma no 1º, confirma no 2º (entre 400 ms e 3 s), desarma depois de 3 s e ignora o duplo toque acidental.
import { test } from "node:test";
import assert from "node:assert/strict";
import { GUARDA_MS, JANELA_MS, consequencia, tocar } from "../src/screens/conta/dois-toques.ts";

test("1º toque arma e não confirma", () => {
  const r = tocar(null, 1000);
  assert.equal(r.confirmou, false); assert.deepEqual(r.pedido, { desde: 1000 });
});
test("2º toque dentro da janela confirma e desarma", () => {
  const r = tocar({ desde: 1000 }, 1000 + GUARDA_MS);
  assert.equal(r.confirmou, true); assert.equal(r.pedido, null);
  assert.equal(tocar({ desde: 1000 }, 1000 + JANELA_MS).confirmou, true, "no limite de 3 s ainda vale");
});
test("duplo toque colado (< 400 ms) não confirma e mantém armado", () => {
  const p = { desde: 1000 }, r = tocar(p, 1100);
  assert.equal(r.confirmou, false); assert.equal(r.pedido, p);
});
test("passou de 3 s: o toque arma de novo, não apaga", () => {
  const r = tocar({ desde: 1000 }, 1000 + JANELA_MS + 1);
  assert.equal(r.confirmou, false); assert.deepEqual(r.pedido, { desde: 1000 + JANELA_MS + 1 });
});
test("#517 a consequência enquanto segura tira só a instrução dos 2 toques", () => {
  assert.equal(consequencia("O aparelho desta passkey não entra mais. Toque de novo em 3 s."), "O aparelho desta passkey não entra mais.");
  assert.equal(consequencia("Sem volta: apaga tudo agora. Ainda pede o Face ID. Toque de novo em 3 s para seguir."), "Sem volta: apaga tudo agora. Ainda pede o Face ID.");
  assert.equal(consequencia("Os exercícios deste treino saem junto."), "Os exercícios deste treino saem junto.");
});
