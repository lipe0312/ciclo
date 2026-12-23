// #373 L-03 Textos legais v1 do piloto (RASCUNHO: a tela e o CONSENT_VERSAO do app não mudam nesta PR). (1) docs/legal/*.md têm versão,
// situação, resumo de 5 itens e hash; (2) o módulo gerado está em dia e o hash muda com o texto; (3) guarda de textos; (4) cláusulas
// obrigatórias; (5) o app ainda exibe os textos antigos. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CONSENT_VERSAO } from "@ciclo/core";
import { DOCUMENTOS, analisar, arquivar, comTabela, gerar, gerarArquivo, inline, sha256, tabelaReadme } from "../../../docs/legal/gerar.ts";
import { LEGAIS } from "../../../docs/legal/gerado/textos.gerado.ts";

const WEB = join(import.meta.dirname, "..");
const RAIZ = join(WEB, "..", "..");
const md = (arq: string) => readFileSync(join(RAIZ, "docs/legal", arq), "utf8");
const todos = DOCUMENTOS.map((d) => ({ ...d, md: md(d.arquivo) }));

// Expressões que não podem aparecer nos textos (a de "personal" é do serviço; "prescrição" a regra de Educação Física, docs/15 §6.2).
export const PROIBIDO = /100\s?%\s*seguro|imposs[ií]vel|prescri(?:[çc][ãa]o|to|ta)\b|\bpersonal\b|inviol[aá]vel|ponta a ponta|ponta-a-ponta|à prova de|totalmente seguro|invulner[aá]vel|zero responsabilidade/i;

test("guarda de textos: o detector pega cada expressão proibida, mas não texto honesto", () => {
  for (const t of ["100% seguro", "é impossível", "a prescrição do treino", "treino prescrito", "dieta prescrita", "seu personal virtual", "inviolável", "à prova de falhas", "zero responsabilidade"]) assert.match(t, PROIBIDO, t);
  for (const t of ["o app não prescreve", "Não é dispositivo médico", "Nenhuma proteção é absoluta", "profissional de Educação Física", "dados pessoais"]) assert.doesNotMatch(t, PROIBIDO, t);
});

test("nenhum dos 4 documentos usa expressão proibida; 'anônim…' só em negação (pseudonimizado não é anônimo)", () => {
  for (const d of todos) {
    const m = d.md.match(PROIBIDO);
    assert.equal(m, null, `${d.arquivo}: "${m?.[0]}"`);
    for (const a of d.md.matchAll(/an[ôo]nim\w*/gi)) assert.match(d.md.slice(Math.max(0, a.index - 14), a.index), /não/i, `${d.arquivo}: "anônimo" sem negação perto de "${d.md.slice(a.index - 14, a.index + 12)}"`);
    assert.ok(!/[\w.+-]+@[\w-]+\.[\w.]+/.test(d.md), `${d.arquivo}: e-mail escrito no texto (use {{CONTATO}})`);
  }
});

test("cada documento tem versão, situação (rascunho), resumo de 5 itens e SHA-256; versão e situação estão no Markdown", () => {
  assert.equal(LEGAIS.length, 4);
  assert.deepEqual(LEGAIS.map((d) => d.id), ["termos", "privacidade", "saude", "medicao"]);
  for (const d of todos) {
    const g = LEGAIS.find((x) => x.id === d.id)!;
    assert.match(g.versao, /^\d{4}-\d\d-\d\d$/); assert.match(g.situacao, /^Rascunho v2 — não publicado; /);
    assert.equal(g.resumo.length, 5, `${d.arquivo}: resumo de 5 linhas`);
    assert.match(g.hash, /^[0-9a-f]{64}$/);
    assert.equal(g.hash, sha256(d.md), `${d.arquivo}: hash velho. Rode: node docs/legal/gerar.ts`);
    assert.ok(d.md.includes(`**Versão:** ${g.versao}`));
  }
});

