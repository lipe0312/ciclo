// #630 Sobras da correção "era um erro" e #635 idade antiga de menor só no histórico. Regras puras. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { conferirCampos, correcoesDaConta, correcoesDoPerfil, lerPedidoDeCorrecao, planoDeCorrecao } from "../src/index.ts";
import type { LinhaCopia, PedidoErro } from "../src/index.ts";

const HOJE = "2026-12-23";
type Campo = "weightKg" | "heightCm" | "age";
const linhas = (campo: Campo, valores: (number | null)[]): LinhaCopia[] => valores.map((v, i) => ({ id: i + 1, dia: `2026-03-${String(i + 1).padStart(2, "0")}`, [campo]: v }));
const pede = (p: Partial<PedidoErro>): PedidoErro => ({ erro: [], apagar: [], errado: {}, ...p });
const aplica = (ls: LinhaCopia[], campo: Campo, plano: ReturnType<typeof planoDeCorrecao>) => {
  const fim = ls.map((l) => l[campo] ?? null);
  for (const g of plano.linhas) if (g.campo === campo) for (const id of g.ids) fim[id - 1] = g.para;
  return fim;
};
const peso = (valores: (number | null)[], errado: number[], para = 72) => {
  const ls = linhas("weightKg", valores);
  return aplica(ls, "weightKg", planoDeCorrecao(ls, null, correcoesDoPerfil({ weightKg: para }, { weightKg: para }, pede({ erro: ["peso"], errado: { peso: errado } })), HOJE));
};

test("edição que vai e volta: nenhum 90 sobra no trecho (item 2)", () => {
  assert.deepEqual(peso([68, 90, 89.5, 90, 89], [90, 89.5, 89]), [68, 72, 72, 72, 72]);
  // passou pelo valor certo no meio do caminho e voltou: o trecho não para nele
  assert.deepEqual(peso([68, 90, 72, 71, 72], [90, 72, 71]), [68, 72, 72, 72, 72]);
  // o que veio antes do 1º errado continua, mesmo sendo valor de passagem
  assert.deepEqual(peso([89, 90, 89.5, 89, 72], [90, 89.5, 89]), [89, 72, 72, 72, 72]);
});

test("caminho longo no stepper cabe no pedido (mais de 60 valores)", () => {
  const caminho = Array.from({ length: 129 }, (_, i) => 200 - i);
  assert.equal(lerPedidoDeCorrecao({ eraErro: ["peso"], valorErrado: { peso: caminho } }, "perfil").ok, true);
});

const salvo = { weightKg: 72, heightCm: 170, age: 30, minutes: 45 };
const conferir = (patch: Record<string, unknown>, de?: Record<string, unknown>, inteiro = false) => conferirCampos(patch, salvo, de, inteiro);

test("campo que o salvo ainda tem como o aparelho conhecia é gravado; já igual ao novo também", () => {
  assert.deepEqual(conferir({ weightKg: 80 }, { weightKg: 72 }), { patch: { weightKg: 80 }, conflitos: [] });
  assert.deepEqual(conferir({ weightKg: 72 }, { weightKg: 68 }), { patch: { weightKg: 72 }, conflitos: [] });
  assert.deepEqual(conferir({ weightKg: null }, { weightKg: 72 }), { patch: { weightKg: null }, conflitos: [] }, "apagar também");
});

test("salvo diferente do conhecido: o campo não grava, o resto vale e o conflito diz os dois valores", () => {
  const r = conferir({ weightKg: 80, heightCm: 171, minutes: 60 }, { weightKg: 200, heightCm: 170 });
  assert.deepEqual(r, { patch: { heightCm: 171, minutes: 60 }, conflitos: [{ campo: "weightKg", digitado: 80, salvo: 72, de: 200 }] });
});

test("quem não mudou o campo não gera conflito, salvo em \"era um erro\"", () => {
  const patch = { weightKg: 200, heightCm: 171 }, de = { weightKg: 200, heightCm: 170 };
  assert.deepEqual(conferir(patch, de), { patch: { heightCm: 171 }, conflitos: [] });
  assert.equal(conferirCampos(patch, salvo, de, false, ["weightKg"]).conflitos.length, 1);
});

