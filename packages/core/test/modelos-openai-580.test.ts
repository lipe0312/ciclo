// #580 Modelos da OpenAI que saem: padrão novo, troca na hora de usar e trava de custo com o preço novo.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  OPENAI_MODELO_PADRAO, OPENAI_PRECO, PRECO_DESCONHECIDO, configOpenai, custoUsd, filtrarModelos, modeloEmUso, modeloPadrao, modelosDaChave,
  parametrosOpenaiServidor, precoModelo, saidaOpenai, textoModeloSaiu, textoEsforco,
  PRECO_IA_DESCONHECIDO, parametrosModelo, recusouModelo,
} from "../src/index.ts";
import { validarPrefPedidoIa } from "../src/ia-pedidos.ts";

const SAEM = ["gpt-4o", "gpt-4o-mini-2024-07-18", "gpt-4.1", "gpt-4.1-mini", "gpt-4.1-nano", "gpt-5", "gpt-5-mini", "gpt-5-nano", "gpt-5.1", "gpt-5.4-nano", "o3", "o3-mini", "o4-mini"];

test("o padrão está em vigor, é o mais barato da tabela e nenhum aceito tem data de saída", () => {
  assert.equal(saidaOpenai(OPENAI_MODELO_PADRAO), null);
  const p = OPENAI_PRECO[OPENAI_MODELO_PADRAO];
  for (const [id, x] of Object.entries(OPENAI_PRECO)) { assert.equal(saidaOpenai(id), null, id); assert.ok(p.in <= x.in && p.out <= x.out, id); }
  assert.equal(saidaOpenai("gpt-4.1-mini"), "2027-01-14"); assert.equal(saidaOpenai("constructor"), null);
});

test("OPENAI_MODEL com modelo que sai cai no padrão; o preço da reserva é o do modelo chamado", () => {
  for (const id of SAEM) {
    const c = configOpenai({ OPENAI_API_KEY: "sk-ficticia", OPENAI_MAX_USD: "2", OPENAI_MODEL: id });
    assert.ok(c.ligado && c.modelo === OPENAI_MODELO_PADRAO, id);
  }
  assert.equal(custoUsd("gpt-6-luna", { prompt_tokens: 1_000_000, completion_tokens: 1_000_000 }), 0.6);
  assert.equal(custoUsd("gpt-novo", { prompt_tokens: 1_000_000 }), PRECO_DESCONHECIDO.in);
  assert.deepEqual(precoModelo("openai", "gpt-5.4-mini-2026-03-17"), { in: 0.75, out: 4.5 });
});

test("chave do servidor: sem raciocínio e sem temperatura, com a saída no limite que o teto reserva", () => {
  assert.deepEqual(parametrosOpenaiServidor("gpt-6-luna", 800), { model: "gpt-6-luna", max_completion_tokens: 800, reasoning_effort: "none" });
  assert.deepEqual(parametrosOpenaiServidor("gpt-novo", 800), { model: "gpt-novo", max_completion_tokens: 800 });
});

const HOJE = "2026-12-23", DEPOIS = "2027-01-14";
const uso = (salvo: string | null, lista: string[], hoje = HOJE) => modeloEmUso("openai", salvo, lista, hoje);

test("chave sem o substituto na lista: o modelo escolhido vale até a data; no dia da saída, troca", () => {
  assert.deepEqual(uso("gpt-4.1-mini", ["gpt-4.1-mini"]), { modelo: "gpt-4.1-mini", saiu: { id: "gpt-4.1-mini", em: "2027-01-14", trocou: false, confirmado: true, maisCaro: false } });
  assert.equal(uso("gpt-4.1-mini", ["gpt-4.1-mini", "gpt-5.4"]).modelo, "gpt-4.1-mini", "não pula para um mais caro");
  assert.equal(uso("gpt-4.1-mini", ["gpt-4.1-mini"], "2027-01-13").modelo, "gpt-4.1-mini");
  assert.deepEqual(uso("gpt-4.1-mini", ["gpt-4.1-mini"], DEPOIS), { modelo: "gpt-6-luna", saiu: { id: "gpt-4.1-mini", em: "2027-01-14", trocou: true, confirmado: false, maisCaro: false } });
  assert.deepEqual(uso("gpt-4.1-mini", ["gpt-4.1-mini", "gpt-6-luna"]), { modelo: "gpt-6-luna", saiu: { id: "gpt-4.1-mini", em: "2027-01-14", trocou: true, confirmado: true, maisCaro: false } });
  assert.equal(uso("gpt-5-mini", ["gpt-5-mini"]).modelo, "gpt-6-luna", "já saiu: não há o que esperar");
  assert.equal(uso("gpt-4.1-mini", ["gpt-5.4-mini", "gpt-5.4"], DEPOIS).modelo, "gpt-5.4-mini", "lista nova sem o substituto: o mais barato dela");
});

