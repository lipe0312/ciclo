// #572 Leitor de código de barras: dígito verificador (EAN-13, EAN-8, UPC-A), normalização do produto do Open Food Facts em
// porções (unidade, rótulo, 100 g/ml), kcal e proteína de cada porção, o critério do selo e o "não achei". As fixtures têm a
// forma da resposta da API v2 do OFF (`/api/v2/product/<código>.json`) com valores de rótulo; nenhuma é dado de pessoa.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MSG_CODIGO_INVALIDO, MSG_NAO_ACHEI, SELO_CONFERIDO, SELO_CONFIRA, URL_OFF_CODIGO, codigoDoTexto, normalizarProdutoOff, porcaoInicial, textoDoProduto, validarCodigo,
} from "../src/comida-codigo.ts";

// refrigerante em garrafa: unidade 600 ml, porção do rótulo 200 ml, tabela completa
const REFRI = {
  code: "7894900027013", status: 1,
  product: {
    code: "7894900027013", product_name: "Coca-Cola Original", brands: "Coca-Cola,The Coca-Cola Company", quantity: "600 ml",
    product_quantity: 600, product_quantity_unit: "ml", serving_size: "200 ml", serving_quantity: 200,
    nutriments: { "energy-kcal_100g": 42, proteins_100g: 0, carbohydrates_100g: 10.6, fat_100g: 0, sodium_100g: 0.005 },
    states_tags: ["en:to-be-checked", "en:nutrition-facts-completed", "en:ingredients-completed"],
  },
};
// iogurte: unidade 170 g, sem porção do rótulo separada (igual à unidade), tabela incompleta
const IOGURTE = {
  code: "7891025115809", status: 1,
  product: {
    code: "7891025115809", product_name_pt: "Iogurte Grego Tradicional", product_name: "Greek yogurt", brands: "Vigor", quantity: "170 g",
    product_quantity: "170", serving_size: "170 g", serving_quantity: "170",
    nutriments: { "energy-kcal_100g": 118, proteins_100g: 3.5 },
    states_tags: ["en:nutrition-facts-to-be-completed"],
  },
};
// whey em pote de 900 g: porção de 30 g; só energia em kJ (kcal ausente) → calcula, mas sem selo
const WHEY = {
  code: "7898024394181", status: 1,
  product: {
    code: "7898024394181", product_name: "Whey Protein Concentrado <b>Baunilha</b>", brands: "Marca Fictícia", quantity: "900 g",
    product_quantity: 900, product_quantity_unit: "g", serving_size: "1 dosador (30 g)", serving_quantity: 30,
    nutriments: { energy_100g: 1590, "energy_100g_unit": "kJ", proteins_100g: 73 },
    states_tags: ["en:nutrition-facts-completed"],
  },
};

test("dígito verificador: EAN-13, EAN-8 e UPC-A válidos; dígito errado, tamanho errado e letra recusados", () => {
  assert.deepEqual(validarCodigo("7894900027013"), { ok: true, codigo: "7894900027013", formato: "ean13" });
  assert.deepEqual(validarCodigo("96385074"), { ok: true, codigo: "96385074", formato: "ean8" });
  // UPC-A vira EAN-13 com zero na frente (a mesma chave do OFF e do cache)
  assert.deepEqual(validarCodigo("036000291452"), { ok: true, codigo: "0036000291452", formato: "upca" });
  assert.deepEqual(validarCodigo(" 789 4900-027013 "), { ok: true, codigo: "7894900027013", formato: "ean13" });
  for (const ruim of ["7894900027014", "96385075", "036000291453", "12345", "78949000270130", "78949OOO27013", "", "0000000000000"]) {
    const v = validarCodigo(ruim);
    assert.equal(v.ok, false, ruim);
    if (!v.ok) assert.equal(v.erro, MSG_CODIGO_INVALIDO);
  }
});

test("codigoDoTexto: só um número de código válido sozinho conta como código (a busca do buscar_alimento)", () => {
  assert.equal(codigoDoTexto("7894900027013"), "7894900027013");
  assert.equal(codigoDoTexto("código 7894900027013"), "7894900027013");
  assert.equal(codigoDoTexto("7894900027014"), null);
  assert.equal(codigoDoTexto("2 ovos e 150 g de arroz"), null);
  // só com contexto de produto: a palavra código/barras/EAN/UPC/GTIN ou o número sozinho (telefone com DDI, pedido, nota fiscal não vão ao OFF)
  assert.equal(codigoDoTexto("EAN 7894900027013"), "7894900027013");
  assert.equal(codigoDoTexto("barras: 7894900027013"), "7894900027013");
  assert.equal(codigoDoTexto(" 7894-900027013 "), null, "número com hífen no meio não é um número só");
  assert.equal(codigoDoTexto("me liga no 7894900027013 depois do almoço"), null, "número no meio de frase sem contexto");
  assert.equal(codigoDoTexto("+7894900027013"), null, "com + na frente é telefone (DDI)");
  assert.equal(codigoDoTexto("código +7894900027013"), null, "DDI mesmo com a palavra código");
  assert.equal(codigoDoTexto("whey 7894900027013"), null, "nome de alimento + número: sem contexto de código");
});

