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
  if (servidorFora && init.method === "PUT") return new Response("{}", { status: 422 }); // #740 recusa de vez (5xx vai para a fila, e aí o rascunho sai)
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
        export { S, today, monday, commit, loadLocal, loadServer, restoreSession } from "./src/lib/store/index.ts";
        export { Toast } from "./src/lib/aviso/toast.tsx";
        export { H } from "./src/screens/hoje/estado.ts";
        export { getSemana } from "./src/screens/semana/estado.ts";
        export { AssistenteAcademias } from "./src/screens/academias/assistente.tsx";
        export { limparNavegador } from "./src/screens/conta/comum.tsx";
        export { reterCache } from "./src/lib/store/dono.ts";
        export { respostaTreino, responderTreino } from "./src/lib/diario/estado.ts";
        export { CartaoRefeicao } from "./src/screens/comida/cartao-refeicao.tsx";
        export { PassoAPasso } from "./src/screens/academias/passos.tsx";
        export { falasGuardadas, guardarPendente } from "./src/screens/comida/rascunho-comida.ts";
        export { chaveDaLinha } from "./src/screens/comida/registro.tsx";
        export { addFood, editFood } from "./src/lib/store/regras.ts";
        export { abrirBebida } from "./src/screens/comida/bebida.tsx";
        export { Recap } from "./src/screens/diario/recap.tsx";
        export { closeSheet, isSheetOpen, Folha } from "./src/lib/folha/index.tsx";
        export { entrarComPasskey as entrarNoAutorizar } from "./src/screens/autorizar/passkey.ts";
        export { criarPasskey } from "./src/screens/entrar/webauthn.ts";
        export { send, flush, queue, estadoDaFila, descartarRecusados } from "./src/lib/api/index.ts";
        export { saveCheckin } from "./src/lib/diario/estado.ts";
        export { agendar as adiar, efetivarNaSaida } from "./src/lib/conversa/fila-desfazer.ts";
        export * as API from "./src/lib/api/index.ts";
        export * as RETER from "./src/lib/store/reter.ts";
        export { Conexao, Orfaos } from "./src/lib/faixa/conexao.tsx";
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
  await new Promise((ok) => setTimeout(ok, 80)); // o texto do aviso entra depois do role=status (efeito)
  assert.ok(texto(r).includes("Rascunho recuperado"));
  const k2 = montar(nova, nova.Checkin);
  assert.equal(nota(k2, "ckNote").value, "acordei bem (fictício)");
  assert.equal(nota(k2, "ckWeight").value, "80,5");
  botao(r, "Descartar").click(); await tick();
  assert.ok(!guardado().includes("dia corrido"));
  await new Promise((ok) => setTimeout(ok, 80)); // o texto do aviso entra depois do role=status (efeito)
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
  await new Promise((ok) => setTimeout(ok, 80)); // o texto do aviso entra depois do role=status (efeito)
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
let item = 0;
function aparelhoDeA() {
  localStorage.clear();
  const ls = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));
  ls("ciclo:v1:conta", "conta-a"); ls("ciclo:v1:cache-conta", "conta-a");
  ls(`ciclo:v1:srv:${hoje()}`, { ui: { locked: true, minutes: 45 }, plan: { name: "Treino de A (fictício)", items: [] }, past: { x: [[]] }, pastOutra: {} });
  ls(`ciclo:v1:srv:home:${hoje()}`, { dono: "Home de A" });
  ls(`ciclo:v1:srv:semana:${M.monday}`, { days: [], dono: "Semana de A" });
  ls("ciclo:v1:rascunhos", { conta: "conta-a", itens: { x: { em: Date.now(), v: "de A" } } });
  ls("ciclo:pp-rascunho", { conta: "conta-a", data: { weightKg: 70 } });
  ls("ciclo:v1:queue", [{ method: "POST", path: "/api/food", body: {}, conta: "conta-a", chave: `item-${++item}` }]);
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
  await new Promise((ok) => setTimeout(ok, 80)); // o texto do aviso entra depois do role=status (efeito)
  assert.ok(texto(r).includes("Rascunho recuperado"));
  botao(r, "Voltar").click(); await tick();
  assert.equal(nota(r, "ass-nome").value, "Academia Fictícia");
  botao(r, "Descartar").click(); await tick();
  assert.equal(guardado(), "");
});

// ---------- revisão de segurança, LGPD e Codex: duas páginas vivas, aparelho sem `cache-conta`, armazenamento cheio ----------
const RK = "ciclo:v1:rascunhos", DONO = "ciclo:v1:cache-conta", CONFERIR = "ciclo:v1:cache-conferir";
const g = (k: string) => localStorage.getItem(k);
const ls = (k: string, v: unknown) => localStorage.setItem(k, JSON.stringify(v));
const zerar = () => { localStorage.clear(); contaDoServidor = "conta-a"; semSinal = false; ligarServidor(); };

test("1. aba velha de A não lê, não apaga e não grava quando o aparelho já é de B", async () => {
  zerar(); ls(DONO, "conta-a");
  const a = await abrirNa("#diario"); a.S.account = { id: "conta-a" };
  contaDoServidor = "conta-b";
  const b = await abrirNa("#diario"); await b.loadServer();
  b.gravarRascunho("ck:hoje", { note: "nota de B" }); b.descarregar();
  const antes = g(RK);
  assert.equal(a.lerRascunho("ck:hoje"), undefined);
  a.gravarRascunho("ck:hoje", { note: "saude de A" }); a.descarregar(); a.apagarRascunho("ck:hoje");
  assert.equal(g(RK), antes);
});

test("1b. ?demo não toca nos rascunhos reais", async () => {
  zerar(); ls(RK, { conta: "conta-a", itens: { x: { em: Date.now(), v: "real" } } });
  const antes = g(RK);
  (location as any).search = "?demo";
  const d = await abrirNa("#diario");
  d.lerRascunho("x"); d.gravarRascunho("x", "de mentira"); d.descarregar(); d.apagarRascunho("x");
  (location as any).search = "";
  assert.equal(g(RK), antes);
});

test("2. aparelho sem cache-conta: o dono é fixado ao passar por entrar, antes de o login regravar a conta", async () => {
  zerar(); ls("ciclo:v1:conta", "conta-a");
  const e = await abrirNa("#entrar");
  ls(`ciclo:v1:srv:${e.today}`, { ui: {}, plan: { name: "TREINO DE A" }, past: {}, pastOutra: {} });
  ls("ciclo:v1:conta", "conta-b"); contaDoServidor = "conta-b"; // o reaceite/login de B regravou a chave
  const b = await abrirNa("#hoje");
  assert.equal(b.loadLocal(), false);
  await b.loadServer();
  assert.equal(b.S.plan, null);
  assert.ok(!(g(`ciclo:v1:srv:${b.today}`) ?? "").includes("TREINO DE A"));
});

test("2b. cache retido sem dono conhecido é apagado, nunca liberado", async () => {
  zerar(); ls(CONFERIR, 1);
  const m = await abrirNa("#hoje");
  ls(`ciclo:v1:srv:${m.today}`, { ui: {}, plan: { name: "DE NINGUÉM" }, past: {}, pastOutra: {} });
  await m.loadServer();
  assert.equal(m.S.plan, null);
});

test("3. a aba de A já aberta não solta a marca que protege o login de B; o sucesso do login remarca", async () => {
  zerar(); ls(DONO, "conta-a"); ls("ciclo:v1:conta", "conta-a");
  const a = await abrirNa("#hoje"); a.S.account = { id: "conta-a" };
  await abrirNa("#convite/x");
  assert.equal(g(CONFERIR), "1");
  await a.loadServer();
  assert.equal(g(CONFERIR), null, "só passou por entrar e o servidor diz a mesma conta: a aba logada solta");
  localStorage.removeItem(CONFERIR);
  a.reterCache(); // o que as telas de entrar chamam no sucesso
  const marca = g(CONFERIR);
  assert.ok(marca && marca !== "1");
  await a.loadServer();
  assert.equal(g(CONFERIR), marca, "a marca de um login a aba antiga não solta");
});

