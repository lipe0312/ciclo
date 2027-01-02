// #763 Comida: alimento próprio, valores escritos no texto, teto visível, erro de digitação, marca ignorada e "um pão e meio".
// Cada frase citada na issue é um caso aqui. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { alimentoProprio, decidirConversa, estimarComBase, estimateFood, faltaHoje, lerQuantidades, origemDoRegistro, validarProprio } from "../src/index.ts";
import { estimarItens, interpretarPorcoes } from "../src/porcoes.ts";

const ler = (t: string, base: Parameters<typeof estimarItens>[1] = []) => estimarItens(t, base, []);
const um = (t: string, base: Parameters<typeof estimarItens>[1] = []) => { const e = ler(t, base); assert.equal(e.itens.length, 1, `${t}: ${JSON.stringify(e)}`); return e.itens[0]; };
const proprio = (d: Record<string, unknown>, key = "meu-a1") => { const v = validarProprio(d); assert.ok(v.ok, JSON.stringify(v)); return alimentoProprio(key, v.dados); };
const COXINHA = () => proprio({ nome: "Coxinha", kcal: 260, prot: 9 });

// ---------- 1. alimento próprio ----------
test("alimento próprio: cadastrado com nome, kcal e proteína, passa a ser reconhecido (app e servidor)", () => {
  assert.deepEqual(ler("coxinha").naoReconhecidos, ["coxinha"], "antes do cadastro não reconhece");
  const i = um("coxinha", [COXINHA()]);
  assert.deepEqual([i.kcal, i.prot, i.nome, i.origem, i.g], [260, 9, "Coxinha", "informado", null]);
  assert.equal(um("2 coxinhas", [COXINHA()]).kcal, 520);
  const s = estimarComBase("2 coxinhas", [COXINHA()]);
  assert.deepEqual([s.kcal, s.prot, s.carb, s.gord], [520, 18, null, null], "sem carbo/gordura no rótulo = sem o dado, nunca zero");
});
test("alimento próprio: nome composto, com 'de' e 'com', não é partido nem confundido com o comum", () => {
  const barra = proprio({ nome: "Barra de proteína", kcal: 190, prot: 15, carb: 20, gord: 6, g: 60 });
  const i = um("1 barra de proteina", [barra]);
  assert.deepEqual([i.kcal, i.prot, i.g], [190, 15, 60]);
  assert.equal(um("120 g de barra de proteína", [barra]).kcal, 380, "peso conhecido: gramas valem");
  const marmita = proprio({ nome: "Arroz com frango da firma", kcal: 600, prot: 35 }, "meu-b2");
  assert.equal(um("arroz com frango da firma", [marmita]).kcal, 600);
  const leite = proprio({ nome: "Leite Ninho", kcal: 150, prot: 7 }, "meu-c3");
  const l = um("leite ninho", [leite]);
  assert.deepEqual([l.kcal, l.ignorado ?? null], [150, null], "cadastrou a marca: não diz que ignorou");
  assert.equal(estimarComBase("barra de proteina e 2 ovos", [barra]).kcal, 190 + 146);
});
test("alimento próprio: peso desconhecido não inventa gramas; valores validados", () => {
  const i = um("200 g de coxinha", [COXINHA()]);
  assert.deepEqual([i.kcal, i.g, i.conferir], [260, null, true]);
  assert.equal(um("marmitao", [proprio({ nome: "Marmitão", kcal: 1500, prot: 90 })]).kcal, 1500);
  for (const d of [{ nome: "", kcal: 1, prot: 1 }, { nome: "x", kcal: 1, prot: 1 }, { nome: "123", kcal: 1, prot: 1 }, { nome: "Bolo", kcal: -1, prot: 1 }, { nome: "Bolo", kcal: 1 }, { nome: "Bolo", kcal: 9000, prot: 1 }, { nome: "Bolo", kcal: 500, prot: 1, g: 10 }])
    assert.equal(validarProprio(d).ok, false, JSON.stringify(d));
});
test("alimento próprio fica fora das sugestões de proteína (o MCP só nomeia a base comum)", () => {
  const f = faltaHoje({ kcal: 2000, protein: 100 }, { kcal: 0, prot: 0 }, [proprio({ nome: "Shake da casa", kcal: 200, prot: 40 })]);
  assert.ok(f.sugestoes.every((s) => s.itens.every((x) => !x.key.startsWith("meu-"))));
});

