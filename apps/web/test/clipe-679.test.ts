// #679 Clipe do exercício: tema e formato, só carrega o que está visível, reduzir movimento, folha na frente, lista pedida uma vez e a
// tela como antes sem clipe. Renderização real (Preact + DOM mínimo). Dados fictícios.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";
import { assentar as emVoltas } from "./ate.ts";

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
Object.assign(No.prototype, {
  play() { tocados++; return Promise.resolve(); }, pause() { pausados++; },
  closest(this: No, s: string) { for (let e: No | null = this; e; e = e.parentNode) if (e.className.split(" ").includes(s.slice(1))) return e; return null; },
});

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
      contents: `export { Clipe, MiniClipe, OQueMuda, carregarClipes, descricaoDoClipe } from "./src/lib/clipe/index.tsx";
        export { Timeline } from "./src/screens/treino/timeline.tsx";
        export { Biblioteca } from "./src/screens/treino/biblioteca.tsx";
        export { S, C } from "./src/lib/store/index.ts";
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
const assentar = (ms = 90) => emVoltas(ms);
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
    // a sessão vencida como o Worker responde: com o api() comum, este código levaria para #entrar
    async () => Response.json({ error: "não autorizado", code: "entrar" }, { status: 401 }),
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
});

test("capa e vídeo falham cada um por si: a reserva só entra quando nada carrega", async () => {
  const M = await app(), r = raiz(), sobrou = () => r.todos().map((e) => e.localName + "." + e.className);
  await M.carregarClipes();
  await montar(M, r, { id: ID, reserva: reserva(M) });
  await ver(true);
  tags(r, "img")[0].dispatch("Error");
  await assentar();
  assert.equal(tags(r, "img").length, 0);
  assert.equal(tags(r, "video").length, 1, "sem a capa o vídeo continua");
  const [webm, mp4] = tags(r, "source");
  assert.equal((webm.ouvintes.Error ?? []).length, 0, "falha do WebM ainda tenta o MP4");
  mp4.dispatch("Error");
  await assentar();
  assert.deepEqual(sobrou(), ["i.reserva"]);
  limpar(M, r);

  const M2 = await app(), r2 = raiz();
  reduz = true;
  await M2.carregarClipes();
  await montar(M2, r2, { id: ID, reserva: reserva(M2) });
  await ver(true);
  tags(r2, "source")[1].dispatch("Error");
  await assentar();
  assert.equal(tags(r2, "img").length, 1, "sem o vídeo fica a capa");
  assert.equal(tags(r2, "video").length + tags(r2, "button").length + r2.porClasse("reserva").length, 0);
  limpar(M2, r2);
});

test("folha aberta: o clipe de trás pausa e volta ao fechar; o de dentro dela toca", async () => {
  const M = await app(), fora = raiz(), folha = g.document.createElement("div") as No;
  folha.setAttribute("class", "sheet");
  const dentro = raiz();
  folha.appendChild(dentro);
  const abrirFolha = async (v: boolean) => { g.document.documentElement.classList.toggle("folha-on", v); for (const f of [...temas]) f(); await assentar(); };
  await M.carregarClipes();
  await montar(M, fora, { id: ID });
  await ver(true);
  let p = pausados, t = tocados;
  await abrirFolha(true);
  assert.ok(pausados > p, "o de trás pausa");
  assert.equal(tocados, t);
  await montar(M, dentro, { id: ID });
  await ver(true);
  assert.equal(tocados - t, 1, "só o da folha toca");
  t = tocados;
  M.render(null, dentro);
  await abrirFolha(false);
  assert.equal(tocados - t, 1, "fechou: o de trás volta");
  limpar(M, fora);
});

test("demo: nem pede a lista", async () => {
  loc.search = "?demo";
  const M = await app(), r = raiz(), antes = pedidos.length;
  await montar(M, r, { id: ID, tardio: true, reserva: reserva(M) });
  assert.equal(pedidos.length, antes);
  assert.equal(tags(r, "video").length, 0);
  limpar(M, r);
});

test("detalhe: o conteúdo sai na hora; lista que chega depois não empurra e entra na próxima abertura", async () => {
  const primeiro = (r: No) => (r.porClasse("stack")[0].childNodes[0] as No).className;
  let M = await app(), r = raiz();
  resposta = async () => Response.json({ midia: {} });
  M.render(M.h(M.Detalhe, { id: ID }), r); await assentar();
  assert.equal(r.porClasse("clipe").length, 0);
  assert.ok(primeiro(r).includes("cartao"), "o primeiro bloco segue sendo o dos fatos");
  limpar(M, r);

  M = await app(); r = raiz();
  await M.carregarClipes();
  M.render(M.h(M.Detalhe, { id: ID }), r);
  assert.ok(primeiro(r).includes("clipe"), "lista já na memória: o clipe vem junto, primeiro");
  limpar(M, r);

  M = await app(); r = raiz();
  let chegar = () => {};
  resposta = () => new Promise((ok) => { chegar = () => ok(Response.json({ midia: MIDIA })); });
  M.render(M.h(M.Detalhe, { id: ID }), r);
  assert.ok(primeiro(r).includes("cartao"), "nada espera a lista");
  await assentar(); // o pedido sai no efeito
  chegar(); await assentar();
  M.render(M.h(M.Detalhe, { id: ID }), r); await assentar();
  assert.equal(r.porClasse("clipe").length, 0, "chegou depois: não entra nesta abertura");
  M.render(null, r);
  M.render(M.h(M.Detalhe, { id: ID }), r);
  assert.ok(primeiro(r).includes("clipe"), "na próxima, entra");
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

test("#743 app fora da tela pausa o clipe; na volta toca de novo; play recusado vira botão", async () => {
  const M = await app(), r = raiz();
  const ouvintes = new Set<() => void>(), doc = g.document, antes = [doc.addEventListener, doc.removeEventListener];
  doc.addEventListener = (t: string, f: () => void) => { if (t === "visibilitychange") ouvintes.add(f); };
  doc.removeEventListener = (t: string, f: () => void) => { ouvintes.delete(f); };
  const ocultar = async (v: boolean) => { doc.hidden = v; for (const f of [...ouvintes]) f(); await assentar(); };
  await M.carregarClipes();
  await montar(M, r, { id: ID }); await ver(true);
  const [video] = tags(r, "video") as any[];
  video.currentTime = 4.2;
  let p0 = pausados, t0 = tocados;
  await ocultar(true);
  assert.ok(pausados > p0, "pausou ao sair");
  assert.equal(tocados, t0, "nada toca escondido");
  await ocultar(false);
  assert.equal(tocados, t0 + 1, "a volta retoma sozinha");
  assert.equal(tags(r, "video")[0], video, "o mesmo vídeo, sem recarregar");
  assert.equal(video.currentTime, 4.2, "na mesma posição");
  assert.equal(tags(r, "button").length, 0);
  await ocultar(true);
  t0 = tocados;
  const play = (No.prototype as any).play;
  (No.prototype as any).play = () => Promise.reject(Object.assign(new Error("não"), { name: "NotAllowedError" }));
  await ocultar(false);
  assert.ok(r.todos().some((e) => e.getAttribute("aria-label") === "Tocar o clipe"), "dá para tocar à mão");
  (No.prototype as any).play = play;
  const t1 = tocados;
  r.todos().find((e) => e.getAttribute("aria-label") === "Tocar o clipe")!.click(); await assentar();
  assert.ok(tocados > t1);
  limpar(M, r);
  assert.equal(ouvintes.size, 0, "não sobra ouvinte");
  [doc.addEventListener, doc.removeEventListener] = antes; doc.hidden = false;
});

// ---------- miniatura: o clipe na lista, antes de abrir o exercício ----------
const mini = async (M: any, r: No, props: Record<string, unknown> = {}) => { M.render(M.h(M.MiniClipe, { id: ID, anima: true, ...props }), r); await assentar(); };

test("miniatura: ícone até a lista chegar, depois o vídeo; toca só à vista e não vira mais um botão na linha", async () => {
  const M = await app(), r = raiz();
  let chegar = () => {};
  resposta = () => new Promise((ok) => { chegar = () => ok(Response.json({ midia: MIDIA })); });
  await mini(M, r);
  assert.equal(r.porClasse("sem-foto").length, 1, "o lugar já existe, com o ícone");
  chegar(); await assentar();
  assert.equal(r.porClasse("sem-foto").length, 0);
  assert.equal(tags(r, "img").length + tags(r, "video").length, 0, "fora da tela não baixa nada");
  const t = tocados;
  await ver(true);
  assert.equal(tags(r, "img")[0].getAttribute("src"), url("escuro", "webp"));
  assert.ok(tocados > t);
  const p = pausados;
  await ver(false);
  assert.ok(pausados > p);
  assert.equal(r.porClasse("clipe-mini")[0].getAttribute("aria-hidden"), "true", "o nome já está escrito ao lado");
  assert.equal(r.todos().filter((e) => e.localName === "button" || e.getAttribute("role")).length, 0);
  limpar(M, r);
});

test("miniatura parada: lista longa, reduzir movimento e Econômico mostram só a capa, sem baixar o vídeo", async () => {
  const html = g.document.documentElement;
  const casos: [string, Record<string, unknown>, () => void][] = [
    ["lista longa", { anima: false }, () => {}],
    ["reduzir movimento", {}, () => { reduz = true; }],
    ["Econômico", {}, () => html.setAttribute("data-graf", "eco")],
  ];
  for (const [nome, props, preparar] of casos) {
    const M = await app(), r = raiz(), t = tocados;
    preparar();
    await M.carregarClipes();
    await mini(M, r, props);
    await ver(true);
    assert.deepEqual([tags(r, "img").length, tags(r, "video").length, tags(r, "button").length, tocados - t], [1, 0, 0, 0], nome);
    tags(r, "img")[0].dispatch("Error"); await assentar();
    assert.equal(r.porClasse("sem-foto").length, 1, `${nome}: capa que não abre volta ao ícone`);
    html.setAttribute("data-graf", "alto");
    limpar(M, r);
  }
});

test("miniatura: aparelho que recusa tocar sozinho fica na capa, sem botão; exercício sem clipe fica no ícone", async () => {
  const M = await app(), r = raiz(), play = (No.prototype as any).play;
  (No.prototype as any).play = () => Promise.reject(Object.assign(new Error("não"), { name: "NotAllowedError" }));
  await M.carregarClipes();
  await mini(M, r); await ver(true);
  (No.prototype as any).play = play;
  assert.equal(tags(r, "img").length, 1);
  assert.equal(tags(r, "button").length, 0);
  await mini(M, r, { id: "ex_do_dono" });
  assert.equal(r.porClasse("sem-foto").length, 1);
  assert.equal(tags(r, "img").length, 0);
  limpar(M, r);
});

test("lista do treino: cada cartão fechado mostra o seu clipe; com um exercício aberto por cima, as miniaturas param", async () => {
  const M = await app(), r = raiz(), ids = [ID, "Side_Lateral_Raise"];
  const de = (id: string) => ({ escuro: { webm: `/api/catalogo/midia/${id}/v.webm`, webp: `/api/catalogo/midia/${id}/c.webp` } });
  resposta = async () => Response.json({ midia: Object.fromEntries(ids.map((id) => [id, de(id)])) });
  const consulta = g.document.querySelector;
  g.document.querySelector = () => null;
  g.document.documentElement.style.removeProperty ??= () => {};
  const item = (id: string) => { const e = M.C.EXERCISE_BY_ID[id]; return { exerciseId: id, nm: e.nm, muscle: e.m, kind: e.kind, sets: 2, reps: e.r, rest: 60, alts: [] }; };
  M.S.past = {}; M.S.history = {}; M.S.historyGym = {}; M.S.historyRecent = {}; M.S.pains = []; M.S.gyms = [];
  M.S.session = { id: "a0f1c2d3-1111-4222-8333-944455566677", date: "2026-11-16", startedAt: Date.now(), finishedAt: null, gymId: null,
    plan: { name: "Teste", groups: ["sup"], items: ids.map(item), setsTotal: 4 }, logs: {}, skipped: {}, rest: null, cur: 0 };
  await M.carregarClipes();
  M.render(M.h(M.Timeline, { idx: null }), r); await assentar(); await ver(true);
  const capas = () => r.porClasse("b-card").map((c) => tags(c, "img").map((i) => i.getAttribute("src")).join());
  assert.deepEqual(capas(), ids.map((id) => de(id).escuro.webp));
  assert.equal(r.porClasse("b-card").flatMap((c) => tags(c, "video")).length, 2);
  const p = pausados;
  M.render(M.h(M.Timeline, { idx: 0 }), r); await assentar();
  assert.ok(pausados - p >= 2, "as duas de trás param");
  g.document.querySelector = consulta;
  limpar(M, r);
});

test("biblioteca: a linha mostra a capa antes de abrir, sem baixar vídeo", async () => {
  const M = await app(), r = raiz();
  await M.carregarClipes();
  M.render(M.h(M.Biblioteca, { query: { q: M.C.CATALOG_BY_ID[ID].nm } }), r); await assentar(); await ver(true);
  const linha = r.porClasse("linha").find((l) => l.getAttribute("href")?.includes(ID))!;
  assert.equal(tags(linha, "img")[0].getAttribute("src"), url("escuro", "webp"));
  assert.equal(tags(r, "video").length, 0);
  limpar(M, r);
});