test("sem `de` (app antigo): só preenche campo vazio; no perfil inteiro o salvo fica", () => {
  assert.deepEqual(conferir({ weightKg: 200, minutes: 60 }, undefined, true).patch, { weightKg: 72, heightCm: 170, age: 30, minutes: 60 });
  assert.deepEqual(conferir({ weightKg: 200 }).conflitos, [{ campo: "weightKg", digitado: 200, salvo: 72 }]);
  assert.deepEqual(conferirCampos({ weightKg: 90, age: 40 }, { minutes: 45 }, undefined, true), { patch: { weightKg: 90, age: 40 }, conflitos: [] });
  assert.deepEqual(conferirCampos({ weightKg: 90 }, null, undefined, false), { patch: { weightKg: 90 }, conflitos: [] });
  assert.equal(conferirCampos("lixo", salvo, undefined, true).patch, "lixo");
});

test("idade de menor salva conta como vazia e nunca volta no conflito", () => {
  assert.deepEqual(conferirCampos({ age: 30 }, { age: 16 }, undefined, false), { patch: { age: 30 }, conflitos: [] });
  assert.doesNotMatch(JSON.stringify(conferirCampos({ age: 30 }, { age: 16 }, { age: 40 }, true)), /16/);
  const eco = conferirCampos({ age: 30 }, { age: 31 }, { age: 16 }, false);
  assert.deepEqual(eco.conflitos, [{ campo: "age", digitado: 30, salvo: 31, de: null }], "o `de` de menor não é devolvido");
});

test("#635 idade de menor antiga só no histórico: corrige direto, o valor é aceito e descartado", () => {
  const r = lerPedidoDeCorrecao({ eraErro: ["nascimento"], valorErrado: { nascimento: [16, 30] } }, "perfil");
  assert.deepEqual(r, { ok: true, pedido: { erro: ["nascimento"], apagar: [], errado: { nascimento: [30] } } });
  const so = lerPedidoDeCorrecao({ eraErro: ["nascimento"], valorErrado: { nascimento: 16 } }, "perfil");
  assert.deepEqual(so, { ok: true, pedido: { erro: ["nascimento"], apagar: [], errado: {} } });
  const ls = linhas("age", [16, null, 16, 36, 36]);
  const c = correcoesDoPerfil({ age: 36 }, { age: 36 }, (so as { pedido: PedidoErro }).pedido);
  const plano = planoDeCorrecao(ls, null, c, HOJE);
  assert.deepEqual(aplica(ls, "age", plano), [36, null, 36, 36, 36]);
  assert.equal(plano.copias, 2);
});

test("#635 a idade de menor nunca sai como \"de\" nem como valor certo", () => {
  const sai = correcoesDoPerfil({ age: 16 }, { age: 30 }, pede({ erro: ["nascimento"] }));
  assert.deepEqual(sai, [{ campo: "age", passou: [], para: 30 }]);
  const fica = correcoesDoPerfil({ age: 16 }, { age: 16 }, pede({ erro: ["nascimento"] }));
  assert.deepEqual(fica, [{ campo: "age", passou: [], para: null }]);
  const ls = linhas("age", [16, 16]);
  assert.deepEqual(aplica(ls, "age", planoDeCorrecao(ls, null, fica, HOJE)), [null, null]);
});

test("#635 Conta → Perfil também limpa a idade de menor antiga que ficou atrás do trecho", () => {
  const ls = linhas("age", [16, 45, 45]);
  const c = correcoesDaConta({ nascimento: "1980-06-15" }, { nascimento: "1990-01-10" }, pede({ erro: ["nascimento"] }));
  assert.deepEqual(aplica(ls, "age", planoDeCorrecao(ls, { age: 45 }, c, HOJE)), [36, 36, 36]);
});

test("campo corrigido depois que a escrita foi feita: não grava, mesmo com o salvo igual ao `de` (voltou a ser igual)", () => {
  const com = (patch: Record<string, unknown>, atual: Record<string, unknown>, de: Record<string, unknown> | undefined) =>
    conferirCampos(patch, atual, de, false, [], ["weightKg"]);
  assert.deepEqual(com({ weightKg: 200, minutes: 30 }, { weightKg: 90 }, { weightKg: 90 }), { patch: { minutes: 30 }, conflitos: [{ campo: "weightKg", digitado: 200, salvo: 90, de: 90 }] });
  // sem `de`, nem o campo vazio é preenchido: o que foi apagado não volta
  assert.deepEqual(com({ weightKg: 200 }, {}, undefined), { patch: {}, conflitos: [{ campo: "weightKg", digitado: 200, salvo: null }] });
  // quem não mudou o campo não é perguntado; o que já é igual ao salvo passa
  assert.deepEqual(com({ weightKg: 90 }, { weightKg: 72 }, { weightKg: 90 }), { patch: {}, conflitos: [] });
  assert.deepEqual(com({ weightKg: 72 }, { weightKg: 72 }, { weightKg: 90 }), { patch: { weightKg: 72 }, conflitos: [] });
});