test("o módulo gerado está em dia com docs/legal/*.md", () => {
  const atual = readFileSync(join(RAIZ, "docs/legal/gerado/textos.gerado.ts"), "utf8");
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

test("rascunho: o app não muda (CONSENT_VERSAO segue a antiga; o que a tela mostra enquanto isso está no legal-633)", () => {
  assert.deepEqual(CONSENT_VERSAO, { termos: "2026-11-14", privacidade: "2026-11-14" });
});

// #633 cada versão publicada fica em arquivo/, para continuar legível depois do próximo texto
test("publicar copia o texto para arquivo/ (só com o hash do core) e o módulo do arquivo o traz; o do repositório está em dia", () => {
  assert.equal(readFileSync(join(RAIZ, "docs/legal/gerado/arquivo.gerado.ts"), "utf8"), gerarArquivo(join(RAIZ, "docs/legal")), "rode node docs/legal/gerar.ts");
  const dir = mkdtempSync(join(tmpdir(), "ciclo-633a-"));
  try {
    for (const d of DOCUMENTOS) writeFileSync(join(dir, d.arquivo), md(d.arquivo));
    const publicavel = (arq: string) => md(arq).replace(/\*\*Situação:\*\* .+/, "**Situação:** Publicado");
    for (const d of DOCUMENTOS) writeFileSync(join(dir, d.arquivo), publicavel(d.arquivo));
    const textos = DOCUMENTOS.map((d) => ({ doc: d.id as string, versao: LEGAIS.find((g) => g.id === d.id)!.versao, sha256: sha256(publicavel(d.arquivo)), publicadoEm: null as string | null }));
    const h0 = textos[0].sha256;
    assert.deepEqual(arquivar(dir, textos), [], "rascunho não é arquivado");
    assert.ok(gerarArquivo(dir).includes("ARQUIVADOS: readonly DocTexto[] = [];"));
    textos[0].publicadoEm = "2027-01-05";
    textos[1] = { ...textos[1], publicadoEm: "2027-01-05", sha256: "0".repeat(64) };
    assert.equal(arquivar(dir, textos).length, 1, "o .md que já não é o publicado não entra");
    assert.ok(gerarArquivo(dir).includes(h0));
    writeFileSync(join(dir, "termos.md"), publicavel("termos.md") + "\nOutro texto.\n");
    textos[0].sha256 = sha256(publicavel("termos.md") + "\nOutro texto.\n");
    assert.deepEqual(arquivar(dir, textos), [], "nunca sobrescreve a cópia");
    assert.ok(gerarArquivo(dir).includes(h0));
    // publicado no core com a Situação ainda em rascunho: recusa
    writeFileSync(join(dir, "saude.md"), md("saude.md"));
    const saude = textos.find((t) => t.doc === "saude")!;
    Object.assign(saude, { publicadoEm: "2027-01-05", sha256: sha256(md("saude.md")) });
    assert.throws(() => arquivar(dir, textos), /saude\.md: publicado no core, mas a Situação ainda diz rascunho/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("avaliação física só aparece em negação; o serviço tem um nome só (Myko Health)", () => {
  for (const d of todos) {
    for (const a of d.md.matchAll(/avalia[çc][ãa]o f[ií]sica/gi)) assert.match(d.md.slice(Math.max(0, a.index - 40), a.index), /não/i, `${d.arquivo}: "avaliação física" sem negação`);
    assert.ok(!/\bCiclo\b/.test(d.md), `${d.arquivo}: use "Myko Health"`);
    assert.ok(d.md.includes("Myko Health"), d.arquivo);
  }
});

test("mudar uma cláusula muda o hash e exige versão nova: a versão do cabeçalho está no Histórico e o README registra versão + hash", () => {
  const readme = md("README.md");
  for (const d of todos) {
    const antes = sha256(d.md);
    const depois = sha256(d.md.replace("## 1.", "## 1. (mudou)"));
    assert.notEqual(antes, depois, `${d.arquivo}: o hash não mudou com o texto`);
    const v = d.md.match(/\*\*Versão:\*\* (\d{4}-\d\d-\d\d)/)![1];
    assert.ok(new RegExp(`^- \\*\\*${v}:\\*\\*`, "m").test(d.md), `${d.arquivo}: falta "- **${v}:**" no Histórico de versões`);
    assert.ok(readme.includes(antes) && readme.includes(v), `${d.arquivo}: README sem versão + hash`);
    assert.notEqual(readme.includes(depois), true, "o hash do texto alterado não pode estar registrado");
  }
  // regra da versão: texto alterado com a mesma data é rejeitado por quem publica (L-05 grava versão + hash; hash diferente com versão igual = erro)
  const registro = new Map(LEGAIS.map((g) => [`${g.id}@${g.versao}`, g.hash]));
  const alterado = sha256(todos[0].md + "x");
  assert.notEqual(registro.get(`termos@${LEGAIS[0].versao}`), alterado, "mesma versão com outro hash = texto mudou sem versão nova");
});

test("o analisador recusa o que não é do subconjunto: link perigoso, resumo fora de 5 itens, tabela torta", () => {
  assert.throws(() => inline("[x](javascript:alert(1))"), /link não permitido/);
  assert.throws(() => inline("[x](http://sem-https.example)"), /link não permitido/);
  const base = "# T\n\n**Versão:** 2026-01-01 · **Situação:** Rascunho\n\n## Resumo\n\n- a\n- b\n- c\n- d\n";
  assert.throws(() => analisar(base), /resumo de 5/);
  assert.equal(analisar(base + "- e\n\n## Seção um\n\nTexto.\n").blocos.length, 2);
  assert.throws(() => analisar(base + "- e\n\n| a | b |\n| c |\n"), /tabela/);
});

test("Termos: cláusulas obrigatórias (docs/15 §6.3) e a limitação em destaque com as ressalvas", () => {
  const t = md("termos.md");
  for (const f of ["gratuito e sem fins financeiros", "18 anos ou mais", "convite pessoal", "organiza e sugere", "não prescreve", "dolo", "culpa grave", "Código de Defesa do Consumidor",
    "admitem como válido o aceite feito por clique", "hash", "Fundador", "30 dias de antecedência", "em até mais 30 dias", "foro do **seu domicílio**", "leis do Brasil", "versão nova"]) assert.ok(t.includes(f), `Termos sem: ${f}`);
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
  for (const f of ["Só há cookies **necessários**", "__Host-ciclo-g", "sessão", "não guardamos nada que ligue o número à sua conta", "menos de 5 pessoas", "legítimo interesse", "opcional", "pseudonimizada", "não é anonimização", "90 dias", "apaga", "serviço de terceiros", "Recusar não tira nenhuma função"]) assert.ok(m.includes(f), `Medição sem: ${f}`);
});

test("todo link interno dos textos aponta para uma rota que existe; o de fora é https", () => {
  const rotas = new Set([...DOCUMENTOS.map((d) => d.rota), "#seguranca"]);
  for (const d of todos) for (const l of d.md.matchAll(/\]\(([^)]+)\)/g)) assert.ok(rotas.has(l[1]) || /^https:\/\//.test(l[1]), `${d.arquivo}: link ${l[1]}`);
});
