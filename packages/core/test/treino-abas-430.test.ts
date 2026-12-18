// #430 Abas do Treino sem desenho próprio: as etapas reais do "Gerando seu treino", o estado de cada etapa (sem barra falsa),
// os minutos de cardio por dia da semana (colunas) e o corte da busca da biblioteca (≤ 6 resultados, dica 8 de Hick).
import { test } from "node:test";
import assert from "node:assert/strict";
import { BUSCA_MAX, cardioMinutosPorDia, estadoEtapas, etapasGeracao, resultadosBusca } from "../src/treino-abas.ts";

test("etapas sem opção: ler, volume e escolher, nessa ordem", () => {
  const e = etapasGeracao({});
  assert.deepEqual(e.map((x) => x.id), ["ler", "volume", "escolher"]);
  assert.equal(e[0].texto, "Lendo sua semana e seu histórico");
  assert.equal(e[1].texto, "Conferindo o volume por músculo (2× na semana, sem dobrar)");
  assert.equal(e[2].texto, "Escolhendo os exercícios");
});

test("cada opção escolhida vira uma etapa escrita, antes de escolher os exercícios", () => {
  const e = etapasGeracao({ ocupados: ["Polia / crossover", "Puxador alto"], estilo: "maquina", leve: true, adiantar: "Peito" });
  assert.deepEqual(e.map((x) => x.id), ["ler", "volume", "ocupados", "estilo", "leve", "adiantar", "escolher"]);
  assert.equal(e[2].texto, "Deixando de fora 2 aparelhos ocupados: Polia / crossover, Puxador alto");
  assert.equal(e[3].texto, "Dando preferência a máquinas");
  assert.equal(e[4].texto, "Deixando mais leve: sobrar 3 repetições em cada série");
  assert.equal(e[5].texto, "Adiantando peito");
});

test("um aparelho ocupado no singular; peso livre no estilo; lista vazia não vira etapa", () => {
  const e = etapasGeracao({ ocupados: ["Halteres"], estilo: "livre" });
  assert.equal(e.find((x) => x.id === "ocupados")!.texto, "Deixando de fora 1 aparelho ocupado: Halteres");
  assert.equal(e.find((x) => x.id === "estilo")!.texto, "Dando preferência a peso livre");
  assert.equal(etapasGeracao({ ocupados: [] }).some((x) => x.id === "ocupados"), false);
});

test("muitos aparelhos ocupados: mostra 3 nomes e quantos faltam", () => {
  const e = etapasGeracao({ ocupados: ["A", "B", "C", "D", "E"] });
  assert.equal(e.find((x) => x.id === "ocupados")!.texto, "Deixando de fora 5 aparelhos ocupados: A, B, C e mais 2");
});

test("estado das etapas: lendo = só a 1ª agora; escolhendo = a 1ª feita e o resto junto (o servidor faz numa vez só)", () => {
  const e = etapasGeracao({ leve: true });
  assert.deepEqual(estadoEtapas(e, "ler").map((x) => x.estado), ["agora", "espera", "espera", "espera"]);
  assert.deepEqual(estadoEtapas(e, "escolher").map((x) => x.estado), ["feito", "agora", "agora", "agora"]);
  assert.deepEqual(estadoEtapas(e, "pronto").map((x) => x.estado), ["feito", "feito", "feito", "feito"]);
  // nunca um número de progresso: a saída só tem id, texto e estado
  assert.deepEqual(Object.keys(estadoEtapas(e, "ler")[0]).sort(), ["estado", "id", "texto"]);
});

test("cardio por dia: soma os minutos de cada dia; dia que ainda não chegou fica nulo", () => {
  const dias = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20"];
  const rows = [
    { date: "2026-12-14", minutes: 30 }, { date: "2026-12-14", minutes: 15 },
    { date: "2026-12-16", minutes: 40 }, { date: "2026-12-10", minutes: 99 }, { date: "2026-12-19", minutes: 20 },
  ];
  assert.deepEqual(cardioMinutosPorDia(rows, dias, "2026-12-18"), [45, 0, 40, 0, 0, 20, null]);
  // registro com data no futuro (relógio do aparelho) ainda conta no dia dele
  assert.deepEqual(cardioMinutosPorDia([{ date: "2026-12-20", minutes: 10 }], dias, "2026-12-18").slice(5), [null, 10]);
});

test("busca: sem texto mostra tudo; com texto corta em 6 até pedir todos", () => {
  const lista = Array.from({ length: 9 }, (_, i) => i);
  assert.equal(BUSCA_MAX, 6);
  assert.deepEqual(resultadosBusca(lista, "", false), { itens: lista, escondidos: 0 });
  assert.deepEqual(resultadosBusca(lista, "  ", false), { itens: lista, escondidos: 0 });
  assert.deepEqual(resultadosBusca(lista, "rosca", false), { itens: [0, 1, 2, 3, 4, 5], escondidos: 3 });
  assert.deepEqual(resultadosBusca(lista, "rosca", true), { itens: lista, escondidos: 0 });
  assert.deepEqual(resultadosBusca([1, 2], "rosca", false), { itens: [1, 2], escondidos: 0 });
});
