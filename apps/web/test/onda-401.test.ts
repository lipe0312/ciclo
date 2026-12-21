// #401 Onda e molas: o molas.css gerado bate com o core, o motor cabe em 4 KB gzip e fica fora do pacote inicial, e a Onda monta e
// desmonta ao alternar Alto/Econômico, "reduzir movimento" e Vidro sólido (o pendente da #400), com a aparência real e um motor falso.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";
import { cssMolas } from "@ciclo/core";
import { instalarNavegador, No } from "./mini-dom.ts";

const SRC = join(import.meta.dirname, "..", "src");
const ler = (p: string) => readFileSync(join(SRC, p), "utf8");

instalarNavegador("#hoje");
const doc = document as any, html = doc.documentElement;
html.classList = { add() {}, remove() {} };
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { onLine: true, serviceWorker: undefined, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148", maxTouchPoints: 5, hardwareConcurrency: 6 } });
(globalThis as any).requestAnimationFrame = () => 1; // o teste de fps do automático não roda aqui
(globalThis as any).requestIdleCallback = (f: () => void) => setImmediate(f);
(globalThis as any).getComputedStyle = () => ({ getPropertyValue: () => "" });
// "reduzir movimento" controlável, com os ouvintes de change
let reduzir = false, transparencia = false;
const ouvintesMM: (() => void)[] = [], ouvintesTr: (() => void)[] = [];
(globalThis as any).matchMedia = (q: string) => ({
  get matches() { return /reduced-motion/.test(q) ? reduzir : /reduced-transparency/.test(q) ? transparencia : false; },
  addEventListener: (_: string, f: () => void) => { if (/reduced-motion/.test(q)) ouvintesMM.push(f); if (/reduced-transparency/.test(q)) ouvintesTr.push(f); }, removeEventListener() {},
});
const pilula = Object.assign(new No(1, "nav"), { querySelector: () => null });
doc.querySelector = (s: string) => (s === ".pilula" ? pilula : null);

let O: any, A: any, M: any;
const montadas = new Set<string>();
const esperar = () => new Promise((r) => setTimeout(r, 20));
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-401-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export * as O from "./src/lib/onda/index.ts"; export * as A from "./src/lib/aparencia/index.ts"; export * as M from "./src/lib/onda/motor.ts";`, resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  ({ O, A, M } = await import(pathToFileURL(out).href)); rmSync(dir, { recursive: true, force: true });
  O._motorDeTeste(async () => ({
    definirAlto() {},
    criar: (_h: unknown, tipo: string) => { montadas.add(tipo); return { el: { isConnected: true }, cores() {}, parar() { montadas.delete(tipo); } }; },
  }));
});

test("molas.css está em dia com packages/core/src/molas.ts (rode npm run molas depois de mudar uma mola)", () => {
  assert.equal(ler("lib/onda/molas.css"), cssMolas());
  assert.match(ler("main.tsx"), /^import "\.\/lib\/onda\/molas\.css";/m);
});

test("o motor da Onda cabe em 4 KB gzip e só entra por import dinâmico", async () => {
  const r = await build({ entryPoints: [join(SRC, "lib/onda/motor.ts")], bundle: true, minify: true, format: "esm", write: false, logLevel: "silent" });
  const kb = gzipSync(r.outputFiles[0].contents).length;
  assert.ok(kb <= 4096, `motor ${kb} B gzip`);
  const main = ler("main.tsx");
  assert.doesNotMatch(main, /^import[^\n]*lib\/onda\/[^"]*\.tsx?"/m, "nada do JS da Onda no pacote inicial (só o CSS)");
  assert.match(main, /import\("\.\/lib\/onda\/index\.ts"\)/);
  assert.match(ler("lib/onda/index.ts"), /import\("\.\/motor\.ts"\)/);
  assert.match(ler("lib/onda/index.ts"), /import\("\.\/puxar\.ts"\)/);
});

test("integração: a Onda monta no Alto e desmonta no Econômico, com reduzir movimento e com Vidro sólido", async () => {
  O.iniciar(false); await esperar();
  assert.equal(html.getAttribute("data-graf"), "alto");
  assert.deepEqual([...montadas].sort(), ["barra", "fundo"], "Alto: fundo e barra");
  A.escolher({ graf: "eco" }); await esperar();
  assert.equal(html.getAttribute("data-graf"), "eco");
  assert.equal(montadas.size, 0, "Econômico: sem canvas");
  A.escolher({ graf: "alto" }); await esperar();
  assert.equal(montadas.size, 2, "volta ao Alto: monta de novo");
  reduzir = true; ouvintesMM.forEach((f) => f()); await esperar();
  assert.equal(montadas.size, 0, "reduzir movimento: desliga");
  reduzir = false; ouvintesMM.forEach((f) => f()); await esperar();
  assert.equal(montadas.size, 2);
  A.escolher({ vidro: "solido" }); await esperar();
  assert.equal(html.getAttribute("data-vidro"), "solido");
  assert.equal(montadas.size, 0, "Vidro sólido: desliga");
  A.escolher({ vidro: "padrao" }); await esperar();
  assert.deepEqual(O.montada(), { fundo: true, barra: true });
});

test("sem WebGL2 o motor põe o gradiente parado (.onda-fb) e o tira ao parar", () => {
  const criar = doc.createElement;
  doc.createElement = (t: string) => Object.assign(criar(t), { getContext: () => null });
  try {
    const host = new No(1, "body"), p = M.criar(host, "fundo");
    assert.equal(p.fb, true);
    assert.match(host.childNodes[0].getAttribute("class") ?? (host.childNodes[0] as any).className, /onda-fb/);
    p.parar();
    assert.equal(host.childNodes.length, 0);
  } finally { doc.createElement = criar; }
});

test("CSS do motion: só transform e opacity animam, nada de :hover, e tudo para com reduzir movimento", () => {
  const css = ler("lib/onda/onda.css");
  assert.doesNotMatch(css, /:hover/);
  for (const k of css.matchAll(/@keyframes [\w-]+\{(.*?)\}\}/g)) assert.match(k[1], /^[^{]*\{(transform|opacity):[^;]*$/, k[0]);
  for (const t of css.matchAll(/transition:([^;}]*)/g)) for (const parte of t[1].split(/,(?![^(]*\))/)) assert.match(parte.trim(), /^(none|(transform|translate|scale|opacity)\b)/, `só transform e opacity animam: ${t[0]}`);
  assert.match(css, /prefers-reduced-motion:reduce\)\{[^@]*:not\(:disabled\):active[^{]*\{transform:none\}/, "reduzir movimento vence o 0,94 (mesmo seletor, depois)");
  assert.match(css, /\.onda-fb\.onda-barra\{background:linear-gradient/, "sem WebGL2 a pílula fica com o gradiente de reserva");
  assert.match(css, /prefers-reduced-motion:reduce\)\{[^@]*\.onda\{display:none\}[^@]*transition:none[^@]*animation:none/);
  assert.match(css, /:not\(:disabled\):active\{transform:scale\(\.94\)\}/, "botão, chip e stepper a 0,94");
  assert.match(css, /\.met:active\{transform:scale\(\.965\)\}/);
});

test("reduzir transparência desliga a Onda sem baixar o motor nem criar contexto WebGL", async () => {
  let cargas = 0;
  O._motorDeTeste(async () => { cargas++; return { definirAlto() {}, criar: (_h: unknown, tipo: string) => { montadas.add(tipo); return { el: { isConnected: true }, cores() {}, parar() { montadas.delete(tipo); } }; } }; });
  transparencia = true; ouvintesTr.forEach((f) => f()); await esperar();
  assert.equal(cargas, 0); assert.equal(montadas.size, 0);
  A.escolher({ vidro: "solido" }); transparencia = false; ouvintesTr.forEach((f) => f()); await esperar();
  assert.equal(cargas, 0, "Vidro sólido também não baixa o motor");
  A.escolher({ vidro: "padrao" }); await esperar();
  assert.equal(cargas, 1); assert.equal(montadas.size, 2);
});

test("alternar reduzir movimento enquanto o puxão baixa instala os ouvintes uma vez só", async () => {
  const ativos = new Set<unknown>();
  doc.addEventListener = (t: string, f: unknown) => { if (t === "pointerdown") ativos.add(f); };
  doc.removeEventListener = (t: string, f: unknown) => { if (t === "pointerdown") ativos.delete(f); };
  for (const r of [true, false, true, false]) { reduzir = r; ouvintesMM.forEach((f) => f()); }
  await esperar();
  assert.equal(ativos.size, 1);
  reduzir = true; ouvintesMM.forEach((f) => f()); await esperar();
  assert.equal(ativos.size, 0, "reduzir movimento solta o puxão");
  reduzir = false; ouvintesMM.forEach((f) => f()); await esperar();
});
