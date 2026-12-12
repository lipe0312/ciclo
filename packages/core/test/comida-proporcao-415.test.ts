// #415 Proporção da proteína da refeição (D-03, ponto 3 = C): % = round(P × 4 × 100 ÷ K), teto 100, K = 0 → sem anel.
// Os 6 exemplos são os do preview D-03 (seção "Imagem da refeição", #imagens). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { propProt, totaisRefeicao } from "../src/index.ts";

const SEM_KCAL = "Sem calorias para calcular a proporção";
const it = (kcal: number, prot: number) => ({ kcal, prot });

test("fórmula: round(P × 4 × 100 ÷ K) e o rótulo sempre escrito", () => {
  assert.deepEqual(propProt({ kcal: 500, prot: 42.5 }), { pct: 34, rotulo: "34% das kcal vêm da proteína" });
  assert.equal(propProt({ kcal: 2600, prot: 150 }).pct, 23, "a meta do exemplo: 150 g e 2.600 kcal");
  assert.equal(propProt({ kcal: 3, prot: 0.25 }).pct, 33, "arredonda ao inteiro mais próximo");
  assert.equal(propProt({ kcal: 200, prot: 12.5 }).pct, 25);
});

test("0 kcal (ou kcal inválida): sem proporção, anel vazio e o rótulo de aviso", () => {
  for (const kcal of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) assert.deepEqual(propProt({ kcal, prot: 20 }), { pct: null, rotulo: SEM_KCAL }, String(kcal));
  assert.deepEqual(propProt({ kcal: null, prot: 20 }), { pct: null, rotulo: SEM_KCAL });
});

test("bebida sem proteína: 0%, e o rótulo continua escrito", () => {
  assert.deepEqual(propProt({ kcal: 193, prot: 0 }), { pct: 0, rotulo: "0% das kcal vêm da proteína" });
  assert.equal(propProt({ kcal: 193, prot: null }).pct, 0);
  assert.equal(propProt({ kcal: 193, prot: -3 }).pct, 0, "proteína negativa não vira proporção negativa");
});

test("teto de 100%: whey 25 g / 90 kcal dá 111% e fica em 100", () => {
  assert.equal(Math.round((25 * 4 * 100) / 90), 111);
  assert.deepEqual(propProt({ kcal: 90, prot: 25 }), { pct: 100, rotulo: "100% das kcal vêm da proteína" });
});

test("totaisRefeicao soma itens e bebidas; valores crus, sem arredondar antes da conta; null conta 0", () => {
  assert.deepEqual(totaisRefeicao([it(72, 6.5), it(72, 6.5), it(150, 4.5), { kcal: 90, prot: 4.5 }]), { kcal: 384, prot: 22 });
  assert.deepEqual(totaisRefeicao([it(100, 0.1), it(100, 0.2)]), { kcal: 200, prot: 0.3 }, "sem ruído de ponto flutuante");
  assert.deepEqual(totaisRefeicao([{ kcal: null, prot: null }, { kcal: 193 }]), { kcal: 193, prot: 0 });
  assert.deepEqual(totaisRefeicao([]), { kcal: 0, prot: 0 });
});

test("ajuste manual vence, campo a campo; ajuste muda a proporção", () => {
  const itens = [it(144, 13), it(150, 4.5), it(90, 4.5)];
  assert.deepEqual(totaisRefeicao(itens), { kcal: 384, prot: 22 });
  assert.deepEqual(totaisRefeicao(itens, { kcal: 500 }), { kcal: 500, prot: 22 });
  assert.deepEqual(totaisRefeicao(itens, { prot: 30 }), { kcal: 384, prot: 30 });
  assert.deepEqual(totaisRefeicao(itens, { kcal: 400, prot: 40 }), { kcal: 400, prot: 40 });
  assert.deepEqual(totaisRefeicao(itens, { kcal: null, prot: null }), { kcal: 384, prot: 22 }, "null no ajuste = sem ajuste");
  assert.equal(propProt(totaisRefeicao(itens)).pct, 23);
  assert.equal(propProt(totaisRefeicao(itens, { kcal: 500 })).pct, 18);
  assert.deepEqual(propProt(totaisRefeicao(itens, { kcal: 0 })), { pct: null, rotulo: SEM_KCAL }, "ajuste de 0 kcal = sem calorias");
});

test("os 6 exemplos do preview D-03 (itens e bebidas somados)", () => {
  const casos: [string, { kcal: number; prot: number }[], number, number, number][] = [
    ["Café: 2 ovos, pão francês, café com leite", [it(144, 13), it(150, 4.5), it(90, 4.5)], 384, 22, 23],
    ["Almoço: arroz, feijão, frango, salada", [it(232, 4.4), it(66, 4.1), it(190, 38), it(20, 1)], 508, 47.5, 37],
    ["Lanche: iogurte, aveia, banana", [it(100, 7), it(116, 4.2), it(80, 1.2)], 296, 12.4, 17],
    ["Jantar: tilápia, batata-doce, salada", [it(155, 31), it(112, 2), it(20, 1)], 287, 34, 47],
    ["Ceia: tapioca, queijo, leite", [it(150, 0.2), it(79, 5.2), it(120, 6.4)], 349, 11.8, 14],
    ["Bebida: 2 cervejas", [{ kcal: 193, prot: 0 }], 193, 0, 0],
  ];
  for (const [nome, itens, kcal, prot, pct] of casos) {
    const t = totaisRefeicao(itens);
    assert.deepEqual(t, { kcal, prot }, nome);
    assert.equal(propProt(t).pct, pct, nome);
    assert.equal(propProt(t).rotulo, `${pct}% das kcal vêm da proteína`, nome);
  }
});

test("a conta usa os valores crus: 100 kcal e 8,13 g dão 33%, não 32% (8,1 arredondado antes)", () => {
  const t = totaisRefeicao([{ kcal: 100, prot: 8.13 }]);
  assert.deepEqual(t, { kcal: 100, prot: 8.13 });
  assert.equal(propProt(t).pct, 33);
  assert.equal(propProt(totaisRefeicao([{ kcal: 100.04, prot: 8.13 }])).pct, 33);
});
