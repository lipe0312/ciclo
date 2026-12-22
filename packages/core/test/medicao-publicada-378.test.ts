// #378 Trava da medição: nada é medido enquanto os textos de medição e de privacidade não estiverem publicados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CONSENT_VERSAO } from "../src/cadastro.ts";
import { TEXTOS_LEGAIS } from "../src/consentimento.ts";
import type { TextoLegal } from "../src/consentimento.ts";
import { medicaoPublicada } from "../src/medicao-publicada.ts";

const T = (doc: TextoLegal["doc"], publicadoEm: string | null, versao = "2026-12-20"): TextoLegal => ({ doc, versao, sha256: "0".repeat(64), publicadoEm, resumo: [] });
const PRIV = CONSENT_VERSAO.privacidade;

test("hoje os textos são rascunho: a trava está fechada", () => {
  assert.equal(medicaoPublicada(TEXTOS_LEGAIS), false);
  assert.equal(medicaoPublicada(), false);
});

test("só abre com medição E privacidade publicadas, e a privacidade na versão que o app mostra", () => {
  assert.equal(medicaoPublicada([T("medicao", "2026-12-20"), T("privacidade", "2026-12-20", PRIV)]), true);
  assert.equal(medicaoPublicada([T("medicao", null), T("privacidade", "2026-12-20", PRIV)]), false);
  assert.equal(medicaoPublicada([T("medicao", "2026-12-20"), T("privacidade", null, PRIV)]), false);
  assert.equal(medicaoPublicada([T("medicao", "2026-12-20"), T("privacidade", "2026-12-20", "2099-01-01")]), false);
  assert.equal(medicaoPublicada([T("privacidade", "2026-12-20", PRIV)]), false);
  assert.equal(medicaoPublicada([]), false);
});
