// #406 lib/conversa (a conversa do Chat e da Comida): regras puras + Composer e Sugestoes renderizados de verdade
// (Preact + DOM mínimo). Escape do conteúdo, limite de 3 sugestões e "um foco por vez". Dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";
import {
  MAX_SUGESTOES, acaoPrimaria, criarGeracao, foiLida, focoDaConversa, formatarTempo, limitarSugestoes, novoDia, primeiraLinha, rotuloDia,
} from "../src/lib/conversa/regras.ts";

test("sugestões: no máximo 3, na ordem (o primeiro é o destaque)", () => {
  assert.equal(MAX_SUGESTOES, 3);
  assert.deepEqual(limitarSugestoes(["a", "b", "c", "d", "e"]), ["a", "b", "c"]);
  assert.deepEqual(limitarSugestoes(["a"]), ["a"]);
  assert.deepEqual(limitarSugestoes([]), []);
});

test("um foco por vez: editando um cartão, composer e sugestões saem", () => {
  assert.deepEqual(focoDaConversa({ editando: 0 }), { composer: true, sugestoes: true });
  assert.deepEqual(focoDaConversa({ editando: 1 }), { composer: false, sugestoes: false });
  assert.deepEqual(focoDaConversa({ editando: 3 }), { composer: false, sugestoes: false });
  // com texto no campo, as sugestões saem da frente; o composer fica
  assert.deepEqual(focoDaConversa({ editando: 0, temTexto: true }), { composer: true, sugestoes: false });
});

test("microfone vira enviar quando há texto; gravando, continua o microfone", () => {
  assert.equal(acaoPrimaria({ temTexto: false, gravando: false }), "falar");
  assert.equal(acaoPrimaria({ temTexto: true, gravando: false }), "enviar");
  assert.equal(acaoPrimaria({ temTexto: true, gravando: true }), "falar");
  assert.equal(acaoPrimaria({ temTexto: false, gravando: true }), "falar");
});

test("primeira linha em negrito: quebra de linha ou 1ª frase curta; frase única fica inteira", () => {
  assert.deepEqual(primeiraLinha("Treino de hoje\nOmbro e braços, 45 min."), { titulo: "Treino de hoje", resto: "Ombro e braços, 45 min." });
  assert.deepEqual(primeiraLinha("Montei o treino. Confira antes de aprovar."), { titulo: "Montei o treino.", resto: "Confira antes de aprovar." });
  assert.deepEqual(primeiraLinha("Só uma frase sem ponto"), { titulo: null, resto: "Só uma frase sem ponto" });
  assert.deepEqual(primeiraLinha(`${"a".repeat(120)}. Segunda.`), { titulo: null, resto: `${"a".repeat(120)}. Segunda.` });
  assert.deepEqual(primeiraLinha(""), { titulo: null, resto: "" });
});

test("separador de dia: Hoje, Ontem ou dd/mm; só quando o dia muda", () => {
  const agora = new Date(2026, 11, 13, 15, 0).getTime();
  const h = (d: number, hh = 9) => new Date(2026, 11, d, hh, 0).getTime();
  assert.equal(rotuloDia(h(13), agora), "Hoje");
  assert.equal(rotuloDia(h(12, 23), agora), "Ontem");
  assert.equal(rotuloDia(h(3), agora), "03/12");
  assert.equal(novoDia(null, h(13)), true);
  assert.equal(novoDia(h(13, 8), h(13, 20)), false);
  assert.equal(novoDia(h(12, 23), h(13, 1)), true);
});

test("'lida': a minha mensagem vira lida quando algo respondeu depois", () => {
  assert.equal(foiLida(["usuario"], 0), false);
  assert.equal(foiLida(["usuario", "ia"], 0), true);
  assert.equal(foiLida(["usuario", "usuario"], 0), false);
  assert.equal(foiLida(["usuario", "usuario", "pedido"], 0), false, "pedido da rotina não é resposta");
  assert.equal(foiLida(["usuario", "aviso"], 0), false, "aviso ou erro local não marca Lida");
  assert.equal(foiLida(["usuario", "aviso", "ia"], 0), true);
});

test("tempo da gravação: m:ss", () => {
  assert.equal(formatarTempo(0), "0:00"); assert.equal(formatarTempo(7), "0:07"); assert.equal(formatarTempo(75), "1:15");
});

