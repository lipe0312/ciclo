// #516/#519 Peças de seleção em lib/ui: Liga (passo 1), Seg com aba que desliza (passo 4) e Menu que nasce do botão (passo 7).
// Comportamento (papel, aria, toque, teclado, fechar), modo reduzir movimento e Econômico pelo CSS, e só transform/opacity/scale animam.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { LIGA } from "@ciclo/core";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const RAIZ = join(import.meta.dirname, ".."), SRC = join(RAIZ, "src");
const ler = (p: string) => readFileSync(join(SRC, p), "utf8");
const g = globalThis as any;
let reduzir = false;
const docTeclas: ((e: any) => void)[] = [];
let M: any;

before(async () => {
  instalarNavegador("#comida");
  g.window = g;
  g.matchMedia = (q: string) => ({ get matches() { return /reduced-motion/.test(q) ? reduzir : false; }, addEventListener() {}, removeEventListener() {} });
  g.document.addEventListener = (t: string, f: (e: any) => void) => { if (t === "keydown") docTeclas.push(f); };
  g.document.removeEventListener = (t: string, f: (e: any) => void) => { if (t === "keydown") docTeclas.splice(docTeclas.indexOf(f) >>> 0, 1); };
  const dir = mkdtempSync(join(tmpdir(), "ciclo-516-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Liga } from "./src/lib/ui/liga.tsx"; export { Menu } from "./src/lib/ui/menu.tsx"; export { Seg } from "./src/lib/ui/index.tsx";
      export { h, render } from "preact";`, resolveDir: RAIZ, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  M = await import(pathToFileURL(out).href); rmSync(dir, { recursive: true, force: true });
});

const tick = (ms = 50) => // os efeitos do Preact rodam ~35 ms depois (sem requestAnimationFrame)
  new Promise((r) => setTimeout(r, ms));
const montar = (vnode: unknown) => { const raiz = g.document.createElement("div") as No; M.render(vnode, raiz); return raiz; };

test("Liga: role switch, aria-checked, toque muda; só estica depois do 1º toque; desabilitado e ocupado não mudam", async () => {
  const pedidos: boolean[] = [];
  let ligado = false;
  const raiz = g.document.createElement("div") as No;
  const desenha = () => M.render(M.h(M.Liga, { ligado, rotulo: "Água", onMuda: (v: boolean) => { pedidos.push(v); ligado = v; desenha(); } }), raiz);
  desenha();
  const b = raiz.todos().find((e) => e.getAttribute("role") === "switch")!;
  assert.equal(b.getAttribute("aria-label"), "Água");
  assert.equal(b.getAttribute("aria-checked"), "false");
  assert.equal(b.hasAttribute("data-mexeu"), false, "abrir a tela não estica");
  b.click(); await tick();
  assert.deepEqual(pedidos, [true]);
  assert.equal(b.getAttribute("aria-checked"), "true");
  assert.equal(b.hasAttribute("data-mexeu"), true);
  let chamou = false;
  const d = montar(M.h(M.Liga, { ligado: true, rotulo: "Proteína", desabilitado: true, onMuda: () => { chamou = true; } })).todos()[0];
  d.click();
  const o = montar(M.h(M.Liga, { ligado: false, rotulo: "Calorias", ocupado: true, onMuda: () => { chamou = true; } })).todos()[0];
  o.dispatch("click");
  assert.equal(o.getAttribute("aria-disabled"), "true");
  assert.equal(chamou, false);
});

test("Seg desliza: uma marca só (aria-hidden) antes das opções; sem `desliza` nada muda; aria-pressed segue a escolha", () => {
  const opts = [["dia", "Dia"], ["semana", "Semana"]];
  const com = montar(M.h(M.Seg, { opts, value: "semana", onPick() {}, label: "Seções", desliza: true })).todos()[0];
  assert.match(com.className, /\bseg\b/); assert.match(com.className, /\bdesliza\b/);
  const ind = com.childNodes[0];
  assert.equal(ind.className, "seg-ind"); assert.equal(ind.getAttribute("aria-hidden"), "true");
  assert.deepEqual(com.childNodes.slice(1).map((b: No) => b.getAttribute("aria-pressed")), ["false", "true"]);
  const sem = montar(M.h(M.Seg, { opts, value: "dia", onPick() {}, label: "Seções" })).todos()[0];
  assert.equal(sem.porClasse("seg-ind").length, 0);
  assert.doesNotMatch(sem.className, /desliza/);
});

test("Menu: o botão abre e fecha; itens com role menuitem; escolher age e fecha; Esc fecha; com reduzir movimento sai seco", async () => {
  reduzir = true;
  const escolhidos: string[] = [];
  const raiz = montar(M.h(M.Menu, {
    rotulo: "Atalhos", cls: "cv-mais",
    gatilho: (p: any) => M.h("button", { type: "button", "aria-label": "Mais", ...p }),
    itens: [{ id: "a", rotulo: "Anexar", onEscolher: () => escolhidos.push("a") }, { id: "n", rotulo: "Nova conversa", onEscolher: () => escolhidos.push("n") }],
  }));
  const botao = raiz.todos().find((e) => e.getAttribute("aria-label") === "Mais")!;
  assert.equal(botao.getAttribute("aria-haspopup"), "menu");
  assert.equal(botao.getAttribute("aria-expanded"), "false");
  botao.click(); await tick();
  const menu = () => raiz.todos().find((e) => e.getAttribute("role") === "menu");
  assert.ok(menu(), "abriu");
  assert.equal(botao.getAttribute("aria-expanded"), "true");
  assert.match(menu()!.className, /entra-popover/, "nasce com o M4");
  assert.ok(menu()!.getAttribute("data-lado") && menu()!.getAttribute("data-alinha"));
  const itens = raiz.todos().filter((e) => e.getAttribute("role") === "menuitem");
  assert.deepEqual(itens.map(texto), ["Anexar", "Nova conversa"]);
  itens[1].click(); await tick();
  assert.deepEqual(escolhidos, ["n"]);
  assert.equal(menu(), undefined, "fechou na hora (reduzir movimento)");
  botao.click(); await tick();
  assert.ok(menu());
  docTeclas.forEach((f) => f({ key: "Escape", preventDefault() {} })); await tick();
  assert.equal(menu(), undefined, "Esc fecha");
  reduzir = false;
  botao.click(); await tick();
  botao.click(); await tick();
  assert.match(menu()!.className, /sai-popover/, "sai com o M4 antes de sumir");
  await tick(260);
  assert.equal(menu(), undefined);
});

test("CSS das peças: só transform/opacity/scale animam; LIGA do core no keyframe; Econômico sem esticar; reduzir seco", () => {
  const liga = ler("lib/ui/liga.css"), menu = ler("lib/ui/menu.css"), app = ler("app.css");
  const seg = app.slice(app.indexOf("/* #516 passo 4"), app.indexOf("label.f,.f"));
  for (const css of [liga, menu, seg]) {
    const semParenteses = (t: string) => { let x = t; while (/\([^()]*\)/.test(x)) x = x.replace(/\([^()]*\)/g, ""); return x; };
    for (const [, props] of css.matchAll(/transition:([^;}]+)/g)) for (const p of semParenteses(props).split(",")) assert.match(p.trim(), /^(transform|opacity|scale|translate|none)\b/, p);
    assert.doesNotMatch(css.replace(/@keyframes[^{]+\{([^{}]*\{[^}]*\})*[^}]*\}/g, ""), /animation:[^;}]*(width|height|left|top)/);
  }
  const quadros = [...liga.matchAll(/@keyframes [\w-]+\{([^@]*?)\}\}/g)];
  assert.equal(quadros.length, 2, "liga-on e liga-off");
  for (const k of quadros) {
    assert.ok(k[1].includes(`${LIGA.meio * 100}%{scale:${LIGA.estica} ${String(LIGA.afina).replace(/^0/, "")}`), k[1]);
    assert.doesNotMatch(k[1], /width|height|left|margin/);
  }
  assert.match(liga, /:root\[data-graf="eco"\] \.liga \.liga-bola\{animation:none\}/);
  assert.match(liga, /prefers-reduced-motion:reduce\)\{[^}]*\.liga-bola[^}]*\{transition:none;animation:none\}/);
  assert.match(seg, /\.seg-ind\{[^}]*transform-origin:0 0/);
  assert.match(liga, /min-height:var\(--alvo\)/); assert.match(menu, /\.menu-item\{[^}]*min-height:var\(--alvo\)/);
  assert.doesNotMatch(liga + menu, /:hover/, "só toque");
});