test("4. aba sem sinal e sem conta carregada não grava o treino de A no aparelho que já é de B", async () => {
  zerar(); ls(DONO, "conta-a");
  const a = await abrirNa("#hoje");
  a.S.plan = { name: "TREINO DE A" }; a.S.ui.locked = true;
  contaDoServidor = "conta-b"; const b = await abrirNa("#hoje"); await b.loadServer();
  const antes = g(`ciclo:v1:srv:${a.today}`);
  a.commit();
  assert.equal(g(`ciclo:v1:srv:${a.today}`), antes);
  a.gravarRascunho("ck:x", "de A"); a.descarregar();
  assert.equal(g(RK), null);
});

test("4b. texto digitado sem dono conhecido fica só na memória e não vai para a conta que for confirmada", async () => {
  zerar();
  const m = await abrirNa("#hoje");
  m.gravarRascunho("comida:texto", "de quem?"); m.descarregar();
  assert.equal(g(RK), null);
  m.S.account = { id: "conta-b" }; m.descarregar();
  assert.equal(g(RK), null);
});

test("5. armazenamento cheio: sem poder marcar, apaga os caches; a resposta de treinar também é retida", async () => {
  zerar(); ls(DONO, "conta-a");
  const a = await abrirNa("#hoje");
  ls(`ciclo:v1:srv:${a.today}`, { ui: {}, plan: { name: "TREINO DE A" }, past: {}, pastOutra: {} });
  a.responderTreino("sim"); assert.equal(a.respostaTreino(), "sim");
  const set = localStorage.setItem;
  (localStorage as any).setItem = () => { throw new Error("QuotaExceeded"); };
  try {
    await abrirNa("#entrar");
    const b = await abrirNa("#hoje");
    assert.equal(b.loadLocal(), false); assert.equal(b.S.plan, null); assert.equal(b.respostaTreino(), null);
  } finally { (localStorage as any).setItem = set; }
  ls("ciclo:v1:treinar:2026-01-01", "sim"); ls(CONFERIR, 1);
  assert.equal((await abrirNa("#hoje")).respostaTreino("2026-01-01"), null);
});

test("6. marca posta por outra aba: a sessão em andamento segue sendo gravada e não é trocada pela cópia velha", async () => {
  zerar(); ls(DONO, "conta-a");
  const a = await abrirNa("#treino"); await a.loadServer();
  a.S.session = { id: "s1", date: a.today, startedAt: Date.now(), finishedAt: null, plan: { items: [] }, logs: { x: [{ kg: "10", done: true }] } }; a.commit();
  ls(CONFERIR, 1);
  a.S.session.logs.x.push({ kg: "12", done: true }); a.commit();
  assert.equal(JSON.parse(g("ciclo:v1:srv:sessao")!).logs.x.length, 2);
  await a.loadServer();
  assert.equal(a.S.session.logs.x.length, 2);
});

test("7. vencido sai do aparelho na abertura do app e na leitura", async () => {
  zerar();
  const itens = () => ({ conta: "conta-a", itens: { velho: { em: Date.now() - 49 * 3_600_000, v: "saude velha" }, novo: { em: Date.now(), v: 1 } } });
  ls(RK, itens()); const a = await abrirNa("#hoje");
  assert.ok(!g(RK)!.includes("saude velha") && g(RK)!.includes("novo"), "na abertura");
  a.S.account = { id: "conta-a" }; ls(RK, itens());
  assert.equal(a.lerRascunho("velho"), undefined);
  assert.ok(!g(RK)!.includes("saude velha"), "na leitura");
});

test("8. regravar o mesmo conteúdo não renova o prazo", async () => {
  zerar(); const a = await abrirNa("#hoje"); a.S.account = { id: "conta-a" };
  const em = Date.now() - 3_600_000;
  ls(RK, { conta: "conta-a", itens: { x: { em, v: { a: 1 } } } });
  a.gravarRascunho("x", { a: 1 }); a.descarregar();
  assert.equal(JSON.parse(g(RK)!).itens.x.em, em);
});

const cartao = (onSalvar?: () => Promise<boolean>) => ({ modo: "registrado", id: "r1", texto: "arroz (fictício)", meal: "almoco", itens: [], total: { kcal: 100, prot: 2 }, origem: "estimativa", travado: false, onSalvar, onApagar() {} });
function montarCom(m: any, C: unknown, props: object) {
  const r = document.createElement("div") as unknown as No;
  m.render(m.h(C, props), r);
  return r;
}
const rotulado = (r: No, t: string) => r.todos().find((e) => e.localName === "button" && (e.getAttribute("aria-label") ?? texto(e)).includes(t))!;

test("16. abrir sem mexer não gera rascunho nem aviso (cartão, cardio, lugar novo, edição de lugar)", async () => {
  zerar(); const a = await abrirNa("#comida"); a.S.account = { id: "conta-a" };
  const c = montarCom(a, a.CartaoRefeicao, cartao());
  rotulado(c, "ditar").click(); await tick(); a.descarregar();
  assert.equal(g(RK), null, "cartão");
  const co = montarCom(a, a.CheckoutCard, {}), folha = montarCom(a, a.Folha, { tick: 0 });
  botao(co, "Cardio ou atividade").click(); await tick(); montarCom(a, a.Folha, { tick: 1 }); await tick(); a.descarregar();
  assert.equal(g(RK), null, "folha do cardio");
  void folha; a.closeSheet();
  montarCom(a, a.PassoAPasso, { onDone() {} }); await tick(); a.descarregar();
  assert.equal(g(RK), null, "lugar novo");
  const acad = montarCom(a, a.AssistenteAcademias, { onManual() {} });
  botao(acad, "Continuar").click(); await tick(); botao(acad, "Voltar").click(); await tick(); a.descarregar();
  assert.equal(g(RK), null, "assistente: andar e voltar sem responder");
  montarCom(a, a.Checkin, {}); await tick(); a.descarregar();
  assert.equal(g(RK), null, "check-in");
  a.abrirBebida({ dia: a.today, chave: "comida:beb:x", onSave() {} }); montarCom(a, a.Folha, { tick: 2 }); await tick(); a.descarregar();
  assert.equal(g(RK), null, "folha da bebida");
  a.closeSheet();
});

test("12. edição que o servidor recusa mantém o rascunho", async () => {
  zerar(); const a = await abrirNa("#comida"); a.S.account = { id: "conta-a" };
  const c = montarCom(a, a.CartaoRefeicao, cartao(async () => false));
  rotulado(c, "ditar").click(); await tick();
  digitar(c.todos().find((e) => e.localName === "textarea")!, "arroz e feijão (fictício)"); await tick();
  botao(c, "Salvar").click(); await tick(); a.descarregar();
  assert.ok((g(RK) ?? "").includes("arroz e feij"), g(RK) ?? "sem rascunho");
});

test("10. lugar: endereço e ponto ficam fora do rascunho; nome e dias ficam", async () => {
  zerar(); const a = await abrirNa("#academias"); a.S.account = { id: "conta-a" };
  const r = montarCom(a, a.AssistenteAcademias, { onManual() {} });
  const avancar = async (t = "Continuar") => { botao(r, t).click(); await tick(); };
  await avancar(); digitar(nota(r, "ass-nome"), "Academia Fictícia"); await avancar();
  const end = r.todos().find((e) => e.localName === "input")!;
  digitar(end, "Rua Fictícia, 100"); await tick(); a.descarregar();
  assert.ok(g(RK)!.includes("Academia Fictícia"));
  assert.ok(!g(RK)!.includes("Rua Fict"), g(RK)!);
});

test("14. registro no prazo do Desfazer: o rascunho fica até o envio terminar e não volta se já está registrado", async () => {
  zerar(); const a = await abrirNa("#comida"); a.S.account = { id: "conta-a" };
  const p = { dia: a.today, texto: "pao (fictício)", meal: null, kcal: 100, prot: 3 };
  a.guardarPendente("p1", p); a.descarregar();
  dispatchEvent(new Event("pagehide"));
  assert.ok(g(RK)!.includes("comida:pend:p1"), "fechar a página não apaga o que pode não ter saído");
  assert.deepEqual(a.falasGuardadas(a.today), [], "em andamento não volta como prévia");
  const b = await abrirNa("#comida"); b.S.account = { id: "conta-a" };
  b.S.food = [{ id: "srv", date: b.today, text: p.texto, kcal: 100, prot: 3, meal: null, source: "local", confidence: null, createdAt: Date.now() }];
  assert.deepEqual(b.falasGuardadas(b.today), []);
  b.descarregar();
  assert.ok(!(g(RK) ?? "").includes("comida:pend:p1"));
});