// ---------- componentes ----------
const WEB = join(import.meta.dirname, "..");
const nav = instalarNavegador("#chat");
nav.loc.search = "?demo";
(globalThis as any).window = globalThis;

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-conversa-"));
  const out = join(dir, "conversa.mjs");
  await build({
    stdin: {
      contents: `export * from "./src/lib/conversa/index.tsx";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

let raiz: No;
after(() => { if (raiz) M.render(null, raiz); });
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
async function montar(vdom: unknown) {
  if (raiz) M.render(null, raiz);
  raiz = document.createElement("div") as unknown as No;
  M.render(vdom, raiz);
  await tick(60);
  return raiz;
}
const XSS = '<img src=x onerror="alert(1)"><script>alert(2)</script>';

test("Sugestoes: 5 entram, 3 saem; o 1º é destaque; o texto (com HTML) vira texto", async () => {
  const lista = [XSS, "Faltam 80 g: o que como?", "Não lanchei", "quarto", "quinto"];
  const dado: string[] = [];
  await montar(M.h(M.Sugestoes, { itens: lista, onEscolher: (t: string) => dado.push(t) }));
  const chips = raiz.todos().filter((e) => e.localName === "button");
  assert.equal(chips.length, 3, "mais de 3 chips");
  assert.ok(chips[0].className.split(/\s+/).includes("destaque"), "o 1º chip não é o destaque");
  assert.ok(!chips[1].className.split(/\s+/).includes("destaque"));
  assert.ok(!raiz.todos().some((e) => e.localName === "img" || e.localName === "script"), "o texto virou HTML");
  assert.ok(texto(raiz).includes(XSS));
  chips[1].click();
  assert.deepEqual(dado, ["Faltam 80 g: o que como?"]);
});

test("Sugestoes: sem itens não desenha nada", async () => {
  await montar(M.h(M.Sugestoes, { itens: [], onEscolher: () => {} }));
  assert.equal(raiz.todos().length, 0);
});

function composer(extra: Record<string, unknown> = {}) {
  return M.h(M.Composer, {
    valor: "", onValor: () => {}, onEnviar: () => {}, rotuloCampo: "Mensagem", rotuloAtalhos: "Atalhos do Chat",
    atalhos: [{ id: "x", rotulo: "Anexar foto", icone: "cam", onEscolher: () => {} }], ...extra,
  });
}
const botoes = () => raiz.todos().filter((e) => e.localName === "button");
const porRotulo = (r: string) => botoes().find((b) => b.getAttribute("aria-label") === r);

test("Composer: '+' e microfone com rótulo; com texto o microfone dá lugar ao enviar", async () => {
  await montar(composer());
  assert.ok(porRotulo("Atalhos do Chat"), "sem o +");
  assert.ok(porRotulo("Falar a mensagem"), "sem o microfone");
  assert.ok(!porRotulo("Enviar"), "enviar sem texto");
  await montar(composer({ valor: "oi" }));
  assert.ok(porRotulo("Enviar"), "sem o enviar com texto");
  assert.equal(raiz.todos().filter((e) => e.localName === "textarea")[0].getAttribute("aria-label"), "Mensagem");
});

test("Composer: Enter envia e o texto do campo não vira HTML", async () => {
  const enviados: string[] = [];
  await montar(composer({ valor: XSS, onEnviar: () => enviados.push("x") }));
  assert.ok(!raiz.todos().some((e) => e.localName === "img" || e.localName === "script"));
  const f = raiz.todos().filter((e) => e.localName === "form")[0];
  f.dispatch(f.ouvintes.submit ? "submit" : "Submit"); await tick();
  assert.equal(enviados.length, 1);
});

test("RodapeConversa: editando um cartão, composer e sugestões saem (um foco por vez)", async () => {
  const vdom = (editando: number) => M.h(M.RodapeConversa, { editando, sugestoes: M.h(M.Sugestoes, { itens: ["a", "b"], onEscolher: () => {} }) }, composer());
  await montar(vdom(0));
  assert.ok(raiz.todos().some((e) => e.localName === "textarea"), "sem composer");
  assert.equal(botoes().filter((b) => b.className.includes("cv-chip")).length, 2, "sem sugestões");
  await montar(vdom(1));
  assert.equal(raiz.todos().length, 0, "composer ou sugestões continuam com um cartão em edição");
});

test("foco de edição: cartões registram e saem; o contador não passa de zero", () => {
  const n0 = M.editandoAgora();
  M.editarCartao("p1", true); M.editarCartao("p2", true); M.editarCartao("p2", true);
  assert.equal(M.editandoAgora(), n0 + 2);
  M.editarCartao("p1", false); M.editarCartao("p2", false); M.editarCartao("p2", false);
  assert.equal(M.editandoAgora(), n0);
});

test("transcrição pendente: enviar ou desmontar invalida a fala em andamento", () => {
  const g = criarGeracao();
  const fala = g.atual();
  assert.equal(g.vale(fala), true);
  g.invalidar(); // enviou a mensagem
  assert.equal(g.vale(fala), false, "a transcrição velha sobrescreveria o rascunho");
  const outra = g.atual();
  assert.equal(g.vale(outra), true, "a fala nova vale");
});
