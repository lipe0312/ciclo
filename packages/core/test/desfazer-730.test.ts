// #730 Desfazer do último envio: linha mexida no app antes da #367 (ainda com `lote`) fica de fora, e a linha que saiu do
// lote continua marcando qual foi o último envio. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LOTE_FORA, loteDoRegistro, mexidaForaDoChat } from "../src/index.ts";

const items = JSON.stringify([{ nome: "Arroz", kcal: 300, prot: 10, g: 150 }, { nome: "Feijão", kcal: 200, prot: 20, g: 100 }]);
const chat = { via: "mcp", source: "claude", kcal: 500, protein: 30, items };
test("linha como o Chat gravou entra no desfazer", () => {
  assert.equal(mexidaForaDoChat(chat), false);
  assert.equal(mexidaForaDoChat({ ...chat, items: null }), false, "sem itens não há com o que comparar");
  const cheia = JSON.stringify(Array.from({ length: 30 }, () => ({ nome: "Uva", kcal: 1, prot: 0, g: 5 })));
  assert.equal(mexidaForaDoChat({ ...chat, items: cheia }), false, "lista no teto de itens pode estar cortada: não acusa mexida");
  assert.equal(mexidaForaDoChat({ ...chat, via: null, source: "local" }), false, "linha que não veio do Chat não se julga pela origem");
});
test("texto ou valores mudados no app (antes da #367) ficam de fora", () => {
  assert.equal(mexidaForaDoChat({ ...chat, source: "local" }), true, "texto reestimado ou número à mão");
  assert.equal(mexidaForaDoChat({ ...chat, kcal: 300 }), true, "valor diferente do que o envio gravou");
  assert.equal(mexidaForaDoChat({ ...chat, protein: 1 }), true);
});
test("o lote da linha que saiu continua identificável", () => {
  assert.equal(loteDoRegistro(LOTE_FORA + "lt_abc"), "lt_abc");
  assert.equal(loteDoRegistro("lt_abc"), "lt_abc");
});
