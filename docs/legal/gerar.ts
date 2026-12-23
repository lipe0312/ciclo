// #373 L-03 Gera docs/legal/gerado/textos.gerado.ts a partir dos 4 Markdown desta pasta. #633 As telas legais leem esse módulo, mas só
// mostram o texto depois de publicado. Também guarda em arquivo/ a cópia de cada versão publicada (publicadoEm no core) e gera
// gerado/arquivo.gerado.ts, para a versão que a pessoa aceitou continuar legível depois do próximo texto.
// Uso: `node docs/legal/gerar.ts` (Node >= 22.18 roda TypeScript direto; sem dependência). O teste apps/web/test/legal-373.test.ts
// regera na memória e falha se o arquivo commitado estiver velho, então o `npm run check` pega texto editado sem regerar.
// Subconjunto de Markdown aceito (o resto é erro, para não virar HTML solto): # título, ## seção, parágrafo, lista (- ou 1.),
// citação (> destaque), tabela (| a | b |), comentário <!-- … --> (fica no hash, não aparece na tela), e no texto
// **negrito**, `código`, [rótulo](#rota ou https://…) e {{CONTATO}} / {{CONTROLADOR}} (preenchidos pela tela com /auth/legal).
// O hash é o SHA-256 do arquivo inteiro (\n, UTF-8): qualquer letra mudada muda o hash e exige versão nova.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TEXTOS_ASSINADOS } from "../../packages/core/src/assinaturas.ts";
import { TEXTOS_LEGAIS, situacaoDeRascunho } from "../../packages/core/src/consentimento.ts";
import { TEXTOS_ANTIGOS } from "../../packages/core/src/textos-vigentes.ts";

export const DOCUMENTOS = [
  { id: "termos", arquivo: "termos.md", rota: "#termos", curto: "Termos" },
  { id: "privacidade", arquivo: "privacidade.md", rota: "#privacidade", curto: "Privacidade" },
  { id: "saude", arquivo: "saude.md", rota: "#termos/saude", curto: "Aviso de saúde" },
  { id: "medicao", arquivo: "medicao.md", rota: "#termos/medicao", curto: "Medição e cookies" },
] as const;

type Inline = { k: "t"; v: string } | { k: "b"; c: Inline[] } | { k: "c"; v: string } | { k: "a"; v: string; href: string } | { k: "var"; v: "CONTATO" | "CONTROLADOR" };
type Bloco =
  | { k: "h2"; id: string; t: string }
  | { k: "p"; c: Inline[] }
  | { k: "ul" | "ol"; li: Inline[][] }
  | { k: "q"; c: Inline[] }
  | { k: "tab"; cab: string[]; linhas: Inline[][][] };

const HREF_OK = /^(#[a-z0-9/-]*|https:\/\/[^\s)]+)$/;
const RE_INLINE = /\*\*(.+?)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)]+)\)|\{\{(CONTATO|CONTROLADOR)\}\}/g;

export function inline(s: string): Inline[] {
  const out: Inline[] = [];
  let i = 0;
  for (const m of s.matchAll(RE_INLINE)) {
    if (m.index > i) out.push({ k: "t", v: s.slice(i, m.index) });
    if (m[1] !== undefined) out.push({ k: "b", c: inline(m[1]) });
    else if (m[2] !== undefined) out.push({ k: "c", v: m[2] });
    else if (m[3] !== undefined) {
      if (!HREF_OK.test(m[4])) throw new Error(`link não permitido: ${m[4]}`);
      out.push({ k: "a", v: m[3], href: m[4] });
    } else out.push({ k: "var", v: m[5] as "CONTATO" | "CONTROLADOR" });
    i = m.index + m[0].length;
  }
  if (i < s.length) out.push({ k: "t", v: s.slice(i) });
  return out;
}

