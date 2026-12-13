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
  { nome: "exame conclusivo", re: /\banorma(?:l|is)\b|\bnormalidade\b|\b(?:exames?|resultados?|valor(?:es)?|taxas?|laudos?|marcador(?:es)?|\w+emia|ferritina|tsh|vitamina d)\s+(?:est\w+\s+|ficou\s+|veio\s+)?(?:dentro|fora) d[oa] (?:faixa )?normal\b|\bfaixa normal\b|\b(?:exames?|resultados?|valor|valores|taxa)\s+(?:(?:esta|estao|e|sao|ficou|veio|vieram)\s+)?(?:norma(?:l|is)|alterad[oa]s?)\b/i },
  { nome: "tratamento/recomendação clínica", re: /\b(?:indic\w+|recomend\w+|inicie|faca|fazer|siga)\s+(?:o |um |seu )?tratamento\b|\btratamento d[aeo] (?:anemia|diabetes|doenca|lesao|dor|colesterol)\b|\btrat(?:ar|a|e) (?:a |o |sua |seu )?(?:dor|doenca|lesao|condicao)\b|\bcura\b|\brecomend\w+ (?:suplement\w*|remedio\w*|medicament\w*|dose)\b/i },
  // #380 recomendação clínica em texto de exame: verbo de ordem/tomar/suplementar perto de vitamina, sol, suplemento, remédio, ferro, ômega
  { nome: "recomendação clínica (sol/suplemento/vitamina)", re: /\b(?:tome|tomar|suplementar|suplemente|suplementacao|use|usar|faca|pegue|aumente|comece a tomar|inclua|ingira)\b[^.;\n]{0,40}\b(?:vitamina|suplement\w*|sol|remedio\w*|medicament\w*|ferro|omega)\b|\b\d+\s*(?:min\w*|h)\s+de\s+sol\b|\b(?:vitamina|ferro|omega)\s+(?:d\s+)?(?:baixa|alta|deficiente|insuficiente)\b/i },
];

/** Frases que NEGAM o termo (o app diz o que não faz) ou o usam de outro jeito: saem do texto antes da checagem. */
export const EXCECOES: { nome: string; re: RegExp }[] = [
  { nome: "negação do diagnóstico", re: /\b(?:n[aã]o|nem|sem|nada de|nunca)\s+(?:(?:[ée]|s[aã]o)\s+(?:um\s+)?|faz\s+|fazem\s+|serve\s+(?:como\s+|de\s+)?|substitui\s+)?diagn[oó]stic\w*/gi },
  { nome: "negação da prescrição", re: /\b(?:n[aã]o|nem|sem|nada de|nunca)\s+(?:[ée]\s+)?prescre\w*|\bn[aã]o [ée] prescri[cç][aã]o\b/gi },
  { nome: "negação da avaliação", re: /\bn[aã]o avalia\b|\bnem avalia\b|\b(?:n[aã]o|nem|sem)\s+(?:faz\s+|fazemos\s+)?avalia[cç][aã]o f[ií]sica\b/gi },
  { nome: "negação do tratamento", re: /\b(?:n[aã]o|nem|sem)\s+(?:trata|tratam|indica|indicam|recomenda|recomendam)\s+(?:a |o |uma |um )?(?:doen[cç]a|tratamento|dor|les[aã]o)\b/gi },
  { nome: "negação do conclusivo no exame", re: /\bn[aã]o diz se um resultado [ée] ["“]?normal["”]? ou ["“]?anormal["”]?/gi },
  { nome: "negação do normal/anormal", re: /\bsem\s+(?:dizer\s+)?normal\/anormal\b/gi },
  { nome: "personalizado/personalizar", re: /\bpersonaliz\w*/gi },
];

const SEM_ACENTO = (s: string) => Array.from(s, (c) => c.normalize("NFD")[0]).join(""); // mantém o tamanho: o índice vira linha
const branco = (m: string) => m.replace(/[^\n]/g, " ");
/** Acha os termos proibidos (com a linha de cada um) depois de tirar tags, negrito e as exceções justificadas. O texto inteiro é visto de uma vez,
 *  então um termo ou uma negação quebrados em duas linhas de JSX ou de Markdown também contam. */
