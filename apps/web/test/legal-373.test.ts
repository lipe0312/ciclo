// #373 L-03 Textos legais v1 do piloto. (1) docs/legal/*.md têm versão, data, resumo de 5 itens e hash; (2) o módulo gerado está em dia
// e o hash muda com o texto; (3) a versão vigente do core anda com o Markdown; (4) guarda de textos (nada de "100% seguro", "prescrição"…);
// (5) cláusulas obrigatórias presentes; (6) a tela mostra os 4 documentos, escapa o que vem do servidor e não usa HTML solto. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";
import { CONSENT_VERSAO } from "@ciclo/core";
import { DOCUMENTOS, analisar, comTabela, gerar, inline, sha256, tabelaReadme } from "../../../docs/legal/gerar.ts";
import { LEGAIS } from "../src/screens/legal/textos.gerado.ts";

const WEB = join(import.meta.dirname, "..");
const RAIZ = join(WEB, "..", "..");
const md = (arq: string) => readFileSync(join(RAIZ, "docs/legal", arq), "utf8");
const todos = DOCUMENTOS.map((d) => ({ ...d, md: md(d.arquivo) }));

// Expressões que não podem aparecer nos textos (a de "personal" é do serviço; "prescrição" a regra de Educação Física, docs/15 §6.2).
export const PROIBIDO = /100\s?%\s*seguro|imposs[ií]vel|prescri[çc][ãa]o|\bpersonal\b|inviol[aá]vel|ponta a ponta|ponta-a-ponta|à prova de|totalmente seguro|invulner[aá]vel|zero responsabilidade/i;

test("guarda de textos: o detector pega cada expressão proibida, mas não texto honesto", () => {
  for (const t of ["100% seguro", "é impossível", "a prescrição do treino", "seu personal virtual", "inviolável", "à prova de falhas", "zero responsabilidade"]) assert.match(t, PROIBIDO, t);
  for (const t of ["o app não prescreve", "Nenhuma proteção é absoluta", "profissional de Educação Física", "dados pessoais"]) assert.doesNotMatch(t, PROIBIDO, t);
});

test("nenhum dos 4 documentos usa expressão proibida; 'anônim…' só em negação (pseudonimizado não é anônimo)", () => {
  for (const d of todos) {
    const m = d.md.match(PROIBIDO);
    assert.equal(m, null, `${d.arquivo}: "${m?.[0]}"`);
    for (const a of d.md.matchAll(/an[ôo]nim\w*/gi)) assert.match(d.md.slice(Math.max(0, a.index - 14), a.index), /não/i, `${d.arquivo}: "anônimo" sem negação perto de "${d.md.slice(a.index - 14, a.index + 12)}"`);
    assert.ok(!/[\w.+-]+@[\w-]+\.[\w.]+/.test(d.md), `${d.arquivo}: e-mail escrito no texto (use {{CONTATO}})`);
  }
});

test("cada documento tem versão, data, resumo de 5 itens e SHA-256; versão e data estão no Markdown", () => {
  assert.equal(LEGAIS.length, 4);
  assert.deepEqual(LEGAIS.map((d) => d.id), ["termos", "privacidade", "saude", "medicao"]);
  for (const d of todos) {
    const g = LEGAIS.find((x) => x.id === d.id)!;
    assert.match(g.versao, /^\d{4}-\d\d-\d\d$/); assert.match(g.vigor, /^\d{4}-\d\d-\d\d$/);
    assert.equal(g.resumo.length, 5, `${d.arquivo}: resumo de 5 linhas`);
    assert.match(g.hash, /^[0-9a-f]{64}$/);
    assert.equal(g.hash, sha256(d.md), `${d.arquivo}: hash velho. Rode: node docs/legal/gerar.ts`);
    assert.ok(d.md.includes(`**Versão:** ${g.versao}`));
  }
});

test("o módulo gerado está em dia com docs/legal/*.md", () => {
  const atual = readFileSync(join(WEB, "src/screens/legal/textos.gerado.ts"), "utf8");
  assert.equal(atual, gerar(join(RAIZ, "docs/legal")), "textos.gerado.ts velho. Rode: node docs/legal/gerar.ts");
});

