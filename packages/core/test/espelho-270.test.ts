// #270 Espelho: a quantidade das porções vai só como NÚMERO + UNIDADE de uma lista fechada (nunca o texto escrito) e os macros
// dos alimentos personalizados (food_item) vão sem nome nem texto livre. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ALIMENTO_BY_KEY, ESPELHO_TABELAS, ESPELHO_TABELAS_FORA, QTD_UNIDADES, quantidadeEspelho, sanitizarEspelho } from "../src/index.ts";
import { CANARIO, FID1, PII, exportCanario } from "./espelho-fixture.ts";

type L = Record<string, unknown>;
const ok = (x: unknown) => { const r = sanitizarEspelho(x, { agora: Date.parse("2026-12-06T10:00:00Z"), versaoApp: "0.1.0" }); assert.ok(r.ok, r.ok ? "" : r.erro); return r; };

test("quantidadeEspelho: número + unidade da lista fechada, nunca o texto", () => {
  const casos: [unknown, string | null][] = [
    ["2 unidades", "2 unidades"], ["1 un", "1 unidade"], ["2 un", "2 unidades"], ["300 ml", "300 ml"], ["10g", "10 g"], ["100 gramas", "100 g"],
    ["3 fatias de pizza", "3 fatias"], ["1,5 xícara", "1,5 xícara"], ["2 colheres de sopa de arroz", "2 colheres de sopa"], ["meia xícara", "0,5 xícara"],
    ["duas conchas", "2 conchas"], ["1/2 prato", "0,5 prato"], ["aprox. 2 pedaços grandes", "2 pedaços"], ["2 porções", "2 porções"], ["1 filé", "1 filé"],
    ["2 fatias do João Silva", "2 fatias"],
    // sem número, sem unidade da lista, fora da faixa ou não texto: nada
    ["2", null], ["um pouco", null], ["", null], [null, null], [undefined, null], [42, null], [{ a: 1 }, null], ["2 do " + CANARIO, null],
    ["0 unidades", null], ["9999 g", null], ["5001 ml", null], ["500 fatias", null], ["telefone 11 98765 4321", null],
  ];
  for (const [entrada, esperado] of casos) assert.equal(quantidadeEspelho(entrada), esperado, JSON.stringify(entrada));
});

test("quantidadeEspelho: só devolve '<número> <unidade da lista>' e é estável (refazer o espelho dá o mesmo)", () => {
  const unidades = new Set(QTD_UNIDADES);
  for (const t of ["2 unidades", "3 fatias de pizza do " + CANARIO, "1 colher de chá", "2 colheres de chá", "4 escumadeiras", "7 pratos fundos", "2 pegadores", "5 punhados", "2 scoops", "1 pote", "2 latas", "1 bife"]) {
    const q = quantidadeEspelho(t)!;
    assert.ok(q, t);
    assert.match(q, /^\d+(?:,\d)? \S+(?: \S+){0,2}$/, q);
    assert.ok(unidades.has(q.replace(/^\S+ /, "")), `${q}: unidade fora da lista`);
    assert.ok(!q.includes(CANARIO.toLowerCase()) && !/pizza/.test(q), q);
    assert.equal(quantidadeEspelho(q), q, `${q} não é estável`);
  }
});

const itensDe = (r: ReturnType<typeof ok>) => (r.espelho.food_log as L[]).flatMap((f) => (f.items as L[] | null) ?? []);

test("espelho: a quantidade do item vira número + unidade (porção só em unidades chega com quantidade), sem o texto escrito", () => {
  const e = exportCanario() as Record<string, any>;
  e.food_log[0].items = [
    { nome: "x", qtd: `2 unidades do ${PII.nome}`, g: null, kcal: 146, prot: 13, fonte: "parser", key: ALIMENTO_BY_KEY.ovo.key },
    { nome: "y", qtd: `${CANARIO} sem número`, g: 100, kcal: 10, prot: 1, fonte: "parser", key: null },
    { nome: "z", qtd: null, g: 50, kcal: 5, prot: 0, fonte: "estimativa", key: null },
    { nome: "w", qtd: "300 ml", g: 300, kcal: 120, prot: 0, fonte: "rotulo", key: null },
  ];
  const r = ok(e);
  const it = r.espelho.food_log.find((f) => f.id === "f1")!.items as L[];
  assert.deepEqual(it.map((i) => [i.qtd, i.g]), [["2 unidades", null], [null, 100], [null, 50], ["300 ml", 300]]);
  const s = JSON.stringify(r.espelho);
  for (const p of [CANARIO, "canario", PII.nome, "Fulano"]) assert.ok(!s.toLowerCase().includes(p.toLowerCase()), `${p} sobrou`);
  assert.ok(itensDe(r).every((i) => i.qtd === null || /^\d+(?:,\d)? \S+/.test(i.qtd as string)));
  // refazer o espelho já feito dá o mesmo
  assert.deepEqual(ok(JSON.parse(JSON.stringify(r.espelho))).espelho.food_log, r.espelho.food_log);
});