export function achadosComLinha(texto: string): { linha: number; termo: string; trecho: string }[] {
  let t = texto.replace(/<\/?[a-z][a-z0-9]*(?:\s[^<>]*)?>|\*\*|`/gi, branco);
  for (const e of EXCECOES) t = t.replace(e.re, branco);
  t = SEM_ACENTO(t);
  const out: { linha: number; termo: string; trecho: string }[] = [];
  for (const p of PROIBIDOS) {
    for (const m of t.matchAll(new RegExp(p.re.source, "gi"))) {
      const linha = t.slice(0, m.index).split("\n").length;
      out.push({ linha, termo: p.nome, trecho: texto.split("\n").slice(linha - 1, linha + 1).join(" ").trim().slice(0, 140) });
    }
  }
  return out;
}
/** Devolve os nomes dos termos proibidos achados num texto, depois de tirar as exceções justificadas. */
export const achados = (texto: string): string[] => [...new Set(achadosComLinha(texto).map((a) => a.termo))];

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

const md = (dir: string) => readdirSync(join(RAIZ, dir)).filter((n) => n.endsWith(".md")).map((n) => join(RAIZ, dir, n));
const skills = readdirSync(join(RAIZ, ".claude/skills")).map((n) => join(RAIZ, ".claude/skills", n, "SKILL.md")).filter((f) => { try { return statSync(f).isFile(); } catch { return false; } });
const VARRIDOS = [
  ...arquivos(join(RAIZ, "apps/web/src")), ...arquivos(join(RAIZ, "apps/worker/src")), ...arquivos(join(RAIZ, "packages/core/src")),
  join(RAIZ, "apps/web/index.html"), join(RAIZ, "docs/16-instalar-app-texto-do-convite.md"), ...md("docs/legal"), ...skills,
];

test("o detector pega cada termo proibido de exemplo e deixa o texto honesto passar", () => {
  const ruins: [string, string][] = [
    ["Prescrição de treino para você", "prescrição"], ["O app prescreve a sua semana", "prescrição"], ["Seu personal virtual", "personal (serviço)"],
    ["Faça a avaliação física no app", "avaliação física e afins"], ["Este resumo é um diagnóstico", "diagnóstico"], ["Resultado garantido em 30 dias", "promessa/garantia"],
    ["Emagreça sem esforço", "promessa de resultado"], ["Seu exame está normal", "exame conclusivo"], ["Valor anormal: faça o tratamento da anemia", "exame conclusivo"],
    ["Recomendamos suplemento de vitamina D", "tratamento/recomendação clínica"],
    ["Tome vitamina D todo dia", "recomendação clínica (sol/suplemento/vitamina)"], ["Pegue 15 min de sol por dia", "recomendação clínica (sol/suplemento/vitamina)"], ["Vale suplementar ferro", "recomendação clínica (sol/suplemento/vitamina)"],
    ["Seu valor está fora do normal", "exame conclusivo"], ["Dentro da normalidade", "exame conclusivo"], ["Tenha orientação profissional no app", "orientação profissional"],
  ];
  for (const [texto, termo] of ruins) assert.ok(achados(texto).includes(termo), `deveria pegar "${termo}" em: ${texto}`);
  const bons = ["Carga normal, sem buscar recorde.", "Dentro da referência do laudo", "Formato normal","Treino personalizado para você", "O app não diagnostica nem prescreve.", "Não é diagnóstico: converse com seu médico.", "O app organiza e sugere o treino com base no que você informa.",
    "Valor fora da referência do laudo: converse com seu médico.", "Carga normal, sem buscar recorde.", "Não há garantia de disponibilidade.", "Sem diagnóstico e sem promessa de resultado."];
  for (const texto of bons) assert.deepEqual(achados(texto), [], `não deveria pegar: ${texto}`);
});

test("termo quebrado em duas linhas (JSX ou Markdown) também é pego; a negação quebrada passa", () => {
  assert.equal(achados(["<p>Seu", "personal virtual</p>"].join("\n")).length > 0, true);
  assert.equal(achados(["<li>O resumo é um", "  diagnóstico do seu exame</li>"].join("\n")).length > 0, true);
  assert.equal(achados(["<b>Isto não</b>", "diagnostica nem prescreve treino"].join("\n")).length, 0);
  assert.equal(achados(["O Chat diz que a carga", "normal é a de sempre"].join("\n")).length, 0);
});

test("a varredura enxerga os arquivos de texto do app, do MCP, do core e do convite", () => {
  const rels = VARRIDOS.map((f) => relative(RAIZ, f));
  for (const esperado of ["apps/web/src/screens/diario/exames.tsx", "apps/worker/src/mcp.ts", "packages/core/src/diario.ts", "docs/16-instalar-app-texto-do-convite.md", "docs/legal/termos.md", ".claude/skills/dor/SKILL.md"]) assert.ok(rels.includes(esperado), esperado);
  assert.ok(rels.length > 150, `só ${rels.length} arquivos`);
  for (const iso of Object.keys(ISENTOS)) assert.ok(rels.includes(iso), `isento que não existe mais: ${iso}`);
});

test("nenhum texto do app, do MCP, do core ou do convite usa termo proibido", () => {
  const falhas: string[] = [];
  for (const f of VARRIDOS) {
    const rel = relative(RAIZ, f);
    if (ISENTOS[rel]) continue;
    const src = f.endsWith(".md") || f.endsWith(".html") ? readFileSync(f, "utf8") : semComentarios(readFileSync(f, "utf8"));
    for (const a of achadosComLinha(src)) falhas.push(`${rel}:${a.linha} [${a.termo}] ${a.trecho}`);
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
