// #434 a faixa global do recap não repete o cartão do Diário: só some nas rotas #diario…
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/lib/lembrete-diario/index.tsx", import.meta.url), "utf8");
const re = new RegExp(/naTelaDoDiario = \(hash: string\) => (\/.*\/)\.test\(hash\)/.exec(src)![1].slice(1, -1));

test("rota do Diário esconde a faixa do recap; outras telas não", () => {
  for (const h of ["#diario", "#diario/resumo", "#diario/checkout/2026-12-13", "#diario?x=1"]) assert.ok(re.test(h), h);
  for (const h of ["#hoje", "#comida", "#diarioX", "#evolucao/diario", ""]) assert.ok(!re.test(h), h);
  assert.match(src, /r\.kind === "recap" && naTelaDoDiario\(location\.hash\)/);
});