test("13. a resposta de dor articular do fim do treino volta com a sessão, e sai dos dias anteriores", async () => {
  zerar(); const a = await abrirNa("#treino"); a.S.account = { id: "conta-a" };
  a.S.ui.fb = { pump: 2, joint: true }; a.commit();
  const b = await abrirNa("#treino"); b.loadLocal();
  assert.equal(b.S.ui.fb.joint, true);
  ls("ciclo:v1:srv:2020-01-01", { ui: { fb: { joint: true } } });
  await abrirNa("#hoje");
  assert.ok(!g("ciclo:v1:srv:2020-01-01")!.includes('"joint":true'));
});

test("13b. número com o campo ainda aberto entra no rascunho ao esconder", async () => {
  zerar(); const a = await abrirNa("#diario"); a.S.account = { id: "conta-a" };
  const co = montarCom(a, a.CheckoutCard, {});
  co.todos().find((e) => e.localName === "button" && (e.getAttribute("aria-label") ?? "").startsWith("Água"))!.click(); await tick();
  digitar(co.todos().find((e) => e.localName === "input" && (e.getAttribute("aria-label") ?? "").startsWith("Água"))!, "1,5"); await new Promise((r) => setTimeout(r, 80)); // o efeito que ouve a saída roda depois da pintura
  (document as any).hidden = true;
  sairDaPagina();
  (document as any).hidden = false;
  assert.ok((g(RK) ?? "").includes("1500"), g(RK) ?? "sem rascunho");
});

test("12b. o id definitivo chega: a linha não muda de chave e o rascunho da edição vai junto, com o mesmo prazo", async () => {
  zerar(); const a = await abrirNa("#comida"); a.S.account = { id: "conta-a" };
  const em = Date.now() - 3_600_000, linha = { id: "provisorio" };
  ls(RK, { conta: "conta-a", itens: { "comida:ed:provisorio": { em, v: "edição" } } });
  assert.equal(a.chaveDaLinha(linha), "provisorio");
  linha.id = "definitivo";
  assert.equal(a.chaveDaLinha(linha), "provisorio");
  assert.deepEqual(Object.keys(JSON.parse(g(RK)!).itens), ["comida:ed:definitivo"]);
  assert.equal(JSON.parse(g(RK)!).itens["comida:ed:definitivo"].em, em);
});

test("12c. salvar a edição antes de o id do servidor chegar espera o registro e usa o id definitivo", async () => {
  zerar(); const a = await abrirNa("#comida"); a.S.account = { id: "conta-a" };
  const urls: string[] = [];
  let solta!: () => void;
  const portao = new Promise<void>((ok) => { solta = ok; });
  globalThis.fetch = async (path, init = {}) => {
    urls.push(`${init.method ?? "GET"} ${String(path)}`);
    if (init.method === "POST") { await portao; return Response.json({ id: "srv-1" }); }
    return Response.json({ dia: [] });
  };
  const linha = a.addFood("arroz (fictício)", null);
  const editado = a.editFood(linha.id, { text: "arroz e feijão (fictício)" });
  setTimeout(solta, 20);
  assert.equal(await editado, true);
  assert.ok(urls.some((u) => u.startsWith("PUT /api/food/srv-1")), urls.join());
});

// ---------- última rodada: todo caminho que cria sessão retém o que está no aparelho ----------
const buf = new ArrayBuffer(1);
Object.defineProperty(navigator, "credentials", { configurable: true, value: {
  get: async () => ({ id: "c", type: "public-key", response: { clientDataJSON: buf, authenticatorData: buf, signature: buf, userHandle: null } }),
  create: async () => ({ id: "c", type: "public-key", response: { clientDataJSON: buf, attestationObject: buf } }),
} });
function ligarLogin() {
  ligarServidor(); const antes = globalThis.fetch;
  globalThis.fetch = async (path, init) => String(path).endsWith("/options")
    ? Response.json({ challengeId: "d", options: { challenge: "AAAA", user: { id: "AAAA" } } })
    : antes(path, init);
}
/** A tentou sair para o login de B, mas a aba velha de A recarregou com o cookie de A e soltou a marca. */
async function marcaSoltaPelaAbaDeA() {
  aparelhoDeA(); contaDoServidor = "conta-a"; semSinal = false; ligarLogin();
  await abrirNa("#convite/x");
  const a = await abrirNa("#hoje"); a.loadLocal(); await a.loadServer();
  assert.equal(g(CONFERIR), null);
}

test("G. a volta do Google remarca antes de ler o cache: sem rede, B não vê nada de A", async () => {
  // a volta do #741 é a tela onde a pessoa estava, com consulta ou não
  for (const hash of ["#personalizar?entrou=1", "#hoje?entrou=1", "#comida/2026-01-02?entrou=1", "#evolucao/treino?p=6m&entrou=1"]) {
    await marcaSoltaPelaAbaDeA();
    semSinal = true;
    const b = await abrirNa(hash);
    assert.equal(b.loadLocal(), false, hash);
    assert.deepEqual([b.S.plan, b.H.view, b.getSemana(), b.lerRascunho("x")], [null, null, null, undefined]);
    assert.equal(location.hash, hash.replace(/[?&]entrou=1$/, ""), "só o sinal sai da rota: a tela abre igual e recarregar não retém de novo");
  }
});

test("G2. o sinal por link não apaga o que é do dono, nem com o armazenamento cheio; com rede, tudo volta", async () => {
  aparelhoDeA(); contaDoServidor = "conta-a"; semSinal = false; ligarServidor();
  const f0 = globalThis.fetch, pedidos: string[] = [];
  globalThis.fetch = async (u: any, i: any = {}) => { if (i.method === "POST" && String(u) === "/api/food") pedidos.push(i.headers?.["X-Ciclo-Conta"]); return f0(u, i); };
  const outra = await abrirNa("#hoje"); // outra aba, com o item na fila dela
  const copia = () => JSON.stringify([g(`ciclo:v1:srv:${hoje()}`), g(RK), g("ciclo:v1:queue")]);
  const antes = copia(), set = localStorage.setItem.bind(localStorage);
  localStorage.setItem = (k: string, v: string) => { if (k === CONFERIR) throw new Error("cheio"); set(k, v); };
  try {
    const cheio = await abrirNa("#hoje?entrou=1");
    assert.equal(cheio.loadLocal(), false);
    assert.equal(copia(), antes, "nada apagado");
  } finally { localStorage.setItem = set; }
  const a = await abrirNa("#hoje?entrou=1");
  assert.equal(a.loadLocal(), false);
  await outra.flush(); // o prazo de envio da outra aba vence agora, com o cache retido (na CI o relógio fazia isso sozinho)
  assert.deepEqual(pedidos, [], "retido, nada da fila sai");
  assert.equal(copia(), antes);
  const b = await abrirNa("#hoje"); b.loadLocal(); await b.loadServer();
  assert.equal(b.S.plan.name, "Treino de A (fictício)");
  assert.ok(g(RK)!.includes("de A"));
  await b.flush(); // só agora, com a conta confirmada, o item sai: uma vez e como de A
  assert.deepEqual(pedidos, ["conta-a"]);
});

test("L. entrar com passkey no /autorizar retém o cache: sem rede, B não vê o treino de A", async () => {
  aparelhoDeA(); semSinal = false; ligarLogin();
  const p = await abrirNa("");
  await p.entrarNoAutorizar();
  semSinal = true;
  const b = await abrirNa("#hoje");
  assert.equal(b.loadLocal(), false);
  assert.equal(b.S.plan, null);
});

test("L2. conta criada com passkey já retém, antes mesmo de sair da tela dos códigos", async () => {
  await marcaSoltaPelaAbaDeA();
  const p = await abrirNa("#convite/x");
  localStorage.removeItem(CONFERIR);
  await p.criarPasskey({ convite: "x" });
  assert.ok(g(CONFERIR));
  localStorage.removeItem(CONFERIR);
  await p.criarPasskey({}); // mais uma passkey da conta logada: não é sessão nova
  assert.equal(g(CONFERIR), null);
});

