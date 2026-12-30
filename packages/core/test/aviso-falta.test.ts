// #668 Qual dia sem resposta o aviso mostra, depois de a pessoa dispensar. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { faltaParaAvisar } from "../src/index.ts";

test("sem dispensa: avisa o dia sem resposta mais recente", () => {
  assert.equal(faltaParaAvisar([], null), null);
  assert.equal(faltaParaAvisar(["2026-12-21", "2026-12-22"], null), "2026-12-22");
  assert.equal(faltaParaAvisar(["2026-12-22"], undefined), "2026-12-22");
});

test("dispensado: o aviso daquele dia some, e os dias anteriores não pulam no lugar", () => {
  assert.equal(faltaParaAvisar(["2026-12-21", "2026-12-22"], "2026-12-22"), null);
  // respondeu o dispensado pela Semana: o anterior continua calado no Hoje
  assert.equal(faltaParaAvisar(["2026-12-21"], "2026-12-22"), null);
});

test("um dia novo sem registro volta a avisar", () => {
  assert.equal(faltaParaAvisar(["2026-12-21", "2026-12-23"], "2026-12-21"), "2026-12-23");
});