// ---------- 2. valor no texto ----------
test("'coxinha 250 kcal 8 g de proteína' usa os números informados", () => {
  for (const t of ["coxinha 250 kcal 8 g de proteína", "coxinha 250 kcal e 8 g de proteína", "coxinha, 250 kcal, 8g proteina", "coxinha com 250 calorias e 8 g de proteína"]) {
    const e = ler(t);
    assert.deepEqual([e.kcal, e.prot, e.itens.length, e.naoReconhecidos], [250, 8, 1, []], t);
    assert.equal(e.itens[0].nome, "Coxinha");
    assert.equal(e.itens[0].origem, "informado");
    const s = estimarComBase(t, []);
    assert.deepEqual([s.kcal, s.prot], [250, 8], `servidor: ${t}`);
    assert.deepEqual(estimateFood(t), { kcal: 250, prot: 8 }, `estimativa antiga: ${t}`);
  }
});
test("'frango 300 kcal' usa 300 kcal, não 12 filés", () => {
  const i = um("frango 300 kcal");
  assert.deepEqual([i.kcal, i.conferir, i.origem, i.g], [300, false, "informado", null]);
  assert.ok(i.prot > 40 && i.prot < 75, `proteína proporcional da base: ${i.prot}`);
  assert.equal(estimarComBase("frango 300 kcal", []).kcal, 300);
  assert.equal(estimateFood("frango 300 kcal").kcal, 300);
  const q = um("200 g de frango 300 kcal");
  assert.deepEqual([q.kcal, q.g], [300, 200]);
  const dois = ler("coxinha 250 kcal e 2 ovos");
  assert.deepEqual([dois.itens.length, dois.kcal], [2, 250 + 146]);
  assert.equal(um("whey 30 g de proteína").prot, 30);
  assert.equal(um("30 g de whey protein").g, 30, "'protein' do whey não é valor informado");
  assert.deepEqual(ler("200 g de proteina de soja").naoReconhecidos, ["200 g proteina soja"], "proteína de soja é o alimento, não um valor");
  assert.equal(um("almoço: coxinha, 250 kcal").nome, "Coxinha");
});

// ---------- 3. teto visível ----------
test("'20 ovos' pede conferência em vez de cortar para 12", () => {
  const i = um("20 ovos");
  assert.deepEqual([i.qtd, i.g, i.kcal, i.conferir, i.acima], [20, 1000, 1460, true, true]);
  assert.match(i.suposicoes.join(" "), /confira a quantidade/i);
  assert.equal(estimarComBase("20 ovos", []).kcal, 1460);
  assert.equal(estimateFood("20 ovos").kcal, 1400);
  const d = decidirConversa({ texto: "20 ovos", itens: [i], naoReconhecidos: [], aprovacao: "nunca" });
  assert.equal(d.acao, "previa", "nem com 'Nunca' entra sem ver");
  const kg = um("3 kg de arroz");
  assert.deepEqual([kg.g, kg.acima], [2000, true]);
  assert.match(kg.suposicoes.join(" "), /2\.000 g/);
  assert.equal(um("12 ovos").acima, undefined);
});

// ---------- 4. erro de digitação ----------
test("'arros' e 'banan' sugerem o parecido e nunca trocam sozinhos", () => {
  for (const [t, para, certo] of [["arros", "arroz", "arroz"], ["banan", "banana", "banana"], ["2 ovos e banan", "banana", "2 ovos e banana"], ["Um prato de Arros", "arroz", "Um prato de arroz"], ["feijap", "feijão", "feijão"]] as const) {
    const e = ler(t);
    assert.deepEqual(e.sugestoes.map((s) => [s.para, s.texto]), [[para, certo]], t);
    assert.ok(e.itens.every((i) => i.key !== "arroz" && i.key !== "banana" && i.key !== "feijao"), `${t}: não entrou sozinho`);
  }
  for (const t of ["coxinha", "barra de proteina", "pera", "melao", "arroz", "leite ninho", "xyz"]) assert.deepEqual(ler(t).sugestoes, [], t);
  assert.equal(ler("coxina", [COXINHA()]).sugestoes[0].para, "Coxinha");
  assert.equal(decidirConversa({ texto: "2 ovos e banan", itens: [um("2 ovos")], naoReconhecidos: ["banan"], aprovacao: "nunca", pedeConfirmacao: true }).acao, "previa");
  const p = interpretarPorcoes({ texto: "arros", hoje: "2026-03-10", hora: 12 });
  assert.match(p.duvidas.join(" "), /você quis dizer "arroz"/);
  assert.equal(p.total.kcal, 0);
});

