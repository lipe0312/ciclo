// #529 Chips "Não comi" do fim da conversa: não repetem a sugestão, e as escolhas somadas ficam em 3 (Hick). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chipsNaoComi } from "../src/screens/comida/dia-regras.ts";

const TODAS = ["cafe", "almoco", "lanche", "jantar", "ceia"] as const;

test("dia vazio: 2 sugestões (uma delas 'Não jantei') deixam 1 chip, sem repetir o jantar", () => {
  const r = chipsNaoComi({ opcoes: TODAS, marcado: new Set(), jaOferecidas: ["jantar"], escolhas: 2 });
  assert.equal(r.length, 1);
  assert.ok(!r.includes("jantar"));
});
test("3 sugestões: nenhum chip novo; o que já foi marcado fica sempre para desfazer", () => {
  assert.deepEqual(chipsNaoComi({ opcoes: TODAS, marcado: new Set(), jaOferecidas: ["lanche"], escolhas: 3 }), []);
  assert.deepEqual(chipsNaoComi({ opcoes: TODAS, marcado: new Set(["cafe"]), jaOferecidas: ["lanche"], escolhas: 3 }), ["cafe"]);
});
test("sem sugestão de refeição (dia passado): sobra ao menos 1 chip, o da refeição mais recente", () => {
  assert.deepEqual(chipsNaoComi({ opcoes: TODAS, marcado: new Set(), jaOferecidas: [], escolhas: 3 }), ["ceia"]);
});
