// #358 item 6: a transcrição pode responder 429 cota_global; o app diz isso (e não "Não deu certo") e passa a usar o navegador
// até virar o dia UTC. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { aoFalharTranscricao, memoriaDoServidor, mensagemVoz, usaNavegadorDepois } from "../src/lib/voz/mensagem.ts";

const DIA = Date.UTC(2026, 10, 5, 12);

test("cota_global: mensagem que vale para limite do dia e para falta de espaço (não promete 'amanhã')", () => {
  const m = mensagemVoz("cota_global");
  assert.match(m, /limite grátis/);
  assert.doesNotMatch(m, /amanhã/);
  assert.doesNotMatch(m, /^Não deu certo/);
});

test("cota_global e falhas do servidor passam ao navegador; os outros códigos não", () => {
  for (const c of ["cota_global", "sem_servidor", "falha_modelo"]) assert.equal(usaNavegadorDepois(c), true, c);
  for (const c of ["rede", "permissao", "audio_vazio"]) assert.equal(usaNavegadorDepois(c), false, c);
  assert.match(mensagemVoz("rede"), /Sem conexão para transcrever/);
});

test("pelo catch da transcrição: depois do 429 a próxima gravação usa o navegador; no dia seguinte volta ao servidor", () => {
  const mem = memoriaDoServidor();
  assert.equal(mem.falhou(DIA), false, "antes de falhar usa o servidor");
  const msg = aoFalharTranscricao("cota_global", mem, DIA);
  assert.match(msg, /limite grátis/);
  assert.equal(mem.falhou(DIA + 3_600_000), true, "no mesmo dia: navegador");
  assert.equal(mem.falhou(DIA + 86_400_000), false, "dia UTC seguinte: servidor de novo");
});

test("falha_modelo também avisa o uso do navegador; erro de rede não marca nada", () => {
  const mem = memoriaDoServidor();
  assert.match(aoFalharTranscricao("falha_modelo", mem, DIA), /Na próxima vez uso o reconhecimento do navegador/);
  const mem2 = memoriaDoServidor();
  aoFalharTranscricao("rede", mem2, DIA);
  assert.equal(mem2.falhou(DIA), false);
});
