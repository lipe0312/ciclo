// Quantidade do jeito que se escreve aqui: "1,5 banana" é uma e meia, não 5. A vírgula entre dígitos não separa itens, "1.000 g" é mil
// gramas, kg e litro viram g e ml, e "1/2" ou "½" é metade. Vale nos três motores (tela, servidor e estimativa antiga). Fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { foodParts, lerQuantidades } from "../src/comida.ts";
import { ALIMENTOS_COMUNS, reconhecerAlimentos } from "../src/alimentos.ts";
import { interpretarComida, separarRefeicoes } from "../src/comida-conversa.ts";
import { PRATOS, estimarItens, interpretarPorcoes } from "../src/porcoes.ts";

const tela = (t: string) => estimarItens(t, [], []).itens;
const HOJE = "2026-12-27";

test("vírgula decimal: a tela conta uma e meia, não cinco", () => {
  assert.deepEqual(tela("1,5 banana").map((i) => [i.key, i.qtd]), [["banana", 1.5]]);
  assert.equal(tela("1,5 banana")[0].kcal, tela("1.5 banana")[0].kcal);
  assert.equal(tela("150,5 g de frango")[0].g, 151);
  assert.deepEqual(tela("2,5 scoops de whey").map((i) => [i.qtd, i.medida]), [[2.5, "scoop"]]);
  assert.equal(tela("1,5 colher de arroz")[0].qtd, 1.5);
});

test("vírgula decimal: servidor, estimativa antiga e texto do dia dão a mesma quantidade", () => {
  assert.deepEqual(reconhecerAlimentos("1,5 banana", []).map((i) => i.qtd), [1.5]);
  assert.deepEqual(foodParts("1,5 banana").map((i) => i.kcal), [135]);
  for (const texto of ["almocei 1,5 banana", "almocei 1.5 banana"]) {
    const e = { texto, hoje: HOJE, hora: 12 };
    assert.deepEqual(interpretarPorcoes(e).refeicoes.map((r) => r.itens.map((i) => i.qtd)), [[1.5]], texto);
    assert.equal(interpretarComida(e).refeicoes[0].itens.length, 1, texto);
  }
});

test("vírgula que separa itens continua separando", () => {
  for (const t of ["arroz, 2 ovos", "2 ovos,1 banana", "1 pão,2 ovos", "2 ovos, 1,5 banana"]) assert.equal(tela(t).length, 2, t);
  assert.deepEqual(tela("2 ovos, 1,5 banana").map((i) => i.qtd), [2, 1.5]);
  assert.deepEqual(separarRefeicoes("almocei arroz, jantei 2 ovos. Lanchei banana", "almoco").map((r) => r.refeicao), ["almoco", "lanche", "jantar"]);
});

test("milhar, quilo e litro viram gramas e ml", () => {
  assert.equal(tela("1.000 g de frango")[0].g, 1000);
  assert.equal(tela("1 kg de frango")[0].g, 1000);
  assert.equal(tela("0,5 kg de frango")[0].g, 500);
  assert.equal(tela("meio quilo de carne")[0].g, 500);
  assert.equal(tela("1 l de leite")[0].g, 1000);
  assert.equal(tela("1,5 litro de leite")[0].g, 1500);
  assert.equal(tela("200 ml de leite")[0].g, 200);
});

test("metade escrita como fração; data e nome não viram quantidade", () => {
  for (const t of ["1/2 banana", "½ banana", "meia banana"]) assert.equal(tela(t)[0].qtd, 0.5, t);
  assert.equal(tela("1 ½ banana")[0].qtd, 1.5);
  assert.equal(tela("3/4 xícara de aveia")[0].qtd, 0.75);
  for (const t of ["dia 1/2 arroz", "01/2/2026 arroz", "almocei no quilo", "2 ovos e 1 banana"]) assert.equal(lerQuantidades(t), t);
});

test("uma colher é uma colher: o singular vale metade de duas", () => {
  for (const m of ["", " de sopa", " de chá"]) {
    const [uma] = tela(`1 colher${m} de arroz`), [duas] = tela(`2 colheres${m} de arroz`);
    assert.equal(uma.medida, duas.medida, m);
    assert.equal(uma.g! * 2, duas.g, m);
  }
  assert.equal(tela("uma colher de feijão")[0].medida, "colher de sopa");
});

test("todo termo da base acha o próprio alimento: pão de queijo não é queijo, pão de forma não é pão francês", () => {
  for (const a of [...ALIMENTOS_COMUNS, ...PRATOS]) for (const t of a.termos) assert.deepEqual(tela(t).map((i) => i.key), [a.key], t);
  assert.deepEqual(tela("2 pães de queijo").map((i) => [i.key, i.qtd]), [["pao-queijo", 2]]);
  assert.deepEqual(tela("pão com queijo").map((i) => i.key), ["pao", "queijo"]);
});

test("lista colada, sem espaço, não vira decimal", () => {
  assert.deepEqual(tela("vitamina b12,2 ovos").map((i) => [i.key, i.qtd]), [["ovo", 2]]);
  assert.deepEqual(tela("arroz 100,200g frango").map((i) => i.key), ["arroz", "frango"]);
  assert.equal(tela("arroz 100,200g frango")[1].g, 200);
});

test("\"e meio\" depois do número, do quilo ou do litro soma metade", () => {
  for (const t of ["1 e 1/2 banana", "1 e ½ banana"]) assert.equal(tela(t)[0].qtd, 1.5, t);
  assert.equal(tela("um quilo e meio de carne")[0].g, 1500);
  assert.equal(tela("1 litro e meio de leite")[0].g, 1500);
  assert.equal(tela("2 ovos e 1/2 banana").length, 2);
});
