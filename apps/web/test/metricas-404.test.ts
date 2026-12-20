// #404 Boxes de métrica da Hoje: aria-label com valor e meta, lente só toque/caneta, reduzir movimento deixa tudo parado e cheio,
// Econômico ≤ 320 ms no total sem escalonar. Por leitura do CSS e do código-fonte (como a #403) e das funções puras.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lenteLiga } from "../src/screens/hoje/met-lente.ts";
import { rotuloDoBox, rotuloDoDia } from "../src/screens/hoje/met-texto.ts";

const ler = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
// os medidores (anel, tubo, 7 barras) moram em lib/grafico/medidor.css desde a #431: a prova lê os dois
const css = ler("screens/hoje/metricas.css") + "\n" + ler("lib/grafico/medidor.css"), tsx = ler("screens/hoje/metricas.tsx"), molas = ler("lib/onda/molas.css");
const bloco = (src: string, abre: string) => { const i = src.indexOf(abre); assert.ok(i >= 0, `bloco ${abre}`); let n = 0, j = src.indexOf("{", i); const ini = j; for (; j < src.length; j++) { if (src[j] === "{") n++; if (src[j] === "}" && --n === 0) break; } return src.slice(ini + 1, j); };
const ms = (v: string) => Number(/^(\d+(?:\.\d+)?)ms$/.exec(v.trim())?.[1] ?? NaN);
const decl = (corpo: string, nome: string) => new RegExp(`${nome}:\\s*([^;}]+)`).exec(corpo)?.[1].trim() ?? "";

test("aria-label da caixa: valor de hoje, unidade, meta e estado; sem registro diz isso; a média da semana segue com o rótulo dela", () => {
  assert.equal(rotuloDoDia("Proteína", "96", "g", "de 140 g", "Faltam 44 g"), "Proteína: 96 g hoje, de 140 g. Faltam 44 g. Abrir detalhe");
  assert.equal(rotuloDoDia("Kcal", "1.310", "kcal", "de 2.200 kcal", "Faltam 890 kcal"), "Kcal: 1.310 kcal hoje, de 2.200 kcal. Faltam 890 kcal. Abrir detalhe");
  assert.equal(rotuloDoDia("Sono", null, "h", null, "Sem registro hoje"), "Sono: sem registro hoje. Sem registro hoje. Abrir detalhe");
  assert.equal(rotuloDoDia("Água", "1,6", "L", null, "Média da semana: 2 L"), "Água: 1,6 L hoje. Média da semana: 2 L. Abrir detalhe");
  assert.equal(rotuloDoBox("Água", "2,3", "L/dia", null, "Caiu 0,2 L na semana"), "Água: média de 2,3 L/dia. Caiu 0,2 L na semana. Abrir detalhe");
  assert.match(tsx, /aria-label=\{aria\}/, "a caixa usa o rótulo");
  assert.match(tsx, /rotuloDoDia\(m\.nome, v, m\.un, meta, m\.dica\.texto\)/, "valor, meta e estado entram no rótulo");
  assert.match(tsx, /da meta|do melhor dia dos 7/, "o anel/barra também dizem a porcentagem e a escala");
});

