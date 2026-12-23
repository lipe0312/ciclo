// #633 Qual texto está em vigor e de onde ele vem: rascunho nunca aparece; publicar troca sozinho; versão antiga segue legível.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CONSENT_VERSAO } from "../src/cadastro.ts";
import { TEXTOS_LEGAIS } from "../src/consentimento.ts";
import { fonteDoTexto, versaoEmVigor } from "../src/textos-vigentes.ts";
import { ARQUIVADOS } from "../../../docs/legal/gerado/arquivo.gerado.ts";
import { LEGAIS } from "../../../docs/legal/gerado/textos.gerado.ts";

const gerados = LEGAIS;
const publicados = TEXTOS_LEGAIS.map((t) => ({ ...t, publicadoEm: "2027-01-05" }));
const novas = { termos: "2026-12-22", privacidade: "2026-12-22" };
const DOCS = ["termos", "privacidade", "saude", "medicao"] as const;

test("hoje (rascunho): Termos e Privacidade são os de 2026-11-14; Aviso de saúde e Medição ainda não têm texto em vigor", () => {
  assert.equal(versaoEmVigor("termos"), "2026-11-14");
  assert.equal(versaoEmVigor("privacidade"), "2026-11-14");
  assert.equal(versaoEmVigor("saude"), null);
  assert.equal(versaoEmVigor("medicao"), null);
  assert.equal(fonteDoTexto("termos", "2026-11-14"), "antigo");
  for (const t of TEXTOS_LEGAIS) assert.equal(fonteDoTexto(t.doc, t.versao, { gerados }), null, `rascunho de ${t.doc} não é legível`);
});

test("publicado: passa a valer o texto gerado, e o antigo continua legível", () => {
  const f = { textos: publicados, versoes: novas, gerados };
  for (const d of DOCS) {
    assert.equal(versaoEmVigor(d, f), "2026-12-22", d);
    assert.equal(fonteDoTexto(d, "2026-12-22", f), "gerado", d);
  }
  assert.equal(fonteDoTexto("termos", "2026-11-14", f), "antigo");
  assert.equal(fonteDoTexto("privacidade", "2026-11-14", f), "antigo");
});

test("publicadoEm sem CONSENT_VERSAO não troca Termos e Privacidade; hash que não bate não é o texto publicado", () => {
  assert.equal(versaoEmVigor("termos", { textos: publicados }), "2026-11-14");
  const trocado = gerados.map((g) => ({ ...g, hash: "0".repeat(64) }));
  assert.equal(fonteDoTexto("saude", "2026-12-22", { textos: publicados, gerados: trocado }), null);
});

test("rascunho novo depois de publicar: vale a publicada arquivada, e o rascunho continua fora", () => {
  const rascunho = TEXTOS_LEGAIS.map((t) => ({ ...t, versao: "2027-03-01", publicadoEm: null }));
  const arquivados = DOCS.map((id) => ({ id, versao: "2026-12-22" }));
  const f = { textos: rascunho, arquivados, versoes: novas, gerados };
  for (const d of DOCS) {
    assert.equal(versaoEmVigor(d, f), "2026-12-22", d);
    assert.equal(fonteDoTexto(d, "2026-12-22", f), "arquivo", d);
    assert.equal(fonteDoTexto(d, "2027-03-01", f), null, d);
  }
});

test("repositório: o que está em vigor hoje é legível e todo texto publicado está arquivado com o mesmo hash", () => {
  for (const d of ["termos", "privacidade"] as const) assert.ok(fonteDoTexto(d, CONSENT_VERSAO[d], { arquivados: ARQUIVADOS, gerados }), `${d} ${CONSENT_VERSAO[d]} sem texto no app`);
  for (const t of TEXTOS_LEGAIS.filter((x) => x.publicadoEm != null)) {
    assert.ok(ARQUIVADOS.some((a) => a.id === t.doc && a.versao === t.versao && a.hash === t.sha256), `${t.doc} ${t.versao} publicado sem cópia: rode node docs/legal/gerar.ts`);
  }
});
