// #573 Carboidrato e gordura visíveis e grátis: soma do dia e por refeição com os 4 macros, a partir da base por 100 g
// (TACO, rótulo do Open Food Facts) e do item informado pelo Chat (carb/fat opcionais). Registro sem o valor fica "—"
// (null), nunca zero falso. A meta personalizada de cada um é opcional e desligada por padrão. Regra do dono: as calorias
// não mudam (carb e gordura são só leitura a mais, nunca recalculam kcal). Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ALIMENTO_BY_KEY, aplicarItensInformados, dayTotals, estimarComBase, interpretarComida, itemGravadoDeInformado, itemGravadoDePrevia,
  lerItensGravados, planejarEdicao, validarItem, corrigirValores, foodAverages,
} from "../src/index.ts";
import type { ItemInformado } from "../src/index.ts";
import {
  macrosDaPorcao, macrosDosItens, somarMacros, macrosDoDia, macrosPorRefeicao, metasMacros, macrosVisiveis, progressoMacro, META_CARB, META_GORD,
} from "../src/comida-macros.ts";
import { assinaturaGravacao, interpretacaoInformada, linhasDaPrevia, paraToken } from "../src/comida-fiel.ts";
import { lerRegrasMedias, mostrarNoResumo, regrasMediasDe } from "../src/comida-medias.ts";
import { validateProfilePatch } from "../src/perfil.ts";

const HOJE = "2026-12-20";
// rótulo fictício no formato do Open Food Facts (por 100 g): granola
const OFF_GRANOLA = { kcal: 420, prot: 9, carb: 64, gord: 14 };

test("porção a partir do valor por 100 g: TACO e rótulo (Open Food Facts) dão os 4 macros, kcal da fonte", () => {
  const arroz = ALIMENTO_BY_KEY.arroz; // TACO: 128 kcal, 2,5 g P, 28,1 g C, 0,2 g G por 100 g
  assert.deepEqual(macrosDaPorcao(arroz, 150), { kcal: 192, prot: 3.8, carb: 42.2, gord: 0.3 });
  assert.deepEqual(macrosDaPorcao(OFF_GRANOLA, 40), { kcal: 168, prot: 3.6, carb: 25.6, gord: 5.6 });
  assert.deepEqual(macrosDaPorcao(OFF_GRANOLA, 0), { kcal: 0, prot: 0, carb: 0, gord: 0 });
});

test("estimativa com a base: carb e gordura somam as partes; parte sem o dado deixa null (nunca zero falso)", () => {
  const e = estimarComBase("150 g de arroz e 120 g de frango", []);
  // arroz 150 g: 42,15 C e 0,3 G; frango 120 g: 0 C e 3 G
  assert.equal(e.carb, 42.2);
  assert.equal(e.gord, 3.3);
  const nada = estimarComBase("uma coisa qualquer", []);
  assert.equal(nada.carb, null);
  assert.equal(nada.gord, null);
  // a base pessoal (food_item, por 100 g) vence a comum também nos macros
  const minha = { ...ALIMENTO_BY_KEY.arroz, carb: 30, gord: 1, fonte: "usuario" as const };
  assert.equal(estimarComBase("100 g de arroz", [minha]).carb, 30);
});

test("macros dos itens de um registro: só com todos os itens com o valor; senão null", () => {
  assert.deepEqual(macrosDosItens([{ carb: 10, gord: 2 }, { carb: 5.25, gord: 0 }]), { carb: 15.3, gord: 2 });
  assert.deepEqual(macrosDosItens([{ carb: 10, gord: 2 }, { carb: null, gord: 1 }]), { carb: null, gord: 3 });
  assert.deepEqual(macrosDosItens([{}]), { carb: null, gord: null });
  assert.deepEqual(macrosDosItens([]), { carb: null, gord: null });
});

test("soma do dia: registros antigos sem valor ficam fora e marcam incompleto; bebida não marca", () => {
  assert.deepEqual(somarMacros([{ carb: 40, gord: 10 }, { carb: 20.25, gord: 5 }]), { carb: 60.3, gord: 15, parcial: false });
  assert.deepEqual(somarMacros([{ carb: 40, gord: 10 }, { carb: null, gord: null }]), { carb: 40, gord: 10, parcial: true });
  assert.deepEqual(somarMacros([{ carb: null, gord: null }]), { carb: null, gord: null, parcial: false });
  assert.deepEqual(somarMacros([{ carb: 40, gord: 10 }, { carb: null, gord: null, bebida: true }]), { carb: 40, gord: 10, parcial: false });
  assert.deepEqual(somarMacros([]), { carb: null, gord: null, parcial: false });
});

