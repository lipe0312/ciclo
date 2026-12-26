// #311 A leitura leve da cota: só da administração e não conta como uso da sessão dela.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ROTAS_ADMIN_ESCRITA_SEM_FACEID, ROTAS_SO_ADMIN, contaComoAtividade, rotaPermitida } from "../src/papeis.ts";

const COTA = "GET /api/account/cota";

test("cota: rota só da administração (a conta de treino não lê)", () => {
  assert.ok(ROTAS_SO_ADMIN.includes(COTA));
  assert.equal(rotaPermitida("owner", COTA), true);
  assert.equal(rotaPermitida("user", COTA), false);
  assert.ok(!ROTAS_ADMIN_ESCRITA_SEM_FACEID.includes(COTA));
});

test("cota: a releitura automática não conta como uso; a lista de pessoas e as escritas contam", () => {
  assert.equal(contaComoAtividade("GET", "/api/account/cota"), false);
  assert.equal(contaComoAtividade("GET", "/api/account/people"), true);
  assert.equal(contaComoAtividade("POST", "/api/account/cota"), true);
});
