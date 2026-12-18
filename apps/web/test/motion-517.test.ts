// #517/#518/#520 Passos do vídeo de motion (docs/design/decisao-motion-video-feedback.md): segurar para confirmar (confirma no fim,
// soltou antes volta tudo, toque curto vai para a alternativa, reduzir movimento desliga), botão que vira progresso (fração real,
// "Pronto" sem mudar de tamanho), esqueleto por forma com a passagem por máscara e o nível de água que enche com a mola. Só transform,
// opacity e clip-path animam; reduzir movimento = seco; os tempos batem com o core.
import { test, before, mock } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { SEGURAR } from "@ciclo/core";
import { No, instalarNavegador, texto } from "./mini-dom.ts";
import { criaSegurar } from "../src/lib/ui/segurar.ts";

const WEB = join(import.meta.dirname, "..");
const css = (p: string) => readFileSync(join(WEB, "src", p), "utf8");
instalarNavegador("#hoje");
let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-517-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Botao } from "./src/lib/ui/botao.tsx"; export { Esqueleto, ComEsqueleto } from "./src/lib/aviso/esqueleto.tsx"; export { BotaoPerigo } from "./src/screens/conta/dois-toques.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

// ---------- segurar para confirmar ----------
function alvo() {
  const c = new Set<string>();
  return { c, el: { classList: { add: (n: string) => c.add(n), remove: (n: string) => c.delete(n) }, getBoundingClientRect: () => ({ left: 0, top: 0, right: 100, bottom: 44 }) } };
}
const desce = (el: unknown, pointerId = 1) => ({ button: 0, isPrimary: true, currentTarget: el, pointerId, clientX: 50, clientY: 20 }) as unknown as PointerEvent;
const DENTRO = { clientX: 50, clientY: 20, pointerId: 1 }, FORA = { clientX: 50, clientY: 120, pointerId: 1 };
/** Clique de ponteiro (detail 1) ou de teclado/leitor de tela (detail 0, pointerId -1). */
const clique = (detail = 1, pointerId = 1) => { const e = { detail, pointerId, defaultPrevented: false, preventDefault() { e.defaultPrevented = true; } }; return e as unknown as Event & { defaultPrevented: boolean }; };

test("segurar: 800 ms segurando confirma uma vez e engole o clique ao soltar", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let agora = 0, conf = 0;
    const s = criaSegurar(() => conf++, { reduzir: () => false, agora: () => agora });
    const { c, el } = alvo();
    s.desce(desce(el));
    assert.ok(c.has("segurando"), "enche enquanto segura");
    agora = SEGURAR.ms - 1; mock.timers.tick(SEGURAR.ms - 1);
    assert.equal(conf, 0);
    agora = SEGURAR.ms; mock.timers.tick(1);
    assert.equal(conf, 1, "confirmou no fim");
    assert.ok(!c.has("segurando"));
    agora = 1500; s.sobe();
    const e = clique();
    assert.equal(s.clique(e), true, "o clique do soltar não vira toque");
    assert.ok(e.defaultPrevented);
    assert.equal(s.clique(clique()), false, "o próximo toque volta a valer");
  } finally { mock.timers.reset(); }
});

test("segurar: soltou no meio volta tudo (nada confirma e o clique é engolido); toque curto segue para a alternativa", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let agora = 0, conf = 0;
    const s = criaSegurar(() => conf++, { reduzir: () => false, agora: () => agora });
    const { c, el } = alvo();
    s.desce(desce(el)); agora = 400; mock.timers.tick(400); s.sobe();
    assert.ok(!c.has("segurando"), "o preenchimento recolhe");
    assert.equal(s.clique(clique()), true, "soltou no meio: engole");
    mock.timers.tick(2000); assert.equal(conf, 0, "o timer não dispara depois de soltar");
    agora = 5000; s.desce(desce(el)); agora = 5100; s.sobe();
    assert.equal(s.clique(clique()), false, "toque curto: o onClick (2 toques) roda");
    agora = 9000; s.desce(desce(el)); s.cancela(); mock.timers.tick(2000);
    assert.equal(conf, 0, "rolar (pointercancel) cancela");
    assert.equal(s.clique(clique()), false, "e não engole o toque seguinte");
  } finally { mock.timers.reset(); }
});

