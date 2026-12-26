// #64 Orçamento de JS (iPhone no 4G): roda depois do `vite build` e falha se passar do teto.
// Inicial = o que o index.html carrega (Hoje e Treino); #543 baixou o teto de 130 para 126 KB (medido 119,1 KB: folga para as próximas telas). Rota = cada tela que baixa ao abrir. pdf.js e Leaflet
// só carregam numa ação específica (ler PDF, abrir mapa) e têm teto próprio.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const DIST = join(import.meta.dirname, "..", "apps", "web", "dist");
const KB = 1024;
const TETO = { inicial: 126 * KB, rota: 40 * KB, vendor: 180 * KB };
const VENDOR = /^(pdf|leaflet|pdf\.worker)/;

const html = readFileSync(join(DIST, "index.html"), "utf8");
const iniciais = new Set([...html.matchAll(/(?:src|href)="\/assets\/([^"]+\.js)"/g)].map((m) => m[1]));
const gz = (f) => gzipSync(readFileSync(join(DIST, "assets", f))).length;
const erros = [];
let inicial = 0;
for (const f of readdirSync(join(DIST, "assets")).filter((n) => n.endsWith(".js") || n.endsWith(".mjs"))) {
  const t = gz(f);
  if (iniciais.has(f)) { inicial += t; continue; }
  const [nome, teto] = VENDOR.test(f) ? ["vendor", TETO.vendor] : ["rota", TETO.rota];
  if (f.startsWith("pdf.worker")) continue; // worker do pdf.js roda fora da thread principal
  if (t > teto) erros.push(`${f}: ${(t / KB).toFixed(1)} KB gzip > ${teto / KB} KB (${nome})`);
}
// #417 dica 10: na web nada vibra (D-02 §13); o teste dicas-417 olha o código-fonte, aqui o bundle de verdade
for (const f of readdirSync(join(DIST, "assets")).filter((n) => /\.m?js$/.test(n))) if (/\.vibrate\b|\bvibrate:/.test(readFileSync(join(DIST, "assets", f), "utf8"))) erros.push(`${f}: vibrate no bundle (na web nada vibra, #417)`);
// #572 o leitor de código de barras acha o .wasm do zxing por glob (ADR-0025): se o pacote mudar de lugar, o glob volta vazio sem erro
// do Vite. Aqui o build falha: o .wasm tem de estar em dist/assets e o chunk do leitor tem de apontar para ele (nunca para o CDN).
const wasm = readdirSync(join(DIST, "assets")).filter((n) => /^zxing_reader-[\w-]+\.wasm$/.test(n));
const leitor = readdirSync(join(DIST, "assets")).filter((n) => /^leitor-codigo-.*\.js$/.test(n));
if (wasm.length !== 1) erros.push(`zxing_reader*.wasm em dist/assets: ${wasm.length} (esperado 1; confira o glob de leitor-camera.ts)`);
else if (!leitor.some((f) => readFileSync(join(DIST, "assets", f), "utf8").includes(wasm[0]))) erros.push(`o chunk do leitor não aponta para ${wasm[0]}`);
if (inicial > TETO.inicial) erros.push(`JS inicial: ${(inicial / KB).toFixed(1)} KB gzip > ${TETO.inicial / KB} KB`);
if (erros.length) { console.error("Orçamento de JS estourado:\n" + erros.join("\n")); process.exit(1); }
console.log(`Orçamento de JS ok · inicial ${(inicial / KB).toFixed(1)} KB gzip (teto ${TETO.inicial / KB} KB)`);