test("na data de saída, a chave que não tem o substituto usa o mais barato em vigor dela e avisa o custo", () => {
  const u = uso("gpt-4.1-mini", ["gpt-5.4", "gpt-5.5", "gpt-4.1-mini"], DEPOIS);
  assert.deepEqual(u, { modelo: "gpt-5.4", saiu: { id: "gpt-4.1-mini", em: "2027-01-14", trocou: true, confirmado: true, maisCaro: true } });
  assert.match(textoModeloSaiu(u.saiu!, u.modelo!), /já usa o gpt-5\.4, que pode custar mais/);
  assert.equal(uso("gpt-5-mini", ["gpt-5-mini", "gpt-5.4-mini"]).modelo, "gpt-5.4-mini");
  assert.equal(uso("gpt-5-mini", ["gpt-5-mini", "gpt-5.4-mini"]).saiu?.maisCaro, true, "compara com o preço que ele tinha");
  assert.equal(uso("gpt-4o", ["gpt-4o", "gpt-5.4-mini"], DEPOIS).saiu?.maisCaro, false);
  assert.doesNotMatch(textoModeloSaiu(uso("gpt-4o", ["gpt-4o", "gpt-6-luna"]).saiu!, "gpt-6-luna"), /custar mais/);
});

test("versão com data própria de saída: gpt-4o-2024-05-13 já foi desligada, as outras do gpt-4o ainda não", () => {
  assert.equal(saidaOpenai("gpt-4o-2024-05-13"), "2026-10-23"); assert.equal(saidaOpenai("gpt-4o-2024-08-06"), "2027-01-14");
  assert.deepEqual(precoModelo("openai", "gpt-4o-2024-05-13"), PRECO_IA_DESCONHECIDO);
  assert.deepEqual(filtrarModelos("openai", ["gpt-4o-2024-05-13", "gpt-4o-2024-08-06"], HOJE).map((m) => m.id), ["gpt-4o-2024-08-06"]);
  assert.equal(uso("gpt-4o-2024-05-13", ["gpt-4o-2024-05-13"]).modelo, "gpt-6-luna");
});

test("modelo fora da tabela e sem data (gpt-5.3): avisa e usa o mais barato em vigor da chave", () => {
  assert.deepEqual(uso("gpt-5.3", ["gpt-5.3", "gpt-5.6-terra", "gpt-5.4", "gpt-5.6-luna"]), { modelo: "gpt-5.6-luna", saiu: { id: "gpt-5.3", em: null, trocou: true, confirmado: true, maisCaro: true } });
  assert.equal(uso("gpt-5.2-mini", ["gpt-5.2-mini", "gpt-4.1-mini"]).modelo, "gpt-4.1-mini", "nenhum em vigor: o que ainda responde");
  assert.deepEqual(uso("gpt-5.3", ["gpt-5.3"]).saiu, { id: "gpt-5.3", em: null, trocou: true, confirmado: false, maisCaro: false });
  assert.deepEqual(uso("gpt-5.4", ["gpt-5.4"]), { modelo: "gpt-5.4", saiu: null });
  assert.equal(uso("gpt-5.4", ["gpt-6-luna"]).saiu?.id, "gpt-5.4", "sumiu da lista atualizada: avisa");
  assert.equal(uso("gpt-5.6", ["gpt-5.6"]).saiu, null, "alias oficial do gpt-5.6-sol");
  assert.deepEqual(uso(null, ["o3"]), { modelo: "gpt-6-luna", saiu: null });
  assert.deepEqual(uso(null, []), { modelo: null, saiu: null });
  assert.deepEqual(modeloEmUso("gemini", "gemini-2.5-flash", ["gemini-2.5-flash"], HOJE), { modelo: "gemini-2.5-flash", saiu: null });
});