// ---------- 5. marca ignorada ----------
test("'leite ninho' e 'iogurte danone grego': diz que contou o alimento comum", () => {
  for (const [t, fora, comum] of [["leite ninho", "ninho", "leite"], ["iogurte danone grego", "danone grego", "iogurte"]] as const) {
    const i = um(t);
    assert.equal(i.ignorado, fora, t);
    assert.ok(i.suposicoes.some((s) => s.includes(comum) && s.includes("comum") && s.includes(fora.split(" ")[0])), i.suposicoes.join(" | "));
    assert.equal(decidirConversa({ texto: t, itens: [i], naoReconhecidos: [] }).acao, "previa");
    assert.ok(interpretarPorcoes({ texto: t, hoje: "2026-03-10", hora: 12 }).suposicoes.some((s) => s.includes(fora.split(" ")[0])));
  }
  for (const t of ["comi um arroz com feijão delicioso lá no trabalho", "frango grelhado", "2 ovos mexidos", "peito de frango", "banana prata", "pão francês", "leite integral", "1 copo de leite gelado", "3 fatias de pizza de frango", "2 colheres de arroz branco", "um pratão de macarrão", "comi 2 ovos no café da manhã", "um pouco de queijo minas", "strogonoff de frango", "de sobremesa uma banana", "no jantar teve strogonoff de frango da minha mãe", "comi 3 ovos logo depois do treino", "só um iogurte antes de sair", "bebi um copo de leite quando acordei", "acabei comendo 2 fatias de pizza", "peguei uma fatia de queijo na geladeira", "2 ovos fritos na frigideira", "arroz e frango na marmita", "frango na airfryer"])
    for (const i of ler(t).itens) assert.equal(i.ignorado, undefined, `${t}: ${i.ignorado}`);
});

// ---------- 6. origem do número ----------
test("origem: valor informado pela pessoa é dela, não '≈ estimativa'", () => {
  const f = { via: null, source: "local" as const, manual: false, text: "coxinha 250 kcal", kcal: 250 };
  assert.equal(origemDoRegistro(f, ler(f.text).itens), "informado-sem-prot", "a proteína não foi escrita");
  assert.equal(origemDoRegistro({ ...f, text: "coxinha", kcal: 260 }, ler("coxinha", [COXINHA()]).itens), "informado");
  assert.equal(origemDoRegistro({ ...f, manual: true, text: "arroz", kcal: 500 }, []), "ajuste");
  assert.equal(origemDoRegistro({ ...f, text: "arroz", kcal: 192 }, ler("arroz").itens), "estimativa");
  assert.equal(origemDoRegistro({ ...f, text: "coxinha 250 kcal e 2 ovos", kcal: 396 }, ler("coxinha 250 kcal e 2 ovos").itens), "estimativa", "parte estimada");
  assert.equal(origemDoRegistro({ ...f, kcal: 999 }, ler(f.text).itens), "estimativa", "o número gravado não é o escrito");
});

// ---------- 7. "um pão e meio" ----------
test("'um pão e meio' conta 1,5", () => {
  for (const [t, q] of [["um pão e meio", 1.5], ["2 pães e meio", 2.5], ["uma banana e meia", 1.5], ["um copo e meio de leite", 1.5]] as const) {
    const i = um(t);
    assert.equal(i.qtd, q, t);
    assert.deepEqual(ler(t).naoReconhecidos, [], t);
  }
  assert.equal(estimateFood("um pão e meio").kcal, 210);
  assert.equal(lerQuantidades("um pao e meio e um ovo"), "1.5 pao e um ovo");
  assert.deepEqual(ler("um pao e meio copo de leite").itens.map((i) => i.qtd), [1, 0.5]);
  assert.deepEqual(ler("um pão e meia banana").itens.map((i) => i.qtd), [1, 0.5]);
  assert.equal(lerQuantidades("arroz 200 g e meio"), "arroz 200 g e meio", "peso não ganha meio grama");
});