const DIA = [
  { date: HOJE, meal: "almoco" as const, text: "Não lembro (estimativa)", confidence: "estimativa", manual: false, bebida: false, kcal: 700, prot: 30, carb: 90, gord: 20 },
  { date: HOJE, meal: "almoco" as const, text: "arroz e frango", confidence: "media", manual: false, bebida: false, kcal: 500, prot: 40, carb: 45, gord: 8 },
  { date: HOJE, meal: "cafe" as const, text: "pão", confidence: null, manual: false, bebida: false, kcal: 150, prot: 4, carb: null, gord: null },
  { date: "2026-12-19", meal: "cafe" as const, text: "ovos", confidence: null, manual: false, bebida: false, kcal: 140, prot: 12, carb: 1, gord: 10 },
];

test("dia e refeição seguem a regra de quem conta (#247): a estimativa trocada pelo real não soma", () => {
  assert.deepEqual(macrosDoDia(DIA, HOJE), { carb: 45, gord: 8, parcial: true });
  const porRef = macrosPorRefeicao(DIA, HOJE);
  assert.deepEqual(porRef.almoco, { carb: 45, gord: 8, parcial: false });
  assert.deepEqual(porRef.cafe, { carb: null, gord: null, parcial: false });
  assert.equal(porRef.jantar, undefined);
});

test("regra do dono: o kcal do dia é idêntico com e sem carb/gordura (nada recalcula por 4·P + 4·C + 9·G)", () => {
  const sem = DIA.map(({ carb: _c, gord: _g, ...r }) => r);
  const zerado = DIA.map((r) => ({ ...r, carb: 0, gord: 0 }));
  const absurdo = DIA.map((r) => ({ ...r, carb: 999, gord: 999 }));
  const antes = dayTotals(sem, HOJE);
  assert.deepEqual(antes, { date: HOJE, kcal: 650, prot: 44, logged: true });
  for (const x of [DIA, zerado, absurdo]) assert.deepEqual(dayTotals(x, HOJE), antes);
  const meta = { kcal: 2600, protein: 150 };
  assert.deepEqual(foodAverages(DIA, HOJE, meta), foodAverages(sem, HOJE, meta));
  // estimativa local e interpretação: kcal da fonte (TACO), igual ao de antes
  const e = estimarComBase("150 g de arroz e 120 g de frango", []);
  assert.equal(e.kcal, Math.round(128 * 1.5 + 159 * 1.2));
  // item informado sem carb/fat não muda o kcal nem vira 0 na soma dos macros
  const lido = interpretarComida({ texto: "lanche: 150 g de arroz", hoje: HOJE, hora: 16 });
  const sem1: ItemInformado = { nome: "Bolo", kcal: 300, proteina: 4, fonte: "estimativa", refeicao: "lanche" };
  const com1: ItemInformado = { ...sem1, carb: 45, fat: 12 };
  const a = aplicarItensInformados(lido, [sem1]), b = aplicarItensInformados(lido, [com1]);
  assert.equal(a.total.kcal, b.total.kcal);
  assert.equal(a.total.kcal, lido.total.kcal + 300);
  assert.ok(a.total.carb == null);
});

test("interpretação do texto: cada item e a refeição levam carb/gordura; água e café ≈ 0", () => {
  const i = interpretarComida({ texto: "almoço: 150 g de arroz, 120 g de frango e água", hoje: HOJE, hora: 12 });
  const r = i.refeicoes[0];
  assert.equal(r.itens.find((x) => x.key === "arroz")?.carb, 42.2);
  assert.equal(r.itens.find((x) => x.nome === "Água")?.carb, 0);
  assert.equal(r.carb, 42.2);
  assert.equal(r.gord, 3.3);
  assert.equal(i.total.carb, 42.2);
});

