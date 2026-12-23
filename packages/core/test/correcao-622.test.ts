// #622 Correção "era um erro" e apagar cópias: o que trocar no perfil de treino e no histórico. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { camposAPerguntar, correcoesDaConta, correcoesDoPerfil, lerPedidoDeCorrecao, planoDeCorrecao } from "../src/index.ts";
import type { LinhaCopia, PedidoErro } from "../src/index.ts";

const HOJE = "2026-12-22";
const linhas = (campo: "weightKg" | "heightCm" | "age", valores: (number | null)[], dias: string[] = []): LinhaCopia[] =>
  valores.map((v, i) => ({ id: i + 1, dia: dias[i] ?? `2026-03-${String(i + 1).padStart(2, "0")}`, [campo]: v }));
const pede = (p: Partial<PedidoErro>): PedidoErro => ({ erro: [], apagar: [], errado: {}, ...p });
/** Aplica o plano numa cópia: o valor final de cada linha e do perfil atual. */
function aplica(ls: LinhaCopia[], atual: Record<string, number | null> | null, campo: "weightKg" | "heightCm" | "age", plano: ReturnType<typeof planoDeCorrecao>) {
  const fim = ls.map((l) => l[campo] ?? null);
  for (const g of plano.linhas) if (g.campo === campo) for (const id of g.ids) fim[id - 1] = g.para;
  const t = plano.atual.find((x) => x.campo === campo);
  return { linhas: fim, atual: t ? t.para : atual?.[campo] ?? null };
}

test("idade calculada por linha, e o perfil atual com hoje (item 1)", () => {
  const um = linhas("age", [36], ["2026-07-01"]);
  const c1 = correcoesDaConta({ nascimento: "1990-06-15" }, { nascimento: "1990-12-01" }, pede({ erro: ["nascimento"] }));
  assert.deepEqual(aplica(um, { age: 36 }, "age", planoDeCorrecao(um, { age: 36 }, c1, HOJE)), { linhas: [35], atual: 36 });
  const dois = linhas("age", [45, 45], ["2026-01-05", "2026-03-10"]);
  const c2 = correcoesDaConta({ nascimento: "1980-06-15" }, { nascimento: "1990-01-10" }, pede({ erro: ["nascimento"] }));
  assert.deepEqual(aplica(dois, { age: 45 }, "age", planoDeCorrecao(dois, { age: 45 }, c2, HOJE)), { linhas: [35, 36], atual: 36 });
});

test("só o trecho contíguo mais recente com o valor errado: o mesmo valor lá atrás pode ter sido real (item 2)", () => {
  const ls = linhas("weightKg", [80, 72, 80, 80]);
  const c = correcoesDaConta({ pesoKg: 80 }, { pesoKg: 78 }, pede({ erro: ["peso"] }));
  const p = planoDeCorrecao(ls, { weightKg: 80 }, c, HOJE);
  assert.deepEqual(aplica(ls, { weightKg: 80 }, "weightKg", p), { linhas: [80, 72, 78, 78], atual: 78 });
  assert.equal(p.copias, 3);
});

test("campo fora da lista nunca herda a resposta (item 3)", () => {
  const c = correcoesDaConta({ pesoKg: 90, alturaCm: 170 }, { pesoKg: 72, alturaCm: 180 }, pede({ erro: ["altura"] }));
  assert.deepEqual(c.map((x) => x.campo), ["heightCm"]);
  assert.deepEqual(correcoesDaConta({ pesoKg: 90 }, { pesoKg: 72 }, pede({})), []);
});

test("valor errado informado à parte: corrige mesmo já salvo; sem cópia, a contagem é zero (item 6)", () => {
  const ls = linhas("weightKg", [68, 90, 72]);
  const c = correcoesDaConta({ pesoKg: 72 }, {}, pede({ erro: ["peso"], errado: { peso: [90] } }));
  const p = planoDeCorrecao(ls, { weightKg: 72 }, c, HOJE);
  assert.deepEqual(aplica(ls, { weightKg: 72 }, "weightKg", p), { linhas: [68, 72, 72], atual: 72 });
  assert.equal(p.copias, 1);
  assert.equal(planoDeCorrecao(ls, { weightKg: 72 }, correcoesDaConta({ pesoKg: 72 }, {}, pede({ erro: ["peso"], errado: { peso: [55] } })), HOJE).copias, 0);
  assert.deepEqual(correcoesDaConta({ pesoKg: 72 }, {}, pede({ erro: ["peso"] })), [], "sem valor errado nem troca: nada");
});

