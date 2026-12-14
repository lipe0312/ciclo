// #417 As 10 dicas como peças em lib/dicas: tokens em app.css batem com o core, reduzir movimento zera e o Econômico fica ≤ 320 ms,
// só transform/opacity/clip-path animam nos keyframes, cada peça com troca seca, o elástico da página (√dy × 3, volta com gel), o
// helper de Doherty (dois tempos), a lente da pílula pela velocidade e nenhum `navigator.vibrate` no app (dica 10).
import { test, before, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { CASCATA, CROSSFADE, DUR, ECO_TETO_MS, MASCARA, PALCO, POPOVER_DE, PULSO, ALVO, ANTECIPA, CURVAS, curvaDe } from "@ciclo/core";

const RAIZ = join(import.meta.dirname, ".."), SRC = join(RAIZ, "src");
const ler = (p: string) => readFileSync(join(SRC, p), "utf8");
const css = ler("app.css"), bloco = css.slice(css.indexOf("/* #417 Tokens"));
const dicasCss = ler("lib/dicas/dicas.css");

// ---------- navegador mínimo ----------
const g = globalThis as any;
let reduzir = false, graf = "alto";
const classes = (s = new Set<string>()) => ({ s, add: (...c: string[]) => c.forEach((x) => s.add(x)), remove: (...c: string[]) => c.forEach((x) => s.delete(x)), contains: (c: string) => s.has(c), toggle: (c: string, on?: boolean) => { if (on ?? !s.has(c)) s.add(c); else s.delete(c); } });
const ouvintesDoc: Record<string, ((e: any) => void)[]> = {};
function elemento(extra: Record<string, unknown> = {}) {
  const props: Record<string, string> = {}, anim: { kf: any; opt: any }[] = [], ouv: Record<string, (() => void)[]> = {};
  return {
    classList: classes(), offsetWidth: 0, isConnected: true, anim, props, ouv, children: [] as any[],
    style: { setProperty: (k: string, v: string) => { props[k] = v; }, removeProperty: (k: string) => { delete props[k]; } },
    addEventListener: (t: string, f: () => void) => { (ouv[t] ??= []).push(f); }, removeEventListener: (t: string, f: () => void) => { ouv[t] = (ouv[t] ?? []).filter((x) => x !== f); },
    animate(kf: any, opt: any) { anim.push({ kf, opt }); return { finished: Promise.resolve() }; },
    matches: () => true, focus() { g.document.activeElement = this; }, getAttribute: () => null, setAttribute() {}, removeAttribute() {},
    ...extra,
  };
}
const html = { ...elemento(), getAttribute: (k: string) => (k === "data-graf" ? graf : null), style: { setProperty() {}, getPropertyValue: () => "" } };
const main = elemento();
g.document = {
  documentElement: html, activeElement: null, scrollingElement: null as any, hasFocus: () => true,
  addEventListener: (t: string, f: (e: any) => void) => { (ouvintesDoc[t] ??= []).push(f); },
  removeEventListener: (t: string, f: (e: any) => void) => { ouvintesDoc[t] = (ouvintesDoc[t] ?? []).filter((x) => x !== f); },
  querySelector: (s: string) => (s === ".app>.main" ? main : null),
};
g.matchMedia = (q: string) => ({ get matches() { return /reduced-motion/.test(q) ? reduzir : false; }, addEventListener() {}, removeEventListener() {} });
g.getComputedStyle = () => ({ overflowY: "visible" });
g.innerHeight = 844; g.innerWidth = 390;
const disparar = (t: string, e: any) => (ouvintesDoc[t] ?? []).forEach((f) => f(e));

let D: any, E: any, P: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-417-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export * as D from "./src/lib/dicas/index.ts"; export * as E from "./src/lib/dicas/elastico.ts"; export * as P from "./src/lib/pilula/arrasto.ts";`, resolveDir: RAIZ, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  ({ D, E, P } = await import(pathToFileURL(out).href)); rmSync(dir, { recursive: true, force: true });
});
beforeEach(() => { reduzir = false; graf = "alto"; html.classList.s.clear(); });

// ---------- tokens (M2, M3, M4, M6, M9; dicas 1, 3, 5, 6, 7) ----------
const token = (fonte: string, nome: string) => fonte.match(new RegExp(`${nome}:([^;}]+)`))?.[1]?.trim();
const ms = (v?: string) => Number(v?.replace("ms", ""));

test("os tokens do #417 existem em app.css com os valores do core", () => {
  assert.equal(ms(token(bloco, "--dur-entra")), DUR.entra);
  assert.equal(ms(token(bloco, "--dur-sai")), DUR.sai);
  assert.equal(token(bloco, "--ease-out"), CURVAS.out); assert.equal(token(bloco, "--ease-in"), CURVAS.in); assert.equal(token(bloco, "--ease-in-out"), CURVAS.inOut);
  assert.equal(token(bloco, "--alvo-pri"), `${ALVO.pri}px`);
  assert.equal(ms(token(bloco, "--dur-pulsa")), PULSO.ms); assert.equal(token(bloco, "--curva-pulsa"), PULSO.curva);
  assert.equal(Number(token(bloco, "--pulsa-escala")), PULSO.escala); assert.equal(token(bloco, "--pulsa-halo"), `${PULSO.halo}px`); assert.equal(Number(token(bloco, "--selo-escala")), PULSO.seloEscala);
  assert.equal(ms(token(bloco, "--dur-cross")), CROSSFADE.ms); assert.equal(ms(token(bloco, "--dur-cross-escala")), CROSSFADE.escalaMs);
  assert.equal(token(bloco, "--cross-blur"), `${CROSSFADE.blur}px`); assert.equal(Number(token(bloco, "--cross-de")), CROSSFADE.escalaDe);
  assert.equal(ms(token(bloco, "--dur-mascara")), MASCARA.ms); assert.equal(token(bloco, "--curva-mascara"), MASCARA.curva);
  assert.equal(Number(token(bloco, "--palco-escala")), PALCO.escala); assert.equal(Number(token(bloco, "--palco-veu")), Number((1 - PALCO.brilho).toFixed(2)));
  assert.equal(Number(token(bloco, "--palco-barra-op")), PALCO.barraOpacidade); assert.equal(Number(token(bloco, "--palco-barra-escala")), PALCO.barraEscala);
  assert.match(bloco, /:root\[data-graf="alto"\]\{--palco-desfoque:6px\}/, "desfoque de 6 px só no Alto");
  assert.equal(Number(token(bloco, "--popover-de")), POPOVER_DE); assert.equal(ms(token(bloco, "--cascata-passo")), CASCATA.passo);
  assert.equal(Number(token(bloco, "--antecipa")), ANTECIPA.escala); assert.equal(ms(token(bloco, "--dur-antecipa")), ANTECIPA.ms);
});

test("Econômico: nenhuma duração passa de 320 ms e o pulso não quica; reduzir movimento zera todas", () => {
  const eco = bloco.match(/:root\[data-graf="eco"\]\{([^}]+)\}/)![1];
  for (const [, v] of eco.matchAll(/--dur-[\w-]+:(\d+)ms/g)) assert.ok(Number(v) <= ECO_TETO_MS, v);
  assert.match(eco, /--curva-pulsa:var\(--ease-out\)/);
  const durBase = [...bloco.slice(0, bloco.indexOf(":root[data-graf")).matchAll(/(--dur-[\w-]+):(\d+)ms/g)];
  for (const [, nome, v] of durBase) if (Number(v) > ECO_TETO_MS) assert.match(eco, new RegExp(`${nome}:`), `${nome} sem teto no Econômico`);
  const reduz = bloco.match(/prefers-reduced-motion:reduce\)\{:root\{([^}]+)\}/)![1];
  for (const [, nome] of durBase) assert.match(reduz, new RegExp(`${nome}:0ms`), `${nome} não zera com reduzir movimento`);
});

test("só transform, scale, translate, opacity, clip-path e stroke-dashoffset (anel, §11) animam nos keyframes das peças", () => {
  for (const fonte of [bloco, dicasCss, ler("lib/pilula/pilula.css")]) {
    for (const [, corpo] of fonte.matchAll(/@keyframes [\w-]+\{((?:[^{}]*\{[^}]*\})+)\}/g)) {
      for (const [, prop] of corpo.matchAll(/[{;]\s*([a-z-]+):/g)) assert.ok(["transform", "scale", "translate", "opacity", "clip-path", "filter", "stroke-dashoffset"].includes(prop) && (prop !== "filter" || /pilula-entra/.test(fonte)), `anima ${prop}`);
    }
  }
  assert.ok(!/transition:[^;}]*\bheight\b/.test(bloco + dicasCss), "nunca height animado");
  for (const fonte of [bloco, dicasCss, ler("lib/pilula/pilula.css")]) { // dica 3: o blur é pose, nunca transição
    for (const [t] of fonte.matchAll(/transition:[^;}]*/g)) assert.ok(!/\bfilter\b/.test(t), `transição de filter: ${t}`);
  }
});

test("M4: popover nasce a 0,95 com opacidade 0 e sai com ease-in no tempo de saída", () => {
  assert.match(bloco, /@keyframes entra-popover\{from\{opacity:0;scale:var\(--pose-popover-ini\)\}\}/);
  assert.match(bloco, /--pose-popover-ini:var\(--popover-de\)/);
  assert.match(bloco, /\.sai-popover\{[^}]*var\(--dur-sai\) var\(--ease-in\)/);
});

// ---------- peças ----------
test("dica 1: pulsa marca o elemento tocado; selo usa a variante; com reduzir movimento não pulsa", () => {
  const b = elemento();
  assert.equal(D.pulsa(b), true); assert.ok(b.classList.contains("dica-pulsa"));
  const s = elemento(); D.pulsa(s, "selo"); assert.ok(s.classList.contains("dica-selo"));
  reduzir = true; const c = elemento();
  assert.equal(D.pulsa(c), false); assert.ok(!c.classList.contains("dica-pulsa"));
  assert.match(dicasCss, /\.dica-pulsa\{animation:dica-pulsa var\(--dur-pulsa\) var\(--curva-pulsa\)\}/);
  assert.match(dicasCss, /\.dica-selo\{animation:dica-selo var\(--t-press\) var\(--mola-press\)\}/);
});

test("dica 1: um pulso novo no mesmo botão não é encurtado pelo anterior; só a animação do próprio botão encerra", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const b = elemento();
    D.pulsa(b); mock.timers.tick(700);
    D.pulsa(b); mock.timers.tick(300); // o timer do 1º (900 ms) teria tirado a classe aqui
    assert.ok(b.classList.contains("dica-pulsa"), "o 2º pulso foi cortado pelo timer do 1º");
    const fim = (e: object) => (b.ouv.animationend ?? []).forEach((f: any) => f({ target: b, pseudoElement: "", ...e }));
    fim({ animationName: "dica-halo", pseudoElement: "::after" }); fim({ animationName: "dica-check", target: {} });
    assert.ok(b.classList.contains("dica-pulsa"), "o halo ou o check encerraram o pulso");
    fim({ animationName: "dica-pulsa" });
    assert.ok(!b.classList.contains("dica-pulsa"));
    assert.equal(b.ouv.animationend.length, 0, "nenhum ouvinte sobra");
  } finally { mock.timers.reset(); }
});

test("M11 e M12: o check se desenha até 60 ms depois do pulso e cada animação tem poses --pose-* de início e fim", () => {
  assert.ok(ms(token(bloco, "--check-atraso")) > 0 && ms(token(bloco, "--check-atraso")) <= 60);
  assert.match(dicasCss, /\.dica-pulsa svg\.i:has\(>use\[href="#i-check"\]\)\{animation:dica-check [^;}]*var\(--check-atraso\) both\}/);
  assert.match(dicasCss, /@keyframes dica-check\{from\{clip-path:var\(--pose-check-ini\)\}to\{clip-path:var\(--pose-check-fim\)\}\}/);
  assert.match(dicasCss, /@keyframes dica-pulsa\{from,to\{scale:var\(--pose-repouso\)\}50%\{scale:var\(--pose-pulsa\)\}\}/);
  assert.match(dicasCss, /@keyframes dica-selo\{from,to\{scale:var\(--pose-repouso\)\}40%\{scale:var\(--pose-selo\)\}\}/);
  assert.match(dicasCss, /@keyframes dica-halo\{from\{[^}]*scale:var\(--pose-halo-ini\)\}to\{[^}]*scale:var\(--pose-halo-fim\)\}\}/);
  assert.match(dicasCss, /@keyframes dica-cascata\{from\{opacity:0;translate:var\(--pose-cascata-ini\)\}\}/);
  for (const [, nome] of (dicasCss + bloco).matchAll(/var\((--pose-[\w-]+)\)/g)) assert.ok(token(bloco, nome), `${nome} sem valor em app.css`);
  for (const [, corpo] of dicasCss.matchAll(/@keyframes dica-[\w-]+\{((?:[^{}]*\{[^}]*\})+)\}/g)) { // nenhum número solto de escala: tudo é pose
    assert.ok(!/scale:[\d.]/.test(corpo), `escala sem pose: ${corpo}`);
  }
});

test("dica 5: revela por clip-path inset em 380 ms; Econômico 320; reduzir movimento não anima", () => {
  const p = elemento(); D.revela(p, "esquerda");
  assert.deepEqual(p.anim[0].kf, { clipPath: ["inset(0 100% 0 0)", "inset(0 0 0 0)"] });
  assert.deepEqual([p.anim[0].opt.duration, p.anim[0].opt.easing], [MASCARA.ms, MASCARA.curva]);
  graf = "eco"; const e = elemento(); D.revela(e); assert.equal(e.anim[0].opt.duration, 320); assert.equal(e.anim[0].kf.clipPath[0], "inset(0 0 100% 0)");
  reduzir = true; const r = elemento(); assert.equal(D.revela(r), null); assert.equal(r.anim.length, 0);
});

test("dica 6: focoEm liga o palco, foca o elemento e, ao soltar, devolve o foco a quem tinha", () => {
  const antes = elemento(), cartao = elemento();
  g.document.activeElement = antes;
  const soltar = D.focoEm(cartao);
  assert.ok(html.classList.contains("palco-on")); assert.equal(g.document.activeElement, cartao);
  soltar();
  assert.ok(!html.classList.contains("palco-on")); assert.equal(g.document.activeElement, antes);
  assert.match(dicasCss, /html\.palco-on \.app>\.main\{scale:var\(--palco-escala\)/);
});

test("M1: cascata só na 1ª entrada, ordem até o 6º; seca no Econômico e com reduzir movimento", () => {
  D._zerarCascata();
  const l = elemento(); l.children = Array.from({ length: 9 }, () => elemento());
  assert.equal(D.cascata(l, "lista-a"), true);
  assert.deepEqual(l.children.map((c: any) => c.props["--ordem"]), ["0", "1", "2", "3", "4", "5", "5", "5", "5"]);
  assert.equal(D.cascata(l, "lista-a"), false, "filtrar ou redesenhar não repete");
  graf = "eco"; assert.equal(D.cascata(elemento({ children: [elemento()] }), "lista-b"), false);
  graf = "alto"; reduzir = true; assert.equal(D.cascata(elemento({ children: [elemento()] }), "lista-c"), false);
});

test("M6: antecipar recua a 0,97 em 80 ms e então age; com reduzir movimento age na hora", async () => {
  const b = elemento(); let agiu = 0;
  await D.antecipar(b, () => { agiu++; });
  assert.deepEqual(b.anim[0].kf, { scale: ["1", "0.97"] }); assert.equal(b.anim[0].opt.duration, 80); assert.equal(agiu, 1);
  reduzir = true; const c = elemento(); D.antecipar(c, () => { agiu++; });
  assert.equal(agiu, 2, "age sem esperar"); assert.equal(c.anim.length, 0);
});

test("dica 2: sem suporte a View Transition, cresceDe e voltaPara trocam seco; cartão → página sem quique (M10)", () => {
  let n = 0; D.cresceDe(elemento(), () => { n++; }, () => null); D.voltaPara(elemento(), () => { n++; }, () => elemento());
  assert.equal(n, 2);
  // a curva do CSS é a que o core manda para "pagina": ease-out entrando, ease-in saindo (nunca a mola que passa do ponto)
  const curva = (sel: string) => dicasCss.match(new RegExp(`${sel}\\{[^}]*animation-timing-function:var\\((--[\\w-]+)\\)`))?.[1];
  const ALTO = { nivel: "alto" as const, reduzir: false };
  assert.equal(token(bloco, curva("::view-transition-group\\(met\\)")!), curvaDe("pagina", ALTO));
  assert.equal(token(bloco, curva("html\\.vt-met-sai::view-transition-group\\(met\\)")!), curvaDe("pagina", ALTO, true));
  assert.ok(!/view-transition-group\(met\)\{[^}]*mola/.test(dicasCss), "o grupo met não usa mola");
});

test("dica 3: IconeTroca deixa os dois ícones no DOM e o CSS cruza com blur de 3 px e escala 0,6", () => {
  assert.match(ler("lib/dicas/icone-troca.tsx"), /<Icon id=\{de\} cls="ic-de" \/><Icon id=\{para\} cls="ic-para" \/>/);
  assert.match(bloco, /\.ic-troca \.ic-para,\.ic-troca\[data-on\] \.ic-de\{opacity:0;filter:blur\(var\(--cross-blur\)\);scale:var\(--cross-de\)\}/);
  assert.match(bloco, /\.ic-troca svg\.i\{grid-area:1\/1;transition:opacity var\(--dur-cross\) var\(--ease-out\),scale var\(--dur-cross-escala\) var\(--mola-press\)\}/);
  assert.match(ler("lib/pilula/pilula.css"), /filter:blur\(var\(--cross-blur\)\);scale:var\(--cross-de\)/, "a barra usa os mesmos tokens");
});

test("dica 4: a página estica √dy × 3 no topo, solta com gel e não mexe no meio da rolagem", () => {
  const rola = { scrollTop: 0, clientHeight: 800, scrollHeight: 2000 };
  g.document.scrollingElement = rola;
  const alvo = { closest: () => null, parentElement: null };
  const solta = E.ligarElastico(g.document);
  assert.ok(html.classList.contains("elastico-on"));
  const toque = (y: number) => ({ touches: [{ clientY: y }], target: alvo });
  disparar("touchstart", toque(100)); disparar("touchmove", toque(200));
  assert.ok(main.classList.contains("elastico")); assert.equal(main.props["--elastico"], "30.0px");
  disparar("touchend", { touches: [] });
  assert.ok(main.classList.contains("elastico-solta") && !main.classList.contains("elastico")); assert.equal(main.props["--elastico"], "0px");
  rola.scrollTop = 500; main.classList.s.clear();
  disparar("touchstart", toque(100)); disparar("touchmove", toque(200));
  assert.ok(!main.classList.contains("elastico"), "no meio da página, rola normal");
  rola.scrollTop = 1200; disparar("touchstart", toque(300)); disparar("touchmove", toque(200));
  assert.equal(main.props["--elastico"], "-30.0px", "no fim, estica para cima");
  solta(); assert.ok(!html.classList.contains("elastico-on"));
  assert.match(bloco, /\.elastico-solta\{[^}]*transition:translate var\(--t-gel\) var\(--mola-gel\)/);
  assert.match(ler("lib/onda/index.ts"), /precisaElastico\(/, "só liga onde o nativo falta");
});

test("dica 4: puxar de novo antes da volta terminar não perde o puxão (a limpeza do gesto anterior não apaga o seguinte)", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const rola = { scrollTop: 0, clientHeight: 800, scrollHeight: 2000 };
    g.document.scrollingElement = rola; main.classList.s.clear(); delete main.props["--elastico"];
    const alvo = { closest: () => null, parentElement: null }, toque = (y: number) => ({ touches: [{ clientY: y }], target: alvo });
    const solta = E.ligarElastico(g.document);
    disparar("touchstart", toque(100)); disparar("touchmove", toque(200)); disparar("touchend", { touches: [] });
    mock.timers.tick(300);
    disparar("touchstart", toque(100)); disparar("touchmove", toque(200)); // dedo parado na borda
    mock.timers.tick(800); // passa dos 900 ms do 1º gesto
    assert.ok(main.classList.contains("elastico")); assert.equal(main.props["--elastico"], "30.0px", "a tela saltou de volta");
    disparar("touchend", { touches: [] }); mock.timers.tick(900);
    assert.ok(!main.classList.contains("elastico-solta")); assert.equal(main.props["--elastico"], undefined);
    solta();
  } finally { mock.timers.reset(); }
});

test("dica 4: no iPhone/Safari o nativo volta (a página libera o overscroll que a #64 suprime)", () => {
  assert.match(css, /html\{overscroll-behavior-y:none\}/, "a regra da #64 segue no resto");
  assert.match(bloco, /html\.elastico-nativo,html\.elastico-nativo body\{overscroll-behavior-y:auto\}/);
  assert.ok(css.indexOf("html.elastico-nativo") > css.indexOf("html{overscroll-behavior-y:none}"), "a liberação vem depois e vence");
  assert.match(ler("lib/onda/index.ts"), /if \(elasticoNativo\(aparelho\)\) cl\.add\("elastico-nativo"\); else cl\.remove\("elastico-nativo"\)/);
  const e2e = readFileSync(join(RAIZ, "..", "..", "scripts", "e2e-cenario.mjs"), "utf8"); // aceite em tela real: e2e:navegacao
  assert.match(e2e, /\["Chrome mobile", UA_ANDROID\], \["WebKit", UA_SAFARI\]/); assert.match(e2e, /\["hoje", "treino", "comida"\]/);
});

test("troca de tema sem View Transition é seca: nenhuma cor interpola (critério do #417)", () => {
  const ap = ler("lib/aparencia/index.ts");
  assert.match(ap, /if \(!d\.startViewTransition \|\| !document\.hasFocus\(\)\) \{ troca\(\); return; \}/);
  assert.ok(!/tema-troca/.test(ap + ler("lib/aparencia/aparencia.css")), "sobrou a transição de cor de 200 ms");
});

test("dica 1 no Treino: concluir só pulsa quando a série gravou (a validação recusando não pulsa)", () => {
  const tl = ler("screens/treino/timeline.tsx");
  assert.match(tl, /const antes = l\.done; toggleSet\(idx, k\); if \(!antes && l\.done\) pulsar\(/);
  assert.match(tl, /const antes = logs\[k\]\.done; toggleSet\(idx, k\); setSel\(null\); if \(!antes && logs\[k\]\.done\) pulsar\(/); // #420 o "Feito" do cartão aberto
  assert.equal((tl.match(/pulsar\(e\.currentTarget\)/g) ?? []).length, 2, "só os dois botões de concluir pulsam");
});

test("dica 9: medeToque mede o primeiro quadro e o resultado no DOM", async () => {
  let pronto = false, obsCb: (() => void) | null = null, raf: (() => void) | null = null;
  g.MutationObserver = class { constructor(f: () => void) { obsCb = f; } observe() {} disconnect() {} };
  g.requestAnimationFrame = (f: () => void) => { raf = f; return 1; };
  let agora = 1000; const real = performance.now; performance.now = () => agora; // relógio do teste: sem depender da carga da máquina
  try {
    const p = D.medeToque(() => { agora += 12; raf!(); agora += 140; pronto = true; obsCb!(); }, () => pronto, 1000);
    assert.deepEqual(await p, { primeiro: 12, resultado: 152 });
    pronto = false;
    const lento = await D.medeToque(() => { raf!(); }, () => pronto, 20);
    assert.equal(lento.resultado, Infinity, "sem resultado no tempo: Infinity (o e2e reprova)");
    pronto = true; let agiu = false;
    await assert.rejects(D.medeToque(() => { agiu = true; }, () => pronto, 20), /já estava no DOM/, "resultado de antes do toque não conta");
    assert.equal(agiu, false, "nem chega a tocar");
  } finally { performance.now = real; }
  assert.match(readFileSync(join(RAIZ, "..", "..", "scripts", "e2e-cenario.mjs"), "utf8"), /medeToque/, "usado num e2e existente");
});

test("sobra da #401: arrastar a lente da pílula estica pela velocidade", () => {
  const props: Record<string, string> = {};
  const lente = { style: { setProperty: (k: string, v: string) => { props[k] = v; } }, classList: classes(), offsetWidth: 0 };
  const ouv: Record<string, (e: any) => void> = {};
  const nav = { getBoundingClientRect: () => ({ left: 0, width: 390 }), addEventListener: (t: string, f: any) => { ouv[t] = f; }, removeEventListener() {}, setPointerCapture() {} };
  g.MutationObserver = class { observe() {} disconnect() {} };
  const solta = P.ligarArrasto(nav, lente, [{ id: "hoje" }, { id: "treino" }, { id: "comida" }, { id: "diario" }, { id: "mais" }], () => 0);
  ouv.pointerdown({ isPrimary: true, clientX: 40, pointerId: 1, timeStamp: 0 });
  ouv.pointermove({ clientX: 60, pointerId: 1, timeStamp: 10 });
  ouv.pointermove({ clientX: 70, pointerId: 1, timeStamp: 20 });
  const devagar = Number(props["--lx"]);
  ouv.pointermove({ clientX: 110, pointerId: 1, timeStamp: 30 });
  assert.ok(Number(props["--lx"]) > devagar && devagar > 1, `${devagar} → ${props["--lx"]}`);
  assert.ok(Number(props["--ly"]) < 1);
  solta();
});

// ---------- dica 10 ----------
test("dica 10: na web nada vibra (nenhum navigator.vibrate nem opção vibrate no app)", () => {
  const arquivos = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? arquivos(p) : [p]; });
  const pastas = [SRC, join(RAIZ, "public")]; // o bundle (dist) é conferido depois do build, em scripts/orcamento-js.mjs
  for (const f of pastas.flatMap(arquivos).filter((p) => /\.(ts|tsx|js|mjs)$/.test(p))) {
    assert.ok(!/\bvibrate\b/.test(readFileSync(f, "utf8")), `vibrate em ${f}`);
  }
  assert.match(readFileSync(join(RAIZ, "..", "..", "scripts", "orcamento-js.mjs"), "utf8"), /vibrate/, "o build também confere o bundle");
});