test("item informado pelo Chat: carb/fat opcionais, validados, gravados e lidos de volta", () => {
  const ok = validarItem({ nome: "Granola (rótulo)", g: 40, kcal: 168, proteina: 3.6, carb: 25.62, fat: 5.6, fonte: "rotulo" });
  assert.ok(ok.ok);
  if (!ok.ok) return;
  assert.equal(ok.item.carb, 25.6);
  assert.equal(ok.item.fat, 5.6);
  assert.equal(ok.item.kcal, 168); // o kcal é o informado, não recalculado
  assert.equal(validarItem({ nome: "x", kcal: 10, proteina: 1, carb: -1, fonte: "estimativa" }).ok, false);
  assert.equal(validarItem({ nome: "x", kcal: 10, proteina: 1, fat: 99999, fonte: "estimativa" }).ok, false);
  assert.equal(validarItem({ nome: "x", kcal: 10, proteina: 1, carb: "3" as unknown as number, fonte: "estimativa" }).ok, false);
  const sem = validarItem({ nome: "Pizza", kcal: 600, proteina: 25, fonte: "estimativa" });
  assert.ok(sem.ok && sem.item.carb == null && sem.item.fat == null);

  const g = itemGravadoDeInformado(ok.item);
  assert.equal(g.carb, 25.6);
  assert.equal(g.gord, 5.6);
  const lido = lerItensGravados(JSON.stringify([g, { nome: "antigo", kcal: 100, prot: 5 }]));
  assert.equal(lido?.[0].carb, 25.6);
  assert.equal(lido?.[1].carb, undefined); // item antigo: sem o dado
  // item sem carb não ganha a chave no JSON (o formato antigo não muda)
  assert.ok(sem.ok);
  if (sem.ok) assert.equal("carb" in itemGravadoDeInformado(sem.item), false);
});

test("item informado entra na prévia: refeição soma carb/gordura só quando todos os itens têm", () => {
  const lido = interpretarComida({ texto: "lanche: 150 g de arroz", hoje: HOJE, hora: 16 });
  const com: ItemInformado = { nome: "Granola", g: 40, kcal: 168, proteina: 3.6, carb: 25.6, fat: 5.6, fonte: "rotulo", refeicao: "lanche" };
  const a = aplicarItensInformados(lido, [com]);
  assert.equal(a.refeicoes[0].carb, 67.8);
  const sem: ItemInformado = { nome: "Bolo", kcal: 300, proteina: 4, fonte: "estimativa", refeicao: "lanche" };
  assert.equal(aplicarItensInformados(lido, [com, sem]).refeicoes[0].carb, null);
  // valores informados: só os itens da IA
  const inf = interpretacaoInformada(lido, [com], null);
  assert.equal(inf.refeicoes[0].carb, 25.6);
  assert.equal(inf.total.gord, 5.6);
  // o token guarda carb/gordura do item (a gravação usa)
  assert.equal(paraToken(inf).refeicoes[0].itens[0].carb, 25.6);
  assert.equal(itemGravadoDePrevia(paraToken(inf).refeicoes[0].itens[0]).gord, 5.6);
});

test("assinatura: carb/gordura entram quando existem; sem eles a forma antiga não muda", () => {
  const base = { data: HOJE, refeicao: "almoco" as const, kcal: 500, prot: 40, itens: [{ nome: "Frango", qtd: null, g: 150, kcal: 500, prot: 40, fonte: "parser" as const }] };
  const antiga = assinaturaGravacao([base]);
  assert.equal(antiga, JSON.stringify([[HOJE, "almoco", 500, 40, [["Frango", null, 150, 500, 40, "parser"]]]]));
  const com = assinaturaGravacao([{ ...base, carb: 0, gord: 3.8, itens: [{ ...base.itens[0], carb: 0, gord: 3.8 }] }]);
  assert.notEqual(com, antiga);
  // null e ausente são o mesmo (o banco lê null)
  assert.equal(assinaturaGravacao([{ ...base, carb: null, gord: null }]), antiga);
  const i = interpretarComida({ texto: "almoço: 150 g de arroz", hoje: HOJE, hora: 12 });
  assert.equal(linhasDaPrevia(i)[0].carb, 42.2);
});

test("editar um registro inteiro: o depois traz carb/gordura dos itens", () => {
  const p = planejarEdicao({ id: "r1", texto: "Não lembro", itens: null, kcal: 700, prot: 30, manual: false },
    { descricao: "pizza, 3 fatias", itens: [{ nome: "Pizza", quantidade: "3 fatias", kcal: 750, proteina: 30, carb: 90, fat: 28, fonte: "estimativa" }] });
  assert.ok(p.ok);
  if (!p.ok) return;
  assert.equal(p.depois.kcal, 750);
  assert.equal(p.depois.carb, 90);
  assert.equal(p.depois.gord, 28);
});

