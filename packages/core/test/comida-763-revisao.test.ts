// #763 Contas apontadas na revisão: cada frase vale nos três caminhos (tela, API, MCP) com o mesmo número. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { alimentoProprio, decidirConversa, estimarComBase, estimateFood, origemDoRegistro, validarProprio } from "../src/index.ts";
import type { Alimento } from "../src/index.ts";
import { estimarItens, interpretarPorcoes } from "../src/porcoes.ts";

const meu = (key: string, nome: string, kcal: number, prot: number) => alimentoProprio(key, { nome, kcal, prot, carb: null, gord: null, g: null });
const COX = meu("meu-cox001", "Coxinha", 260, 9), PAS = meu("meu-pas001", "Pastel", 250, 6), MAR = meu("meu-mar001", "Marmita", 500, 30);
const mcp = (t: string, base: Alimento[] = []) => interpretarPorcoes({ texto: t, hoje: "2026-03-10", hora: 12, base });
/** O que a tela decide: registrar direto ou mostrar antes. */
const decide = (t: string, base: Alimento[] = []) => {
  const e = estimarItens(t, base, []);
  return decidirConversa({ texto: t, itens: e.itens, naoReconhecidos: e.naoReconhecidos, aprovacao: "nunca", pedeConfirmacao: !!e.sugestoes.length || !!e.avisos.length }).acao;
};
function tres(t: string, kcal: number, base: Alimento[] = []) {
  assert.deepEqual([estimarItens(t, base, []).kcal, estimarComBase(t, base).kcal, mcp(t, base).total.kcal], [kcal, kcal, kcal], `${t}: tela, API, MCP`);
}
const semMarca = (x: unknown) => assert.doesNotMatch(JSON.stringify(x), /qzp/i, "a marca interna nunca aparece");

// ---------- 1. alimento próprio × ingrediente ----------
test("alimento cadastrado vence o ingrediente do recheio (pelo tamanho do nome que a pessoa deu)", () => {
  tres("1 coxinha de frango", 260, [COX]);
  tres("1 pastel de carne", 250, [PAS]);
  tres("1 marmita de frango", 500, [MAR]);
  tres("1 coxinha de queijo", 260, [COX]);
  tres("1 coxinha de queijo minas", 260, [COX]);
  assert.equal(estimarItens("1 coxinha de frango", [COX], []).itens[0].prot, 9);
});

test("o nome do alimento comum continua vencendo quando é maior que o cadastrado", () => {
  const q = meu("meu-que001", "Queijo", 999, 1);
  assert.equal(estimarItens("1 pão de queijo", [q], []).itens[0].key, "pao-queijo");
  assert.equal(estimarComBase("1 pão de queijo", [q]).partes[0].key, "pao-queijo");
  assert.equal(estimarItens("1 queijo", [q], []).itens[0].key, "meu-que001");
});

test("a marca interna do nome cadastrado nunca vaza na prévia, nas suposições nem no MCP", () => {
  for (const t of ["1 pizza de coxinha", "2 coxinhas com arroz", "sanduíche de coxinha", "coxinha de frango 300 kcal", "torta coxinha"]) {
    semMarca(estimarItens(t, [COX], []));
    semMarca(mcp(t, [COX]));
    semMarca(estimarComBase(t, [COX]));
  }
  assert.equal(estimarItens("1 pizza de coxinha", [COX], []).itens[0].ignorado, "coxinha");
});

// ---------- 2. "cada" ----------
test("'cada' multiplica pela quantidade, igual na tela, na API e no MCP", () => {
  tres("2 coxinhas de 250 kcal cada", 500);
  assert.equal(estimarItens("2 coxinhas de 250 kcal cada", [], []).itens[0].nome, "Coxinhas");
  tres("2 ovos 80 kcal cada", 160);
  tres("2 ovos, 80 kcal cada um", 160);
  tres("3 ovos, cada um com 70 kcal", 210);
  tres("2 coxinhas, 250 kcal cada uma", 500);
  assert.equal(estimateFood("2 ovos 80 kcal cada").kcal, 160);
  assert.equal(estimarItens("2 coxinhas 250 kcal cada com 9 g de proteína cada", [], []).prot, 18);
});

// ---------- 3. número que não é de um alimento ----------
test("gasto, exercício, meta e texto sem alimento nunca somam", () => {
  for (const [t, kcal] of [["gastei 300 kcal na esteira", 0], ["queimei 500 kcal correndo", 0], ["300 kcal", 0], ["hoje 300 kcal", 0], ["comi 2 ovos, minha meta é 1500 kcal", 146], ["2 ovos e faltam 800 kcal", 146]] as const) {
    tres(t, kcal);
    assert.equal(estimateFood(t).kcal, kcal ? 140 : 0, t);
    assert.ok(estimarItens(t, [], []).avisos.length, `${t}: avisa que não somou`);
    assert.notEqual(decide(t), "registrar", t);
  }
  assert.deepEqual(estimarItens("gastei 300 kcal na esteira", [], []).itens, []);
  tres("whey pós treino 120 kcal", 120);
  tres("shake depois do treino 200 kcal", 200);
});

test("total da refeição nunca soma aos itens: vai para conferência", () => {
  for (const t of ["2 ovos e 1 pão no total 400 kcal", "2 ovos e 1 pão, deu 400 kcal", "2 ovos e 1 pão, 400 kcal no total", "almocei 2 ovos e 1 pão, total de 400 kcal"]) {
    tres(t, 296);
    assert.match(estimarItens(t, [], []).avisos.join(), /400/, t);
    assert.equal(decide(t), "previa", t);
  }
});

