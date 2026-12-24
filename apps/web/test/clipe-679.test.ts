// #679 Clipe do exercício: tema e formato, só carrega o que está visível, reduzir movimento, lista pedida uma vez e a tela como antes
// sem clipe. Renderização real (Preact + DOM mínimo). Dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const { loc } = instalarNavegador("#treino");
const g = globalThis as any;
const si = g.setInterval;
g.setInterval = (f: () => void, ms: number) => { const t = si(f, ms); t.unref?.(); return t; };

let reduz = false;
g.matchMedia = (q: string) => ({ get matches() { return q.includes("reduced-motion") && reduz; }, addEventListener() {}, removeEventListener() {} });
const telas = new Set<(es: { isIntersecting: boolean }[]) => void>();
g.IntersectionObserver = class {
  f: (es: { isIntersecting: boolean }[]) => void;
  constructor(f: (es: { isIntersecting: boolean }[]) => void) { this.f = f; }
  observe() { telas.add(this.f); }
  disconnect() { telas.delete(this.f); }
};
const temas = new Set<() => void>();
g.MutationObserver = class {
  f: () => void;
  constructor(f: () => void) { this.f = f; }
  observe() { temas.add(this.f); }
  disconnect() { temas.delete(this.f); }
};
let tocados = 0, pausados = 0;
Object.assign(No.prototype, { play() { tocados++; return Promise.resolve(); }, pause() { pausados++; } });

const ID = "Dumbbell_Bicep_Curl";
const url = (tema: string, f: string) => `/api/catalogo/midia/${ID}/${tema}-0123456789abcdef.${f}`;
const doTema = (t: string) => ({ webm: url(t, "webm"), mp4: url(t, "mp4"), webp: url(t, "webp") });
const MIDIA = { [ID]: { escuro: doTema("escuro"), claro: doTema("claro") } };
let resposta: () => Promise<Response> = async () => Response.json({ midia: MIDIA });
const pedidos: string[] = [];
g.fetch = async (p: string) => { if (!String(p).startsWith("/api/catalogo/midia")) return Response.json({ sessions: [], porLocal: false, next: null }); pedidos.push(p); return resposta(); };

let saida = "", dir = "", n = 0;
before(async () => {
  dir = mkdtempSync(join(tmpdir(), "ciclo-679-"));
  saida = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { Clipe, OQueMuda, carregarClipes, descricaoDoClipe } from "./src/lib/clipe/index.tsx";
        export { Detalhe } from "./src/screens/treino/detalhe.tsx";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: saida, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
});
after(() => rmSync(dir, { recursive: true, force: true }));

/** Cópia nova do app: a lista guardada começa vazia. */
const app = async () => import(`${pathToFileURL(saida).href}?c=${++n}`) as Promise<any>;
const assentar = async (ms = 90) => { await new Promise((ok) => setTimeout(ok, ms)); };
const raiz = () => g.document.createElement("div") as No;
const tags = (r: No, t: string) => r.todos().filter((e) => e.localName === t);
const ver = async (v: boolean) => { for (const f of [...telas]) f([{ isIntersecting: v }]); await assentar(); };
const modo = async (m: string) => { g.document.documentElement.setAttribute("data-modo", m); for (const f of [...temas]) f(); await assentar(); };
const reserva = (M: any) => M.h("i", { class: "reserva" });
const montar = async (M: any, r: No, props: Record<string, unknown>) => { M.render(M.h(M.Clipe, props), r); await assentar(); };
function limpar(M: any, ...rs: No[]) { for (const r of rs) M.render(null, r); reduz = false; loc.search = ""; resposta = async () => Response.json({ midia: MIDIA }); }

test("só carrega o que está visível; WebM antes do MP4; o tema da tela escolhe os arquivos", async () => {
  const M = await app(), r = raiz();
  await M.carregarClipes();
  await modo("escuro");
  await montar(M, r, { id: ID });
  assert.equal(tags(r, "img").length + tags(r, "video").length, 0, "fora da tela não há o que baixar");

  const antes = tocados;
  await ver(true);
  const [video] = tags(r, "video");
  assert.equal(video.getAttribute("preload"), "none");
  assert.ok("muted" in video.attrs && "loop" in video.attrs);
  assert.deepEqual(tags(r, "source").map((s) => [s.getAttribute("src"), s.getAttribute("type")]), [[url("escuro", "webm"), "video/webm"], [url("escuro", "mp4"), "video/mp4"]]);
  assert.equal(tags(r, "img")[0].getAttribute("src"), url("escuro", "webp"));
  assert.ok(tocados > antes, "visível: toca");
  assert.equal(tags(r, "button").length, 0, "sem botão quando toca sozinho");

  const p = pausados;
  await ver(false);
  assert.ok(pausados > p, "saiu da tela: pausa");

  await modo("claro");
  await ver(true);
  assert.deepEqual(tags(r, "source").map((s) => s.getAttribute("src")), [url("claro", "webm"), url("claro", "mp4")]);
  assert.equal(tags(r, "img")[0].getAttribute("src"), url("claro", "webp"));
  await modo("escuro");
  limpar(M, r);
});

