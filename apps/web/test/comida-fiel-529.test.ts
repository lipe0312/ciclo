// #529 Escolhas do fim da conversa: sugestões + chips "Não comi" somam no máximo 3 (inclusive o chip mantido para desfazer),
// e o "Não comi" da refeição vem antes do "Esqueci". Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { escolhasDoFim } from "../src/screens/comida/dia-regras.ts";

type M = "cafe" | "almoco" | "lanche" | "jantar" | "ceia";
const TODAS: M[] = ["cafe", "almoco", "lanche", "jantar", "ceia"];
const S = (acao: string, meal?: M) => ({ acao, texto: `${acao}${meal ?? ""}`, ...(meal ? { meal } : {}) });
const total = (r: { sugs: unknown[]; chips: unknown[] }) => r.sugs.length + r.chips.length;

test("hoje, dia vazio: 'Não jantei' fica na sugestão e não repete como chip; total 3", () => {
  const r = escolhasDoFim<M, ReturnType<typeof S>>({ sug: [S("salva"), S("falta"), S("nao_comi", "jantar")], opcoes: TODAS, marcado: new Set(), max: 3 });
  assert.equal(total(r), 3);
  assert.deepEqual(r.chips, []);
  assert.ok(r.sugs.some((x) => x.acao === "nao_comi"));
});
test("o chip mantido para desfazer conta no total: com 3 sugestões, o total continua 3 e o 'Não comi' fica", () => {
  const r = escolhasDoFim<M, ReturnType<typeof S>>({ sug: [S("salva"), S("falta"), S("nao_comi", "jantar")], opcoes: TODAS, marcado: new Set<M>(["cafe"]) });
  assert.equal(total(r), 3);
  assert.deepEqual(r.chips, ["cafe"]);
  assert.ok(r.sugs.some((x) => x.acao === "nao_comi"), "o Não comi da refeição vem antes das outras sugestões");
});
test("dia passado: o 'Esqueci X' não tira a vaga do 'Não comi' de X", () => {
  const r = escolhasDoFim<M, ReturnType<typeof S>>({ sug: [S("texto"), S("esqueci", "lanche"), S("tipico")], opcoes: TODAS, marcado: new Set() });
  assert.equal(total(r), 3);
  assert.deepEqual(r.chips, ["lanche"]);
  assert.ok(r.sugs.some((x) => x.acao === "esqueci"));
});
test("vários marcados nunca passam do limite visível", () => {
  const r = escolhasDoFim<M, ReturnType<typeof S>>({ sug: [S("salva"), S("nao_comi", "ceia")], opcoes: TODAS, marcado: new Set<M>(["cafe", "almoco", "lanche", "jantar"]) });
  assert.equal(total(r), 3);
  assert.deepEqual(r.chips, ["cafe", "almoco", "lanche"]);
});
test("sem sugestão alguma, sobram chips das refeições mais recentes, até 3", () => {
  const r = escolhasDoFim<M, ReturnType<typeof S>>({ sug: [], opcoes: TODAS, marcado: new Set() });
  assert.deepEqual(r.chips, ["lanche", "jantar", "ceia"]);
});
