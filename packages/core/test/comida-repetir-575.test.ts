// #575 Repetir hoje o que se come sempre: "Igual a ontem", combinação mais frequente (14 dias, a partir de 3) e "Salvar como refeição?".
import { test } from "node:test";
import assert from "node:assert/strict";
import { igualAOntem, maisFrequente, repeticoesIguais, sugerirSalvar } from "../src/comida-repetir.ts";
import type { RegistroRefeicao } from "../src/comida-repetir.ts";
import { sugestoesConversa } from "../src/comida-conversa-estado.ts";
import type { EntradaSugestoes } from "../src/comida-conversa-estado.ts";

const HOJE = "2026-12-20";
const r = (date: string, meal: RegistroRefeicao["meal"], text: string, kcal = 400, prot = 30): RegistroRefeicao => ({ date, meal, text, kcal, prot });
const base = (extra: Partial<EntradaSugestoes> = {}): EntradaSugestoes =>
  ({ ontem: false, refeicaoDaHora: "almoco", salvas: [], faltaProt: 0, semRegistro: [], tipico: false, ...extra });

test("igual a ontem: só a mesma refeição de ontem, com os itens somados", () => {
  const regs = [r("2026-12-19", "almoco", "arroz e frango", 600, 45), r("2026-12-19", "almoco", "salada", 50, 2), r("2026-12-19", "jantar", "sopa"), r("2026-12-18", "almoco", "macarrão")];
  const x = igualAOntem(regs, HOJE, "almoco");
  assert.deepEqual(x, { meal: "almoco", texto: "arroz e frango, salada", kcal: 650, prot: 47 });
  assert.equal(igualAOntem(regs, HOJE, "cafe"), null);
  assert.equal(igualAOntem([r(HOJE, "almoco", "hoje")], HOJE, "almoco"), null);
});

test("mais frequente: só a partir de 3 repetições iguais nos últimos 14 dias; texto igual com outra caixa ou acento conta junto", () => {
  const tres = [r("2026-12-19", "cafe", "2 ovos e pão"), r("2026-12-17", "cafe", "2 Ovos e Pão"), r("2026-12-12", "cafe", "2 ovos e pao"), r("2026-12-10", "cafe", "iogurte")];
  const x = maisFrequente(tres, HOJE, "cafe");
  assert.equal(x?.vezes, 3);
  assert.equal(x?.texto, "2 ovos e pão", "mostra a escrita mais recente");
  assert.equal(maisFrequente(tres.slice(0, 2), HOJE, "cafe"), null, "2 vezes não basta");
  assert.equal(maisFrequente(tres, HOJE, "almoco"), null, "outra refeição");
});

test("mais frequente: fora da janela de 14 dias e o dia de hoje não contam", () => {
  const velhas = [r("2026-12-06", "cafe", "pão"), r("2026-12-05", "cafe", "pão"), r("2026-12-04", "cafe", "pão"), r(HOJE, "cafe", "pão")];
  assert.equal(maisFrequente(velhas, HOJE, "cafe"), null);
  const noLimite = [r("2026-12-07", "cafe", "pão"), r("2026-12-08", "cafe", "pão"), r("2026-12-09", "cafe", "pão")];
  assert.equal(maisFrequente(noLimite, HOJE, "cafe")?.vezes, 3);
});

test("mais frequente: entre duas combinações vence a de mais vezes, e empate vai para a mais recente", () => {
  const regs = [r("2026-12-19", "jantar", "sopa"), r("2026-12-18", "jantar", "omelete"), r("2026-12-17", "jantar", "omelete"), r("2026-12-16", "jantar", "omelete"), r("2026-12-15", "jantar", "sopa"), r("2026-12-14", "jantar", "sopa"), r("2026-12-13", "jantar", "sopa")];
  assert.equal(maisFrequente(regs, HOJE, "jantar")?.texto, "sopa", "4 vezes contra 3");
  assert.equal(maisFrequente(regs.slice(0, 6), HOJE, "jantar")?.texto, "sopa", "3 contra 3: a mais recente");
});

test("mais frequente: refeição sem texto ou sem refeição não entra", () => {
  const regs = [r("2026-12-19", null, "pão"), r("2026-12-18", null, "pão"), r("2026-12-17", null, "pão"), r("2026-12-19", "cafe", "  ")];
  assert.equal(maisFrequente(regs, HOJE, "cafe"), null);
});

test("repetições iguais contam hoje e os 13 dias anteriores; sugestão de salvar vem na 3ª e some se já está salva", () => {
  const regs = [r(HOJE, "almoco", "arroz e frango"), r("2026-12-18", "almoco", "Arroz e frango"), r("2026-12-11", "almoco", "arroz e frango"), r("2026-12-01", "almoco", "arroz e frango")];
  assert.equal(repeticoesIguais(regs, HOJE, "almoco"), 3);
  assert.deepEqual(sugerirSalvar(regs, HOJE, "almoco", []), { texto: "arroz e frango", vezes: 3, kcal: 400, prot: 30 }, "leva os números de hoje para a refeição salva");
  assert.equal(sugerirSalvar(regs, HOJE, "almoco", ["ARROZ e frango"]), null, "já salva (mesmo texto, outra caixa)");
  assert.equal(sugerirSalvar(regs.slice(0, 2), HOJE, "almoco", []), null, "só 2 vezes");
  assert.equal(sugerirSalvar(regs.slice(1), HOJE, "almoco", []), null, "sem registro de hoje não pergunta");
});

