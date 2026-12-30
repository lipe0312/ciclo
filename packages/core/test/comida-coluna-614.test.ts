// #614 "Por refeição": um registro com número quebrado não vira "NaN%" na marca fina nem no nome acessível. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { REGRAS_MEDIAS_PADRAO, colunasPorRefeicao } from "../src/comida-medias.ts";

const ctx = { regras: REGRAS_MEDIAS_PADRAO, naoComi: [], medias: {}, agora: { date: "2026-12-10", hora: 12 } };
const reg = (prot: number) => ({ date: "2026-12-10", meal: "almoco", name: "prato de teste", kcal: 500, prot }) as never;

test("valor ou meta que não são número viram 0, nunca NaN", () => {
  for (const [prot, meta] of [[NaN, 150], [Infinity, Infinity], [30, NaN], [30, 0]] as const) {
    for (const c of colunasPorRefeicao([reg(prot)], "2026-12-10", ctx as never, "prot", meta)) {
      assert.ok(Number.isFinite(c.pct), `pct com prot ${prot} e meta ${meta}: ${c.pct}`);
      assert.ok(Number.isFinite(c.valor), `valor com prot ${prot}: ${c.valor}`);
    }
  }
});