test("D. ?demo não apaga a resposta real de hoje", async () => {
  zerar(); const chave = `ciclo:v1:srv:${hoje()}`;
  ls(chave, { ui: { fb: { joint: true } } });
  (location as any).search = "?demo";
  try { await abrirNa("#hoje"); } finally { (location as any).search = ""; }
  assert.ok(g(chave)!.includes('"joint":true'), g(chave)!);
});

test("X. outra conta passou pelo aparelho e a mesma voltou: a aba antiga não perde a sessão em memória, mas larga o que releu", async () => {
  aparelhoDeA(); contaDoServidor = "conta-a"; semSinal = false; ligarServidor();
  const a = await abrirNa("#treino"); a.loadLocal(); await a.loadServer();
  a.S.session = { id: "s1", date: a.today, startedAt: Date.now(), finishedAt: null, plan: { items: [] }, logs: { x: [{ kg: "10", done: true }] } };
  contaDoServidor = "conta-b"; const b = await abrirNa("#hoje"); await b.loadServer();
  a.H.view = { dono: "Home de B" }; // lido do aparelho enquanto era de B
  contaDoServidor = "conta-a"; await a.loadServer();
  assert.equal(a.S.session?.logs.x.length, 1);
  assert.equal(a.H.view, null);
});

test("F5. registro recusado (500): a edição não vai com o id local nem some", async () => {
  zerar(); const a = await abrirNa("#comida"); a.S.account = { id: "conta-a" };
  const urls: string[] = [];
  globalThis.fetch = async (path, init = {}) => {
    urls.push(`${init.method ?? "GET"} ${String(path)}`);
    return init.method === "POST" ? Response.json({}, { status: 500 }) : Response.json({ food: [], dias: [] });
  };
  const linha = a.addFood("arroz (fictício)", "almoco");
  assert.equal(await a.editFood(linha.id, { text: "arroz e feijão (fictício)" }), false);
  assert.ok(!urls.some((u) => u.startsWith("PUT")), urls.join());
  assert.equal(linha.text, "arroz (fictício)");
});

test("F0. sem rede: nada de PUT com id local na fila, e a edição aberta acha o registro depois que ele sobe", async () => {
  zerar(); const a = await abrirNa("#comida"); a.S.account = { id: "conta-a" };
  semSinal = true;
  const linha = a.addFood("arroz (fictício)", "almoco");
  const props = (l: any, onSalvar: (r: any) => unknown) => ({ ...cartao(), id: l.id, dia: a.today, texto: l.text, meal: l.meal, total: { kcal: l.kcal ?? 0, prot: l.prot ?? 0 }, onSalvar });
  const c = montarCom(a, a.CartaoRefeicao, props(linha, (r) => a.editFood(linha.id, { text: r.text })));
  rotulado(c, "ditar").click(); await tick();
  digitar(c.todos().find((e) => e.localName === "textarea")!, "arroz e feijão (fictício)"); await tick();
  botao(c, "Salvar").click(); await tick(); await tick(); a.descarregar();
  assert.ok(!(g("ciclo:v1:queue") ?? "").includes('"PUT"'), g("ciclo:v1:queue")!);
  assert.ok((g(RK) ?? "").includes("arroz e feij"), "o rascunho fica");
  // a fila subiu e a página recarregou: o mesmo registro volta com o id do servidor
  semSinal = false; const b = await abrirNa("#comida"); b.S.account = { id: "conta-a" };
  const srv = { ...linha, id: "srv-9" };
  b.S.food = [srv];
  const d = montarCom(b, b.CartaoRefeicao, { ...props(srv, async () => true), dia: b.today }); await tick();
  assert.equal(d.todos().find((e) => e.localName === "textarea")?.value, "arroz e feijão (fictício)");
});

test("5. ao concluir, a dor articular também sai da sessão dos dias anteriores; a fila não enviada fica", async () => {
  zerar(); const velha = "ciclo:v1:srv:2020-01-01", hj = `ciclo:v1:srv:${hoje()}`;
  const v = { session: { id: "s", finishedAt: 1, feedback: { effort: 2, joint: true } }, ui: { fb: { effort: 2, joint: true } } };
  ls(velha, v); ls(hj, v);
  ls("ciclo:v1:queue", [{ method: "POST", path: "/api/sessions/s/finish", body: { feedback: { joint: true } }, conta: "conta-a" }]);
  const fila = g("ciclo:v1:queue");
  await abrirNa("#hoje");
  assert.deepEqual(JSON.parse(g(velha)!).session.feedback, { effort: 2 });
  assert.deepEqual(JSON.parse(g(velha)!).ui.fb, { effort: 2 });
  assert.equal(JSON.parse(g(hj)!).session.feedback.joint, true);
  assert.equal(g("ciclo:v1:queue"), fila);
});

test("check-in recusado pelo servidor: não fica como feito, e o que foi marcado volta depois de recarregar", async () => {
  zerar(); const a = await abrirNa("#diario"); a.S.account = { id: "conta-a" }; a.D.checkins = {}; a.S.week.checkins = {};
  globalThis.fetch = async (_p, init = {}) => (init.method === "PUT" ? Response.json({ error: "recusado (fictício)" }, { status: 422 }) : Response.json({ ok: true }));
  (document as any).getElementById ??= () => null; // o ditado e o campo do peso perguntam ao documento
  const r = montarCom(a, a.Checkin, {});
  const marcado = (x: No, t: string) => x.todos().find((e) => e.localName === "button" && texto(e) === t)!;
  for (const t of ["7h", "ok", "1 · leve", "baixo", "normal"]) { marcado(r, t).click(); await tick(); }
  digitar(nota(r, "ckNote"), "nota fictícia"); await tick();
  botao(r, "Salvar check-in").click();
  await new Promise((ok) => setTimeout(ok, 80)); a.descarregar();
  assert.equal(a.D.checkins[a.D.sel], undefined);
  const b = await abrirNa("#diario"); b.S.account = { id: "conta-a" }; b.D.checkins = {}; b.S.week.checkins = {};
  const d = montarCom(b, b.Checkin, {}); await new Promise((ok) => setTimeout(ok, 80));
  for (const t of ["7h", "ok", "1 · leve", "baixo", "normal"]) assert.ok(["true"].includes(marcado(d, t).getAttribute("aria-pressed") ?? marcado(d, t).getAttribute("aria-checked")), t);
  assert.equal(nota(d, "ckNote").value, "nota fictícia");
});

// ---------- a fila não toma por dona a última conta enquanto o aparelho está por confirmar ----------
const QK = "ciclo:v1:queue";
const fila = () => JSON.parse(g(QK) ?? "[]") as any[];
const enviados: string[] = [];
function ligarFila() {
  ligarServidor(); enviados.length = 0; const antes = globalThis.fetch;
  globalThis.fetch = async (path, init = {}) => {
    if (!semSinal && init.method && init.method !== "GET") {
      enviados.push(`${init.method} ${String(path)} ${(init.headers as any)?.["X-Ciclo-Conta"] ?? "-"}`);
      return Response.json(String(path) === "/api/food" ? { id: "srv-7" } : { ok: true });
    }
    return antes(path, init);
  };
}
/** A sessão de A venceu, B entrou e a rede caiu antes de o servidor dizer a conta. */
async function bSemRede() {
  zerar(); ls(DONO, "conta-a"); ls("ciclo:v1:conta", "conta-a"); ligarFila();
  (await abrirNa("#entrar")).reterCache(); // o sucesso do login (irPara)
  contaDoServidor = "conta-b"; semSinal = true;
  const b = await abrirNa("#hoje"); b.loadLocal(); await b.loadServer().catch(() => {});
  return b;
}
const comidaDeB = (b: any) => b.send("POST", "/api/food", { text: "comida de B (fictícia)" });
async function abrirComSinal(conta: string, hash = "#hoje") {
  semSinal = false; contaDoServidor = conta;
  const m = await abrirNa(hash); await m.loadServer(); await m.flush(); await tick();
  return m;
}