test("segurar: com reduzir movimento, botão do meio ou dedo secundário, o gesto nem começa", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let conf = 0;
    const seco = criaSegurar(() => conf++, { reduzir: () => true, agora: () => 0 });
    const { c, el } = alvo();
    seco.desce(desce(el)); mock.timers.tick(SEGURAR.ms * 2);
    assert.equal(conf, 0); assert.ok(!c.has("segurando"));
    const s = criaSegurar(() => conf++, { reduzir: () => false, agora: () => 0 });
    s.desce({ button: 1, isPrimary: true, currentTarget: el } as unknown as PointerEvent);
    s.desce({ button: 0, isPrimary: false, currentTarget: el } as unknown as PointerEvent);
    mock.timers.tick(SEGURAR.ms * 2);
    assert.equal(conf, 0);
  } finally { mock.timers.reset(); }
});

test("segurar: o dedo que sai do botão (mesmo com captura) ou solta fora cancela antes dos 800 ms", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let agora = 0, conf = 0;
    const s = criaSegurar(() => conf++, { reduzir: () => false, agora: () => agora });
    const { c, el } = alvo();
    s.desce(desce(el)); agora = 300; s.move(DENTRO);
    assert.ok(c.has("segurando"), "andar dentro do botão não cancela");
    s.move(FORA);
    assert.ok(!c.has("segurando"), "saiu do botão: volta");
    agora = 1000; mock.timers.tick(1000);
    assert.equal(conf, 0, "o timer não chega aos 800 ms");
    agora = 2000; s.desce(desce(el)); agora = 2500; s.sobe(FORA); mock.timers.tick(1000);
    assert.equal(conf, 0, "soltou fora: não confirma");
    assert.equal(s.clique(clique()), false, "e não engole o próximo toque");
  } finally { mock.timers.reset(); }
});

test("segurar: travou no meio (pode=false ou interrompe) não confirma, e o clique do soltar não vira toque", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let agora = 0, conf = 0, pode = true;
    const s = criaSegurar(() => conf++, { reduzir: () => false, agora: () => agora, pode: () => pode });
    const { c, el } = alvo();
    s.desce(desce(el)); pode = false; agora = SEGURAR.ms; mock.timers.tick(SEGURAR.ms);
    assert.equal(conf, 0, "carregando/disabled/motivo no meio: o callback não dispara");
    assert.ok(!c.has("segurando"));
    agora = 900; s.sobe(DENTRO);
    assert.equal(s.clique(clique()), true, "o clique do soltar é engolido");
    pode = true; agora = 5000; s.desce(desce(el)); agora = 5400; s.interrompe();
    assert.ok(!c.has("segurando"), "desarmou (janela dos 2 toques expirou): o indicador some");
    agora = 6000; mock.timers.tick(2000);
    assert.equal(conf, 0, "e a exclusão não dispara depois");
    s.sobe(DENTRO); assert.equal(s.clique(clique()), true);
    agora = 9000; assert.equal(s.clique(clique()), false, "o toque seguinte volta a valer");
  } finally { mock.timers.reset(); }
});

test("segurar: depois de um gesto incompleto, Enter/Espaço (clique sem ponteiro) e outro ponteiro não são engolidos", () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    let agora = 0;
    const s = criaSegurar(() => {}, { reduzir: () => false, agora: () => agora });
    const { el } = alvo();
    s.desce(desce(el)); agora = 400; s.sobe(DENTRO);
    const tecla = clique(0, -1);
    assert.equal(s.clique(tecla), false, "Enter/Espaço segue para a alternativa");
    assert.equal(tecla.defaultPrevented, false);
    assert.equal(s.clique(clique(1, 7)), false, "clique de outro ponteiro segue");
    assert.equal(s.clique(clique(1, 1)), true, "o clique sintético do mesmo ponteiro é engolido");
  } finally { mock.timers.reset(); }
});

test("Botao segurar: marca o botão, o toque comum segue o onClick (teclado e leitor de tela) e travado não segura", () => {
  const raiz = document.createElement("div") as unknown as No;
  let tocou = 0, segurou = 0;
  M.render(M.h(M.Botao, { v: "perigo", segurar: () => segurou++, onClick: () => tocou++ }, "Apagar"), raiz);
  const b = raiz.todos().find((e: any) => e.localName === "button") as any;
  assert.match(b.getAttribute("class"), /\bsegura\b/);
  b.dispatch("click");
  assert.equal(tocou, 1); assert.equal(segurou, 0);
  for (const trava of [{ disabled: true }, { carregando: true }, { motivo: "Falta o nome" }]) {
    M.render(M.h(M.Botao, { segurar: () => segurou++, ...trava }, "Apagar"), raiz);
    const t = raiz.todos().find((e: any) => e.localName === "button") as any;
    assert.doesNotMatch(t.getAttribute("class"), /\bsegura\b/, Object.keys(trava)[0]);
  }
  M.render(M.h(M.Botao, {}, "Comum"), raiz);
  assert.doesNotMatch((raiz.todos().find((e: any) => e.localName === "button") as any).getAttribute("class"), /segura|com-enche/, "ação comum continua toque simples");
});

