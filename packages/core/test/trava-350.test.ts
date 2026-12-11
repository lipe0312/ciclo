// #350 Primeiro valor em que a cota global trava (escritas do dia e bytes no R2), no core: o Worker só usa.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ESCRITAS_TRAVA, GRATIS, LINHAS_POR_ESCRITA, R2_BYTES_TRAVA, TRAVA_PCT, nivelGlobal } from "../src/index.ts";

test("ESCRITAS_TRAVA é o primeiro contador em que nivelGlobal trava", () => {
  assert.equal(ESCRITAS_TRAVA, Math.ceil(TRAVA_PCT * GRATIS.d1EscritasDia / LINHAS_POR_ESCRITA));
  assert.equal(nivelGlobal({ escritasHoje: ESCRITAS_TRAVA, r2Bytes: 0 }).nivel, "trava");
  assert.notEqual(nivelGlobal({ escritasHoje: ESCRITAS_TRAVA - 1, r2Bytes: 0 }).nivel, "trava");
});

test("R2_BYTES_TRAVA é o primeiro total de bytes em que nivelGlobal trava", () => {
  assert.equal(nivelGlobal({ escritasHoje: 0, r2Bytes: R2_BYTES_TRAVA }).nivel, "trava");
  assert.notEqual(nivelGlobal({ escritasHoje: 0, r2Bytes: R2_BYTES_TRAVA - 1 }).nivel, "trava");
});
