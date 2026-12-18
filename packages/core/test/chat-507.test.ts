// #507 Faixa dos pedidos no layout novo: cada pedido diz quais botões tem (Abrir, Aplicar, Cancelar) e só o 1º "Aplicar" da
// faixa é o botão principal (um .pri por cartão). Pedido respondido com propostas não tem "Aplicar": os cartões fazem isso. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { acoesDaFaixa } from "../src/chat.ts";

const ag = { id: "a", text: "quero ombro", status: "pendente" };
const resp = (id: string, change: unknown = { minutes: 30 }) => ({ id, text: "corta", status: "respondido", response: "Cortei.", change });

test("aguardando: Abrir e Cancelar, sem Aplicar", () => {
  assert.deepEqual(acoesDaFaixa([ag]), [{ abrir: true, aplicar: null, cancelar: true }]);
});

test("respondido com mudança: Aplicar principal só no 1º; os outros ficam secundários", () => {
  assert.deepEqual(acoesDaFaixa([ag, resp("r1"), resp("r2")]).map((a) => a.aplicar), [null, "pri", "sec"]);
});

test("respondido com propostas ou sem mudança: sem Aplicar (as propostas têm Aprovar)", () => {
  const comPropostas = resp("p", { propostas: [{ id: "x" }] });
  const semMudanca = { id: "s", text: "ok", status: "respondido", response: "Tudo certo." };
  assert.deepEqual(acoesDaFaixa([comPropostas, semMudanca, resp("r")]).map((a) => a.aplicar), [null, null, "pri"]);
});

test("erro: só Cancelar; lista vazia: nada", () => {
  assert.deepEqual(acoesDaFaixa([{ id: "e", text: "x", status: "erro" }]), [{ abrir: false, aplicar: null, cancelar: true }]);
  assert.deepEqual(acoesDaFaixa([]), []);
});