test("o README de docs/legal lista versão e hash de cada documento (tabela em dia)", () => {
  const r = md("README.md");
  assert.equal(comTabela(r, tabelaReadme(join(RAIZ, "docs/legal"))), r, "tabela velha. Rode: node docs/legal/gerar.ts");
  for (const g of LEGAIS) assert.ok(r.includes(g.hash) && r.includes(g.versao), g.id);
  for (const p of ["Perguntas para um advogado no futuro", "Como versionar", "CONFEF 542/2024", "ECA Digital", "Transferência internacional só por consentimento", "Retenção da prova do aceite", "Base legal para contagem por pessoa"]) assert.ok(r.includes(p), p);
  assert.equal((r.match(/^\d+\. /gm) ?? []).length >= 17, true, "as 10 de docs/15 §6.7 + as novas");
});

test("o hash muda quando o texto muda (uma letra basta); \\r\\n e \\n dão o mesmo hash", () => {
  const t = todos[0].md;
  assert.notEqual(sha256(t), sha256(t.replace("piloto", "pilotos")));
  assert.notEqual(sha256(t), sha256(t + " "));
  assert.equal(sha256(t), sha256(t.replace(/\n/g, "\r\n")));
  assert.equal(sha256(t), sha256(t), "determinístico");
});

test("a versão vigente do core (CONSENT_VERSAO) é a dos textos: mudou o texto = versão nova nos dois lugares", () => {
  assert.equal(CONSENT_VERSAO.termos, LEGAIS.find((d) => d.id === "termos")!.versao);
  assert.equal(CONSENT_VERSAO.privacidade, LEGAIS.find((d) => d.id === "privacidade")!.versao);
});

test("o analisador recusa o que não é do subconjunto: link perigoso, resumo fora de 5 itens, tabela torta", () => {
  assert.throws(() => inline("[x](javascript:alert(1))"), /link não permitido/);
  assert.throws(() => inline("[x](http://sem-https.example)"), /link não permitido/);
  const base = "# T\n\n**Versão:** 2026-01-01 · **Em vigor desde:** 2026-01-01\n\n## Resumo\n\n- a\n- b\n- c\n- d\n";
  assert.throws(() => analisar(base), /resumo de 5/);
  assert.equal(analisar(base + "- e\n\n## Seção um\n\nTexto.\n").blocos.length, 2);
  assert.throws(() => analisar(base + "- e\n\n| a | b |\n| c |\n"), /tabela/);
});

test("Termos: cláusulas obrigatórias (docs/15 §6.3) e a limitação em destaque com as ressalvas", () => {
  const t = md("termos.md");
  for (const f of ["gratuito e sem fins financeiros", "18 anos ou mais", "convite pessoal", "organiza e sugere", "não prescreve", "dolo", "culpa grave", "Código de Defesa do Consumidor",
    "Medida Provisória 2.200-2/2001", "art. 10, § 2º", "hash", "Fundador", "30 dias de antecedência", "em até mais 30 dias", "foro do **seu domicílio**", "leis do Brasil", "versão nova"]) assert.ok(t.includes(f), `Termos sem: ${f}`);
  const q = t.split("\n").filter((l) => l.startsWith("> **Em destaque.**")).join(" ");
  assert.ok(/dolo/.test(q) && /culpa grave/.test(q) && /Consumidor/.test(q), "limitação em destaque (CDC art. 54, § 4º) com as ressalvas");
  const g = LEGAIS.find((d) => d.id === "termos")!;
  assert.ok(g.blocos.some((b) => b.k === "q"), "o destaque vira bloco próprio");
});

