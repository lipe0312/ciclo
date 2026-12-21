// #402 Folha que cresce do elemento tocado: foco preso, Esc fecha e devolve o foco a quem abriu, × sempre visível, o fundo recua,
// o arrasto (dica 4) fecha a partir de 110 px e volta como gel, e a View Transition só no Alto (sem suporte ou no Econômico, troca direto).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#hoje");
const g = globalThis as any, doc = g.document;
Object.assign(g, { window: globalThis, innerHeight: 844, scrollY: 0 });
const janela: Record<string, ((e: any) => void)[]> = {};
g.addEventListener = (t: string, f: (e: any) => void) => { (janela[t] ??= []).push(f); };
g.removeEventListener = (t: string, f: (e: any) => void) => { janela[t] = (janela[t] ?? []).filter((x) => x !== f); };
const classesHtml = new Set<string>();
doc.documentElement.classList = { add: (...c: string[]) => c.forEach((x) => classesHtml.add(x)), remove: (...c: string[]) => c.forEach((x) => classesHtml.delete(x)), toggle: (c: string, on?: boolean) => { if (on ?? !classesHtml.has(c)) classesHtml.add(c); else classesHtml.delete(c); } };
doc.documentElement.style.setProperty = () => {};
doc.hasFocus = () => true;
g.getComputedStyle = () => ({ visibility: "visible", getPropertyValue: () => "" });
// o mínimo de DOM que a folha usa para achar os focáveis e prender o foco
Object.assign(No.prototype, {
  contains(this: No, n: No) { return n === this || this.todos().includes(n); },
  querySelectorAll(this: No) { return this.todos().filter((e) => e.localName === "button"); },
  matches: () => false, getClientRects: () => [1], tabIndex: 0,
  focus(this: No) { doc.activeElement = this; },
});

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-402-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Folha, openSheet, closeSheet, isSheetOpen, setSheetRerender, SheetHead } from "./src/lib/folha/index.tsx"; export * as V from "./src/lib/folha/movimento.ts"; export { h, render } from "preact";`, resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  M = await import(pathToFileURL(out).href); rmSync(dir, { recursive: true, force: true });
});
const tick = () => new Promise((r) => setTimeout(r, 5));
const tecla = (key: string, shiftKey = false) => { let prevenido = false; (janela.keydown ?? []).forEach((f) => f({ key, shiftKey, preventDefault() { prevenido = true; }, get defaultPrevented() { return prevenido; } })); };

test("abre com × visível, foco dentro e preso; Esc fecha, chama o aoFechar e devolve o foco a quem abriu", async () => {
  const r = doc.createElement("div"), abriu = doc.createElement("button");
  let n = 0;
  const render = () => M.render(M.h(M.Folha, { tick: n++ }), r);
  M.setSheetRerender(render); render();
  doc.activeElement = abriu;
  let fechou = 0;
  M.openSheet(() => M.h("div", {}, M.h(M.SheetHead, { kicker: "Teste", title: "Folha fictícia" }), M.h("button", { type: "button" }, "Primeiro"), M.h("button", { type: "button" }, "Último")), () => { fechou++; });
  await tick();
  const sheet = r.porClasse("sheet")[0];
  assert.match(sheet.getAttribute("class") ?? "", /\bopen\b/);
  assert.ok(classesHtml.has("folha-on"), "o fundo recua (dica 6)");
  const botoes = sheet.todos().filter((e: No) => e.localName === "button");
  assert.equal(botoes[0].getAttribute("aria-label"), "Fechar", "× sempre visível no cabeçalho");
  assert.equal(doc.activeElement, botoes[0], "o foco entra na folha");
  doc.activeElement = botoes.at(-1); tecla("Tab");
  assert.equal(doc.activeElement, botoes[0], "Tab no último volta ao primeiro (foco preso)");
  tecla("Tab", true);
  assert.equal(texto(doc.activeElement), "Último", "Shift+Tab no primeiro vai ao último");
  tecla("Escape"); await tick();
  assert.equal(M.isSheetOpen(), false);
  assert.equal(fechou, 1);
  assert.equal(doc.activeElement, abriu, "o foco volta ao elemento que abriu");
  assert.ok(!classesHtml.has("folha-on"));
});

test("variante grande: classe .grande do topo a 52 px", async () => {
  const r = doc.createElement("div");
  let n = 0;
  M.setSheetRerender(() => M.render(M.h(M.Folha, { tick: n++ }), r)); M.render(M.h(M.Folha, { tick: n++ }), r);
  M.openSheet(() => M.h("p", {}, "x"), undefined, { grande: true }); await tick();
  assert.match(r.porClasse("sheet")[0].getAttribute("class"), /\bgrande\b/);
  M.closeSheet(); await tick();
  assert.match(readFileSync(join(import.meta.dirname, "..", "src/lib/folha/folha.css"), "utf8"), /\.sheet\.grande\{top:52px;bottom:0/);
});

function folhaFalsa() {
  const vars: Record<string, string> = {}, cls = new Set<string>(), ouv: Record<string, (e: any) => void> = {};
  return {
    vars, cls, scrollTop: 0, clientHeight: 400, scrollHeight: 800,
    style: { setProperty: (k: string, v: string) => { vars[k] = v; } },
    classList: { add: (c: string) => cls.add(c), remove: (...c: string[]) => c.forEach((x) => cls.delete(x)), toggle: (c: string, on: boolean) => on ? cls.add(c) : cls.delete(c) },
    addEventListener: (t: string, f: (e: any) => void) => { ouv[t] = f; }, removeEventListener() {},
    toque(t: string, y: number, ms: number, alca = true, bordas = false) { ouv[t]({ type: t, touches: [{ clientY: y }], timeStamp: ms, cancelable: true, preventDefault() {}, target: { closest: (s: string) => (alca && /alca/.test(s)) || (bordas && s === "[data-elastico-folha]") ? {} : null } }); },
  };
}

test("arrasto (dica 4): para baixo acompanha e fecha a partir de 110 px; para cima resiste √dy × 3; solto, volta como gel", () => {
  const f = folhaFalsa(); let fechou = 0;
  M.V.ligarArrasto(f, () => { fechou++; });
  f.toque("touchstart", 300, 0); f.toque("touchmove", 360, 400);
  assert.equal(f.vars["--arr"], "60.0px"); assert.ok(f.cls.has("arrasta"), "sem transição durante o arrasto");
  f.toque("touchend", 360, 500);
  assert.equal(fechou, 0); assert.equal(f.vars["--arr"], "0.0px"); assert.ok(f.cls.has("solta"), "volta com --mola-gel");
  f.toque("touchstart", 300, 1000); f.toque("touchmove", 200, 1400);
  assert.equal(f.vars["--arr"], "-30.0px", "para cima: √100 × 3");
  f.toque("touchend", 200, 1500); assert.equal(fechou, 0);
  f.toque("touchstart", 300, 2000); f.toque("touchmove", 420, 2600); f.toque("touchend", 420, 2700);
  assert.equal(fechou, 1, "passou de 110 px: fecha");
  f.toque("touchstart", 300, 3000, false); f.scrollTop = 0; f.toque("touchmove", 250, 3100, false);
  assert.notEqual(f.vars["--arr"], "-15.0px", "para cima pelo corpo é rolagem, não elástico");
});

test("a folha de Comida resiste no topo e no fim ao rolar no Alto, sem fechar", () => {
  const f = folhaFalsa(); let fechou = false;
  M.V.ligarArrasto(f, () => { fechou = true; });
  doc.documentElement.setAttribute("data-graf", "alto");
  f.scrollTop = 400;
  f.toque("touchstart", 300, 0, false, true); f.toque("touchmove", 200, 200, false, true);
  assert.equal(f.vars["--arr"], "-30.0px");
  f.toque("touchend", 200, 300, false, true);
  assert.equal(f.vars["--arr"], "0.0px");
  f.scrollTop = 100;
  f.toque("touchstart", 200, 400, false, true);
  f.toque("touchmove", 270, 500, false, true);
  f.scrollTop = 0;
  f.toque("touchmove", 414, 700, false, true);
  assert.equal(f.vars["--arr"], "36.0px");
  f.toque("touchend", 414, 900, false, true);
  assert.equal(fechou, false);
  assert.equal(f.vars["--arr"], "0.0px");
  doc.documentElement.setAttribute("data-graf", "eco");
  f.scrollTop = 400;
  f.toque("touchstart", 300, 1000, false, true); f.toque("touchmove", 200, 1200, false, true);
  assert.equal(f.vars["--arr"], "0.0px");
  doc.documentElement.removeAttribute("data-graf");
});

test("cresce do elemento tocado com View Transition só no Alto; sem suporte ou no Econômico, troca direto", async () => {
  const origem = { isConnected: true, closest: () => null, getBoundingClientRect: () => ({ width: 100, top: 300, bottom: 344 }), style: { setProperty(k: string, v: string | null) { (this as any)[k] = v; } } } as any;
  const folha = { style: { setProperty(k: string, v: string | null) { (this as any)[k] = v; } } } as any;
  let mudou = 0; const muda = () => { mudou++; };
  M.V.abrir(origem, muda, () => folha);
  assert.equal(mudou, 1, "sem startViewTransition: troca direto (sobe em 240 ms pelo CSS)");
  let vt = 0, nomeNaOrigem: string | null = null;
  doc.startViewTransition = (f: () => Promise<void>) => { vt++; nomeNaOrigem = origem.style["view-transition-name"]; return { finished: f() }; };
  doc.documentElement.setAttribute("data-graf", "alto");
  M.V.abrir(origem, muda, () => folha); await tick();
  assert.equal(vt, 1); assert.equal(nomeNaOrigem, "folha", "a foto de antes é o elemento tocado");
  assert.equal(mudou, 2);
  doc.documentElement.setAttribute("data-graf", "eco");
  M.V.abrir(origem, muda, () => folha);
  assert.equal(vt, 1, "Econômico: sem crescer do elemento"); assert.equal(mudou, 3);
  delete doc.startViewTransition;
});

test("o movimento fica fora do pacote inicial e o CSS respeita M3 e reduzir movimento", () => {
  const src = readFileSync(join(import.meta.dirname, "..", "src/lib/folha/index.tsx"), "utf8"), css = readFileSync(join(import.meta.dirname, "..", "src/lib/folha/folha.css"), "utf8");
  assert.match(src, /import\("\.\/movimento\.ts"\)/); assert.doesNotMatch(src, /^import [^\n]*movimento/m);
  assert.match(css, /::view-transition-group\(folha\)\{animation-duration:var\(--t-abre\);animation-timing-function:var\(--mola-abre\)\}/);
  assert.match(css, /vt-folha-sai::view-transition-group\(folha\)\{animation-duration:var\(--t-sai\)/, "fecha mais curto (M3)");
  assert.match(css, /prefers-reduced-motion:reduce\)\{[^@]*transition:none[^@]*animation:none!important/);
  assert.doesNotMatch(css, /:hover/);
  for (const t of css.matchAll(/transition:([^;}]*)/g)) for (const parte of t[1].split(/,(?![^(]*\))/)) assert.match(parte.trim(), /^(none|(transform|translate|scale|opacity|visibility)\b)/, `só transform e opacity animam: ${t[0]}`);
});

test("fechar é idempotente (2º Esc e toque no fundo durante a transição) e o foco volta ao elemento tocado, mesmo não focável", async () => {
  const r = doc.createElement("div");
  let n = 0;
  M.setSheetRerender(() => M.render(M.h(M.Folha, { tick: n++ }), r)); M.render(M.h(M.Folha, { tick: n++ }), r);
  await new Promise((ok) => setTimeout(ok, 350)); // o movimento baixa 300 ms depois do 1º desenho
  doc.querySelector = () => r.porClasse("sheet")[0];
  const cartao = Object.assign(doc.createElement("div"), { isConnected: true, closest: () => null, getBoundingClientRect: () => ({ width: 200, top: 100, bottom: 200 }) });
  doc.activeElement = doc.body;
  let fechou = 0;
  M.openSheet(() => M.h(M.SheetHead, { kicker: "Teste", title: "Cartão fictício" }), () => { fechou++; }, { de: cartao }); await tick();
  doc.documentElement.setAttribute("data-graf", "alto");
  doc.startViewTransition = (f: () => Promise<void>) => ({ finished: new Promise<void>((ok) => setTimeout(() => { void f().then(ok); }, 30)) });
  M.closeSheet(); tecla("Escape"); M.closeSheet();
  await new Promise((ok) => setTimeout(ok, 80));
  assert.equal(M.isSheetOpen(), false);
  assert.equal(fechou, 1, "onClose uma vez só");
  assert.equal(doc.activeElement, cartao, "o foco volta ao cartão tocado, não ao body");
  assert.equal(cartao.getAttribute("tabindex"), "-1", "focável só enquanto tem o foco");
  delete doc.startViewTransition;
});
