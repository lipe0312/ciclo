// #172 Anti-abuso distribuído: limite global no convite e no Google, espera que dobra por alvo e mensagem única do convite.
import { test } from "node:test";
import assert from "node:assert/strict";
import { AUTH_GLOBAL, AUTH_GLOBAL_TURNSTILE_X, ESPERA_ALVO, INVITE_MSG, esperaAlvoMs, esperaPorAlvo, falhasAlvoVigentes, globalAuth } from "../src/index.ts";

const T = 1_700_000_000_000;

test("limite global: convite 50/h e Google 100/h; no teto só com Turnstile, 10× fecha", () => {
  assert.deepEqual(AUTH_GLOBAL.convite, { max: 50, windowMs: 3_600_000 });
  assert.deepEqual(AUTH_GLOBAL.google, { max: 100, windowMs: 3_600_000 });
  assert.equal(globalAuth(49, AUTH_GLOBAL.convite), "livre");
  assert.equal(globalAuth(50, AUTH_GLOBAL.convite), "turnstile");
  assert.equal(globalAuth(50 * AUTH_GLOBAL_TURNSTILE_X - 1, AUTH_GLOBAL.convite), "turnstile");
  assert.equal(globalAuth(50 * AUTH_GLOBAL_TURNSTILE_X, AUTH_GLOBAL.convite), "fechado");
  assert.equal(globalAuth(100 * AUTH_GLOBAL_TURNSTILE_X, AUTH_GLOBAL.google), "fechado");
});

test("espera por alvo: 1 s, 2 s, 4 s… dobra a cada falha e para em 15 min", () => {
  assert.equal(esperaAlvoMs(0), 0);
  assert.deepEqual([1, 2, 3, 4, 5].map(esperaAlvoMs), [1000, 2000, 4000, 8000, 16000]);
  assert.equal(esperaAlvoMs(10), 512_000);
  assert.equal(esperaAlvoMs(11), ESPERA_ALVO.maxMs, "1024 s passaria de 15 min");
  assert.equal(esperaAlvoMs(1000), 15 * 60_000, "sem estouro com muitas falhas");
  assert.equal(ESPERA_ALVO.maxMs, 15 * 60_000);
});

test("esperaPorAlvo(falhas, ultimaEm, agora): conta a partir da última falha; 0 = livre", () => {
  assert.equal(esperaPorAlvo(0, null, T), 0, "sem falha, sem espera");
  assert.equal(esperaPorAlvo(1, T, T), 1000);
  assert.equal(esperaPorAlvo(1, T, T + 400), 600);
  assert.equal(esperaPorAlvo(1, T, T + 1000), 0, "a espera acabou");
  assert.equal(esperaPorAlvo(3, T, T + 1000), 3000);
  assert.equal(esperaPorAlvo(50, T, T + 60_000), 14 * 60_000, "teto de 15 min");
  assert.equal(esperaPorAlvo(50, T, T + 15 * 60_000), 0, "nunca passa de 15 min: não tranca a vítima");
  assert.equal(esperaPorAlvo(2, T, T - 5000), 2000, "relógio para trás não aumenta a espera além do passo");
});

test("falhas do alvo zeram depois de 15 min sem falha (o sucesso zera no Worker, apagando a linha)", () => {
  assert.equal(falhasAlvoVigentes(4, T, T + 60_000), 4);
  assert.equal(falhasAlvoVigentes(4, T, T + 15 * 60_000), 0);
  assert.equal(falhasAlvoVigentes(4, null, T), 0);
  assert.equal(ESPERA_ALVO.decaiMs, 15 * 60_000);
});

test("convite: inexistente, usado e vencido têm UMA mensagem só (não diz qual é o caso)", () => {
  assert.equal(INVITE_MSG, "Este convite não vale mais. Peça um novo a quem te convidou.");
});
