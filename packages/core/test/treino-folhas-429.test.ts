import test from "node:test";
import assert from "node:assert/strict";
import { escopoDaTroca, selosDoItem, serieRemovivel } from "../src/treino-folhas.ts";

test("serieRemovivel: só a última série, só se pendente e se sobra outra", () => {
  assert.equal(serieRemovivel([true, true, false]), 2);
  assert.equal(serieRemovivel([false, false, false, false]), 3);
  assert.equal(serieRemovivel([true, false, false]), 2);
  assert.equal(serieRemovivel([true, true, true]), -1, "a última já foi feita");
  assert.equal(serieRemovivel([false]), -1, "sobraria zero séries");
  assert.equal(serieRemovivel([]), -1);
});

test("selosDoItem: A1/A2 com o parceiro, seu em revisão, personalizado e trocado, nessa ordem", () => {
  assert.deepEqual(selosDoItem({}), []);
  assert.deepEqual(selosDoItem({ par: "A1" }, "Remada curvada"), [{ id: "par", estado: "info", texto: "A1 · com Remada curvada" }]);
  assert.deepEqual(selosDoItem({ par: "A2" }), [{ id: "par", estado: "info", texto: "A2" }], "sem parceiro conhecido, só o selo");
  assert.deepEqual(selosDoItem({ manual: true, personalizado: true, trocado: true, par: "B1" }).map((s) => s.id), ["par", "revisao", "personalizado", "trocado"]);
  assert.deepEqual(selosDoItem({ manual: true }), [{ id: "revisao", estado: "falta", texto: "seu · em revisão" }]);
  assert.deepEqual(selosDoItem({ personalizado: true }), [{ id: "personalizado", estado: "info", texto: "personalizado" }]);
});

test("escopoDaTroca: outra parte do músculo vale só hoje; o resto segue a escolha", () => {
  assert.equal(escopoDaTroca("sempre", true), "hoje");
  assert.equal(escopoDaTroca("sempre", false), "sempre");
  assert.equal(escopoDaTroca("hoje", false), "hoje");
  assert.equal(escopoDaTroca("hoje", true), "hoje");
});