test("QB. o que B registra sem rede não nasce como de A", async () => {
  const b = await bSemRede(); await comidaDeB(b);
  assert.deepEqual(fila().map((q) => [q.conta, typeof q.semDono]), [[undefined, "string"]]);
  assert.deepEqual([b.estadoDaFila().total, b.estadoDaFila().falhas], [1, 0], "visível como esperando o envio");
});

test("QB2. sem login no meio, a conta que o servidor disser (mesmo em outra página) assume e envia", async () => {
  const b = await bSemRede(); await comidaDeB(b);
  await abrirComSinal("conta-b");
  assert.deepEqual(enviados, ["POST /api/food conta-b"]);
  assert.deepEqual(fila(), []);
});

test("QB3. se outra conta entrou depois, o item não vai para ela nem some: vira pergunta", async () => {
  const b = await bSemRede(); await comidaDeB(b);
  semSinal = false; (await abrirNa("#entrar")).reterCache();
  const a = await abrirComSinal("conta-a");
  await a.flush(); a.descartarRecusados();
  assert.deepEqual(enviados, []);
  assert.equal(fila().length, 1);
  assert.deepEqual([a.estadoDaFila().total, a.estadoDaFila().recusados, a.estadoDaFila().orfaos], [0, 0, 1]);
  a.limparNavegador();
  assert.equal(g(QK), null);
});

test("QB4. o Desfazer que sai ao fechar a aba também espera a conta", async () => {
  const b = await bSemRede(); semSinal = false; // a rede voltou, mas o servidor ainda não disse a conta nesta página
  b.adiar({ id: "d", texto: "registrado", efetivar: async () => {}, desfazer() {}, saida: { url: "/api/food", corpo: { text: "fictício" } } });
  b.efetivarNaSaida(); await tick();
  assert.deepEqual(enviados, []);
  assert.deepEqual(fila().map((q) => typeof q.semDono), ["string"]);
});

test("QA. A sem rede, sem passar por #entrar: o item segue sendo de A", async () => {
  zerar(); ls("ciclo:v1:conta", "conta-a"); ligarFila(); semSinal = true;
  const a = await abrirNa("#hoje"); await a.send("POST", "/api/food", { text: "fictício" });
  assert.deepEqual(fila().map((q) => [q.conta, q.semDono]), [["conta-a", undefined]]);
});

test("QD. B sem rede não vê nem descarta o que o servidor recusou de A", async () => {
  zerar(); ls(DONO, "conta-a"); ls("ciclo:v1:conta", "conta-a"); ligarFila();
  ls(QK, [{ method: "PUT", path: "/api/checkin/2026-01-05", body: { note: "nota de A (fictícia)" }, conta: "conta-a", em: Date.now(), chave: "k1", falha: "recusado" }]);
  await abrirNa("#entrar"); contaDoServidor = "conta-b"; semSinal = true;
  const b = await abrirNa("#hoje"); b.loadLocal(); await b.loadServer().catch(() => {});
  assert.deepEqual([b.estadoDaFila().total, b.estadoDaFila().recusados], [0, 0]);
  b.descartarRecusados();
  assert.equal(fila().length, 1);
});

test("CC. armazenamento cheio e sem rede: a fila ficou só na memória, o rascunho e a prévia ficam", async () => {
  zerar(); ls(DONO, "conta-a"); ligarFila();
  const a = await abrirNa("#diario"); a.S.account = { id: "conta-a" }; const id = `ck:${a.today}`;
  a.mexerCampos(id, { note: null }, { note: "nota fictícia" }); a.descarregar(); semSinal = true;
  const set = localStorage.setItem.bind(localStorage);
  localStorage.setItem = (k: string, v: string) => { if (k === QK && v.length > 5) throw new Error("cheio"); set(k, v); };
  try {
    const envio = a.saveCheckin(a.today, { sleepH: 7, energy: 2, soreness: 0, stress: 1, food: 0, note: "nota fictícia" });
    a.apagarDepoisDeEnviar(id, envio); assert.equal(await envio, "fila");
    let solto = 0; a.addFood("arroz (fictício)", "almoco", undefined, a.today, () => solto++);
    await new Promise((r) => setTimeout(r, 80));
    assert.ok((g(RK) ?? "").includes("nota fict"), g(RK) ?? "rascunho apagado");
    assert.equal(solto, 0, "o registro no prazo do Desfazer segue guardado");
  } finally { localStorage.setItem = set; a.queue.length = 0; }
});

test("o registro que sobe pela fila ganha o id do servidor e volta a aceitar edição, sem recarregar", async () => {
  zerar(); ls("ciclo:v1:conta", "conta-a"); ligarFila(); semSinal = true;
  const a = await abrirNa("#comida"); a.S.account = { id: "conta-a" };
  const linha = a.addFood("arroz (fictício)", "almoco"); await tick();
  semSinal = false; await a.flush(); await tick();
  assert.equal(linha.id, "srv-7");
  assert.equal(await a.editFood(linha.id, { text: "arroz e feijão (fictício)" }), true);
  assert.ok(enviados.includes("PUT /api/food/srv-7 conta-a"), enviados.join());
});

test("QB5. só passou por entrar, sem login: o que foi registrado não sai para a conta que o cookie disser", async () => {
  zerar(); ls(DONO, "conta-a"); ls("ciclo:v1:conta", "conta-a"); ligarFila();
  await abrirNa("#convite/x"); semSinal = true;
  const b = await abrirNa("#hoje"); await comidaDeB(b);
  const a = await abrirComSinal("conta-a");
  assert.deepEqual(enviados, []);
  assert.deepEqual([fila().length, a.estadoDaFila().orfaos], [1, 1]);
});

test("retido, nada da fila sai, nem pela aba que já tinha a conta; confirmado, sai uma vez", async () => {
  zerar(); ls("ciclo:v1:conta", "conta-a"); ligarFila();
  ls(QK, [{ method: "POST", path: "/api/food", body: { text: "de A (fictício)" }, conta: "conta-a", chave: "velho" }]);
  const a = await abrirNa("#hoje"); a.S.account = { id: "conta-a" };
  await abrirNa("#entrar"); // outra aba passou por entrar
  await a.flush(); await a.send("GET", "/api/x").catch(() => {});
  assert.ok(!enviados.some((e) => e.startsWith("POST /api/food")), enviados.join());
  await abrirComSinal("conta-a"); await tick();
  assert.deepEqual(enviados.filter((e) => e.startsWith("POST /api/food")), ["POST /api/food conta-a"]);
});

test("aberto sem sinal depois do login: quando a rede volta, o app pergunta a conta e a fila sai", async () => {
  const b = await bSemRede(); await comidaDeB(b);
  semSinal = false;
  let sinais: any; // só esta página recebe o sinal (as "recarregadas" dos testes anteriores continuam vivas)
  b.usarOrigem((s: unknown) => { sinais = s; return () => {}; });
  sinais.saiu(); sinais.voltou();
  await new Promise((r) => setTimeout(r, 200)); await b.flush(); await tick();
  assert.deepEqual(enviados, ["POST /api/food conta-b"]);
});

test("a aba com a cópia antiga não desfaz o dono que outra aba deu ao item", async () => {
  const b = await bSemRede(); await comidaDeB(b);
  const [{ semDono: _, ...item }] = fila(); ls(QK, [{ ...item, conta: "conta-b" }]); // outra aba confirmou e adotou
  await comidaDeB(b);
  assert.deepEqual(fila().map((q) => q.conta), ["conta-b", undefined]);
});

// ---------- dono do item × marca × conta confirmada: uma prova por linha da tabela do ADR-0026 ----------
const M_ = () => g(CONFERIR), SESSAO = "ciclo:v1:cache-sessao";
const comida = (extra: object) => ({ method: "POST", path: "/api/food", body: { text: "fictício" }, em: Date.now(), chave: `t-${++item}`, ...extra });
/** A pessoa entrou agora (passkey, código, cadastro): sessão nova, como o irPara das telas. */
const entrar = async () => { const sinal = semSinal; semSinal = false; (await abrirNa("#entrar")).reterCache(); semSinal = sinal; };
const passar = () => abrirNa("#entrar"); // passou pela tela de entrar e saiu sem concluir
/** Aparelho de A sem nada retido. */
const deA = () => { zerar(); ls(DONO, "conta-a"); ls("ciclo:v1:conta", "conta-a"); ligarFila(); contaDoServidor = "conta-a"; semSinal = false; };
/** Abre, registra sem sinal e devolve o que nasceu. */
async function registrarOffline() {
  semSinal = true; const m = await abrirNa("#hoje"); m.loadLocal(); await m.loadServer().catch(() => {}); m.S.account = null;
  await m.send("POST", "/api/food", { text: "almoço fictício" });
  semSinal = false; return m;
}
const contagem = (m: any) => { const e = m.estadoDaFila(); return [e.total, e.falhas, e.orfaos]; };
const semDono = () => fila().map((q) => [q.conta, q.semDono]);