test("BotaoPerigo: segurar é atalho; o toque continua armando os 2 toques (#432); direto não segura", () => {
  const raiz = document.createElement("div") as unknown as No;
  let conf = 0;
  M.render(M.h(M.BotaoPerigo, { rotulo: "Apagar", armado: "Toque de novo para apagar", onConfirmar: () => conf++ }), raiz);
  const b = () => raiz.todos().find((e: any) => e.localName === "button") as any;
  assert.match(b().getAttribute("class"), /\bsegura\b/);
  b().dispatch("click");
  assert.equal(conf, 0, "o 1º toque só arma");
  M.render(M.h(M.BotaoPerigo, { rotulo: "Ver", armado: "x", direto: true, onConfirmar: () => conf++ }), raiz);
  assert.doesNotMatch(b().getAttribute("class"), /\bsegura\b/);
  M.render(M.h(M.BotaoPerigo, { rotulo: "Só 2 toques", armado: "x", semSegurar: true, onConfirmar: () => conf++ }), raiz);
  assert.doesNotMatch(b().getAttribute("class"), /\bsegura\b/, "semSegurar: só os 2 toques");
  const nova = document.createElement("div") as unknown as No; // o anterior ficou armado pelo 1º toque
  M.render(M.h(M.BotaoPerigo, { rotulo: "Apagar", armado: "x", aviso: "Some do servidor agora. Toque de novo em 3 s.", onConfirmar: () => conf++ }), nova);
  const aviso = nova.porClasse("dt-ao-segurar")[0] as any;
  assert.equal(texto(aviso), "Some do servidor agora.", "enquanto segura: a consequência, sem a instrução dos 2 toques");
  assert.match(css("lib/ui/botao-motion.css"), /\.dt-ao-segurar\{display:none[^}]*\}\s*\.dois-toques:has\(\.botao\.segurando\) \.dt-ao-segurar\{display:block\}/);
});

