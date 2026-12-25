// #367 trava entre a prévia e o confirmar de corrigir/editar/desfazer comida pelo Chat: a prévia guarda, por id, o que
// leu da linha (as colunas da trava); o confirmar compara com o que lê agora. Linha que mudou = prévia nova. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chaveTrava, mudouDesdeAPrevia } from "../src/index.ts";

test("chaveTrava: mesmos valores = mesma chave; undefined e null contam igual; ordem importa", () => {
  assert.equal(chaveTrava(["arroz", 500, null, 0]), chaveTrava(["arroz", 500, undefined, 0]));
  assert.notEqual(chaveTrava(["arroz", 500]), chaveTrava([500, "arroz"]));
  assert.notEqual(chaveTrava(["arroz", 500]), chaveTrava(["arroz", 501]));
  assert.notEqual(chaveTrava(["arroz", 0]), chaveTrava(["arroz", null]), "0 e null são diferentes (manual = 0 × sem valor)");
  assert.notEqual(chaveTrava(["2"]), chaveTrava([2]), "texto e número são diferentes");
  assert.equal(chaveTrava([12.5, "[{\"nome\":\"x\"}]"]), chaveTrava([12.5, "[{\"nome\":\"x\"}]"]), "decimal e JSON de itens");
});

test("mudouDesdeAPrevia: linha igual à da prévia passa; linha que mudou (texto do app, manual) é apontada", () => {
  const previa = { a: chaveTrava(["arroz", 500, 0]), b: chaveTrava(["pão", 200, 0]) };
  assert.deepEqual(mudouDesdeAPrevia(previa, [{ id: "a", chave: chaveTrava(["arroz", 500, 0]) }, { id: "b", chave: chaveTrava(["pão", 200, 0]) }]), { mudou: [], sumiu: [] });
  const r = mudouDesdeAPrevia(previa, [{ id: "a", chave: chaveTrava(["2 maçãs", 500, 0]) }, { id: "b", chave: chaveTrava(["pão", 200, 1]) }]);
  assert.deepEqual(r, { mudou: ["a", "b"], sumiu: [] });
});

test("mudouDesdeAPrevia: linha da prévia que não está mais (apagada, trocada, saiu do lote) vai em sumiu, não em mudou", () => {
  const previa = { a: chaveTrava(["arroz"]), b: chaveTrava(["pão"]) };
  assert.deepEqual(mudouDesdeAPrevia(previa, [{ id: "a", chave: chaveTrava(["arroz"]) }]), { mudou: [], sumiu: ["b"] });
});

test("mudouDesdeAPrevia: linha que não estava na prévia conta como mudança (o envio ganhou uma linha)", () => {
  assert.deepEqual(mudouDesdeAPrevia({ a: chaveTrava(["arroz"]) }, [{ id: "a", chave: chaveTrava(["arroz"]) }, { id: "z", chave: chaveTrava(["x"]) }]), { mudou: ["z"], sumiu: [] });
});

test("mudouDesdeAPrevia: prévia sem trava (criada antes da #367) não trava nada", () => {
  assert.deepEqual(mudouDesdeAPrevia(undefined, [{ id: "a", chave: chaveTrava(["x"]) }]), { mudou: [], sumiu: [] });
  assert.deepEqual(mudouDesdeAPrevia(null, []), { mudou: [], sumiu: [] });
});

test("mudouDesdeAPrevia: payload adulterado (não objeto, chave não texto) não passa como igual", () => {
  assert.deepEqual(mudouDesdeAPrevia({ a: 1 as unknown as string }, [{ id: "a", chave: "1" }]), { mudou: ["a"], sumiu: [] });
  assert.deepEqual(mudouDesdeAPrevia([] as unknown as Record<string, string>, [{ id: "a", chave: "x" }]), { mudou: ["a"], sumiu: [] });
});