test("T1. conta conhecida com o aparelho retido: espera", async () => {
  deA(); ls(QK, [comida({ conta: "conta-a" })]); await passar();
  semSinal = true; const m = await abrirNa("#hoje"); semSinal = false; await m.flush();
  assert.deepEqual([enviados, fila().length], [[], 1]);
});

test("T2. conta conhecida sem marca e aberto sem sinal: sobe como ela quando a rede volta", async () => {
  deA(); const m = await registrarOffline();
  assert.deepEqual(semDono(), [["conta-a", undefined]]);
  await m.flush(); assert.deepEqual(enviados, ["POST /api/food conta-a"]);
});

test("T3. de outra conta: espera a dona voltar e nunca entra na pergunta", async () => {
  deA(); ls(QK, [comida({ conta: "conta-a" })]); await entrar();
  const b = await abrirComSinal("conta-b");
  assert.deepEqual([enviados, contagem(b)], [[], [0, 0, 0]]);
  b.API.descartarOrfaos(); b.API.enviarOrfaos(); await b.flush();
  assert.deepEqual([enviados, fila().map((q) => q.conta)], [[], ["conta-a"]]);
});

test("T4. sem dono, da sessão da marca, antes de confirmar: espera, sem pergunta", async () => {
  deA(); await entrar(); const m = await registrarOffline();
  assert.deepEqual(semDono(), [[undefined, JSON.parse(M_()!)]]);
  await m.flush(); assert.deepEqual([enviados, contagem(m)], [[], [1, 0, 0]]);
});

test("T5. confirmada a mesma sessão: sobe sozinho, também depois de passar de novo por #entrar (a marca da sessão fica)", async () => {
  deA(); await entrar(); const marca = M_(); await registrarOffline();
  await passar(); assert.equal(M_(), marca, "passar por #entrar não troca a marca da sessão");
  (await passar()).reterCache("mesma"); assert.equal(M_(), marca, "o Face ID de novo mantém a sessão");
  const m = await abrirComSinal("conta-a");
  assert.deepEqual([enviados, fila(), contagem(m)], [["POST /api/food conta-a"], [], [0, 0, 0]]);
});

test("T6. sem dono de uma sessão com a marca de outra: espera", async () => {
  deA(); await entrar(); await registrarOffline(); await entrar();
  semSinal = true; const m = await abrirNa("#hoje"); semSinal = false; await m.flush();
  assert.deepEqual([enviados, contagem(m)], [[], [1, 0, 0]]);
});

test("T7. a sessão confirmada não é a do item: não sobe, vira pergunta", async () => {
  deA(); await entrar(); await registrarOffline(); await entrar();
  const m = await abrirComSinal("conta-b");
  assert.deepEqual([enviados, contagem(m), fila().length], [[], [0, 0, 1], 1]);
});

test("T8. sem dono e sem sessão (só passou por entrar), retido: espera", async () => {
  deA(); await passar(); const m = await registrarOffline();
  assert.deepEqual(semDono(), [[undefined, 1]]);
  await m.flush(); assert.deepEqual([enviados, contagem(m)], [[], [1, 0, 0]]);
});

test("T9. sem sessão, com a conta confirmada: pergunta, mesmo que o login tenha vindo depois", async () => {
  deA(); await passar(); await registrarOffline(); await entrar();
  const m = await abrirComSinal("conta-a");
  assert.deepEqual([enviados, contagem(m)], [[], [0, 0, 1]]);
});

test("T10. sem conta confirmada (sem sinal, ou página de antes de um login): sem pergunta e nada sai", async () => {
  deA(); await passar(); await registrarOffline(); const velha = await abrirComSinal("conta-a");
  assert.deepEqual(contagem(velha), [0, 0, 1]);
  semSinal = true; const fria = await abrirNa("#hoje"); semSinal = false;
  assert.equal(fria.estadoDaFila().orfaos, 0);
  await entrar(); // outra aba entrou: a `velha` segue com a conta A na tela
  assert.equal(velha.estadoDaFila().orfaos, 0);
  velha.API.enviarOrfaos(); velha.API.descartarOrfaos(); await velha.flush();
  assert.deepEqual([enviados, semDono()], [[], [[undefined, 1]]]);
});

test("T10b. o que se escreve numa página sem conta, aberta antes do login em outra aba, não é de ninguém", async () => {
  deA(); semSinal = true; const velha = await abrirNa("#hoje"); velha.S.account = null;
  await entrar(); contaDoServidor = "conta-b"; semSinal = false; await abrirComSinal("conta-b");
  semSinal = true; await velha.send("POST", "/api/food", { text: "fictício" }); semSinal = false;
  assert.deepEqual(semDono(), [[undefined, 1]]);
});

test("T11. conta de administração: não envia nem pergunta", async () => {
  deA(); await passar(); await registrarOffline(); ls("ciclo:v1:admin", true);
  const m = await abrirNa("#pessoas"); m.S.account = { id: "conta-adm" }; await m.flush();
  m.API.enviarOrfaos(); await m.flush();
  assert.deepEqual([enviados, m.estadoDaFila().orfaos, fila().length], [[], 0, 1]);
});

test("T12. item antigo, sem conta e sem o campo: retido espera; sem marca pergunta, nunca sobe sozinho (#619)", async () => {
  deA(); ls(QK, [comida({})]); await passar();
  semSinal = true; const m = await abrirNa("#hoje"); semSinal = false; await m.flush();
  assert.deepEqual(enviados, []);
  const n = await abrirComSinal("conta-a");
  assert.deepEqual([enviados, n.estadoDaFila().orfaos], [[], 1]);
  n.API.enviarOrfaos(); await n.flush();
  assert.deepEqual([enviados, n.estadoDaFila().orfaos], [["POST /api/food conta-a"], 0], "a pessoa disse que é dela");
});

// ---------- as respostas à pergunta ----------
test("Enviar: os itens ganham a conta atual e saem uma vez, pela mesma chave; o resto da fila não esperava por eles", async () => {
  deA(); await passar(); await registrarOffline(); const chave = fila()[0].chave;
  ls(QK, [...fila(), comida({ conta: "conta-a" })]);
  const m = await abrirComSinal("conta-a");
  assert.deepEqual([enviados.length, fila().map((q) => q.chave)], [1, [chave]], "o item com dono sai sem esperar a resposta");
  const chaves: string[] = [], f0 = globalThis.fetch;
  globalThis.fetch = async (u: any, i: any = {}) => { if (i.method === "POST") chaves.push(i.headers?.["X-Ciclo-Envio"]); return f0(u, i); };
  const de_novo = await abrirComSinal("conta-a");
  assert.equal(de_novo.estadoDaFila().orfaos, 1, "sem resposta, a pergunta continua");
  de_novo.API.enviarOrfaos(); de_novo.API.enviarOrfaos(); await de_novo.flush(); await m.flush(); await tick();
  assert.deepEqual([chaves, fila()], [[chave], []]);
});

test("Descartar: saem só os sem dono; Sair apaga tudo", async () => {
  deA(); await passar(); await registrarOffline(); await entrar(); ls(QK, [...fila(), comida({ conta: "conta-z" })]);
  const m = await abrirComSinal("conta-a");
  m.API.descartarOrfaos();
  assert.deepEqual(fila().map((q) => q.conta), ["conta-z"]);
  await passar(); await registrarOffline(); const n = await abrirComSinal("conta-a"); n.limparNavegador();
  assert.equal(g(QK), null);
});