const ITEM = (o: L = {}) => ({ key: "ovo", name: `Ovo do ${PII.nome}`, kcal: 150, protein: 13, carb: 1.2, fat: 10, units: JSON.stringify([{ nome: `Caneca da ${CANARIO}`, g: 60 }, { nome: "fatia", g: 25, pl: "fatias" }]),
  source: "usuario", uses: 7, last_used_at: 1_760_000_000_000, updated_at: 1_760_000_000_000, ...o });

test("food_item entra no espelho: macros e porção em gramas passam; nome e unidade digitados saem", () => {
  assert.ok((ESPELHO_TABELAS as readonly string[]).includes("food_item"));
  assert.ok(!(ESPELHO_TABELAS_FORA as readonly string[]).includes("food_item"));
  const r = ok({ formato: "ciclo-export-1", food_item: [ITEM(), ITEM({ key: "pao", name: "Pão da vó", carb: 55, fat: 3, units: JSON.stringify([{ nome: "pão", g: 50, pl: "pães" }]), source: "taco" })] });
  const fi = r.espelho.food_item as L[];
  assert.equal(fi.length, 2);
  assert.deepEqual([fi[0].key, fi[0].name, fi[0].kcal, fi[0].protein, fi[0].carb, fi[0].fat, fi[0].source, fi[0].uses], ["ovo", ALIMENTO_BY_KEY.ovo.nome, 150, 13, 1.2, 10, "usuario", 7]);
  assert.deepEqual(fi[0].units, [{ nome: "unidade", g: 60 }, { nome: "fatia", g: 25, pl: "fatias" }], "nome de unidade fora da lista vira 'unidade'; a porção em g fica");
  assert.equal(fi[1].name, ALIMENTO_BY_KEY.pao.nome);
  assert.deepEqual(fi[1].units, [{ nome: "pão", g: 50, pl: "pães" }]);
  const s = JSON.stringify(r.espelho);
  for (const p of [CANARIO, "canario", PII.nome, "Fulano", "da vó"]) assert.ok(!s.toLowerCase().includes(p.toLowerCase()), `${p} sobrou`);
  assert.equal(r.relatorio.linhas.food_item, 2);
  assert.equal(r.espelho.contagens.food_item, 2);
});

test("food_item: chave fora do catálogo, macro fora da faixa, repetida ou sem unidade válida → só a linha ruim sai; sem unidade, leva a do catálogo", () => {
  const r = ok({ formato: "ciclo-export-1", food_item: [
    ITEM({ key: CANARIO }), ITEM({ key: "arroz", kcal: 901 }), ITEM({ key: "arroz", carb: 101 }), ITEM({ key: "feijao", fat: -1 }),
    ITEM({ key: "leite", units: "[]" }), ITEM({ key: "leite" }), ITEM({ key: "banana", units: "nao-json" }), ITEM({ key: "maca", source: "inventado" }), ITEM({ key: "whey", last_used_at: null, units: JSON.stringify([{ nome: "scoop", g: 30 }]) }),
  ] });
  const fi = r.espelho.food_item as L[];
  assert.deepEqual(fi.map((i) => i.key), ["leite", "banana", "whey"], "unidades que não são JSON: a linha fica com as do catálogo");
  assert.deepEqual(fi[0].units, ALIMENTO_BY_KEY.leite.unidades.map((u) => ({ nome: u.nome, g: u.g, ...(u.pl ? { pl: u.pl } : {}) })), "sem unidade válida leva as do catálogo");
  assert.equal(fi[2].last_used_at, null);
  assert.ok(r.relatorio.descartados.linhas >= 6);
});

test("food_item: no máximo 200 linhas (o teto da base pessoal) e IDs de produção não existem aqui (a chave é a do catálogo)", () => {
  const todos = Object.keys(ALIMENTO_BY_KEY);
  const muitas = Array.from({ length: 260 }, (_, i) => ITEM({ key: todos[i % todos.length] }));
  const r = ok({ formato: "ciclo-export-1", food_item: muitas });
  assert.equal((r.espelho.food_item as L[]).length, todos.length, "repetidas por chave saem");
  assert.ok(!JSON.stringify(r.espelho).includes(FID1));
});

test("export do canário: o alimento personalizado entra com os números; nome, unidade e coluna nova com o canário ficam de fora", () => {
  const r = ok(exportCanario());
  const fi = r.espelho.food_item as L[];
  assert.equal(fi.length, 1, "a linha com chave inventada sai");
  assert.deepEqual([fi[0].key, fi[0].name, fi[0].kcal, fi[0].carb, fi[0].fat], [ALIMENTO_BY_KEY[fi[0].key as string].key, ALIMENTO_BY_KEY[fi[0].key as string].nome, 150, 1.1, 10]);
  assert.deepEqual(fi[0].units, [{ nome: "unidade", g: 55 }]);
  assert.ok(!JSON.stringify(r.espelho).toLowerCase().includes("canario"));
});
