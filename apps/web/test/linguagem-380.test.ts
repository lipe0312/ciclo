// #380 L-10 Linguagem que protege (docs/15 §6.2): o app ORGANIZA E SUGERE com base no que a pessoa informa. Não prescreve,
// não avalia, não diagnostica, não recomenda tratamento e não promete resultado. Este teste varre os textos do app, do MCP
// (descrições das ferramentas e instruções), do core (avisos) e da mensagem do convite, e falha se um termo proibido voltar.
// Comentários de código não são texto do produto e ficam de fora. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const RAIZ = join(import.meta.dirname, "..", "..", "..");

/** Termos proibidos (sem acento obrigatório: o texto é normalizado antes). "personalizado" PODE; só o serviço "personal" não. */
export const PROIBIDOS: { nome: string; re: RegExp }[] = [
  { nome: "prescrição", re: /\bprescri\w+|\bprescre\w+/i },
  { nome: "personal (serviço)", re: /\bpersonal\b/i },
  { nome: "avaliação física e afins", re: /\bavaliac(?:ao|oes)\s+(?:fisica|corporal|postural|nutricional|medica|antropometrica)\b|\bavaliador\b|\bo app avalia\b/i },
  { nome: "diagnóstico", re: /\bdiagnost\w*/i },
  { nome: "orientação profissional", re: /\borientac(?:ao|oes)\s+(?:profissional|individual|personalizada|nutricional|de treino|de um profissional)\b/i },
  { nome: "promessa/garantia", re: /\bgarantid[oa]s?\b|\bgarantimos\b|\bgarantia de (?:resultado|ganho|perda|emagrecimento|hipertrofia)\b|\bresultados? garantid|\bcom garantia\b|\bsucesso garantido\b/i },
  { nome: "promessa de resultado", re: /\bresultados? (?:rapid[oa]s?|certos?|milagros[oa]s?|em \d+ (?:dias|semanas))\b|\bmilagr\w*|\bemagrec\w*|\bsem esforco\b|\btransforme (?:seu|o seu) corpo\b|\bperca \d+ ?kg\b|\bganhe \d+ ?kg\b|\bqueime gordura\b/i },
  { nome: "exame conclusivo", re: /\banorma(?:l|is)\b|\b(?:exames?|resultados?|valor|valores|taxa)\s+(?:(?:esta|estao|e|sao|ficou|veio|vieram)\s+)?(?:norma(?:l|is)|alterad[oa]s?)\b/i },
  { nome: "tratamento/recomendação clínica", re: /\btratamento d[aeo]s?\b|\btratar (?:a |o |sua |seu )?(?:dor|doenca|lesao|condicao)\b|\bcura\b|\brecomend\w+ (?:suplement\w*|remedio\w*|medicament\w*|dose)\b|\btome (?:vitamina|suplemento|remedio)\b/i },
];

/** Frases que NEGAM o termo (o app diz o que não faz) ou o usam de outro jeito: saem do texto antes da checagem. */
export const EXCECOES: { nome: string; re: RegExp }[] = [
  { nome: "negação do diagnóstico", re: /\b(?:n[aã]o|nem|sem|nada de|nunca)\s+(?:[ée]\s+|faz\s+|fazem\s+|serve\s+(?:como\s+|de\s+)?|substitui\s+)?diagn[oó]stic\w*/gi },
  { nome: "negação da prescrição", re: /\b(?:n[aã]o|nem|sem|nada de|nunca)\s+(?:[ée]\s+)?prescre\w*|\bn[aã]o [ée] prescri[cç][aã]o\b/gi },
  { nome: "negação da avaliação", re: /\bn[aã]o avalia\b|\bnem avalia\b/gi },
  { nome: "negação do normal/anormal", re: /\bsem\s+(?:dizer\s+)?normal\/anormal\b/gi },
  { nome: "personalizado/personalizar", re: /\bpersonaliz\w*/gi },
];

const sem = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "");
/** Devolve os termos proibidos achados num texto, depois de tirar as exceções justificadas. */
export function achados(texto: string): string[] {
  let t = texto;
  for (const e of EXCECOES) t = t.replace(e.re, " ");
  t = sem(t);
  return PROIBIDOS.filter((p) => p.re.test(t)).map((p) => p.nome);
}

/** Arquivos fora da varredura, cada um com o motivo. */
const ISENTOS: Record<string, string> = {
  "packages/core/src/pii.ts": "vocabulário do filtro de dado pessoal: 'personal trainer' é lista de palavras que NÃO são nome, nunca aparece na tela",
};

const EXT = /\.(?:ts|tsx|md|html)$/;
function arquivos(dir: string, out: string[] = []): string[] {
  for (const nome of readdirSync(dir)) {
    if (nome === "node_modules" || nome === "dist") continue;
    const p = join(dir, nome);
    if (statSync(p).isDirectory()) arquivos(p, out);
    else if (EXT.test(nome) && !/\.d\.ts$/.test(nome)) out.push(p);
  }
  return out;
}
/** Tira comentários (não são texto do produto): linhas só de comentário (ficam em branco, para manter a numeração) e `// ...` no fim da linha. */
function semComentarios(src: string): string {
  return src.split("\n").map((l) => (/^\s*(?:\/\/|\/\*|\*)/.test(l) ? "" : l.replace(/\s\/\/\s.*$/, ""))).join("\n");
}