test("o aviso só diz que já usa o novo quando a lista confirma", () => {
  const t = (salvo: string, lista: string[], hoje = HOJE) => { const u = uso(salvo, lista, hoje); return textoModeloSaiu(u.saiu!, u.modelo!); };
  assert.match(t("gpt-4.1-mini", ["gpt-4.1-mini", "gpt-6-luna"]), /14\/01\/2027\. Esta chave já usa o gpt-6-luna/);
  assert.match(t("gpt-5.3", ["gpt-5.4"]), /^O gpt-5\.3 não está mais.*já usa o gpt-5\.4/);
  const espera = t("gpt-4.1-mini", ["gpt-4.1-mini"]), semProva = t("gpt-4.1-mini", ["gpt-4.1-mini"], DEPOIS);
  assert.match(espera, /continua com ele.*Atualize a lista.*libere.*troque a chave/); assert.match(semProva, /vai tentar o gpt-6-luna/);
  for (const x of [espera, semProva]) assert.doesNotMatch(x, /já usa/);
});

test("lista e padrão: os que já saíram ficam fora; os de saída só aparecem em uso ou sem outro em vigor", () => {
  const ids = (salvo: string | null, l: string[], hoje = HOJE) => modelosDaChave("openai", salvo, l, hoje).map((m) => m.id);
  assert.deepEqual(filtrarModelos("openai", SAEM, "2027-04-01"), []);
  assert.deepEqual(filtrarModelos("openai", ["gpt-4.1-mini", "gpt-5-mini"], HOJE).map((m) => m.id), ["gpt-4.1-mini"], "chave restrita ainda pode ser cadastrada");
  assert.deepEqual(ids("gpt-5.4", ["gpt-5.4", "gpt-4.1-mini"]), ["gpt-5.4"]);
  assert.deepEqual(ids("gpt-4.1-mini", ["gpt-5.4", "gpt-4.1-mini"]), ["gpt-5.4", "gpt-4.1-mini"]);
  assert.deepEqual(ids("gpt-4.1-mini", ["gpt-4.1-mini"], DEPOIS), ["gpt-6-luna"]);
  assert.equal(modeloPadrao("openai", ["gpt-5.4-mini", "gpt-6-sol", "gpt-6-luna"], HOJE), "gpt-6-luna");
  assert.equal(modeloPadrao("openai", ["gpt-5.4", "gpt-5.6-terra", "gpt-5.6-luna", "gpt-4o-mini"], HOJE), "gpt-5.6-luna", "o mais barato, não o do meio");
  assert.equal(modeloPadrao("openai", ["gpt-4.1-mini", "gpt-4o"], HOJE), "gpt-4.1-mini");
});

test("modelo de saída em uso: preço de verdade no teto e os parâmetros dele", () => {
  assert.deepEqual(precoModelo("openai", "gpt-4.1-mini"), { in: 0.4, out: 1.6 });
  assert.deepEqual(precoModelo("openai", "gpt-5-mini"), PRECO_IA_DESCONHECIDO);
  assert.deepEqual(parametrosModelo("openai", "gpt-4.1-mini", "alto", 800, true), { model: "gpt-4.1-mini", max_completion_tokens: 800, temperature: 0.3 });
  assert.equal(parametrosModelo("openai", "gpt-5.1", "alto", 800, true).reasoning_effort, "high");
  assert.equal(parametrosModelo("openai", "gpt-5.4-nano", "alto", 800, true).reasoning_effort, "none");
});

test("ajuda do esforço conforme o modelo; recusa do modelo pelo código HTTP", () => {
  assert.match(textoEsforco("openai", "gpt-6-luna")!, /No Chat, o gpt-6-luna responde sem ele/);
  assert.equal(textoEsforco("openai", "gpt-5.2"), null); assert.equal(textoEsforco("anthropic", "claude-sonnet-5-5"), null);
  assert.match(textoEsforco("openai", "gpt-4.1-mini")!, /não tem ajuste/);
  assert.deepEqual([recusouModelo("openai", 404), recusouModelo("openai", 403), recusouModelo("gemini", 403), recusouModelo("openai", 500), recusouModelo("openai", 0)], [true, true, false, false, false]);
});

test("preferência por pedido já salva com modelo antigo continua legível", () => {
  assert.equal(validarPrefPedidoIa({ provedor: "openai", modelo: "gpt-4.1-mini" }).ok, true);
  assert.equal(validarPrefPedidoIa({ provedor: "openai", modelo: "gpt-4.1-mini" }, { openai: ["gpt-6-luna"] }).ok, false);
});