test("um PUT sem dono não passa por cima do que foi salvo depois no mesmo endereço", async () => {
  deA(); await passar(); semSinal = true; const a = await abrirNa("#hoje"); a.S.account = null;
  await a.send("PUT", `/api/checkin/${a.today}`, { sleepH: 4 }); await a.send("POST", "/api/food", { text: "fictício" });
  await entrar(); const m = await abrirComSinal("conta-a");
  await m.send("PUT", `/api/checkin/${m.today}`, { sleepH: 8 }); enviados.length = 0;
  m.API.enviarOrfaos(); await m.flush(); await tick();
  assert.deepEqual([enviados, fila().map((q) => q.body.sleepH)], [["POST /api/food conta-a"], [4]], "o coberto não vai nem conta");
});

// ---------- sessão: resposta velha do /api/state ----------
function estadoLento() {
  const f0 = globalThis.fetch; let solta!: () => void, preso = false;
  globalThis.fetch = async (u: any, i: any = {}) => {
    if (preso || !String(u).startsWith("/api/state")) return f0(u, i);
    preso = true; const r = await f0(u, i); await new Promise<void>((ok) => { solta = ok; }); return r;
  };
  return () => solta();
}

test("S6. /api/state de A que chega depois do login de B não solta a marca nem apaga nada", async () => {
  deA(); const solta = estadoLento();
  const a = await abrirNa("#hoje"); a.S.account = null; const lento = a.loadServer(); await tick();
  await entrar(); ls(RK, { conta: "conta-b", itens: { x: { em: Date.now(), v: 1 } } });
  const marca = M_(); solta(); await lento;
  assert.deepEqual([g(DONO), M_(), !!g(RK), a.S.account], [JSON.stringify("conta-a"), marca, true, null]);
});

test("S9. a mesma resposta velha, com B já confirmado (aba congelada): descartada, e o registro de B é de B", async () => {
  deA(); const solta = estadoLento();
  const a = await abrirNa("#hoje"); a.S.account = null; const lento = a.loadServer(); await tick();
  await entrar(); await abrirComSinal("conta-b"); solta(); await lento;
  assert.deepEqual([g(DONO), M_(), a.S.account], [JSON.stringify("conta-b"), null, null]);
  const b = await registrarOffline();
  assert.deepEqual(semDono(), [["conta-b", undefined]]);
  assert.ok(Number(g(SESSAO)) > 0);
  const n = Number(g(SESSAO)); b.limparNavegador(); await entrar(); assert.ok(Number(g(SESSAO)) > n, "o número nunca volta");
});

// ---------- a aba logada que só passou por #entrar/#convite ----------
test("S5. a aba logada volta de #convite e o servidor confirma a mesma conta: a fila volta a andar sem recarregar", async () => {
  deA(); const a = await abrirNa("#hoje"); await a.loadServer();
  location.hash = "#convite"; dispatchEvent(new Event("hashchange"));
  assert.equal(M_(), "1");
  const f0 = globalThis.fetch;
  globalThis.fetch = async (u: any, i: any = {}) => (String(u) === "/api/account" && !semSinal ? Response.json({ account: { id: "conta-a" } }) : f0(u, i));
  semSinal = true; await a.send("POST", "/api/food", { text: "fictício" }); semSinal = false;
  await a.flush(); assert.deepEqual(enviados, []);
  location.hash = "#hoje"; dispatchEvent(new Event("hashchange")); await tick(); await tick(); await a.flush(); await tick();
  assert.deepEqual([M_(), enviados], [null, ["POST /api/food conta-a"]]);
});

// ---------- a pergunta na tela ----------
test("a pergunta mostra só quantidade e tipo, fala pela região da peça e descarta em 2 toques", async () => {
  deA(); await passar(); semSinal = true; const a = await abrirNa("#hoje"); a.S.account = null;
  await a.send("POST", "/api/food", { text: "segredo da refeição" }); await a.send("PUT", `/api/checkin/${a.today}`, { note: "segredo do check-in" });
  semSinal = false; const m = await abrirComSinal("conta-a");
  const peca = document.createElement("div") as unknown as No, r = document.createElement("div") as unknown as No;
  m.render(m.h(m.Conexao, {}), peca); m.render(m.h(m.Orfaos, {}), r);
  await new Promise((ok) => setTimeout(ok, 150));
  const frase = "2 registros feitos neste aparelho antes de entrar (comida, check-in). São seus?";
  assert.ok(texto(r).includes(frase), texto(r));
  assert.ok(!texto(r).includes("segredo"));
  assert.ok(texto(peca).includes(frase), "a região viva da peça diz a pergunta");
  assert.equal(r.todos().filter((e) => e.localName === "button").length, 3);
  botao(r, "Descartar").click(); await tick();
  assert.equal(fila().length, 2, "o 1º toque só arma");
  await new Promise((ok) => setTimeout(ok, 450)); // toque colado no 1º não confirma (#432)
  botao(r, "Toque de novo").click(); await tick();
  assert.deepEqual([fila(), enviados], [[], []]);
  m.render(null, peca); m.render(null, r);
});

// ---------- coberto por um mais novo: só para a conta que cobriu ----------
/** A (só tinha passado por #entrar) registra um check-in sem dono. */
async function checkinOrfao() {
  deA(); await passar(); semSinal = true; const a = await abrirNa("#hoje"); a.S.account = null;
  await a.send("PUT", `/api/checkin/${a.today}`, { sleepH: 4 }); semSinal = false;
}
const orfaosDe = (m: any) => m.API.orfaos().length;

test("o que B salvou no mesmo endereço não apaga nem esconde o check-in sem dono de A", async () => {
  await checkinOrfao(); await entrar();
  const b = await abrirComSinal("conta-b");
  await b.send("PUT", `/api/checkin/${b.today}`, { sleepH: 9 }); enviados.length = 0;
  assert.deepEqual([orfaosDe(b), contagem(b)], [0, [0, 0, 0]], "para B já há um mais novo: não conta nem pergunta");
  b.API.enviarOrfaos(); b.API.descartarOrfaos(); await b.flush();
  assert.deepEqual([enviados, fila().length], [[], 1]);
  await entrar(); const a = await abrirComSinal("conta-a");
  assert.equal(orfaosDe(a), 1);
  assert.equal(a.API.enviarOrfaos(), 1); await a.flush(); await tick();
  assert.deepEqual([enviados, fila()], [[`PUT /api/checkin/${a.today} conta-a`], []]);
});

test("duas abas: a cópia antiga não manda o PUT já coberto na outra", async () => {
  await checkinOrfao(); const velha = await abrirComSinal("conta-a"), nova = await abrirComSinal("conta-a");
  await nova.send("PUT", `/api/checkin/${nova.today}`, { sleepH: 9 }); enviados.length = 0;
  assert.equal(orfaosDe(velha), 0);
  assert.equal(velha.API.enviarOrfaos(), 0); await velha.flush(); await tick();
  assert.deepEqual(enviados, []);
});

test("duas abas: Descartar numa não apaga o que a outra já mandou enviar", async () => {
  await checkinOrfao(); const uma = await abrirComSinal("conta-a"), outra = await abrirComSinal("conta-a");
  semSinal = true; uma.API.enviarOrfaos(); await tick();
  outra.API.descartarOrfaos();
  assert.deepEqual(fila().map((q) => q.conta), ["conta-a"]);
  semSinal = false;
});

// ---------- "Não são meus" ----------
test("Não são meus: esconde só para esta conta, sem apagar nem enviar; registro novo sem dono volta a perguntar", async () => {
  deA(); await passar(); await registrarOffline();
  const a = await abrirComSinal("conta-a"); a.API.naoSaoMeus(); await a.flush();
  assert.deepEqual([orfaosDe(a), contagem(a), enviados, fila().length], [0, [0, 0, 0], [], 1]);
  assert.equal(orfaosDe(await abrirComSinal("conta-a")), 0, "recarregar não volta a perguntar");
  await entrar(); assert.equal(orfaosDe(await abrirComSinal("conta-b")), 1, "para quem entrar depois, pergunta");
  await passar(); await registrarOffline(); await entrar();
  const de_novo = await abrirComSinal("conta-a");
  assert.equal(orfaosDe(de_novo), 1, "só o novo");
  de_novo.API.descartarOrfaos();
  assert.equal(fila().length, 1, "o que não era dela segue guardado");
});