// ---------- botão que vira progresso ----------
test("Botao progresso: fração real enche; null fica parado; \"pronto\" mostra o check e Pronto e esconde o rótulo sem tirá-lo", () => {
  const raiz = document.createElement("div") as unknown as No;
  const desenha = (p: unknown) => { M.render(M.h(M.Botao, { progresso: p }, "Escolher PDF"), raiz); return raiz.todos().find((e: any) => e.localName === "button") as any; };
  let b = desenha(0.4);
  assert.match(b.getAttribute("class"), /\bcom-enche\b/);
  const enche = b.porClasse("botao-enche")[0];
  assert.match(enche.getAttribute("class"), /\bon\b/);
  assert.match(String(enche.getAttribute("style") ?? enche.style.cssText), /--enche:0\.4/);
  assert.equal(enche.getAttribute("aria-hidden"), "true");
  b = desenha(null);
  assert.doesNotMatch(b.porClasse("botao-enche")[0].getAttribute("class"), /\bon\b/, "sem total: nada de número inventado");
  b = desenha("pronto");
  assert.match(b.getAttribute("class"), /\bpronto\b/);
  assert.equal(texto(b.porClasse("botao-estado")[0]), "Pronto");
  assert.equal(texto(b.porClasse("botao-rot")[0]), "Escolher PDF", "o rótulo fica no DOM (a largura não muda)");
  // o CSS: o rótulo some só do desenho (visibility, ocupa o mesmo lugar) e o "Pronto" fica por cima, fora do fluxo. Um CSS que só
  // sobreponha o "Pronto" (sem esconder o rótulo), que tire o rótulo do fluxo ou que ponha o "Pronto" no fluxo quebra aqui.
  const c = css("lib/ui/botao-motion.css");
  assert.match(c, /\.botao\.pronto>\.botao-rot\{visibility:hidden\}/, "o rótulo fica oculto no Pronto");
  assert.match(c, /\.botao-estado\{position:absolute;inset:0;/, "o Pronto não ocupa espaço: o tamanho do botão é o do rótulo");
  assert.match(c, /\.botao-rot\{display:contents\}/, "o rótulo segue no fluxo do botão");
  assert.doesNotMatch(c, /\.botao-rot\{[^}]*(display:none|position:absolute)/, "o rótulo nunca sai do fluxo");
  assert.match(c, /\.botao\.com-enche\{position:relative;/, "o Pronto se apoia no próprio botão");
});

// ---------- esqueleto por forma e passagem ----------
test("Esqueleto: formas lista, cartao e detalhe; padrão igual ao de antes", () => {
  const raiz = document.createElement("div") as unknown as No;
  const forma = (p: Record<string, unknown>) => { M.render(M.h(M.Esqueleto, p), raiz); return raiz.porClasse("esq")[0] as any; };
  let e = forma({});
  assert.equal(e.porClasse("esq-t").length, 1); assert.equal(e.porClasse("esq-c").length, 3);
  assert.equal(e.getAttribute("role"), "status"); assert.equal(e.getAttribute("aria-busy"), "true");
  e = forma({ forma: "lista", linhas: 4 });
  assert.equal(e.porClasse("esq-l").length, 4); assert.equal(e.porClasse("esq-t").length, 0);
  e = forma({ forma: "cartao", linhas: 2 });
  assert.equal(e.porClasse("esq-c").length, 2); assert.equal(e.porClasse("esq-t").length, 0);
  e = forma({ forma: "detalhe", linhas: 2 });
  assert.equal(e.porClasse("esq-t").length, 1); assert.equal(e.porClasse("esq-g").length, 1); assert.equal(e.porClasse("esq-l").length, 2);
});

test("ComEsqueleto: esqueleto até ficar pronto; quem passou pelo esqueleto revela por máscara, quem já tinha o dado aparece direto", () => {
  const raiz = document.createElement("div") as unknown as No;
  const C = (pronto: boolean) => M.render(M.h(M.ComEsqueleto, { pronto, forma: "lista", linhas: 2 }, () => M.h("ul", { class: "lista" }, "itens")), raiz);
  C(false);
  assert.equal(raiz.porClasse("esq").length, 1); assert.equal(raiz.porClasse("lista").length, 0, "o conteúdo não monta sem dado");
  C(true);
  assert.equal(raiz.porClasse("esq").length, 0); assert.equal(raiz.porClasse("esq-revela").length, 1); assert.equal(raiz.porClasse("lista").length, 1);
  const outra = document.createElement("div") as unknown as No;
  M.render(M.h(M.ComEsqueleto, { pronto: true }, () => M.h("ul", { class: "lista" }, "itens")), outra);
  assert.equal(outra.porClasse("esq-revela").length, 0, "dado em memória: sem animação à toa");
});

// ---------- CSS: tempos do core, só transform/opacity/clip-path, reduzir movimento seco ----------
const propsAnimadas = (s: string) => {
  const ps = [...s.matchAll(/transition:([^;}]+)/g)].flatMap((m) => m[1].replace(/var\([^()]*\)/g, "v").split(",").map((p) => p.trim().split(/\s+/)[0])).filter((p) => p !== "none");
  const kf = [...s.matchAll(/@keyframes [\w-]+\{([^@]*?)\}\}/g)].flatMap((m) => [...m[1].matchAll(/([a-z-]+):/g)].map((x) => x[1]));
  return [...ps, ...kf];
};

test("CSS do botão: o tempo de segurar é o do core e só transform, opacity e clip-path animam; reduzir movimento seco", () => {
  const s = css("lib/ui/botao-motion.css");
  assert.match(s, new RegExp(`--segurar-ms:${SEGURAR.ms}ms`));
  for (const p of propsAnimadas(s)) assert.ok(["transform", "opacity", "clip-path"].includes(p), `anima ${p}`);
  const reduz = s.slice(s.indexOf("prefers-reduced-motion"));
  for (const sel of [".botao.segura::before", ".botao-enche", ".botao-estado"]) assert.ok(reduz.includes(sel), `${sel} fora do reduzir`);
  assert.doesNotMatch(s, /:hover/, "só toque");
});

test("CSS da passagem e do nível: máscara pelos tokens da dica 5, nível com a mola dos gráficos, os dois secos com reduzir", () => {
  const a = css("lib/aviso/aviso.css");
  assert.match(a, /\.esq-revela\{animation:av-revela var\(--dur-mascara[^}]*backwards/);
  assert.match(a, /@keyframes av-revela\{from\{clip-path:inset\(0 0 100% 0\)\}to\{clip-path:inset\(0 0 0 0\)\}\}/);
  assert.match(a.slice(a.lastIndexOf("prefers-reduced-motion")), /\.esq-revela\{animation:none\}|\.esq-revela\{animation:none|,\.esq-revela\{animation:none\}/);
  const m = css("lib/grafico/medidor.css");
  assert.match(m, /\.met-nivel\{transition:translate var\(--t-grafico\) var\(--mola-grafico\)\}/);
  assert.match(m.slice(m.indexOf("prefers-reduced-motion")), /\.met-nivel\{transition:none\}/);
});
