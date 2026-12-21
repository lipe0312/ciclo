// #358 item 6: a transcrição pode responder 429 cota_global; o app diz isso (e não "Não deu certo") e passa a usar o navegador. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mensagemVoz, usaNavegadorDepois } from "../src/lib/voz/mensagem.ts";

test("cota_global: mensagem própria, sem a genérica de erro", () => {
  const m = mensagemVoz("cota_global");
  assert.match(m, /limite grátis de hoje/);
  assert.match(m, /amanhã/);
  assert.doesNotMatch(m, /^Não deu certo/);
});

test("cota_global e falhas do servidor passam a usar o reconhecimento do navegador na próxima vez", () => {
  for (const c of ["cota_global", "sem_servidor", "falha_modelo"]) assert.equal(usaNavegadorDepois(c), true, c);
  for (const c of ["rede", "permissao", "audio_vazio"]) assert.equal(usaNavegadorDepois(c), false, c);
});

test("os outros códigos seguem a mensagem do core", () => {
  assert.match(mensagemVoz("rede"), /Sem conexão para transcrever/);
  assert.match(mensagemVoz("qualquer_outro"), /Não deu certo/);
});