test("Política: o que cobre (controlador, não pedimos CPF/RG/CNS, filtro, base legal por dado, operadores, países, art. 33 VIII, retenção, direitos, incidente, menores, versões)", () => {
  const t = md("privacidade.md");
  for (const f of ["Canal do titular", "{{CONTATO}}", "CPF", "RG", "cartão do SUS", "Filtro automático de identificadores", "reduz o risco, mas não garante", "Base legal", "art. 11, I", "Cloudflare", "Google",
    "só se você conectar", "fora do Brasil", "art. 33, VIII", "específica e destacada", "15 dias", "bloqueada por 7 dias", "3 dias úteis", "ANPD", "18 anos", "ECA Digital", "Histórico de versões", "90 dias"]) assert.ok(t.includes(f), `Política sem: ${f}`);
  const g = LEGAIS.find((d) => d.id === "privacidade")!;
  const tab = g.blocos.find((b) => b.k === "tab");
  assert.ok(tab && tab.k === "tab" && tab.cab.length === 3 && tab.linhas.length >= 8, "tabela dado × finalidade × base legal");
});

test("Aviso de saúde e Medição e cookies cobrem o que a issue pede", () => {
  const s = md("saude.md");
  for (const f of ["médico", "Educação Física", "PAR-Q", "declaração sua", "dor forte", "tontura", "dor no peito", "Gestantes", "doença crônica", "medicação", "não diagnostica"]) assert.ok(s.includes(f), `Aviso sem: ${f}`);
  const m = md("medicao.md");
  for (const f of ["único cookie", "sessão", "não identifica ninguém", "não é dado pessoal", "opcional", "pseudonimizada", "não é anonimização", "90 dias", "apaga", "serviço de terceiros", "Recusar não tira nenhuma função"]) assert.ok(m.includes(f), `Medição sem: ${f}`);
});

test("todo link interno dos textos aponta para uma rota que existe; o de fora é https", () => {
  const rotas = new Set([...DOCUMENTOS.map((d) => d.rota), "#seguranca"]);
  for (const d of todos) for (const l of d.md.matchAll(/\]\(([^)]+)\)/g)) assert.ok(rotas.has(l[1]) || /^https:\/\//.test(l[1]), `${d.arquivo}: link ${l[1]}`);
});

