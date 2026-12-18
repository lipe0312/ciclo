// #425 Estado da conversa da Comida (D-03 §2.5, §2.6 e §3): claro entra com Desfazer, vago vira prévia, "não lanchei" conta 0,
// "não reconheci" pergunta antes, e as 3 sugestões pelo contexto. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { decidirConversa, naoComiDetalhe, naoComiDoTexto, sugestoesConversa } from "../src/index.ts";

const claro = { conf: 0.9, conferir: false }, vago = { conf: 0.4, conferir: false }, absurdo = { conf: 0.9, conferir: true };

test("claro entra já (com Desfazer); vago vira prévia com Registrar e Ajustar", () => {
  assert.deepEqual(decidirConversa({ texto: "3 ovos e 2 pães", itens: [claro, claro], naoReconhecidos: [] }), { acao: "registrar" });
  assert.deepEqual(decidirConversa({ texto: "um pouco de arroz", itens: [claro, vago], naoReconhecidos: [] }), { acao: "previa" });
  assert.deepEqual(decidirConversa({ texto: "500 g de frango", itens: [absurdo], naoReconhecidos: [] }), { acao: "previa" }, "quantidade fora do plausível pede conferência");
  assert.deepEqual(decidirConversa({ texto: "arroz e uma coisa estranha", itens: [claro], naoReconhecidos: ["coisa estranha"] }), { acao: "previa" }, "o que não reconheci também é dúvida");
});

test("a regra da pessoa: sempre pede, nunca registra direto, só nas dúvidas é o padrão", () => {
  const c = { texto: "2 ovos", itens: [claro], naoReconhecidos: [] as string[] };
  assert.equal(decidirConversa(c).acao, "registrar", "padrão: só nas dúvidas");
  assert.equal(decidirConversa({ ...c, aprovacao: "so_duvidas" }).acao, "registrar");
  assert.equal(decidirConversa({ ...c, aprovacao: "sempre" }).acao, "previa");
  assert.equal(decidirConversa({ ...c, aprovacao: "nunca" }).acao, "registrar");
  assert.equal(decidirConversa({ ...c, itens: [vago], aprovacao: "nunca" }).acao, "registrar", "nunca: nem a dúvida segura");
  assert.equal(decidirConversa({ ...c, itens: [vago], aprovacao: "sempre" }).acao, "previa");
});

test("texto sem alimento reconhecido pergunta antes: \"Não reconheci: registrar assim mesmo?\"", () => {
  assert.deepEqual(decidirConversa({ texto: "bolo da vovó", itens: [], naoReconhecidos: ["bolo da vovo"] }), { acao: "nao_reconheci" });
  assert.deepEqual(decidirConversa({ texto: "   ", itens: [], naoReconhecidos: [] }), { acao: "vazio" });
});

test("\"não lanchei\" marca a refeição como não comi (conta 0), sem registrar comida", () => {
  assert.deepEqual(decidirConversa({ texto: "Não lanchei", itens: [], naoReconhecidos: [] }), { acao: "nao_comi", meal: "lanche" });
  assert.equal(naoComiDoTexto("não almocei hoje"), "almoco");
  assert.equal(naoComiDoTexto("Eu não jantei."), "jantar");
  assert.equal(naoComiDoTexto("não tomei café da manhã"), "cafe");
  assert.equal(naoComiDoTexto("sem ceia"), "ceia");
  assert.equal(naoComiDoTexto("não comi nada no lanche"), "lanche");
  assert.equal(naoComiDoTexto("não almocei, mas comi um lanche de whey"), null, "quem comeu outra coisa não é \"não comi\"");
  assert.equal(naoComiDoTexto("café sem açúcar"), null);
  assert.equal(naoComiDoTexto("não gosto de jantar tarde"), null);
});

test("\"não jantei ontem\" leva o dia citado (não marca o de hoje)", () => {
  assert.deepEqual(naoComiDetalhe("Não jantei ontem"), { meal: "jantar", dia: "ontem" });
  assert.deepEqual(naoComiDetalhe("não almocei hoje"), { meal: "almoco", dia: "hoje" });
  assert.deepEqual(naoComiDetalhe("não lanchei"), { meal: "lanche" });
  assert.deepEqual(decidirConversa({ texto: "não jantei ontem", itens: [], naoReconhecidos: [] }), { acao: "nao_comi", meal: "jantar", dia: "ontem" });
});

test("sugestões de hoje: refeição salva da hora, o que falta e \"Não X\" (no máximo 3)", () => {
  const s = sugestoesConversa({ ontem: false, refeicaoDaHora: "lanche", salvas: [{ id: "s1", nome: "Lanche de sempre", meal: "lanche" }, { id: "s2", nome: "Café padrão", meal: "cafe" }], faltaProt: 80, semRegistro: ["lanche"], tipico: false });
  assert.deepEqual(s.map((x) => x.texto), ["Lanche de sempre", "Faltam 80 g: o que como?", "Não lanchei"]);
  assert.deepEqual(s.map((x) => x.acao), ["salva", "falta", "nao_comi"]);
  assert.equal(s[0].salvaId, "s1");
  assert.equal(s[2].meal, "lanche");
});

test("sugestões de hoje sem refeição salva, sem falta e sem refeição passada: some o que não vale", () => {
  const s = sugestoesConversa({ ontem: false, refeicaoDaHora: "cafe", salvas: [], faltaProt: 0, semRegistro: [], tipico: false });
  assert.deepEqual(s, []);
  const s2 = sugestoesConversa({ ontem: false, refeicaoDaHora: "cafe", salvas: [{ id: "x", nome: "Marmita", meal: null }], faltaProt: 12.4, semRegistro: ["cafe", "almoco", "lanche"], tipico: true });
  assert.equal(s2.length, 3);
  assert.equal(s2[1].texto, "Faltam 12 g: o que como?");
  assert.equal(s2[2].texto, "Não tomei", "a refeição mais próxima da hora vem primeiro (texto curto, cabe em 390)");
  assert.equal(s2[2].rotulo, "Não tomei café", "a frase inteira vai no rótulo");
});

test("sugestões de ontem: mesmo da refeição de hoje, \"Esqueci\" e o dia típico", () => {
  const s = sugestoesConversa({ ontem: true, refeicaoDaHora: "lanche", salvas: [], faltaProt: 0, semRegistro: ["lanche", "ceia"], tipico: true, hoje: { meal: "cafe", texto: "2 ovos mexidos e café" } });
  assert.deepEqual(s.map((x) => x.texto), ["Igual a hoje", "Esqueci", "Igual ao típico"]);
  assert.deepEqual(s.map((x) => x.rotulo ?? x.texto), ["Mesmo café de hoje", "Esqueci o lanche", "Igual ao típico"], "a frase inteira fica no rótulo");
  assert.deepEqual(s.map((x) => x.acao), ["texto", "esqueci", "tipico"]);
  assert.equal(s[0].envia, "2 ovos mexidos e café");
  assert.equal(s[1].meal, "lanche");
  const sem = sugestoesConversa({ ontem: true, refeicaoDaHora: "lanche", salvas: [], faltaProt: 0, semRegistro: [], tipico: false });
  assert.deepEqual(sem, []);
});