const VARRIDOS = [
  ...arquivos(join(RAIZ, "apps/web/src")), ...arquivos(join(RAIZ, "apps/worker/src")), ...arquivos(join(RAIZ, "packages/core/src")),
  join(RAIZ, "apps/web/index.html"), join(RAIZ, "docs/16-instalar-app-texto-do-convite.md"),
];

test("o detector pega cada termo proibido de exemplo e deixa o texto honesto passar", () => {
  const ruins: [string, string][] = [
    ["Prescrição de treino para você", "prescrição"], ["O app prescreve a sua semana", "prescrição"], ["Seu personal virtual", "personal (serviço)"],
    ["Faça a avaliação física no app", "avaliação física e afins"], ["Este resumo é um diagnóstico", "diagnóstico"], ["Resultado garantido em 30 dias", "promessa/garantia"],
    ["Emagreça sem esforço", "promessa de resultado"], ["Seu exame está normal", "exame conclusivo"], ["Valor anormal: procure tratamento da anemia", "exame conclusivo"],
    ["Recomendamos suplemento de vitamina D", "tratamento/recomendação clínica"], ["Tenha orientação profissional no app", "orientação profissional"],
  ];
  for (const [texto, termo] of ruins) assert.ok(achados(texto).includes(termo), `deveria pegar "${termo}" em: ${texto}`);
  const bons = ["Treino personalizado para você", "O app não diagnostica nem prescreve.", "Não é diagnóstico: converse com seu médico.", "O app organiza e sugere o treino com base no que você informa.",
    "Valor fora da referência do laudo: converse com seu médico.", "Carga normal, sem buscar recorde.", "Não há garantia de disponibilidade.", "Sem diagnóstico e sem promessa de resultado."];
  for (const texto of bons) assert.deepEqual(achados(texto), [], `não deveria pegar: ${texto}`);
});

test("a varredura enxerga os arquivos de texto do app, do MCP, do core e do convite", () => {
  const rels = VARRIDOS.map((f) => relative(RAIZ, f));
  for (const esperado of ["apps/web/src/screens/diario/exames.tsx", "apps/worker/src/mcp.ts", "packages/core/src/diario.ts", "docs/16-instalar-app-texto-do-convite.md"]) assert.ok(rels.includes(esperado), esperado);
  assert.ok(rels.length > 150, `só ${rels.length} arquivos`);
  for (const iso of Object.keys(ISENTOS)) assert.ok(rels.includes(iso), `isento que não existe mais: ${iso}`);
});

test("nenhum texto do app, do MCP, do core ou do convite usa termo proibido", () => {
  const falhas: string[] = [];
  for (const f of VARRIDOS) {
    const rel = relative(RAIZ, f);
    if (ISENTOS[rel]) continue;
    const src = f.endsWith(".md") ? readFileSync(f, "utf8") : semComentarios(readFileSync(f, "utf8"));
    src.split("\n").forEach((linha, i) => { const a = achados(linha); if (a.length) falhas.push(`${rel}:${i + 1} [${a.join(", ")}] ${linha.trim().slice(0, 140)}`); });
  }
  assert.deepEqual(falhas, [], `termo proibido (docs/15 §6.2):\n${falhas.join("\n")}`);
});

test("exames: reorganiza e explica, nunca conclui nem trata, e manda conversar com o médico", () => {
  const diario = readFileSync(join(RAIZ, "packages/core/src/diario.ts"), "utf8");
  const aviso = /EXAM_AVISO\s*=\s*"([^"]+)"/.exec(diario)?.[1] ?? "";
  assert.match(aviso, /não é diagnóstico/i);
  assert.match(aviso, /seu médico/i);
  const mcp = readFileSync(join(RAIZ, "apps/worker/src/mcp.ts"), "utf8");
  const desc = /name: "ciclo_exame_concluir",\s*\n\s*description: "([^"]+)"/.exec(mcp)?.[1] ?? "";
  assert.match(desc, /não é diagnóstico/i);
  assert.match(desc, /médico/i);
  assert.match(desc, /sem (?:dizer )?["“]?normal/i, "o MCP proíbe normal/anormal conclusivo");
  assert.match(desc, /nunca (?:recomend\w+ )?tratamento/i, "o MCP proíbe recomendar tratamento");
  const instr = /export const INSTRUCTIONS = `([\s\S]*?)`;/.exec(mcp)?.[1] ?? "";
  assert.match(instr, /organiza e sugere/i, "as instruções do treinador dizem o posicionamento");
  assert.match(instr, /Exame:[^.]*não é diagnóstico/i);
});

test("a mensagem do convite diz o que o app é e não é", () => {
  const convite = readFileSync(join(RAIZ, "docs/16-instalar-app-texto-do-convite.md"), "utf8");
  assert.match(convite, /organiza e sugere/i);
  assert.match(convite, /n[aã]o substitui/i);
});
