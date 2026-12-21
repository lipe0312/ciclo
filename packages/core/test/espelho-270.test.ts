// #270 Espelho: a quantidade das porções vai só como NÚMERO + UNIDADE de uma lista fechada (nunca o texto escrito) e os macros
// dos alimentos personalizados (food_item) vão sem nome nem texto livre. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ALIMENTOS_COMUNS, ALIMENTO_BY_KEY, ESPELHO_TABELAS, ESPELHO_TABELAS_FORA, quantidadeEspelho, unidadesQtd, sanitizarEspelho } from "../src/index.ts";
import { MEDIDA_NM, PRATOS } from "../src/porcoes.ts";
import { CANARIO, FID1, PII, exportCanario } from "./espelho-fixture.ts";

type L = Record<string, unknown>;
const ok = (x: unknown) => { const r = sanitizarEspelho(x, { agora: Date.parse("2026-12-06T10:00:00Z"), versaoApp: "0.1.0" }); assert.ok(r.ok, r.ok ? "" : r.erro); return r; };

test("quantidadeEspelho: só devolve '<número> <unidade da lista>' e é estável (refazer o espelho dá o mesmo)", () => {
  const unidades = new Set(unidadesQtd());
  for (const t of ["2 unidades", "3 fatias de pizza do " + CANARIO, "1 colher de chá", "2 colheres de chá", "4 escumadeiras", "7 pratos fundos", "2 pegadores", "5 punhados", "2 scoops", "1 pote", "2 latas", "1 bife",
    "3 ovos", "1 copo", "2 pães de queijo", "1 banana", "2 metades", "1 pratão", "1 1/2 fatias", "1/4 unidade", "1.500 g", "2 xícaras"]) {
    const q = quantidadeEspelho(t)!;
    assert.ok(q, t);
    assert.match(q, /^\d+(?:,\d{1,2})? \S+(?: \S+){0,2}$/, q);
    assert.ok(unidades.has(q.replace(/^\S+ /, "")), `${q}: unidade fora da lista`);
    assert.ok(!q.includes(CANARIO.toLowerCase()) && !/pizza/.test(q), q);
    assert.equal(quantidadeEspelho(q), q, `${q} não é estável`);
  }
});

test("quantidadeEspelho: as unidades que o app já reconhece (medidas, alimentos e pratos do catálogo) entram na lista fechada", () => {
  for (const [, [s, p]] of Object.entries(MEDIDA_NM)) { const n = (x: string) => x.replace(/ \(.*\)$/, ""); assert.ok(unidadesQtd().includes(n(s)) && unidadesQtd().includes(n(p)), s); }
  for (const a of ALIMENTOS_COMUNS) for (const u of a.unidades) assert.ok(unidadesQtd().includes(u.nome), `${a.key}: ${u.nome}`);
  for (const p of PRATOS) assert.ok(unidadesQtd().includes(p.porcao.nome) && unidadesQtd().includes(p.porcao.pl), p.key);
  assert.equal(quantidadeEspelho("3 ovos"), "3 ovos");
  assert.equal(quantidadeEspelho("2 pães de queijo"), "2 pães de queijo");
});

test("quantidadeEspelho: dígitos de telefone, CPF e outros números colados não viram quantidade", () => {
  for (const t of [`fone ${PII.tel} ml`, "fone 9876-4321 ml", "ligue 11 98765 4321 g", "98765-4321 g", `CPF ${PII.cpf} g`, "cpf 123.456.789-09 un", "cpf 12345678909 g", "ref 2024-10-05 un", "1 2 fatias"])
    assert.equal(quantidadeEspelho(t), null, t);
  assert.equal(quantidadeEspelho(`${PII.nome}, 2 fatias`), "2 fatias");
  assert.equal(quantidadeEspelho("tel 9876-4321, 3 fatias"), "3 fatias", "a quantidade de verdade depois do telefone ainda vale");
});

test("quantidadeEspelho: sinais e frações: negativo sai, fração mista e simples valem, milhar pt-BR é milhar", () => {
  const casos: [string, string | null][] = [
    ["-2 unidades", null], ["−2 unidades", null], ["3-4 fatias", null], ["1 1/2 fatias", "1,5 fatia"], ["2 1/2 colheres de sopa", "2,5 colheres de sopa"], ["1/4 unidade", "0,25 unidade"], ["1/3 xícara", "0,33 xícara"],
    ["1/0 fatia", null], ["1/2 prato", "0,5 prato"], ["1.500 g", "1500 g"], ["2.500 ml", "2500 ml"], ["1,5 g", "1,5 g"], ["1.5 g", "1,5 g"], ["10.000 g", null], ["0,001 g", null],
  ];
  for (const [t, e] of casos) assert.equal(quantidadeEspelho(t), e, t);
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

test("food_item: uma linha por alimento do catálogo (chave repetida sai); o catálogo hoje tem bem menos que o teto de 200 da base pessoal", () => {
  const todos = Object.keys(ALIMENTO_BY_KEY);
  assert.ok(todos.length < 200, "o teto de 200 (max da tabela) é só defesa: a chave do catálogo já limita o número de linhas");
  const muitas = Array.from({ length: 260 }, (_, i) => ITEM({ key: todos[i % todos.length] }));
  const r = ok({ formato: "ciclo-export-1", food_item: muitas });
  assert.equal((r.espelho.food_item as L[]).length, todos.length, "repetidas por chave saem");
  assert.equal(r.relatorio.descartados.linhas, 260 - todos.length);
  assert.ok(!JSON.stringify(r.espelho).includes(FID1));
});