test("valores por onde a edição passou saem junto do errado, sem pegar o que veio antes dele", () => {
  const ls = linhas("weightKg", [89, 90, 89.5, 89, 72]);
  const c = correcoesDoPerfil({ weightKg: 72 }, { weightKg: 72 }, pede({ erro: ["peso"], errado: { peso: [90, 89.5, 89] } }));
  assert.deepEqual(aplica(ls, null, "weightKg", planoDeCorrecao(ls, null, c, HOJE)).linhas, [89, 72, 72, 72, 72]);
});

test("apagar as cópias tira o campo de todos os registros; só vale se o cadastro ficou vazio (item 10)", () => {
  const ls = linhas("weightKg", [68, 90, null, 90]);
  const c = correcoesDaConta({ pesoKg: 90 }, { pesoKg: null }, pede({ apagar: ["peso"] }));
  const p = planoDeCorrecao(ls, { weightKg: 75 }, c, HOJE);
  assert.deepEqual(aplica(ls, { weightKg: 75 }, "weightKg", p), { linhas: [null, null, null, null], atual: null });
  assert.equal(p.copias, 4);
  assert.deepEqual(correcoesDaConta({ pesoKg: 90 }, { pesoKg: 72 }, pede({ apagar: ["peso"] })), []);
});

test("valor fora da faixa do perfil de treino sai da cópia", () => {
  const c = correcoesDaConta({ pesoKg: 70, alturaCm: 170 }, { pesoKg: 27, alturaCm: 110 }, pede({ erro: ["peso", "altura"] }));
  assert.deepEqual(c.map((x) => x.para), [null, null]);
});

test("perfil de treino: a troca é a do patch; idade informada é fixa", () => {
  assert.deepEqual(correcoesDoPerfil({ weightKg: 720, age: 30 }, { weightKg: 72, age: 31 }, pede({ erro: ["nascimento"] })),
    [{ campo: "age", de: 30, passou: [], para: 31 }]);
  assert.deepEqual(correcoesDoPerfil(null, { weightKg: 72 }, pede({ erro: ["peso"] })), []);
});

test("pedido de correção: só lista de campos conhecidos; booleano, campo repetido ou valor estranho é recusado", () => {
  assert.deepEqual(lerPedidoDeCorrecao({}, "conta"), { ok: true, pedido: { erro: [], apagar: [], errado: {} } });
  assert.deepEqual(lerPedidoDeCorrecao({ eraErro: ["peso"], valorErrado: { peso: 90 } }, "conta"), { ok: true, pedido: { erro: ["peso"], apagar: [], errado: { peso: [90] } } });
  for (const ruim of [{ eraErro: true }, { eraErro: "peso" }, { eraErro: ["idade"] }, { eraErro: ["peso", "peso"] }, { apagarCopias: ["x"] },
    { eraErro: ["peso"], valorErrado: { peso: "90" } }, { eraErro: ["peso"], valorErrado: { altura: 170 } }, { valorErrado: { peso: 90 } },
    { eraErro: ["peso"], valorErrado: { peso: [] } }, { eraErro: ["nascimento"], valorErrado: { nascimento: 45 } }]) {
    assert.equal(lerPedidoDeCorrecao(ruim, "conta").ok, false, JSON.stringify(ruim));
  }
  assert.equal(lerPedidoDeCorrecao({ eraErro: ["nascimento"], valorErrado: { nascimento: 45 } }, "perfil").ok, true);
});

test("a tela pergunta por campo que já tinha valor: trocar = erro?, apagar = tirar as cópias?", () => {
  const salvo = { nome: "Ana", pesoKg: 70, alturaCm: null, nascimento: "1990-06-15" };
  assert.deepEqual(camposAPerguntar(salvo, { nome: "Bia", pesoKg: 71, alturaCm: 170, nascimento: null }), [{ campo: "peso", tipo: "erro" }, { campo: "nascimento", tipo: "apagar" }]);
  assert.deepEqual(camposAPerguntar(salvo, { nome: "Bia" }), []);
});

test("#565/#635 idade de menor em valorErrado do perfil de treino é descartada (não volta nem se guarda); data da conta segue", () => {
  const perfil = (x: unknown) => { const r = lerPedidoDeCorrecao({ eraErro: ["nascimento"], valorErrado: { nascimento: x } }, "perfil"); return r.ok ? r.pedido.errado.nascimento ?? [] : null; };
  assert.deepEqual([perfil(16), perfil([30, 17]), perfil(18), perfil([30, 26]), perfil("16")], [[], [30], [18], [30, 26], null]);
  assert.equal(lerPedidoDeCorrecao({ eraErro: ["nascimento"], valorErrado: { nascimento: "2015-01-01" } }, "conta").ok, true);
});