test("refrigerante: unidade 600 ml, porção do rótulo 200 ml e 100 ml; kcal e proteína de cada; selo conferido", () => {
  const p = normalizarProdutoOff(REFRI, "7894900027013")!;
  assert.equal(p.nome, "Coca-Cola Original");
  assert.equal(p.marca, "Coca-Cola");
  assert.equal(p.unidade, "ml");
  assert.deepEqual(p.porcoes.map((x) => [x.id, x.rotulo, x.g, x.kcal, x.prot]), [
    ["unidade", "1 unidade (600 ml)", 600, 252, 0],
    ["rotulo", "Porção do rótulo (200 ml)", 200, 84, 0],
    ["100", "100 ml", 100, 42, 0],
  ]);
  assert.equal(p.conferido, true);
  assert.equal(p.selo, SELO_CONFERIDO);
  assert.equal(porcaoInicial(p)?.id, "unidade");
  assert.equal(textoDoProduto(p, p.porcoes[0]), "Coca-Cola Original (1 unidade, 600 ml)");
  assert.equal(textoDoProduto(p, p.porcoes[2]), "Coca-Cola Original (100 ml)");
});

test("iogurte: nome em português primeiro, porção igual à unidade não repete, quantidade em texto vira número; sem tabela completa = Confira o rótulo", () => {
  const p = normalizarProdutoOff(IOGURTE, "7891025115809")!;
  assert.equal(p.nome, "Iogurte Grego Tradicional");
  assert.equal(p.unidade, "g");
  assert.deepEqual(p.porcoes.map((x) => [x.id, x.g, x.kcal, x.prot]), [["unidade", 170, 201, 6], ["100", 100, 118, 3.5]]);
  assert.equal(p.conferido, false);
  assert.equal(p.selo, SELO_CONFIRA);
});

test("whey: kcal calculada do kJ, marcação tirada do nome, porção de 30 g; kcal fora da tabela = sem selo mesmo com tabela completa", () => {
  const p = normalizarProdutoOff(WHEY, "7898024394181")!;
  assert.equal(p.nome, "Whey Protein Concentrado Baunilha");
  assert.deepEqual(p.porcoes.map((x) => [x.id, x.g, x.kcal, x.prot]), [["unidade", 900, 3420, 657], ["rotulo", 30, 114, 21.9], ["100", 100, 380, 73]]);
  assert.equal(p.conferido, false);
  assert.equal(p.selo, SELO_CONFIRA);
  assert.equal(porcaoInicial(p)?.id, "rotulo"); // pote inteiro não é o começo: a porção do rótulo é
});

test("sem proteína ou com valor implausível: produto sai sem porções calculadas e sem selo (abre editável)", () => {
  const semProt = normalizarProdutoOff({ status: 1, product: { ...REFRI.product, nutriments: { "energy-kcal_100g": 42 } } }, "7894900027013")!;
  assert.equal(semProt.por100.prot, null);
  assert.ok(semProt.porcoes.every((x) => x.kcal != null && x.prot == null));
  assert.equal(semProt.selo, SELO_CONFIRA);
  const louco = normalizarProdutoOff({ status: 1, product: { ...REFRI.product, nutriments: { "energy-kcal_100g": 4200, proteins_100g: 0 } } }, "7894900027013")!;
  assert.equal(louco.por100.kcal, null);
  assert.equal(louco.conferido, false);
});

test("multipack ('6 x 350 ml') não vira '1 unidade' do pacote inteiro", () => {
  const p = normalizarProdutoOff({ status: 1, product: { ...REFRI.product, quantity: "6 x 350 ml", product_quantity: 2100 } }, "7894900027013")!;
  assert.ok(!p.porcoes.some((x) => x.id === "unidade"));
});

test("não achado: status 0, sem produto, sem nome ou JSON estranho → null; mensagem leva ao caminho de registrar", () => {
  assert.equal(normalizarProdutoOff({ status: 0, status_verbose: "product not found" }, "7894900027013"), null);
  assert.equal(normalizarProdutoOff(null, "7894900027013"), null);
  assert.equal(normalizarProdutoOff({ status: 1, product: { nutriments: {} } }, "7894900027013"), null);
  assert.equal(normalizarProdutoOff("<html>", "7894900027013"), null);
  assert.match(MSG_NAO_ACHEI, /Não achei esse código/);
  assert.match(MSG_NAO_ACHEI, /digite os valores/);
});

test("URL da consulta: só o código sai, com os campos pedidos", () => {
  const u = new URL(URL_OFF_CODIGO("7894900027013"));
  assert.equal(u.hostname, "world.openfoodfacts.org");
  assert.equal(u.pathname, "/api/v2/product/7894900027013.json");
  assert.ok(u.searchParams.get("fields")!.includes("nutriments"));
  assert.equal([...u.searchParams.keys()].join(","), "fields");
});