test("chips de hoje: sem ontem e sem frequência, nada muda (salva, faltam, não comi)", () => {
  const s = sugestoesConversa(base({ salvas: [{ id: "s1", nome: "Marmita", meal: "almoco" }], faltaProt: 40, semRegistro: ["almoco"] }));
  assert.deepEqual(s.map((x) => x.acao), ["salva", "falta", "nao_comi"]);
});

test("chips de hoje: com ontem aparece 'Igual a ontem · refeição' primeiro e leva o texto; não grava (acao repetir)", () => {
  const s = sugestoesConversa(base({ repetirOntem: { meal: "almoco", texto: "arroz e frango" }, faltaProt: 40 }));
  assert.equal(s[0].acao, "repetir");
  assert.equal(s[0].texto, "Ontem · Almoço");
  assert.equal(s[0].envia, "arroz e frango");
  assert.equal(s[0].meal, "almoco");
  assert.match(s[0].rotulo!, /^Igual a ontem · Almoço/);
  assert.equal(s[1].acao, "falta");
});

test("chips de hoje: frequência abaixo de 3 não gera chip; a partir de 3 vem depois de ontem", () => {
  const dois = sugestoesConversa(base({ repetirOntem: { meal: "almoco", texto: "arroz" }, frequente: { meal: "almoco", texto: "macarrão", vezes: 2 } }));
  assert.deepEqual(dois.map((x) => x.texto), ["Ontem · Almoço"], "vezes: 2 não vira chip, nem que a tela o passe");
  const sem = sugestoesConversa(base({ repetirOntem: { meal: "almoco", texto: "arroz" } }));
  assert.deepEqual(sem.map((x) => x.texto), ["Ontem · Almoço"]);
  const com = sugestoesConversa(base({ repetirOntem: { meal: "almoco", texto: "arroz" }, frequente: { meal: "almoco", texto: "macarrão com carne", vezes: 4 } }));
  assert.deepEqual(com.map((x) => x.acao), ["repetir", "repetir"]);
  assert.equal(com[1].texto, "De sempre · Almoço");
  assert.match(com[1].rotulo!, /4 vezes/);
  assert.equal(com[1].envia, "macarrão com carne");
});

test("chips de hoje: a combinação frequente igual à de ontem (ou à salva) não repete o chip", () => {
  const igual = sugestoesConversa(base({ repetirOntem: { meal: "almoco", texto: "Arroz e frango" }, frequente: { meal: "almoco", texto: "arroz e frango", vezes: 5 } }));
  assert.deepEqual(igual.map((x) => x.texto), ["Ontem · Almoço"]);
});

test("chips de hoje: mais de 3 disputando — ontem, frequente, salva da hora; faltam e não comi ficam de fora", () => {
  const s = sugestoesConversa(base({
    repetirOntem: { meal: "almoco", texto: "arroz e frango" }, frequente: { meal: "almoco", texto: "macarrão", vezes: 3 },
    salvas: [{ id: "s1", nome: "Marmita", meal: "almoco" }], faltaProt: 50, semRegistro: ["almoco"],
  }));
  assert.equal(s.length, 3);
  assert.deepEqual(s.map((x) => x.acao), ["repetir", "repetir", "salva"]);
});

test("chips de ontem não ganham os de repetição", () => {
  const s = sugestoesConversa(base({ ontem: true, repetirOntem: { meal: "almoco", texto: "arroz" }, frequente: { meal: "almoco", texto: "x", vezes: 4 }, tipico: true }));
  assert.deepEqual(s.map((x) => x.texto), ["Igual ao típico"]);
});

test("a frequência vale pelo conjunto de itens: 'arroz' + 'feijão' em linhas é o mesmo que 'arroz, feijão' (E)", () => {
  const regs = [r("2026-12-19", "almoco", "arroz"), r("2026-12-19", "almoco", "feijão"), r("2026-12-18", "almoco", "arroz, feijão"), r("2026-12-17", "almoco", "Feijão e arroz")];
  const x = maisFrequente(regs, HOJE, "almoco");
  assert.equal(x?.vezes, 3);
  assert.equal(repeticoesIguais([...regs, r(HOJE, "almoco", "arroz e feijão")], HOJE, "almoco"), 4);
});

test("'Não lembro (estimativa)' não entra em ontem nem na frequência (F)", () => {
  const nl = "Não lembro (estimativa)";
  assert.equal(igualAOntem([r("2026-12-19", "almoco", nl)], HOJE, "almoco"), null);
  assert.equal(maisFrequente([r("2026-12-19", "almoco", nl), r("2026-12-18", "almoco", nl), r("2026-12-17", "almoco", nl)], HOJE, "almoco"), null);
});

test("o texto juntado nunca passa do limite da API (G)", () => {
  const longo = "x".repeat(1100);
  const x = igualAOntem([r("2026-12-19", "almoco", longo), r("2026-12-19", "almoco", longo)], HOJE, "almoco");
  assert.ok(x && x.texto.length <= 2000, String(x?.texto.length));
});
