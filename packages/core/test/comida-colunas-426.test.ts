// #426 Resumo do dia da Comida: parte de cada refeição na meta do dia (as 5 colunas) e dia completado pela média (≈). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { FoodEntry } from "../src/index.ts";
import { REGRAS_MEDIAS_PADRAO, colunasPorRefeicao, mediasPorRefeicao } from "../src/comida-medias.ts";

const HIST: FoodEntry[] = ["2026-11-01", "2026-11-02", "2026-11-03"].flatMap((date) => [
  { date, meal: "cafe" as const, kcal: 400, prot: 30 }, { date, meal: "almoco" as const, kcal: 800, prot: 50 }, { date, meal: "jantar" as const, kcal: 700, prot: 45 },
]);
const ctx = (naoComi: { date: string; meal: "cafe" | "almoco" | "lanche" | "jantar" | "ceia" }[] = []) =>
  ({ regras: REGRAS_MEDIAS_PADRAO, naoComi, medias: mediasPorRefeicao(HIST, "2026-11-03") });
const DIA = "2026-11-10";
const meta = { prot: 150, kcal: 2500 };

test("colunas: valor de cada refeição e a parte da meta do dia (proteína)", () => {
  const e: FoodEntry[] = [{ date: DIA, meal: "cafe", kcal: 400, prot: 30 }, { date: DIA, meal: "almoco", kcal: 900, prot: 75 }, { date: DIA, meal: "cafe", kcal: 100, prot: 0 }];
  const c = colunasPorRefeicao(e, DIA, ctx(), "prot", meta.prot);
  assert.deepEqual(c.map((x) => x.meal), ["cafe", "almoco", "lanche", "jantar", "ceia"]);
  assert.deepEqual([c[0].valor, c[0].pct, c[0].estimada], [30, 20, false]);
  assert.deepEqual([c[1].valor, c[1].pct], [75, 50]);
  const k = colunasPorRefeicao(e, DIA, ctx(), "kcal", meta.kcal);
  assert.deepEqual([k[0].valor, k[0].pct], [500, 20], "a mesma refeição soma os registros");
});

test("colunas: refeição sem registro fica vazia; jantar faltando entra pela média (≈); lanche e ceia não", () => {
  const e: FoodEntry[] = [{ date: DIA, meal: "almoco", kcal: 900, prot: 60 }];
  const c = colunasPorRefeicao(e, DIA, ctx(), "prot", meta.prot);
  assert.deepEqual([c[0].estimada, c[0].valor, c[0].vazia], [true, 30, false], "café pela média");
  assert.deepEqual([c[2].vazia, c[2].valor, c[2].estimada], [true, 0, false], "lanche não completa");
  assert.deepEqual([c[3].estimada, c[3].valor], [true, 45]);
  assert.deepEqual([c[4].vazia], [true]);
});

test("colunas: \"não comi\" conta 0 e não é completado; dia sem registro nenhum fica todo vazio", () => {
  const e: FoodEntry[] = [{ date: DIA, meal: "almoco", kcal: 900, prot: 60 }];
  const c = colunasPorRefeicao(e, DIA, ctx([{ date: DIA, meal: "cafe" }]), "prot", meta.prot);
  assert.deepEqual([c[0].naoComi, c[0].valor, c[0].estimada, c[0].vazia], [true, 0, false, false]);
  const vazio = colunasPorRefeicao([], DIA, ctx(), "prot", meta.prot);
  assert.ok(vazio.every((x) => x.vazia && x.valor === 0 && x.pct === 0 && !x.estimada));
});

test("colunas: meta zero não divide por zero e a parte pode passar de 100", () => {
  const e: FoodEntry[] = [{ date: DIA, meal: "cafe", kcal: 400, prot: 30 }];
  assert.equal(colunasPorRefeicao(e, DIA, ctx(), "prot", 0)[0].pct, 0);
  assert.equal(colunasPorRefeicao(e, DIA, ctx(), "prot", 20)[0].pct, 150);
});
