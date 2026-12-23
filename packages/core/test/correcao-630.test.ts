// #630 Sobras da correção "era um erro" e #635 idade antiga de menor só no histórico. Regras puras. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { correcoesDaConta, correcoesDoPerfil, correcoesDoRascunho, lerPedidoDeCorrecao, planoDeCorrecao, semValorAntigo } from "../src/index.ts";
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

test("Primeiros passos ainda pendentes: a resposta é rascunho e o valor novo vale nas versões já gravadas (item 1)", () => {
  const ls = linhas("weightKg", [null, 200, 200]);
  const p = planoDeCorrecao(ls, null, correcoesDoRascunho({ weightKg: 72 }), HOJE);
  assert.deepEqual(aplica(ls, "weightKg", p), [null, 72, 72], "quem não tinha o campo não ganha");
  assert.deepEqual(aplica(ls, "weightKg", planoDeCorrecao(ls, null, correcoesDoRascunho({}), HOJE)), [null, null, null], "sem o campo agora: sai das versões");
});

test("escrita que não viu a última correção não mexe em peso, altura nem idade (item 3)", () => {
  const atual = { weightKg: 72, age: 36, minutes: 45 };
  const velho = { weightKg: 200, heightCm: 999, age: 36, minutes: 60 };
  for (const visto of [null, 0]) assert.deepEqual(semValorAntigo(velho, atual, 1, visto), { weightKg: 72, age: 36, minutes: 60 });
  assert.deepEqual(semValorAntigo(velho, atual, 1, 1), velho, "viu a correção: é edição de agora");
  assert.deepEqual(semValorAntigo(velho, atual, 0, null), velho, "conta sem correção: nada muda");
  assert.equal(semValorAntigo("lixo", atual, 1, null), "lixo");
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