test("\"foi metade daquilo\": o fator vale também para carb e gordura; sem o dado continua sem", () => {
  assert.deepEqual(corrigirValores({ kcal: 800, prot: 40, carb: 90, gord: 21, manual: false }, { fator: 0.5 }), { ok: true, kcal: 400, prot: 20, carb: 45, gord: 10.5 });
  assert.deepEqual(corrigirValores({ kcal: 800, prot: 40, manual: false }, { fator: 0.5 }), { ok: true, kcal: 400, prot: 20, carb: null, gord: null });
  assert.deepEqual(corrigirValores({ kcal: 800, prot: 40, carb: 90, gord: 21, manual: false }, { kcal: 700 }), { ok: true, kcal: 700, prot: 40, carb: 90, gord: 21 });
});

test("meta personalizada: opcional, desligada por padrão; a proteína segue a única meta padrão", () => {
  assert.deepEqual(metasMacros({}), { carb: null, gord: null });
  assert.deepEqual(metasMacros({ carbMeta: 0, gordMeta: 0 }), { carb: null, gord: null });
  assert.deepEqual(metasMacros({ carbMeta: 250, gordMeta: 70 }), { carb: 250, gord: 70 });
  assert.deepEqual(metasMacros({ carbMeta: 5, gordMeta: "70" }), { carb: null, gord: null }); // fora do limite ou não número
  assert.deepEqual(metasMacros(null), { carb: null, gord: null });
  assert.ok(META_CARB.min > 0 && META_GORD.min > 0);
  assert.equal(progressoMacro(125, 250), 50);
  assert.equal(progressoMacro(300, 250), 100);
  assert.equal(progressoMacro(null, 250), null);
  assert.equal(progressoMacro(100, null), null);
});

test("perfil aceita as metas (0 = desligada) e recusa fora do limite", () => {
  assert.ok(validateProfilePatch({ diet: { carbMeta: 250, gordMeta: 0 } }).ok);
  assert.equal(validateProfilePatch({ diet: { carbMeta: 5000 } }).ok, false);
  assert.equal(validateProfilePatch({ diet: { gordMeta: -1 } }).ok, false);
});

test("aparecem por padrão; a preferência do resumo esconde", () => {
  const padrao = regrasMediasDe(null);
  assert.equal(mostrarNoResumo(padrao).macros, true);
  assert.equal(macrosVisiveis(mostrarNoResumo(padrao)), true);
  const r = lerRegrasMedias({ mostrar: { macros: false } }, padrao);
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.equal(mostrarNoResumo(r.regras).macros, false);
  assert.equal(macrosVisiveis(mostrarNoResumo(r.regras)), false);
});

test("os campos da meta personalizada usam os mesmos limites do core", async () => {
  const { TIPOS_CAMPO } = await import("../src/campo-numero.ts");
  for (const [campo, lim] of [["comidaCarb", META_CARB], ["comidaGord", META_GORD]] as const) {
    assert.equal(TIPOS_CAMPO[campo].min, lim.min);
    assert.equal(TIPOS_CAMPO[campo].max, lim.max);
    assert.equal(TIPOS_CAMPO[campo].inicio, lim.inicio);
  }
});

test("revisão: teto da refeição igual ao CHECK do banco (2500 g de carboidrato, 1000 g de gordura), com mensagem clara", async () => {
  const { TETO_MACROS_REFEICAO, foraDoTetoMacros } = await import("../src/comida-macros.ts");
  assert.deepEqual(TETO_MACROS_REFEICAO, { carb: 2500, gord: 1000 });
  assert.equal(foraDoTetoMacros({ carb: 2500, gord: 1000 }), null);
  assert.equal(foraDoTetoMacros({ carb: null, gord: undefined }), null);
  assert.match(foraDoTetoMacros({ carb: 2700 }, "Lanche")!, /Lanche.*2\.700 g de carboidrato.*2\.500 g/);
  assert.match(foraDoTetoMacros({ gord: 1200 })!, /1\.200 g de gordura.*1\.000 g/);
});