test("número depois de vários alimentos é ambíguo: pede conferência", () => {
  tres("2 ovos e 1 banana, 300 kcal", 224);
  assert.equal(decide("2 ovos e 1 banana, 300 kcal"), "previa");
  assert.equal(decide("arroz e frango 600 kcal"), "previa", "colado no último também pode ser o total");
  assert.equal(decide("2 ovos 500 kcal"), "previa", "2 unidades sem dizer se é cada uma");
  assert.equal(decide("coxinha 250 kcal"), "registrar");
  assert.equal(decide("coxinha, 250 kcal"), "registrar");
  assert.equal(decide("coxinha 250 kcal e frango 300 kcal"), "registrar");
});

test("faixa, negativo e absurdo pedem conferência: nem gravam direto nem somem calados", () => {
  for (const [t, kcal, diz] of [["coxinha 250-300 kcal", 275, /250.*300/], ["coxinha de 250 a 300 kcal", 275, /250.*300/], ["coxinha -300 kcal", 0, /-300/], ["coxinha 99999 kcal", 0, /99999/]] as const) {
    tres(t, kcal);
    const e = estimarItens(t, [], []);
    assert.match(e.avisos.join(), diz, t);
    assert.ok(estimarComBase(t, []).invalidos.length, `${t}: a API recusa`);
    assert.notEqual(decide(t), "registrar", t);
    const m = mcp(t);
    assert.equal(m.confianca, "baixa", t);
    assert.ok(m.refeicoes[0].conferir, `${t}: o MCP pede conferência`);
    assert.match(m.duvidas.join(), diz, t);
  }
  tres("coxinha - 300 kcal", 300);
  assert.equal(estimarItens("coxinha 250-300 kcal", [], []).itens[0].origem, "regra", "o meio da faixa não é número da pessoa");
});

test("a confiança do MCP cai quando um número ficou de fora", () => {
  for (const t of ["comi 2 ovos, minha meta é 1500 kcal", "2 ovos e 1 pão, deu 400 kcal", "2 ovos e 1 banana, 300 kcal"]) {
    const m = mcp(t);
    assert.equal(m.confianca, "baixa", t);
    assert.ok(m.refeicoes[0].conferir, t);
  }
});

// ---------- 4. origem ----------
test("só o valor escrito é da pessoa: a proteína estimada pelo app é dita estimativa", () => {
  const um = (t: string) => estimarItens(t, [], []).itens;
  const de = (t: string) => origemDoRegistro({ kcal: estimarItens(t, [], []).kcal }, um(t));
  assert.equal(um("frango 300 kcal")[0].estimado, "prot");
  assert.equal(de("frango 300 kcal"), "informado-kcal");
  assert.equal(de("frango 30 g de proteína"), "informado-prot");
  assert.equal(de("frango 300 kcal 30 g de proteína"), "informado");
  assert.equal(um("frango 300 kcal 30 g de proteína")[0].estimado, undefined);
});

// ---------- 7. zero escrito ----------
test("'0 kcal' escrito é zero, não 'sem dado'", () => {
  const e = estimarComBase("bolo 0 kcal", []);
  assert.deepEqual([e.kcal, e.informado], [0, true]);
  assert.equal(estimarComBase("salada xyz", []).informado, false);
});

// ---------- 5 e 9. cadastro ----------
test("cadastro diz o erro de cada campo", () => {
  const r = validarProprio({ nome: "", kcal: -1, prot: null, g: 0 });
  assert.ok(!r.ok);
  if (!r.ok) {
    assert.deepEqual(Object.keys(r.erros), ["nome", "kcal", "prot", "g"]);
    assert.equal(r.campo, "nome");
  }
  const alto = validarProprio({ nome: "Doce", kcal: 500, prot: 1, g: 10 });
  assert.ok(!alto.ok && alto.campo === "g");
});

test("nome de refeição ou de hora é reservado, e um já gravado não captura o texto", () => {
  for (const nome of ["Almoço", "Café da manhã", "Lanche da tarde", "Jantar", "Ceia", "Hoje", "Ontem à noite", "Café", "Total", "Meta"])
    assert.equal(validarProprio({ nome, kcal: 100, prot: 1 }).ok, false, nome);
  for (const nome of ["Lanche do Zé", "Café com leite da firma", "Coxinha"]) assert.equal(validarProprio({ nome, kcal: 100, prot: 1 }).ok, true, nome);
  const velho = meu("meu-alm001", "Almoço", 700, 40);
  tres("almoço: 2 ovos", 146, [velho]);
});

// ---------- a leitura única não perde o que já valia ----------
test("frases simples continuam sem aviso", () => {
  for (const [t, kcal] of [["coxinha 250 kcal", 250], ["coxinha, 250 kcal e 8 g de proteína", 250], ["coxinha com 250 kcal", 250], ["coxinha 250 kcal e frango 300 kcal", 550], ["2 ovos e 1 banana", 224], ["pizza 3 fatias 800 kcal no total", 800], ["2 coxinhas 250 kcal cada", 500]] as const) {
    assert.equal(estimarItens(t, [], []).kcal, kcal, t);
    assert.deepEqual(estimarItens(t, [], []).avisos, [], t);
  }
});

test("cumprimento, 'cerca de' e o rótulo não viram um segundo alimento", () => {
  for (const t of ["bom dia, comi uma coxinha 250 kcal", "coxinha, cerca de 250 kcal", "coxinha, o rótulo diz 250 kcal", "coxinha, mais ou menos 250 kcal", "coxinha 250 kcal, muito boa"]) {
    const e = estimarItens(t, [], []);
    assert.deepEqual([e.kcal, e.avisos], [250, []], t);
  }
});
