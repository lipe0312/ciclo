// #580 Modelos da OpenAI que saem: padrão novo, troca na hora de usar e trava de custo com o preço novo.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  OPENAI_MODELO_PADRAO, OPENAI_PRECO, PRECO_DESCONHECIDO, configOpenai, custoUsd, filtrarModelos, modeloEmUso, modeloPadrao, modelosDaChave,
  parametrosOpenaiServidor, precoModelo, saidaOpenai, textoModeloSaiu,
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

test("chave da pessoa: modelo salvo que sai é trocado pelo padrão, com aviso; a lista antiga ganha o padrão", () => {
  for (const id of SAEM) {
    const u = modeloEmUso("openai", id, [id]);
    assert.equal(u.modelo, OPENAI_MODELO_PADRAO, id); assert.equal(u.saiu?.id, id);
  }
  assert.deepEqual(modelosDaChave("openai", ["gpt-4.1-mini", "gpt-5.4"]).map((m) => m.id), ["gpt-6-luna", "gpt-5.4"]);
  assert.deepEqual(modelosDaChave("openai", ["gpt-5.4"]).map((m) => m.id), ["gpt-5.4"], "lista nova: só o que a chave acessa");
  assert.deepEqual(modeloEmUso("openai", "gpt-5.4", ["gpt-5.4"]), { modelo: "gpt-5.4", saiu: null });
  assert.deepEqual(modeloEmUso("openai", null, ["o3"]), { modelo: "gpt-6-luna", saiu: null });
  assert.deepEqual(modeloEmUso("gemini", "gemini-2.5-flash", ["gemini-2.5-flash"]), { modelo: "gemini-2.5-flash", saiu: null });
  assert.match(textoModeloSaiu({ id: "gpt-4.1-mini", em: "2027-01-14" }, "gpt-6-luna"), /gpt-4\.1-mini na OpenAI: 14\/01\/2027.*gpt-6-luna/);
});

test("chave nova: os que saem não são oferecidos e o padrão é o do app", () => {
  assert.deepEqual(filtrarModelos("openai", SAEM), []);
  assert.equal(modeloPadrao("openai", ["gpt-5.4-mini", "gpt-6-sol", "gpt-6-luna"]), "gpt-6-luna");
  assert.equal(modeloPadrao("openai", ["gpt-5.4-mini", "gpt-6-sol"]), "gpt-5.4-mini");
});

test("preferência por pedido já salva com modelo antigo continua legível", () => {
  assert.equal(validarPrefPedidoIa({ provedor: "openai", modelo: "gpt-4.1-mini" }).ok, true);
  assert.equal(validarPrefPedidoIa({ provedor: "openai", modelo: "gpt-4.1-mini" }, { openai: ["gpt-6-luna"] }).ok, false);
});
