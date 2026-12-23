// #633 Qual texto está em vigor e de onde ele vem: rascunho nunca aparece; publicar troca sozinho; versão antiga segue legível.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CONSENT_VERSAO } from "../src/cadastro.ts";
import { TEXTOS_LEGAIS } from "../src/consentimento.ts";
import { fonteDoTexto, pedeControlador, preencher, versaoEmVigor } from "../src/textos-vigentes.ts";
import { ARQUIVADOS } from "../../../docs/legal/gerado/arquivo.gerado.ts";
import { LEGAIS } from "../../../docs/legal/gerado/textos.gerado.ts";

// publicar muda a situação no texto (e por isso o hash): aqui só a situação, com o mesmo hash
const gerados = LEGAIS.map((g) => ({ ...g, situacao: "Publicado" }));
const publicados = TEXTOS_LEGAIS.map((t) => ({ ...t, publicadoEm: "2027-01-05", situacao: "Publicado" }));
const versaoDe = (d: string) => TEXTOS_LEGAIS.find((t) => t.doc === d)!.versao; // a versão da tabela: revisar um texto não quebra o teste
const novas = { termos: versaoDe("termos"), privacidade: versaoDe("privacidade") };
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
    assert.equal(versaoEmVigor(d, f), versaoDe(d), d);
    assert.equal(fonteDoTexto(d, versaoDe(d), f), "gerado", d);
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
  const arquivados = gerados;
  const assinados = Object.fromEntries(arquivados.map((a) => [`${a.id}@${a.versao}`, a.hash]));
  const f = { textos: rascunho, arquivados, assinados, versoes: novas, gerados };
  for (const d of DOCS) {
    assert.equal(versaoEmVigor(d, f), versaoDe(d), d);
    assert.equal(fonteDoTexto(d, versaoDe(d), f), "arquivo", d);
    assert.equal(fonteDoTexto(d, "2027-03-01", f), null, d);
  }
});

test("repositório: o que está em vigor hoje é legível e todo texto publicado está arquivado com o mesmo hash", () => {
  for (const d of ["termos", "privacidade"] as const) assert.ok(fonteDoTexto(d, CONSENT_VERSAO[d], { arquivados: ARQUIVADOS, gerados }), `${d} ${CONSENT_VERSAO[d]} sem texto no app`);
  for (const t of TEXTOS_LEGAIS.filter((x) => x.publicadoEm != null)) {
    assert.ok(ARQUIVADOS.some((a) => a.id === t.doc && a.versao === t.versao && a.hash === t.sha256), `${t.doc} ${t.versao} publicado sem cópia: rode node docs/legal/gerar.ts`);
  }
});

test("rascunho copiado para o arquivo por engano não aparece: sem assinatura, com hash errado ou dizendo rascunho", () => {
  const saude = gerados.find((g) => g.id === "saude")!, chave = "saude@2026-12-22";
  for (const [nome, f] of [
    ["sem assinatura", { arquivados: [saude], assinados: {} }],
    ["hash errado", { arquivados: [saude], assinados: { [chave]: "0".repeat(64) } }],
    ["diz rascunho", { arquivados: LEGAIS.filter((g) => g.id === "saude"), assinados: { [chave]: saude.hash } }],
  ] as const) {
    assert.equal(fonteDoTexto("saude", "2026-12-22", f), null, nome);
    if (nome === "sem assinatura") assert.equal(versaoEmVigor("saude", f), null, nome);
  }
  // publicado no core com o texto ainda dizendo rascunho também não vale
  assert.equal(fonteDoTexto("saude", "2026-12-22", { textos: publicados, gerados: LEGAIS }), null);
});

test("pede o controlador só para o aceite de texto publicado; o resumo troca os marcadores", () => {
  for (const d of ["termos", "privacidade", "saude", "medicao", null] as const) assert.equal(pedeControlador(d), false, `hoje: ${d}`);
  const f = { textos: publicados, versoes: novas };
  for (const d of DOCS) assert.equal(pedeControlador(d, f), true, d);
  assert.equal(pedeControlador(null, f), false);
  assert.equal(preencher("Dúvidas: {{CONTATO}}. Quem responde: {{CONTROLADOR}}.", { nome: "Ana Teste", email: "contato@exemplo.com" }), "Dúvidas: contato@exemplo.com. Quem responde: Ana Teste.");
  assert.equal(preencher("{{CONTATO}} e {{CONTROLADOR}}", null), "fale com quem te convidou e quem administra este app");
});