test("reduzir movimento: capa parada e só toca no botão", async () => {
  const M = await app(), r = raiz();
  reduz = true;
  await M.carregarClipes();
  const antes = tocados;
  await montar(M, r, { id: ID });
  await ver(true);
  assert.equal(tocados, antes, "nada toca sozinho");
  assert.equal(tags(r, "img").length, 1, "a capa aparece");
  const [botao] = tags(r, "button");
  assert.equal(botao.getAttribute("aria-label"), "Tocar o clipe");
  botao.click();
  await assentar();
  assert.ok(tocados > antes);
  assert.equal(tags(r, "button")[0].getAttribute("aria-label"), "Pausar o clipe");
  limpar(M, r);
});

test("a lista é pedida uma vez e serve a todos; o texto alternativo diz o exercício e a porção", async () => {
  const M = await app(), a = raiz(), b = raiz(), antes = pedidos.length;
  await montar(M, a, { id: ID, tardio: true });
  await montar(M, b, { id: ID, tardio: true, legenda: true });
  await M.carregarClipes();
  assert.equal(pedidos.length - antes, 1);
  const alt = a.todos().find((e) => e.getAttribute("role") === "img")!.getAttribute("aria-label");
  assert.equal(alt, M.descricaoDoClipe(ID));
  assert.match(alt!, /^Movimento de .+, com destaque em bíceps/);
  assert.ok(!texto(a).includes("ideia geral"));
  assert.ok(texto(b).includes("Mostra a ideia geral do movimento."));
  limpar(M, a, b);
});

test("sem clipe, com erro, endereço de fora ou arquivo que não abre: sobra só a reserva", async () => {
  const soReserva = (r: No) => assert.deepEqual(r.todos().map((e) => e.localName + "." + e.className), ["i.reserva"]);
  const casos: (() => Promise<Response>)[] = [
    async () => Response.json({ midia: {} }),
    async () => new Response("{}", { status: 401, headers: { "Content-Type": "application/json" } }),
    async () => new Response("{}", { status: 404, headers: { "Content-Type": "application/json" } }),
    async () => { throw new TypeError("sem rede"); },
    async () => Response.json({ midia: { [ID]: { escuro: { webm: "javascript:alert(1)", mp4: "https://exemplo.com/a.mp4", webp: "<img src=x>" } } } }),
  ];
  for (const caso of casos) {
    const M = await app(), r = raiz(), hash = loc.hash;
    resposta = caso;
    await montar(M, r, { id: ID, tardio: true, reserva: reserva(M) });
    await ver(true);
    soReserva(r);
    assert.equal(loc.hash, hash, "a figura não leva ninguém para #entrar");
    limpar(M, r);
  }
  const M = await app(), r = raiz();
  await M.carregarClipes();
  await montar(M, r, { id: ID, reserva: reserva(M) });
  await ver(true);
  const [webm, mp4] = tags(r, "source");
  assert.equal((webm.ouvintes.Error ?? []).length, 0, "falha do WebM ainda tenta o MP4");
  mp4.dispatch("Error");
  await assentar();
  soReserva(r);
  limpar(M, r);
});

test("demo: nem pede a lista", async () => {
  loc.search = "?demo";
  const M = await app(), r = raiz(), antes = pedidos.length;
  await montar(M, r, { id: ID, tardio: true, reserva: reserva(M) });
  assert.equal(pedidos.length, antes);
  assert.equal(tags(r, "video").length, 0);
  limpar(M, r);
});

test("detalhe: sem clipe fica como antes; lista atrasada não empurra a tela depois", async () => {
  let M = await app(), r = raiz();
  resposta = async () => Response.json({ midia: {} });
  M.render(M.h(M.Detalhe, { id: ID }), r); await assentar(200);
  assert.equal(r.porClasse("clipe").length, 0);
  assert.equal(r.porClasse("stack")[0].childNodes[0].nodeType, 1);
  assert.ok((r.porClasse("stack")[0].childNodes[0] as No).className.includes("cartao"), "o primeiro bloco segue sendo o dos fatos");
  limpar(M, r);

  M = await app(); r = raiz();
  M.render(M.h(M.Detalhe, { id: ID }), r); await assentar(200);
  assert.ok((r.porClasse("stack")[0].childNodes[0] as No).className.includes("clipe"), "com clipe, ele vem primeiro");
  limpar(M, r);

  M = await app(); r = raiz();
  let chegar = () => {};
  resposta = () => new Promise((ok) => { chegar = () => ok(Response.json({ midia: MIDIA })); });
  M.render(M.h(M.Detalhe, { id: ID }), r);
  await assentar(750);
  assert.ok(r.porClasse("stack").length, "desistiu de esperar e desenhou a tela");
  chegar(); await assentar();
  M.render(M.h(M.Detalhe, { id: ID }), r); await assentar();
  assert.equal(r.porClasse("clipe").length, 0);
  limpar(M, r);
});

test("o que muda é texto, nunca HTML", async () => {
  const M = await app(), r = raiz();
  M.render(M.h(M.OQueMuda, { frase: "<img src=x onerror=alert(1)>" }), r);
  assert.equal(tags(r, "img").length, 0);
  assert.ok(texto(r).includes("<img src=x"));
  M.render(M.h(M.OQueMuda, {}), r);
  assert.equal(r.todos().length, 0);
});