// ---- render de verdade (Preact + DOM mínimo) ----
const nav = instalarNavegador("#termos");
let resposta: unknown = { controlador: { nome: "Ana Exemplo", email: "contato@exemplo.com" }, versoes: {} };
(globalThis as any).fetch = async () => Response.json(resposta);
let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-legal-"));
  const out = join(dir, "legal.mjs");
  await build({
    stdin: { contents: `export { default as Legal, Termos, Privacidade } from "./src/screens/legal/index.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const tick = () => new Promise((r) => setTimeout(r, 60));
const montar = async (C: unknown, props: object = {}) => { const raiz = document.createElement("div") as unknown as No; M.render(M.h(C, props), raiz); await tick(); await tick(); return raiz; };
const rota = (screen: string, parts: string[] = []) => ({ screen, parts, query: {} });

test("a tela mostra cada um dos 4 documentos: título, versão, resumo de 5, índice, código do texto e voltar", async () => {
  const casos: [string, string[], string][] = [["termos", [], "termos"], ["privacidade", [], "privacidade"], ["termos", ["saude"], "saude"], ["termos", ["medicao"], "medicao"]];
  for (const [screen, parts, id] of casos) {
    const g = LEGAIS.find((d) => d.id === id)!;
    const raiz = await montar(M.Legal, { route: rota(screen, parts) });
    assert.equal(texto(raiz.todos().find((e) => e.localName === "h1")!), g.titulo);
    const abas = raiz.porClasse("legal-aba");
    assert.deepEqual(abas.map((a) => a.getAttribute("href")), ["#termos", "#privacidade", "#termos/saude", "#termos/medicao"]);
    assert.equal(abas.filter((a) => a.getAttribute("aria-current") === "page").length, 1);
    assert.equal(abas.find((a) => a.getAttribute("aria-current") === "page")!.getAttribute("href"), g.rota);
    assert.equal(raiz.porClasse("legal-resumo-box")[0].todos().filter((e) => e.localName === "li").length, 5);
    const ancoras = raiz.porClasse("legal-ancora");
    assert.equal(ancoras.length, g.blocos.filter((b) => b.k === "h2").length);
    assert.ok(texto(raiz.porClasse("legal-cod")[0]).includes(g.hash), "mostra o SHA-256");
    assert.ok(texto(raiz).includes("Voltar"));
  }
});

test("o índice leva à seção (âncora com id único por documento) e o controlador vem do servidor", async () => {
  const achados: string[] = [];
  (document as any).getElementById = (i: string) => ({ scrollIntoView() { achados.push(i); }, focus() {} });
  const raiz = await montar(M.Legal, { route: rota("privacidade") });
  raiz.porClasse("legal-ancora")[0].click();
  assert.match(achados[0], /^privacidade-[a-z0-9-]+$/);
  const t = texto(raiz);
  assert.ok(t.includes("Ana Exemplo"), "nome do controlador");
  const a = raiz.todos().find((e) => e.localName === "a" && e.getAttribute("href") === "mailto:contato@exemplo.com");
  assert.ok(a, "e-mail de contato vem do servidor");
  const ids = raiz.todos().map((e) => e.getAttribute("id")).filter(Boolean);
  assert.equal(new Set(ids).size, ids.length, "ids únicos");
});

test("o que vem do servidor é escapado (nada vira elemento) e sem e-mail o texto manda falar com quem convidou", async () => {
  resposta = { controlador: { nome: "<img src=x onerror=alert(1)>", email: null }, versoes: {} };
  let raiz = await montar(M.Legal, { route: rota("termos") });
  assert.ok(!raiz.todos().some((e) => e.localName === "img"), "escapado");
  assert.ok(texto(raiz).includes("<img src=x onerror=alert(1)>"), "aparece como texto");
  assert.ok(texto(raiz).includes("quem te convidou"));
  assert.ok(!raiz.todos().some((e) => e.localName === "a" && /^mailto:/.test(e.getAttribute("href") ?? "")));
  resposta = { controlador: { nome: null, email: null }, versoes: {} };
  raiz = await montar(M.Legal, { route: rota("termos") });
  assert.ok(texto(raiz).includes("quem administra este app"));
});

test("links: internos viram rota; de fora abrem com noopener; nenhum javascript:; o destaque e a tabela aparecem", async () => {
  resposta = { controlador: { nome: "Ana Exemplo", email: "contato@exemplo.com" }, versoes: {} };
  for (const [screen, parts] of [["termos", []], ["privacidade", []], ["termos", ["saude"]], ["termos", ["medicao"]]] as [string, string[]][]) {
    const raiz = await montar(M.Legal, { route: rota(screen, parts) });
    for (const a of raiz.todos().filter((e) => e.localName === "a")) {
      const h = a.getAttribute("href") ?? "";
      assert.ok(/^(#|mailto:contato@exemplo\.com$|https:\/\/)/.test(h), h);
      if (h.startsWith("https://")) assert.match(a.getAttribute("rel") ?? "", /noopener/);
    }
  }
  assert.equal((await montar(M.Legal, { route: rota("termos") })).porClasse("legal-destaque").length >= 2, true, "limitação e encerramento em destaque");
  assert.equal((await montar(M.Legal, { route: rota("privacidade") })).porClasse("legal-tab").length, 1);
});

test("Termos e Privacidade (usados na etapa de aceite do cadastro) mostram a versão vigente e o resumo", async () => {
  const t = texto(await montar(M.Termos));
  assert.ok(t.includes("Versão de 12 de dezembro de 2026"));
  const p = await montar(M.Privacidade, { controlador: { nome: "Ana Exemplo", email: null } });
  assert.equal(p.porClasse("legal-resumo")[0].todos().filter((e) => e.localName === "li").length, 5);
  assert.ok(texto(p).includes("Ana Exemplo"));
});

test("a tela não usa HTML solto nem script inline (só elementos do Preact) e o CSS próprio usa tokens", () => {
  const src = readFileSync(join(WEB, "src/screens/legal/index.tsx"), "utf8");
  assert.ok(!/dangerouslySetInnerHTML|innerHTML|<script|eval\(/.test(src));
  const css = readFileSync(join(WEB, "src/screens/legal/legal.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.ok(!/#[0-9a-fA-F]{3,8}\b/.test(css), "cor fixa no CSS: use os tokens de app.css");
  assert.ok(/min-height:var\(--alvo\)/.test(css), "toque de 44 px");
  assert.equal(nav.loc.hash, "#termos");
});