// ---------- a pergunta: nada de saúde no texto, aviso e três ações ----------
test("a pergunta não nomeia tipo de saúde, avisa das consequências e tem as três ações", async () => {
  deA(); await passar(); semSinal = true; const a = await abrirNa("#hoje"); a.S.account = null;
  for (const [metodo, rota] of [["POST", "/api/food"], ["POST", "/api/pains"], ["PUT", "/api/measurements/2026-01-05"], ["POST", "/api/inbox"]]) await a.send(metodo!, rota!, {});
  semSinal = false; const m = await abrirComSinal("conta-a");
  const r = document.createElement("div") as unknown as No;
  m.render(m.h(m.Orfaos, {}), r); await new Promise((ok) => setTimeout(ok, 150));
  assert.ok(texto(r).includes("4 registros feitos neste aparelho antes de entrar (comida, outros registros). São seus?"), texto(r));
  assert.ok(!/\bdor\b|medidas|Chat/.test(texto(r)), texto(r));
  assert.ok(texto(r).includes("Só envie se foi você que registrou: eles entram na sua conta. Descartar apaga de vez."), texto(r));
  for (const acao of ["Enviar", "Não são meus", "Descartar"]) assert.ok(botao(r, acao), acao);
  botao(r, "Não são meus").click(); await tick();
  assert.deepEqual([fila().length, enviados, orfaosDe(m)], [4, [], 0]);
  m.render(null, r);
});

// ---------- aparelho sem nenhuma conta conhecida, e armazenamento cheio ----------
test("T13. sem marca e sem conta conhecida, o registro nasce sem dono e não sobe para quem entrar", async () => {
  zerar(); ligarFila(); semSinal = true; const a = await abrirNa("#hoje"); a.S.account = null;
  await a.send("POST", "/api/food", { text: "fictício" }); semSinal = false;
  assert.deepEqual(semDono(), [[undefined, 1]]);
  const m = await abrirComSinal("conta-b");
  assert.deepEqual([enviados, orfaosDe(m)], [[], 1]);
});

test("cheio: se só o número de sessão não grava, a marca não vale como feita e o aparelho abre espaço", async () => {
  aparelhoDeA(); const m = await abrirNa("#diario"), set = localStorage.setItem.bind(localStorage);
  localStorage.setItem = (k: string, v: string) => { if (k === SESSAO && g(`ciclo:v1:srv:${hoje()}`)) throw new Error("cheio"); set(k, v); };
  try {
    assert.equal(m.RETER.marcarConferir(), false);
    m.reterCache();
    assert.deepEqual([g(`ciclo:v1:srv:${hoje()}`), Number(g(SESSAO)) > 0, !!g(CONFERIR)], [null, true, true]);
  } finally { localStorage.setItem = set; }
});

// ---------- o treino começado sem rede não some enquanto o começo dele está a caminho ----------
test("treino começado sem rede depois do login: a rede volta, o servidor ainda não o conhece, e ele segue na tela", async () => {
  deA(); await entrar(); semSinal = true; const m = await abrirNa("#treino"); m.S.account = null; await m.loadServer().catch(() => {});
  m.S.session = { id: "s-739", date: m.today, startedAt: Date.now(), finishedAt: null, plan: { items: [] }, logs: {}, skipped: {} };
  await m.send("POST", "/api/sessions", { id: "s-739", date: m.today, plan: { items: [] } });
  const f0 = globalThis.fetch;
  globalThis.fetch = async (u: any, i: any = {}) => (String(u) === "/api/sessions/s-739" && !semSinal ? Response.json({ error: "x" }, { status: 404 }) : f0(u, i));
  semSinal = false; await m.loadServer();
  assert.equal(m.S.session?.id, "s-739");
  await m.send("POST", "/api/sessions/s-739/sets", { exerciseId: "x", setNo: 1 }); await m.flush(); await tick();
  assert.deepEqual(enviados.map((e) => e.split(" ")[1]), ["/api/sessions", "/api/sessions/s-739/sets"], "a série espera o começo do treino");
});

// ---------- as quatro janelas que sobravam ----------
const inicio = (extra: object = {}) => ({ method: "POST", path: "/api/sessions", body: { id: "s-739" }, em: Date.now(), chave: `ini-${++item}`, ...extra });
const sessaoNaTela = (m: any) => { m.S.session = { id: "s-739", date: m.today, startedAt: Date.now(), finishedAt: null, plan: { items: [] }, logs: {}, skipped: {} }; };

test("login em outra aba entre a decisão e o envio: o que não tem conta não sai, fica na fila sem dono", async () => {
  zerar(); ligarFila(); const a = await abrirNa("#hoje"); a.S.account = null;
  const envio = a.send("POST", "/api/food", { text: "fictício" });
  a.RETER.marcarConferir(); // outra aba entrou no meio
  assert.equal(await envio, null);
  assert.deepEqual([enviados, semDono()], [[], [[undefined, 1]]]);
});

/** O GET da sessão fica no ar até o teste soltar, e volta 404. */
function sessao404Lenta() {
  const f0 = globalThis.fetch; let solta!: () => void;
  globalThis.fetch = async (u: any, i: any = {}) => String(u) !== "/api/sessions/s-739" ? f0(u, i)
    : new Promise((ok) => { solta = () => ok(Response.json({ error: "Não achei isso." }, { status: 404 })); });
  return () => solta();
}

test("404 lento com o começo subindo no meio: o treino fica na tela", async () => {
  deA(); semSinal = true; const m = await abrirNa("#treino"); m.S.account = { id: "conta-a" }; sessaoNaTela(m);
  await m.send("POST", "/api/sessions", { id: "s-739" }); semSinal = false;
  const solta = sessao404Lenta(), volta = m.restoreSession("s-739"); await tick();
  await m.flush(); assert.equal(fila().length, 0);
  solta(); await volta;
  assert.equal(m.S.session?.id, "s-739");
});

test("o começo que espera na fila de outra conta não segura o treino na tela", async () => {
  deA(); ls(QK, [inicio({ conta: "conta-z" })]);
  const m = await abrirNa("#treino"); m.S.account = { id: "conta-a" }; sessaoNaTela(m);
  const solta = sessao404Lenta(), volta = m.restoreSession("s-739"); await tick(); solta(); await volta;
  assert.equal(m.S.session, null);
});

test("sem conta conhecida, a série espera o começo sem dono; a que tem conta não espera", async () => {
  zerar(); ligarFila(); semSinal = true; const m = await abrirNa("#treino"); m.S.account = null;
  await m.send("POST", "/api/sessions", { id: "s-739" }); semSinal = false;
  await m.send("POST", "/api/sessions/s-739/sets", { exerciseId: "x", setNo: 1 });
  assert.deepEqual([enviados, fila().map((q) => q.path)], [[], ["/api/sessions", "/api/sessions/s-739/sets"]]);
  m.S.account = { id: "conta-a" };
  await m.send("POST", "/api/sessions/s-739/sets", { exerciseId: "x", setNo: 2 });
  assert.deepEqual(enviados, ["POST /api/sessions/s-739/sets conta-a"]);
});

test("Não são meus tem Desfazer no toast que o app já usa: a pergunta volta, também depois de recarregar", async () => {
  deA(); await passar(); await registrarOffline(); const m = await abrirComSinal("conta-a");
  const r = document.createElement("div") as unknown as No, aviso = document.createElement("div") as unknown as No;
  m.render(m.h(m.Toast, {}), aviso); m.render(m.h(m.Orfaos, {}), r); await new Promise((ok) => setTimeout(ok, 150));
  botao(r, "Não é meu").click(); await new Promise((ok) => setTimeout(ok, 150));
  assert.ok(texto(aviso).includes("Nada foi enviado nem apagado"), texto(aviso));
  assert.equal(orfaosDe(m), 0);
  botao(aviso, "Desfazer").click(); await tick();
  assert.deepEqual([orfaosDe(m), enviados, fila().length], [1, [], 1]);
  assert.equal(orfaosDe(await abrirComSinal("conta-a")), 1);
  m.render(null, r); m.render(null, aviso);
});