test("#431 a caixa SEMPRE abre a folha (com ou sem dado): é um Cartao vidro com onClick, sem link para outra tela no lugar", () => {
  assert.match(tsx, /<Cartao vidro cls=\{`met[^`]*`\}[^>]*onClick=\{\(e\) => abrirMetrica\(m\.id, e\.currentTarget\)\}/s);
  assert.doesNotMatch(tsx, /met-vazio/, "não existe mais a caixa vazia que virava link");
  assert.match(tsx, /import\("\.\/metrica-folha\.tsx"\)/, "a folha baixa no toque");
  assert.doesNotMatch(css, /backdrop-filter:blur\(var\(--met-blur/, "sem superfície própria: o vidro é o do Cartao");
});

test("lente: só toque e caneta; mouse (mesmo apertado) e reduzir movimento não ligam", () => {
  assert.equal(lenteLiga("touch", false), true); assert.equal(lenteLiga("pen", false), true);
  assert.equal(lenteLiga("mouse", false), false);
  assert.equal(lenteLiga("touch", true), false);
  const fonte = readFileSync(new URL("../src/screens/hoje/met-lente.ts", import.meta.url), "utf8");
  assert.match(fonte, /AbortController/); assert.match(fonte, /signal/); assert.doesNotMatch(fonte, /hover|mouseenter|pointerenter/);
});

test("puxão: o box é alvo do elástico (≤ 10 px, gel ao soltar) e o CSS deixa o arrasto horizontal chegar a ele; Econômico sem elástico", () => {
  assert.match(ler("lib/onda/puxar.ts"), /ALVOS_PUXAR = "[^"]*\.met/);
  assert.match(css, /\.met\{touch-action:pan-y\}/);
  assert.match(css, /data-graf="eco"\] \.met\{translate:none;scale:none\}/);
  assert.match(ler("lib/onda/onda.css"), /\.met[^}]*\{translate:var\(--px/s);
});

test("reduzir movimento: sem lente, sem cascata, sem mola; tudo já cheio", () => {
  const r = bloco(css, "@media (prefers-reduced-motion:reduce)");
  assert.match(r, /\.mets \.met\{opacity:1!important;animation:none!important\}/);
  assert.match(r, /\.barra>span,\.met-sem-b\{animation:none!important;transform:none!important\}/);
  assert.match(r, /\.met-anel-v\{animation:none!important;stroke-dashoffset:calc\(100 - var\(--p\)\)!important\}/);
  assert.match(r, /\.met-nivel\{animation:none!important;translate:0 calc\(100% - var\(--p\) \* 1%\)!important\}/);
  assert.match(r, /\.met::after,\.met-luz\{display:none\}/);
  assert.doesNotMatch(r, /mola/, "nenhuma mola reativada");
});

test("Econômico: sem escalonar e no máximo 320 ms no total (entrada, preenchimento e as 7 barras do detalhe)", () => {
  const eco = bloco(css, ':root[data-graf="eco"]{');
  for (const v of ["--met-passo", "--met-passo-b", "--met-d-x", "--met-d-a", "--met-d-y"]) assert.equal(ms(decl(eco, v)), 0, `${v} = 0 no Econômico`);
  const m = bloco(molas, ':root[data-graf="eco"]{'), t = ms(decl(m, "--t-grafico")), entra = 250; // --dur-entra (app.css)
  assert.ok(t <= 320, `--t-grafico ${t}`);
  // pior caso: 7ª barra (i = 6) e o 3º box (k = 2): atraso = base + índice × passo, tudo 0 no Econômico
  const atraso = (base: string, passo: string, i: number) => ms(decl(eco, base)) + i * ms(decl(eco, passo));
  assert.ok(Math.max(atraso("--met-d-y", "--met-passo", 2), atraso("--met-d-x", "--met-passo", 2), atraso("--met-d-a", "--met-passo", 2), atraso("--met-d-x", "--met-passo-b", 6)) + Math.max(t, entra) <= 320);
  assert.match(css, /animation-delay:calc\(var\(--i\) \* var\(--met-passo-b\)\)/, "as barras escalonam pelo token (0 no Econômico)");
  assert.doesNotMatch(css, /animation-delay:[^;}]*\d+ms\s*[+)]\s*[^;}]*var\(--k/, "nenhum atraso fixo fora dos tokens");
});

test("anel e barra: vão entre preenchimento e trilho (o destaque não chega a 3:1 do trilho em todos os temas)", () => {
  assert.match(css, /--met-sep:/); assert.match(css, /--barra-sep:var\(--met-sep\)/); assert.match(ler("lib/ui/ui.css"), /\.barra>span\{[^}]*box-shadow:3px 0 0 var\(--barra-sep/);
  assert.match(ler("lib/aneis/medidor.tsx"), /const inicio = pct \+ 7, fim = 93/);
});
