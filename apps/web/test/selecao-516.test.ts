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
const docOuv: Record<string, Set<(e: any) => void>> = {};
const mudancas = new Set<(e: { matches: boolean }) => void>(); // ouvintes de "change" do reduzir movimento
let M: any;

// seletores que as peças usam: [":scope>"]tag.classe[attr="valor"]
const casa = (el: No, sel: string) => {
  const m = sel.match(/^([a-z]*)(?:\.([\w-]+))?(?:\[([\w-]+)="([^"]*)"\])?$/)!;
  return (!m[1] || el.localName === m[1]) && (!m[2] || el.className.split(/\s+/).includes(m[2])) && (!m[3] || el.getAttribute(m[3]) === m[4]);
};
const busca = (raiz: No, sel: string) => sel.startsWith(":scope>")
  ? raiz.childNodes.filter((c) => c.nodeType === 1 && casa(c, sel.slice(7))) : raiz.todos().filter((c) => casa(c, sel));

before(async () => {
  instalarNavegador("#comida");
  g.window = g; g.innerWidth = 390; g.innerHeight = 844;
  g.matchMedia = (q: string) => ({ get matches() { return /reduced-motion/.test(q) ? reduzir : false; },
    addEventListener: (_t: string, f: any) => mudancas.add(f), removeEventListener: (_t: string, f: any) => mudancas.delete(f) });
  Object.assign(No.prototype, {
    querySelector(this: No, sel: string) { return busca(this, sel)[0] ?? null; },
    querySelectorAll(this: No, sel: string) { return busca(this, sel); },
    contains(this: No, el: No) { return el === this || this.todos().includes(el); },
    focus(this: No) { g.document.activeElement = this; },
    getBoundingClientRect: () => ({ left: 170, top: 700, width: 44, height: 44 }),
    getAnimations: () => [],
    animate(this: any, kf: unknown, opt: unknown) { (this.anim ??= []).push({ kf, opt }); return { finished: new Promise(() => {}), finish() {}, cancel() {} }; },
  });
  g.document.addEventListener = (t: string, f: (e: any) => void) => { if (t === "keydown") docTeclas.push(f); else (docOuv[t] ??= new Set()).add(f); };
  g.document.removeEventListener = (t: string, f: (e: any) => void) => { if (t === "keydown") docTeclas.splice(docTeclas.indexOf(f) >>> 0, 1); else docOuv[t]?.delete(f); };
  const dir = mkdtempSync(join(tmpdir(), "ciclo-516-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Liga } from "./src/lib/ui/liga.tsx"; export { Menu } from "./src/lib/ui/menu.tsx"; export { Seg } from "./src/lib/ui/index.tsx";
      export { anima } from "./src/lib/ui/desliza-anima.ts";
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

test("Seg desliza: trocar a escolha põe a marca na opção nova e anima da antiga (frente adiantada, termina exata); rótulo novo remede", async () => {
  const opts = [["dia", "Dia"], ["semana", "Semana"], ["alimentos", "Alimentos"]];
  const raiz = g.document.createElement("div") as No;
  const desenha = (value: string, o = opts) => M.render(M.h(M.Seg, { opts: o, value, onPick() {}, label: "Seções", desliza: true }), raiz);
  desenha("dia");
  const seg = raiz.todos()[0], botoes = () => seg.childNodes.slice(1) as any[], ind = seg.childNodes[0] as any;
  const medidas = (ws: number[]) => { let x = 4; botoes().forEach((b, i) => { Object.assign(b, { offsetLeft: x, offsetTop: 4, offsetWidth: ws[i], offsetHeight: 44 }); x += ws[i]; }); };
  medidas([110, 110, 110]);
  desenha("semana"); // 1ª medida: põe sem animar e pede o animador
  assert.equal(seg.getAttribute("data-ind"), "");
  assert.equal(ind.style.translate, "114px 4px");
  await tick(400); // o animador baixa 300 ms depois
  desenha("alimentos");
  assert.equal(ind.style.translate, "224px 4px"); assert.equal(ind.style.width, "110px");
  const a = ind.anim?.at(-1);
  assert.ok(a, "animou a troca");
  assert.equal(a.opt.duration, 620); assert.equal(a.opt.easing, "linear");
  assert.equal(a.kf[0].transform, "translateX(-110px) scaleX(1)", "parte da opção antiga");
  assert.equal(a.kf.at(-1).transform, "translateX(0px) scaleX(1)", "termina exata na nova");
  assert.ok(a.kf.some((q: any) => Number(q.transform.match(/scaleX\(([\d.]+)\)/)[1]) > 1.2), "estica no caminho");
  const n = ind.anim.length;
  medidas([90, 150, 130]); // rótulos maiores, mesma escolha: remede sem animar
  desenha("alimentos", [["dia", "Dia"], ["semana", "Semana toda"], ["alimentos", "Alimentos"]]);
  assert.equal(ind.style.translate, "244px 4px"); assert.equal(ind.style.width, "130px");
  assert.equal(ind.anim.length, n, "remedir não anima");
  reduzir = true; desenha("dia"); reduzir = false;
  assert.equal(ind.anim.length, n, "reduzir movimento: troca seca");
  assert.equal(ind.style.translate, "4px 4px");
});

test("aba no meio do deslize: ligar reduzir movimento termina a animação na hora", () => {
  mudancas.clear(); // o teste anterior deixou uma aba "animando" (o finished do DOM falso nunca resolve)
  let terminou = false, solta: () => void = () => {};
  const ind = { animate: () => ({ finished: new Promise<void>((r) => { solta = r; }), finish() { terminou = true; } }) };
  const anim = M.anima(ind, { x: 0, w: 100 }, { x: 100, w: 100 });
  assert.ok(anim);
  assert.equal(mudancas.size, 1, "escuta o reduzir movimento enquanto anima");
  mudancas.forEach((f) => f({ matches: true }));
  assert.equal(terminou, true);
  solta();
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
  const itens = () => raiz.todos().filter((e) => e.getAttribute("role") === "menuitem");
  assert.ok(menu(), "abriu");
  assert.equal(botao.getAttribute("aria-expanded"), "true");
  assert.match(menu()!.className, /entra-popover/, "nasce com o M4");
  assert.equal(menu()!.getAttribute("data-lado"), "cima");
  assert.equal(menu()!.style["--menu-x"], "-28px", "botão em x 170 numa tela de 390: o menu de 240 recua para caber");
  assert.equal(menu()!.style["--origem"], "50px bottom", "cresce do meio do botão");
  assert.deepEqual(itens().map(texto), ["Anexar", "Nova conversa"]);
  assert.equal(g.document.activeElement, itens()[0], "abrir (toque ou teclado) põe o foco no 1º item");
  itens()[1].click(); await tick();
  assert.deepEqual(escolhidos, ["n"]);
  assert.equal(menu(), undefined, "fechou na hora (reduzir movimento)");
  assert.equal(g.document.activeElement, botao, "escolher devolve o foco ao botão");
  botao.click(); await tick();
  // toque fora: fecha e engole o clique (não ativa a aba de baixo)
  const fora = g.document.createElement("button");
  [...(docOuv.pointerdown ?? [])].forEach((f) => f({ target: fora }));
  let parou = false, impediu = false;
  [...(docOuv.click ?? [])].forEach((f) => f({ target: fora, preventDefault() { impediu = true; }, stopPropagation() { parou = true; } }));
  await tick();
  assert.equal(menu(), undefined, "toque fora fecha");
  assert.ok(parou && impediu, "o clique do toque fora não chega embaixo");
  assert.equal(docOuv.click?.size ?? 0, 0, "engoliu só um clique");
  botao.click(); await tick();
  docTeclas.forEach((f) => f({ key: "Escape", preventDefault() {} })); await tick();
  assert.equal(menu(), undefined, "Esc fecha");
  assert.equal(g.document.activeElement, botao);
  reduzir = false;
  botao.click(); await tick();
  const ev = (key: string) => menu()!.dispatch("keydown", { key, preventDefault() {} });
  ev("ArrowDown"); assert.equal(g.document.activeElement, itens()[1]);
  ev("ArrowDown"); assert.equal(g.document.activeElement, itens()[0], "volta ao início");
  ev("End"); assert.equal(g.document.activeElement, itens()[1]);
  const tab = ev("Tab"); await tick();
  assert.equal((tab as any).defaultPrevented, false, "Tab fecha e segue para o próximo da página");
  assert.match(menu()!.className, /sai-popover/, "sai com o M4 antes de sumir");
  assert.ok(menu()!.hasAttribute("inert") && menu()!.getAttribute("aria-hidden") === "true", "saindo: inerte");
  itens()[0].click(); await tick(10);
  assert.deepEqual(escolhidos, ["n"], "saindo: tocar não age");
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
  // Econômico vence o estique: o seletor dele tem data-mexeu (mais específico que .liga[data-mexeu][aria-checked]) e vem depois
  const eco = liga.indexOf(':root[data-graf="eco"] .liga[data-mexeu] .liga-bola'), estique = liga.lastIndexOf(".liga[data-mexeu][aria-checked=");
  assert.ok(eco > estique && estique > 0, "regra do Econômico mais forte e depois do estique");
  assert.match(liga.slice(eco), /^[^{]*\{animation:none\}/);
  assert.match(liga, /prefers-reduced-motion:reduce\)\{[^}]*\.liga-bola[^}]*\{transition:none;animation:none\}/);
  assert.match(seg, /\.seg-ind\{[^}]*transform-origin:0 0/);
  assert.match(liga, /min-height:var\(--alvo\)/); assert.match(menu, /\.menu-item\{[^}]*min-height:var\(--alvo\)/);
  assert.doesNotMatch(liga + menu, /:hover/, "só toque");
});

test("Menu (#557, título seletor): item marcado vira menuitemradio com aria-checked, o foco abre nele e escolher a atual não age", async () => {
  reduzir = true;
  const escolhidos: string[] = [];
  const raiz = montar(M.h(M.Menu, {
    rotulo: "Vistas", cls: "tit-sel",
    gatilho: (p: any) => M.h("button", { type: "button", "aria-label": "Treino", ...p }),
    itens: [{ id: "a", rotulo: "Hoje", marcado: false, onEscolher: () => escolhidos.push("a") }, { id: "b", rotulo: "Semana", marcado: true, onEscolher: () => escolhidos.push("b") }],
  }));
  const botao = raiz.todos().find((e) => e.getAttribute("aria-label") === "Treino")!;
  botao.click(); await tick();
  const itens = raiz.todos().filter((e) => e.getAttribute("role") === "menuitemradio");
  assert.deepEqual(itens.map((e) => e.getAttribute("aria-checked")), ["false", "true"]);
  assert.equal(g.document.activeElement, itens[1], "o foco abre na vista atual");
  itens[0].click(); await tick();
  assert.deepEqual(escolhidos, ["a"]);
  assert.equal(g.document.activeElement, botao, "escolher devolve o foco ao título");
});
