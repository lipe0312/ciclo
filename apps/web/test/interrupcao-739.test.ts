// #739 Interrupções: a porta de sair/voltar, o rascunho preso à conta (validade, saída, descarte) e o checkout que volta depois de recarregar.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#diario");
const janela = new EventTarget(); // o mini-DOM não entrega eventos da janela; aqui o pagehide precisa chegar
Object.assign(globalThis, { window: globalThis, addEventListener: janela.addEventListener.bind(janela), removeEventListener: janela.removeEventListener.bind(janela), dispatchEvent: janela.dispatchEvent.bind(janela) });
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });
const chamadas: { method: string; path: string }[] = [];
let servidorFora = false;
globalThis.fetch = async (path, init = {}) => {
  chamadas.push({ method: init.method ?? "GET", path: String(path) });
  if (servidorFora && init.method === "PUT") return new Response("{}", { status: 500 });
  return Response.json({ ok: true });
};

const dir = mkdtempSync(join(tmpdir(), "ciclo-739-"));
let n = 0;
/** Um pacote novo é a página recarregada: memória zerada, o mesmo localStorage. */
async function abrirPagina() {
  const out = join(dir, `m${++n}.mjs`);
  await build({
    stdin: {
      contents: `export * from "./src/lib/ciclo-vida/index.ts";
        export * from "./src/lib/store/rascunhos.ts";
        export { CheckoutCard } from "./src/screens/diario/checkout.tsx";
        export { Checkin } from "./src/screens/diario/checkin.tsx";
        export { D } from "./src/lib/diario/estado.ts";
        export { S, today, monday, commit, loadLocal, loadServer } from "./src/lib/store/index.ts";
        export { H } from "./src/screens/hoje/estado.ts";
        export { getSemana } from "./src/screens/semana/estado.ts";
        export { AssistenteAcademias } from "./src/screens/academias/assistente.tsx";
        export { limparNavegador } from "./src/screens/conta/comum.tsx";
        export { h, render } from "preact";`,
      resolveDir: join(import.meta.dirname, ".."), loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  const m: any = await import(pathToFileURL(out).href);
  m.S.account = { id: "conta-a" }; m.D.loaded = true;
  return m;
}
let M: any;
before(async () => { M = await abrirPagina(); });
test.after(() => rmSync(dir, { recursive: true, force: true }));

/** A página volta a ficar visível e some de novo (a porta avisa uma vez por saída). */
const sairDaPagina = () => { dispatchEvent(new Event("pageshow")); dispatchEvent(new Event("pagehide")); };
const tick = () => new Promise((r) => setTimeout(r, 20));
const guardado = () => localStorage.getItem("ciclo:v1:rascunhos") ?? "";
function montar(m: any, C: unknown) {
  const r = document.createElement("div") as unknown as No;
  m.render(m.h(C, {}), r);
  return r;
}
const botao = (r: No, t: string) => r.todos().find((e) => e.localName === "button" && texto(e).includes(t))!;
const nota = (r: No, id: string) => r.todos().find((e) => e.getAttribute("id") === id)!;
const digitar = (el: No, v: string) => { el.value = v; el.dispatch("input"); };

test("porta: sair avisa uma vez por saída; visível, pageshow, focus e online viram um aviso só; desligar e trocar a origem", () => {
  let sinais: any, desligadas = 0, saidas = 0, voltas = 0;
  M.usarOrigem((s: unknown) => { sinais = s; return () => { desligadas++; }; });
  const sai = M.aoSair(() => saidas++), volta = M.aoVoltar(() => voltas++);
  sinais.saiu(); sinais.saiu(); // oculto e pagehide
  assert.equal(saidas, 1);
  sinais.voltou(); sinais.voltou(); sinais.voltou(); sinais.voltou();
  assert.equal(voltas, 1);
  sinais.saiu(); sinais.voltou();
  assert.deepEqual([saidas, voltas], [2, 2], "uma nova saída e volta avisam de novo");
  sai(); volta(); sinais.saiu(); sinais.voltou();
  assert.deepEqual([saidas, voltas], [2, 2]);
  M.usarOrigem(M.origemDoNavegador);
  assert.equal(desligadas, 1, "a origem anterior foi desligada");
});

test("rascunho: grava com atraso e, ao sair, na hora", async () => {
  M.gravarRascunho("comida:texto", { texto: "arroz e feijão (fictício)" });
  assert.equal(guardado(), "", "ainda não gravou");
  assert.equal(M.lerRascunho("comida:texto").texto, "arroz e feijão (fictício)");
  sairDaPagina();
  assert.ok(guardado().includes("arroz") && guardado().includes('"conta":"conta-a"'));
  M.apagarRascunho("comida:texto");
  assert.equal(guardado(), "", "descartado some na hora");
});

test("privacidade: outra conta não vê e apaga; sem conta não grava; depois de sair nada volta", () => {
  M.gravarRascunho("ck:2026-11-10", { note: "de A" }); M.descarregar();
  M.S.account = { id: "conta-b" };
  assert.equal(M.lerRascunho("ck:2026-11-10"), undefined);
  assert.equal(guardado(), "", "o da outra conta saiu do aparelho");
  M.S.account = null;
  M.gravarRascunho("ck:2026-11-10", { note: "sem conta" }); M.descarregar();
  assert.equal(guardado(), "");
  M.S.account = { id: "conta-a" };
  M.descarregar(); // limpa o que ficou na memória
  M.apagarRascunho("ck:2026-11-10");
  M.gravarRascunho("co:2026-11-10", { note: { de: null, v: "antes de sair" } });
  // o que limparNavegador faz: esvazia o aparelho e marca a hora da saída; o pendente desta página não volta
  localStorage.clear(); localStorage.setItem("ciclo:v1:saiu", "123");
  sairDaPagina();
  assert.equal(guardado(), "");
  localStorage.removeItem("ciclo:v1:saiu");
});

test("validade: depois de 48 h o rascunho não volta", () => {
  localStorage.setItem("ciclo:v1:rascunhos", JSON.stringify({ conta: "conta-a", itens: {
    velho: { em: Date.now() - 49 * 3_600_000, v: 1 }, novo: { em: Date.now() - 3_600_000, v: 2 } } }));
  assert.equal(M.lerRascunho("velho"), undefined);
  assert.equal(M.lerRascunho("novo"), 2);
  assert.deepEqual(M.rascunhosCom(""), ["novo"]);
  localStorage.clear();
});

test("checkout e check-in: recarregar no meio traz o que foi escrito, com aviso e descarte", async () => {
  let r = montar(M, M.CheckoutCard);
  digitar(nota(r, "coNote"), "dia corrido (fictício)");
  const k = montar(M, M.Checkin);
  digitar(nota(k, "ckNote"), "acordei bem (fictício)");
  digitar(nota(k, "ckWeight"), "80,5");
  sairDaPagina();

  const nova = await abrirPagina();
  r = montar(nova, nova.CheckoutCard);
  assert.equal(nota(r, "coNote").value, "dia corrido (fictício)");
  assert.ok(texto(r).includes("Rascunho recuperado"));
  const k2 = montar(nova, nova.Checkin);
  assert.equal(nota(k2, "ckNote").value, "acordei bem (fictício)");
  assert.equal(nota(k2, "ckWeight").value, "80,5");
  botao(r, "Descartar").click(); await tick();
  assert.ok(!guardado().includes("dia corrido"));
  assert.ok(!texto(r).includes("Rascunho recuperado"));
  nova.apagarRascunho(`ck:${nova.D.sel}`);
});

test("apagado ou mudado em outro lugar não ressuscita; envio recusado mantém o rascunho, aceito apaga", async () => {
  const m = await abrirPagina(), d = m.D.sel;
  m.D.checkouts[d] = { ...base(d), note: "salvo antes" };
  let r = montar(m, m.CheckoutCard);
  digitar(nota(r, "coNote"), "salvo antes e mais");
  sairDaPagina();
  const depois = await abrirPagina(); // o servidor já não tem o registro
  r = montar(depois, depois.CheckoutCard);
  assert.equal(nota(r, "coNote").value, "");
  assert.ok(!texto(r).includes("Rascunho recuperado"));

  digitar(nota(r, "coNote"), "noite tranquila");
  servidorFora = true;
  botao(r, "Salvar checkout").click(); await tick();
  depois.descarregar();
  assert.ok(guardado().includes("noite tranquila"), "o servidor recusou: fica para tentar de novo");
  servidorFora = false;
  const terceira = await abrirPagina();
  r = montar(terceira, terceira.CheckoutCard);
  assert.equal(nota(r, "coNote").value, "noite tranquila");
  botao(r, "Salvar checkout").click(); await tick();
  assert.ok(!guardado().includes("noite tranquila"), "enviado: some");
});
const base = (date: string) => ({ date, trained: null, cardio: null, waterMl: null, alcohol: null, smoke: null, smokeQty: null, caffeineLate: null, mood: null, sleptWell: null, note: null, motivoFalta: null });

// ---------- caches não separados por conta e o assistente de Academias ----------
const hoje = () => M.today;
const chaves = () => Object.keys(Object.fromEntries(Array.from({ length: localStorage.length }, (_, i) => [localStorage.key(i)!, 1]))).sort();
/** O aparelho como a conta A o deixou: treino, sessão aberta, Home, Semana, rascunho e um item na fila offline. */
function aparelhoDeA() {
  localStorage.clear();
  const ls = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));
  ls("ciclo:v1:conta", "conta-a"); ls("ciclo:v1:cache-conta", "conta-a");
  ls(`ciclo:v1:srv:${hoje()}`, { ui: { locked: true, minutes: 45 }, plan: { name: "Treino de A (fictício)", items: [] }, past: { x: [[]] }, pastOutra: {} });
  ls(`ciclo:v1:srv:home:${hoje()}`, { dono: "Home de A" });
  ls(`ciclo:v1:srv:semana:${M.monday}`, { days: [], dono: "Semana de A" });
  ls("ciclo:v1:rascunhos", { conta: "conta-a", itens: { x: { em: Date.now(), v: "de A" } } });
  ls("ciclo:pp-rascunho", { conta: "conta-a", data: { weightKg: 70 } });
  ls("ciclo:v1:queue", [{ method: "POST", path: "/api/food", body: {}, conta: "conta-a" }]);
}
const estado = (conta: string) => ({ account: { id: conta }, profile: {}, gyms: [], week: {}, contaVersao: 1 });
let contaDoServidor = "conta-a", semSinal = false;
function ligarServidor() {
  globalThis.fetch = async (path) => {
    if (semSinal) throw new TypeError("Failed to fetch");
    if (String(path).startsWith("/api/state")) return Response.json(estado(contaDoServidor));
    return Response.json({ ok: true });
  };
}
async function abrirNa(hash: string) { location.hash = hash; const m = await abrirPagina(); m.S.account = null; return m; }

test("A → B sem rede: depois de passar por #entrar, nada de A aparece nem é regravado; a fila fica", async () => {
  aparelhoDeA(); ligarServidor();
  await abrirNa("#entrar?volta=%23hoje"); // a sessão de A venceu
  const antes = localStorage.getItem(`ciclo:v1:srv:${hoje()}`);
  const b = await abrirNa("#hoje"); // B entrou; o app abre sem rede
  assert.equal(b.loadLocal(), false);
  assert.equal(b.S.plan, null);
  assert.equal(b.H.view, null);
  assert.equal(b.getSemana(), null);
  assert.equal(b.lerRascunho("x"), undefined);
  b.commit();
  assert.equal(localStorage.getItem(`ciclo:v1:srv:${hoje()}`), antes, "não regrava o que não se sabe de quem é");
  assert.ok(chaves().includes("ciclo:v1:queue"));
});

test("A → B com rede: o servidor diz a conta e tudo de A sai, menos a fila", async () => {
  aparelhoDeA(); ligarServidor(); contaDoServidor = "conta-b";
  await abrirNa("#entrar");
  const b = await abrirNa("#hoje");
  b.loadLocal(); await b.loadServer();
  assert.equal(b.S.account.id, "conta-b");
  assert.equal(b.S.plan, null);
  assert.equal(b.H.view, null); assert.equal(b.getSemana(), null);
  assert.ok(!chaves().some((k) => /home:|semana:|rascunhos|pp-rascunho/.test(k)), chaves().join());
  assert.ok(!(localStorage.getItem(`ciclo:v1:srv:${hoje()}`) ?? "").includes("Treino de A"));
  assert.equal(JSON.parse(localStorage.getItem("ciclo:v1:queue")!)[0].conta, "conta-a");
});

test("B no lugar de A sem passar por #entrar (outra aba): a memória carregada de A também sai", async () => {
  aparelhoDeA(); ligarServidor(); contaDoServidor = "conta-b";
  const b = await abrirNa("#hoje");
  assert.equal(b.loadLocal(), true);
  assert.equal(b.H.view.dono, "Home de A");
  await b.loadServer();
  assert.deepEqual([b.S.plan, b.H.view, b.getSemana(), b.S.ui.minutes], [null, null, null, 60]);
});

test("A → A sem rede: quem só está sem sinal continua vendo o próprio treino e o rascunho", async () => {
  aparelhoDeA(); ligarServidor(); semSinal = true;
  const a = await abrirNa("#hoje");
  assert.equal(a.loadLocal(), true);
  await assert.rejects(a.loadServer());
  assert.equal(a.S.plan.name, "Treino de A (fictício)");
  assert.equal(a.H.view.dono, "Home de A");
  assert.equal(a.lerRascunho("x"), "de A");
  semSinal = false;
});

test("A → A depois de entrar de novo: retido até o servidor confirmar, depois volta", async () => {
  aparelhoDeA(); ligarServidor(); contaDoServidor = "conta-a";
  await abrirNa("#entrar?volta=%23hoje");
  const a = await abrirNa("#hoje");
  assert.equal(a.loadLocal(), false);
  await a.loadServer();
  assert.equal(a.S.plan.name, "Treino de A (fictício)");
  assert.equal(a.lerRascunho("x"), "de A");
  const depois = await abrirNa("#hoje");
  assert.equal(depois.loadLocal(), true);
});

test("sair ou apagar a conta: a limpeza que já existe alcança o rascunho e as marcas de dono", async () => {
  aparelhoDeA(); localStorage.setItem("ciclo:v1:cache-conferir", "1");
  const a = await abrirNa("#conta/dados");
  a.limparNavegador();
  assert.deepEqual(chaves(), ["ciclo:v1:saiu"]);
});

test("assistente de Academias: sessão vencida ao salvar não perde nome, endereço nem passo", async () => {
  localStorage.clear(); ligarServidor(); contaDoServidor = "conta-a";
  let m = await abrirNa("#academias");
  m.S.account = { id: "conta-a" };
  let r = montar(m, m.AssistenteAcademias);
  const avancar = async () => { botao(r, "Continuar").click(); await tick(); };
  await avancar();
  digitar(nota(r, "ass-nome"), "Academia Fictícia");
  await avancar();
  m.descarregar();
  assert.ok(guardado().includes("Academia Fictícia"));
  m = await abrirNa("#academias"); m.S.account = { id: "conta-a" };
  r = montar(m, m.AssistenteAcademias);
  assert.ok(texto(r).includes("Onde fica?"), texto(r));
  assert.ok(texto(r).includes("Rascunho recuperado"));
  botao(r, "Voltar").click(); await tick();
  assert.equal(nota(r, "ass-nome").value, "Academia Fictícia");
  botao(r, "Descartar").click(); await tick();
  assert.equal(guardado(), "");
});