export const slug = (t: string) => t.replace(/^\d+\.\s*/, "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const celulas = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function analisar(md: string) {
  const linhas = md.replace(/\r\n/g, "\n").split("\n");
  const blocos: Bloco[] = [];
  let titulo = "", versao = "", situacao = "";
  let resumo: Inline[][] = [];
  let naResumo = false;
  let i = 0;
  const empurra = (b: Bloco) => { if (naResumo && b.k === "ul") resumo = b.li; else blocos.push(b); };
  while (i < linhas.length) {
    const l = linhas[i];
    if (!l.trim()) { i++; continue; }
    if (l.startsWith("<!--")) { while (i < linhas.length && !linhas[i].includes("-->")) i++; i++; continue; }
    if (l.startsWith("# ")) { titulo = l.slice(2).trim(); i++; continue; }
    const cab = l.match(/^\*\*Versão:\*\* (\d{4}-\d\d-\d\d) · \*\*Situação:\*\* (.+)$/);
    if (cab) { versao = cab[1]; situacao = cab[2]; i++; continue; }
    if (l.startsWith("## ")) {
      const t = l.slice(3).trim();
      naResumo = t === "Resumo";
      if (!naResumo) blocos.push({ k: "h2", id: slug(t), t });
      i++; continue;
    }
    if (/^- /.test(l) || /^\d+\. /.test(l)) {
      const ord = /^\d+\. /.test(l);
      const li: Inline[][] = [];
      while (i < linhas.length && (ord ? /^\d+\. /.test(linhas[i]) : /^- /.test(linhas[i]))) { li.push(inline(linhas[i].replace(ord ? /^\d+\. / : /^- /, "").trim())); i++; }
      empurra({ k: ord ? "ol" : "ul", li });
      continue;
    }
    if (l.startsWith("> ")) { const q: string[] = []; while (i < linhas.length && linhas[i].startsWith("> ")) q.push(linhas[i++].slice(2)); blocos.push({ k: "q", c: inline(q.join(" ")) }); continue; }
    if (l.startsWith("|")) {
      const t: string[] = []; while (i < linhas.length && linhas[i].startsWith("|")) t.push(linhas[i++]);
      if (t.length < 3 || !/^\|[\s:|-]+\|$/.test(t[1])) throw new Error("tabela mal formada");
      blocos.push({ k: "tab", cab: celulas(t[0]), linhas: t.slice(2).map((r) => celulas(r).map(inline)) });
      continue;
    }
    const p: string[] = []; while (i < linhas.length && linhas[i].trim() && !/^(#|> |\||- |\d+\. |<!--)/.test(linhas[i])) p.push(linhas[i++].trim());
    if (!p.length) throw new Error(`linha não entendida: ${l.slice(0, 60)}`);
    blocos.push({ k: "p", c: inline(p.join(" ")) });
  }
  if (!titulo || !versao || !situacao || resumo.length !== 5) throw new Error(`cabeçalho ou resumo de 5 itens faltando (${titulo || "?"}: ${resumo.length} itens)`);
  return { titulo, versao, situacao, resumo, blocos };
}

export const sha256 = (md: string) => createHash("sha256").update(md.replace(/\r\n/g, "\n"), "utf8").digest("hex");

/** Texto do módulo gerado (também usado pelo teste de "arquivo em dia"). */
export function gerar(dir = dirname(fileURLToPath(import.meta.url))): string {
  const docs = DOCUMENTOS.map((d) => {
    const md = readFileSync(join(dir, d.arquivo), "utf8");
    return { id: d.id, rota: d.rota, curto: d.curto, ...analisar(md), hash: sha256(md) };
  });
  return `// GERADO por \`node docs/legal/gerar.ts\` a partir de docs/legal/*.md. NÃO edite à mão: o teste legal-373 falha se estiver velho.\n` +
    `// Cada documento: versão, data, resumo (5 itens), blocos e o SHA-256 do Markdown (insumo da prova do aceite, L-05).\n` +
    `import type { DocTexto } from "../tipos.ts";\n\nexport const LEGAIS: readonly DocTexto[] = ${JSON.stringify(docs)};\n`;
}

const pasta = () => dirname(fileURLToPath(import.meta.url));
const NOME_ARQUIVO = /^(termos|privacidade|saude|medicao)-(\d{4}-\d\d-\d\d)\.md$/;

/** Copia para arquivo/<doc>-<versão>.md cada texto já publicado (o hash do core é o do .md de agora). Nunca sobrescreve. */
export function arquivar(dir = pasta(), textos: readonly { doc: string; versao: string; sha256: string; publicadoEm: string | null }[] = TEXTOS_LEGAIS): string[] {
  const novos: string[] = [];
  for (const t of textos) {
    const d = DOCUMENTOS.find((x) => x.id === t.doc);
    if (!d || t.publicadoEm == null) continue;
    const md = readFileSync(join(dir, d.arquivo), "utf8");
    const alvo = join(dir, "arquivo", `${t.doc}-${t.versao}.md`);
    if (sha256(md) !== t.sha256 || existsSync(alvo)) continue;
    if (situacaoDeRascunho(analisar(md).situacao)) throw new Error(`${d.arquivo}: publicado no core, mas a Situação ainda diz rascunho ou não publicado`);
    mkdirSync(dirname(alvo), { recursive: true });
    writeFileSync(alvo, md);
    novos.push(alvo);
  }
  return novos;
}

/** O que está errado entre arquivo/ e a lista que só cresce (assinaturas.ts): cópia alterada, apagada, fora da lista ou em rascunho. */
export function conferirArquivo(dir = pasta(), assinados: Readonly<Record<string, string>> = TEXTOS_ASSINADOS): string[] {
  const em = join(dir, "arquivo"), erros: string[] = [], vistos = new Set<string>();
  for (const n of existsSync(em) ? readdirSync(em).sort() : []) {
    const m = n.match(NOME_ARQUIVO);
    if (!m) { erros.push(`${n}: nome fora do padrão <doc>-<versão>.md`); continue; }
    const chave = `${m[1]}@${m[2]}`, md = readFileSync(join(em, n), "utf8");
    vistos.add(chave);
    if (!Object.hasOwn(assinados, chave)) erros.push(`${n}: arquivado fora da lista (assinaturas.ts)`);
    else if (assinados[chave] !== sha256(md)) erros.push(`${chave}: a cópia mudou depois de assinada`);
    if (situacaoDeRascunho(analisar(md).situacao)) erros.push(`${n}: a Situação ainda diz rascunho ou não publicado`);
  }
  for (const chave of Object.keys(assinados)) if (!TEXTOS_ANTIGOS.includes(chave) && !vistos.has(chave)) erros.push(`${chave}: assinado, mas sem a cópia em arquivo/`);
  return erros;
}

/** Texto do módulo com as versões arquivadas (vazio enquanto nada foi publicado). */
export function gerarArquivo(dir = pasta()): string {
  const em = join(dir, "arquivo");
  const docs = (existsSync(em) ? readdirSync(em).sort() : []).flatMap((n) => {
    const m = n.match(NOME_ARQUIVO);
    if (!m) return [];
    const md = readFileSync(join(em, n), "utf8"), d = DOCUMENTOS.find((x) => x.id === m[1])!, a = analisar(md);
    if (a.versao !== m[2]) throw new Error(`arquivo/${n}: a versão do texto é ${a.versao}`);
    return [{ id: d.id, rota: d.rota, curto: d.curto, ...a, hash: sha256(md) }];
  });
  return `// GERADO por \`node docs/legal/gerar.ts\` a partir de docs/legal/arquivo/*.md (versões publicadas). NÃO edite à mão.\n` +
    `import type { DocTexto } from "../tipos.ts";\n\nexport const ARQUIVADOS: readonly DocTexto[] = ${JSON.stringify(docs)};\n`;
}

/** Tabela de versões e hashes do README (entre os marcadores hashes:inicio e hashes:fim). */
export function tabelaReadme(dir = dirname(fileURLToPath(import.meta.url))): string {
  const linhas = DOCUMENTOS.map((d) => {
    const md = readFileSync(join(dir, d.arquivo), "utf8");
    const a = analisar(md);
    return `| [${a.titulo}](${d.arquivo}) | \`${d.rota}\` | ${a.versao} | \`${sha256(md)}\` |`;
  });
  return `| Documento | Tela | Versão | SHA-256 do arquivo |\n|---|---|---|---|\n${linhas.join("\n")}`;
}
export const comTabela = (readme: string, tabela: string) => readme.replace(/(<!-- hashes:inicio -->\n)[\s\S]*?(\n<!-- hashes:fim -->)/, `$1${tabela}$2`);

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const alvo = join(dirname(fileURLToPath(import.meta.url)), "gerado/textos.gerado.ts");
  writeFileSync(alvo, gerar());
  for (const novo of arquivar()) console.log("arquivado:", novo);
  for (const erro of conferirArquivo()) console.log("assinaturas:", erro);
  for (const t of TEXTOS_LEGAIS) if (t.publicadoEm != null && !Object.hasOwn(TEXTOS_ASSINADOS, `${t.doc}@${t.versao}`)) console.log(`acrescente em TEXTOS_ASSINADOS: "${t.doc}@${t.versao}": "${t.sha256}",`);
  writeFileSync(join(pasta(), "gerado/arquivo.gerado.ts"), gerarArquivo());
  const readme = join(dirname(fileURLToPath(import.meta.url)), "README.md");
  writeFileSync(readme, comTabela(readFileSync(readme, "utf8"), tabelaReadme()));
  console.log("gerado:", alvo, "e a tabela de", readme);
}
