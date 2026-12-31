// #757 Acompanhamento da onda de erros: rascunho do Chat, do laudo e da nota de dor (preso à conta), Desfazer do "Descartar", limite de
// erro da folha, a lista do que não foi salvo e as frases do /autorizar iguais às do login. Dados fictícios.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#chat");
const janela = new EventTarget();
Object.assign(globalThis, { window: globalThis, addEventListener: janela.addEventListener.bind(janela), removeEventListener: janela.removeEventListener.bind(janela), dispatchEvent: janela.dispatchEvent.bind(janela) });
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });
let recusa: { status: number; corpo: unknown } | null = null;
let semRede = false;
/** Respostas que um teste quer dar por conta própria (rede lenta, conversa apagada); undefined = a padrão. */
let rota: (metodo: string, caminho: string, corpo: any) => Promise<Response> | Response | undefined = () => undefined;
let opcoes: object | null = null;
globalThis.fetch = async (p, init: any = {}) => {
  const propria = rota(init.method ?? "GET", String(p), typeof init.body === "string" ? JSON.parse(init.body) : undefined);
  if (propria) return propria;
  if (opcoes && String(p).endsWith("/options")) return Response.json({ challengeId: "c", options: opcoes });
  if (init.method && init.method !== "GET") {
    if (semRede) throw new TypeError("Failed to fetch");
    if (recusa) return Response.json(recusa.corpo, { status: recusa.status });
  }
  return Response.json({ ok: true, conector: "nenhum", chaves: [], conversas: [], mensagens: [], propostas: [] });
};

const WEB = join(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "ciclo-757-"));
let n = 0;
/** Um pacote novo é a página recarregada: memória zerada, o mesmo localStorage. */
async function abrirPagina() {
  const out = join(dir, `m${++n}.mjs`);
  await build({
    stdin: {
      contents: `export * from "./src/lib/store/rascunhos.ts";
        export { S } from "./src/lib/store/index.ts";
        export { Toast } from "./src/lib/aviso/toast.tsx";
        export { limparNavegador } from "./src/screens/conta/comum.tsx";
        export { limparCopias } from "./src/screens/conta/limpar-aparelho.ts";
        export { openSheet, closeSheet, Folha, setSheetRerender } from "./src/lib/folha/index.tsx";
        export { LimiteTela } from "./src/lib/erro-app/limite.tsx";
        export { default as Chat } from "./src/screens/claude/index.tsx";
        export { FormExame, Exames } from "./src/screens/diario/exames.tsx";
        export { chat as estadoDoChat, novaConversa } from "./src/screens/claude/conversa.ts";
        export { D as dor, Marcar, escolher, daConta } from "./src/screens/corpo/marcar.tsx";
        export { AvisoRascunho, descartarComDesfazer } from "./src/lib/store/aviso-rascunho.tsx";
        export { send, flush, queue, perfilDaConta } from "./src/lib/api/index.ts";
        export { nomeDoRegistro, textoSerieRecusada, motivoDaFalha } from "./src/lib/faixa/nomes.ts";
        export { abrirLista } from "./src/lib/faixa/lista.tsx";
        export { erroTexto, ErroApi, entrarComPasskey, confirmarFaceId } from "./src/screens/autorizar/passkey.ts";
        export { erroPasskey } from "./src/screens/entrar/webauthn.ts";
        export { HttpError } from "./src/lib/api/index.ts";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet", "./pdf.ts"],
  });
  const m: any = await import(pathToFileURL(out).href);
  m.S.account = { id: "conta-a" }; m.perfilDaConta.atual = () => m.S.account?.id ?? null;
  return m;
}
test.after(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => { localStorage.clear(); recusa = null; semRede = false; rota = () => undefined; });

const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const guardado = () => localStorage.getItem("ciclo:v1:rascunhos") ?? "";
/** Espera a condição (até 2 s): com a máquina cheia, o efeito e o pedaço que baixa sob demanda passam do `tick` fixo. */
const ate = async (ok: () => boolean) => { for (let i = 0; i < 200 && !ok(); i++) await tick(10); };
const montados: [any, No][] = [];
/** Desmonta no fim: a tela do Chat deixa um intervalo ligado, que seguraria o processo. */
test.afterEach(() => { for (const [m, r] of montados.splice(0)) m.render(null, r); });
function montar(m: any, C: unknown, p: object = {}) {
  const r = document.createElement("div") as unknown as No;
  montados.push([m, r]);
  m.render(m.h(C, p), r);
  return r;
}
const campo = (r: No, pred: (e: No) => boolean) => r.todos().find(pred)!;
const porId = (r: No, id: string) => campo(r, (e) => e.getAttribute("id") === id);
const botao = (r: No, t: string | RegExp) => r.todos().find((e) => e.localName === "button" && (typeof t === "string" ? texto(e).includes(t) : t.test(texto(e))));
const digitar = (el: No, v: string) => { el.value = v; el.dispatch("input"); };
const composer = (r: No) => campo(r, (e) => e.localName === "textarea" && /cv-campo/.test(e.getAttribute("class") ?? ""));
const chat = (m: any) => montar(m, m.Chat, { route: { screen: "chat", parts: ["chat"], query: {} } });
const TRAZ = async (m: any) => { const r = chat(m); await tick(80); return r; };
/** O Estado de IA vem do servidor falso vazio: o composer só aparece com a tela montada. */
const comIa = async () => { const m = await abrirPagina(); Object.assign(location, { search: "" }); return m; };

test("chat: o texto não enviado volta depois de recarregar; outra conta não vê; sair apaga", async () => {
  const a = await comIa();
  let r = await TRAZ(a);
  digitar(composer(r), "mensagem escrita pela conta A (fictício)");
  await tick(400);
  assert.ok(guardado().includes("conta A") && guardado().includes('"conta":"conta-a"'));

  const b = await comIa();
  r = await TRAZ(b);
  assert.equal(composer(r).value, "mensagem escrita pela conta A (fictício)", "recarregar não perde");
  assert.ok(botao(r, /Descartar mensagem/), "avisa que é rascunho, com a saída");

  // a conta muda na mesma página: nem a memória nem o aparelho entregam o texto da A
  b.render(null, r);
  b.S.account = { id: "conta-b" };
  r = await TRAZ(b);
  assert.equal(composer(r).value, "");
  assert.equal(b.S.ui.inboxDraft, "");
  assert.ok(!guardado().includes("conta A"));

  b.S.account = { id: "conta-a" };
  digitar(composer(r), "antes de sair (fictício)");
  await tick(400);
  b.limparNavegador(); b.descarregar();
  assert.equal(guardado(), "");
});

test("laudo: nada é guardado no aparelho e o rascunho que sobrou é apagado", async () => {
  const a = await comIa();
  let r = montar(a, a.FormExame, { inicial: "" });
  await tick();
  digitar(porId(r, "exLabel"), "Exame fictício do Fulano");
  digitar(porId(r, "exText"), "Glicemia 90 mg/dL (fictício)");
  porId(r, "exText").dispatch("scroll");
  await tick(400);
  a.descarregar();
  const tudo = () => [...Array(localStorage.length).keys()].map((i) => localStorage.getItem(localStorage.key(i)!)).join(" ");
  assert.doesNotMatch(tudo(), /Glicemia|Fulano/);
  const b = await comIa();
  r = montar(b, b.FormExame, { inicial: "" });
  await tick();
  assert.equal(porId(r, "exText").value, "");
  assert.equal(porId(r, "exLabel").value, "");
  // a tela diz isso antes do botão do PDF e do campo
  const t = texto(r), frase = t.indexOf("Nem o arquivo nem o texto ficam guardados no aparelho");
  assert.ok(frase >= 0 && frase < t.indexOf("Escolher PDF"), t);
  assert.match(t, /recarregar ou fechar/);

  localStorage.setItem("ciclo:v1:rascunhos", JSON.stringify({ conta: "conta-a", itens: { exame: { em: Date.now(), v: { n: "x", t: "laudo cru (fictício)" } }, "ck:x": { em: Date.now(), v: 1 } } }));
  const c = await comIa();
  montar(c, c.Exames);
  await ate(() => !guardado().includes("laudo cru"));
  assert.ok(!guardado().includes("laudo cru"), "apagado ao abrir os exames");
  assert.ok(guardado().includes("ck:x"), "os outros ficam");
});

test("dor: a nota não salva volta, só para a conta dona", async () => {
  const regiao = "lombar";
  const a = await comIa();
  a.daConta(); a.escolher(regiao in a ? regiao : "lombar");
  let r = montar(a, a.Marcar, { folha: true });
  await tick();
  digitar(porId(r, "dorNota"), "pontada no remo (fictício)");
  await tick(400);
  assert.ok(guardado().includes("pontada no remo"));

  const b = await comIa();
  b.daConta();
  r = montar(b, b.Marcar, { folha: true });
  await tick();
  assert.equal(porId(r, "dorNota")?.value, "pontada no remo (fictício)", "reabre a região com a nota");

  const c = await comIa();
  c.S.account = { id: "conta-b" }; c.daConta();
  r = montar(c, c.Marcar, { folha: true });
  await tick();
  assert.equal(porId(r, "dorNota"), undefined);
  assert.ok(!guardado().includes("pontada"));
});

/** Tela com o limite de erro em volta (é ele que remonta no Desfazer), mais o lugar do toast. */
async function telaDaDor(m: any) {
  const toast = montar(m, m.Toast);
  m.daConta();
  const r = montar(m, () => m.h(m.LimiteTela, { chave: "corpo" }, m.h(m.Marcar, { folha: true })));
  await tick(60);
  return { r, toast };
}

test("descartar tem Desfazer: a nota volta na tela e no aparelho", async () => {
  const a = await comIa();
  let t = await telaDaDor(a);
  a.escolher("lombar"); await tick();
  t = await telaDaDor(a);
  digitar(porId(t.r, "dorNota"), "quase se perdeu (fictício)");
  await tick(400);
  const b = await comIa();
  t = await telaDaDor(b);
  botao(t.r, /Descartar nota/)!.click();
  await tick(700);
  assert.equal(porId(t.r, "dorNota").value, "");
  assert.equal(guardado(), "");
  botao(t.toast, "Desfazer")!.click();
  await tick(100);
  assert.equal(porId(t.r, "dorNota").value, "quase se perdeu (fictício)");
  assert.ok(guardado().includes("quase se perdeu"));
});

/** Descarta como a tela faz e devolve o Desfazer do toast. */
async function descartando(m: any, f: () => void) {
  const toast = montar(m, m.Toast);
  m.descartarComDesfazer(f);
  await tick(60);
  return () => botao(toast, "Desfazer")!.click();
}

test("Desfazer não passa por cima do que foi escrito depois nem entrega a outra conta", async () => {
  const a = await comIa();
  a.gravarRascunho("x", "antigo"); a.gravarRascunho("y", "de A"); a.descarregar();
  let desfazer = await descartando(a, () => a.apagarRascunho("x"));
  a.gravarRascunho("x", "novo, digitado depois"); a.descarregar();
  desfazer();
  assert.equal(a.lerRascunho("x"), "novo, digitado depois");

  desfazer = await descartando(a, () => a.apagarRascunho("y"));
  a.S.account = { id: "conta-b" };
  desfazer();
  assert.equal(a.lerRascunho("y"), undefined);
  assert.ok(!guardado().includes("de A"));
});

test("Desfazer não traz de volta o que já foi enviado", async () => {
  const a = await comIa();
  // descartar, reescrever, enviar e desfazer
  a.gravarRascunho("x", "primeiro"); a.descarregar();
  let desfazer = await descartando(a, () => a.apagarRascunho("x"));
  a.gravarRascunho("x", "segundo"); a.descarregar();
  a.apagarEnviado("x");
  desfazer();
  assert.equal(a.lerRascunho("x"), undefined, "nem o antigo volta");

  // outro rascunho enviado logo depois do descarte
  for (const enviar of [(id: string) => a.apagarEnviado(id), (id: string) => a.apagarDepoisDeEnviar(id, Promise.resolve("ok"))]) {
    a.gravarRascunho("x", "descartado"); a.gravarRascunho("z", "a caminho"); a.descarregar();
    desfazer = await descartando(a, () => a.apagarRascunho("x"));
    enviar("z");
    await tick();
    desfazer();
    assert.equal(a.lerRascunho("x"), "descartado");
    assert.equal(a.lerRascunho("z"), undefined, "o enviado não volta");
  }
});

test("Desfazer com a folha que apaga ao terminar de fechar, e com a tela que regrava o que sobrou", async () => {
  const a = await comIa();
  a.gravarRascunho("folha", "antes"); a.gravarRascunho("outro", "enviado no meio"); a.descarregar();
  let desfazer = await descartando(a, () => setTimeout(() => a.apagarRascunho("folha"), 150));
  a.apagarEnviado("outro");
  await tick(200);
  desfazer();
  assert.equal(a.lerRascunho("folha"), "antes");
  assert.equal(a.lerRascunho("outro"), undefined);

  a.gravarRascunho("texto", "t"); a.gravarRascunho("previas", ["minha", "outra"]); a.descarregar();
  desfazer = await descartando(a, () => { a.apagarRascunho("texto"); setTimeout(() => a.gravarRascunho("previas", ["outra"]), 30); });
  await tick();
  desfazer();
  assert.equal(a.lerRascunho("texto"), "t");
  assert.deepEqual(a.lerRascunho("previas"), ["minha", "outra"]);
});

test("a conta trocada logo depois do descarte não tem os rascunhos tocados", async () => {
  const a = await comIa();
  a.gravarRascunho("x", "de A"); a.gravarRascunho("y", "de A também"); a.descarregar();
  await descartando(a, () => a.apagarRascunho("x"));
  a.S.account = { id: "conta-b" };
  localStorage.setItem("ciclo:v1:rascunhos", JSON.stringify({ conta: "conta-b", itens: { n: { em: Date.now(), v: "de B" } } }));
  await tick(700);
  assert.ok(guardado().includes("de B"), guardado());
});

test("Desfazer não traz de volta o que uma eliminação por categoria tirou, nesta aba ou noutra", async () => {
  const a = await comIa();
  const semear = () => { a.gravarRascunho("dor:lombar", { nota: "dor (fictícia)" }); a.gravarRascunho("chat", { t: "conversa (fictícia)" }); a.descarregar(); };
  const descartar = () => descartando(a, () => { a.apagarRascunho("dor:lombar"); a.apagarRascunho("chat"); });
  semear();
  let desfazer = await descartar();
  a.limparCopias("dores", "conta-a");
  desfazer();
  assert.equal(a.lerRascunho("dor:lombar"), undefined);
  assert.equal(a.lerRascunho("chat"), undefined, "o texto do Chat também pode falar de dor");

  semear();
  await tick();
  desfazer = await descartar();
  a.limparCopias("comida", "conta-a");
  desfazer();
  assert.deepEqual(a.lerRascunho("dor:lombar"), { nota: "dor (fictícia)" }, "o que a eliminação não tira volta");
  assert.equal(a.lerRascunho("chat"), undefined);
});

test("conta parada (#634) não recupera nem mostra o rascunho do Chat nem o da dor", async () => {
  const semear = () => localStorage.setItem("ciclo:v1:rascunhos", JSON.stringify({ conta: "conta-a", itens: {
    chat: { em: Date.now(), v: { t: "pergunta guardada (fictícia)" } },
    "dor:lombar": { em: Date.now(), v: { niv: 2, tipo: "muscular", quando: "sempre", ex: "", nota: "nota guardada (fictícia)" } } } }));
  semear();
  localStorage.setItem("ciclo:v1:revisao", JSON.stringify("carencia")); // a marca que o 423 deixa no aparelho
  const a = await comIa();
  const r = await TRAZ(a);
  assert.equal(composer(r).value, "");
  assert.equal(a.S.ui.inboxDraft ?? "", "");
  assert.equal(botao(r, /Descartar mensagem/), undefined);
  const t = await telaDaDor(a);
  assert.equal(a.dor.sel, null);
  assert.equal(botao(t.r, /Descartar nota/), undefined);
  assert.equal(a.lerRascunho("chat"), undefined);
  assert.ok(guardado().includes("pergunta guardada"), "fica para quem desfizer o pedido, dentro das 48 h");

  // o bloqueio chega com a página aberta, e a liberação devolve
  localStorage.clear(); semear();
  const b = await comIa();
  assert.ok(b.lerRascunho("chat"));
  rota = (metodo) => (metodo === "GET" ? undefined : Response.json({ error: "x", code: "conta_carencia" }, { status: 423 }));
  await b.send("POST", "/api/pains", {}).catch(() => {});
  assert.equal(b.lerRascunho("chat"), undefined);
  assert.equal(b.lerRascunho("dor:lombar"), undefined);
  assert.ok(guardado().includes("nota guardada"));
});

// ---------- #757 revisão LGPD: envio com a conta parada, eliminação sem recarregar e noutra aba ----------
const parada = () => Response.json({ error: "x", code: "conta_carencia" }, { status: 423 });
/** A conta foi liberada: a marca do aparelho sai e a página é outra. */
const liberada = async () => { localStorage.removeItem("ciclo:v1:revisao"); rota = () => undefined; return comIa(); };

test("conta parada no envio: o que foi para a fila sai do aparelho e não volta como rascunho (dor e Chat)", async () => {
  const a = await comIa();
  let t = await telaDaDor(a);
  a.escolher("lombar"); await tick();
  t = await telaDaDor(a);
  rota = (metodo, caminho) => (metodo === "POST" && caminho === "/api/pains" ? parada() : undefined);
  digitar(porId(t.r, "dorNota"), "nota que vai na fila (fictícia)");
  await ate(() => guardado().includes("vai na fila")); // já no aparelho, como quando a pessoa para antes de salvar
  botao(t.r, "Salvar e ajustar o treino")!.click();
  await ate(() => a.queue.length > 0 && !guardado().includes("vai na fila"));
  assert.equal(a.queue.length, 1, "entrou na fila");
  assert.ok(!guardado().includes("vai na fila"), guardado());
  let b = await liberada();
  assert.equal(b.lerRascunho("dor:lombar"), undefined);

  localStorage.clear();
  rota = (metodo, caminho) => (caminho === "/api/account/ia" ? Response.json({ conector: "ativo", chaves: [] })
    : metodo === "POST" && caminho === "/api/inbox" ? parada() : undefined);
  const c = await comIa();
  const r = chat(c); await tick(80);
  digitar(composer(r), "pedido que vai na fila (fictício)");
  await ate(() => guardado().includes("vai na fila"));
  composer(r).dispatch("keydown", { key: "Enter", shiftKey: false, isComposing: false });
  await ate(() => c.queue.length > 0 && !guardado().includes("vai na fila"));
  assert.equal(c.queue.length, 1);
  assert.ok(!guardado().includes("vai na fila"), guardado());
  b = await liberada();
  assert.equal(b.lerRascunho("chat"), undefined);
});

test("descartada a nota, salvar a dor sem ela: o Desfazer não a traz de volta", async () => {
  const a = await comIa();
  a.gravarRascunho("x", "descartada"); a.descarregar();
  const desfazer = await descartando(a, () => a.apagarRascunho("x"));
  a.apagarDepoisDeEnviar("x", Promise.resolve("fila"));
  await tick();
  desfazer();
  assert.equal(a.lerRascunho("x"), undefined);
});

test("conta parada: apagar continua permitido; ler, mostrar e gravar, não", async () => {
  const a = await comIa();
  a.gravarRascunho("x", "guardado antes"); a.gravarRascunho("y", "fica"); a.descarregar();
  localStorage.setItem("ciclo:v1:revisao", JSON.stringify("carencia"));
  const b = await comIa();
  assert.equal(b.lerRascunho("y"), undefined);
  b.gravarRascunho("z", "novo"); b.descarregar();
  b.apagarEnviado("x");
  assert.ok(!guardado().includes("guardado antes"), guardado());
  assert.ok(guardado().includes("fica") && !guardado().includes("novo"));
  b.apagarRascunho("y");
  assert.equal(guardado(), "");
});

const purgou = () => dispatchEvent(Object.assign(new Event("storage"), { key: "ciclo:v1:purga" }));

test("apagar categoria sem recarregar: a memória larga o que é dela, e uma tecla não regrava", async () => {
  const a = await comIa();
  let t = await telaDaDor(a);
  a.escolher("lombar"); await tick();
  t = await telaDaDor(a);
  digitar(porId(t.r, "dorNota"), "nota em memória (fictícia)");
  a.S.ui.inboxDraft = "mensagem em memória (fictícia)"; a.S.ui.foodDraft = "comida em memória (fictícia)";

  a.limparCopias("comida", "conta-a");
  assert.equal(a.S.ui.foodDraft, ""); assert.equal(a.S.ui.inboxDraft, "");
  assert.equal(a.dor.nota, "nota em memória (fictícia)", "Comida não mexe na dor");

  a.S.ui.inboxDraft = "outra (fictícia)";
  a.limparCopias("midia", "conta-a");
  assert.equal(a.S.ui.inboxDraft, "outra (fictícia)", "arquivo não é texto");

  a.limparCopias("dores", "conta-a");
  assert.equal(a.S.ui.inboxDraft, "");
  assert.equal(a.dor.nota, ""); assert.equal(a.dor.sel, null);
  await tick(400);
  assert.ok(!guardado().includes("nota em memória"), guardado());
});

test("outra aba com o Chat ou a dor abertos: a eliminação zera o campo, e a tecla seguinte não regrava o texto", async () => {
  comRascunho("c1"); servidorDoChat(() => Response.json({ mensagens: [] }));
  const b = await comIa();
  const r = montar(b, () => b.h(b.LimiteTela, { chave: "chat" }, b.h(b.Chat, { route: { screen: "chat", parts: ["chat"], query: {} } })));
  await tick(80);
  digitar(composer(r), "texto inteiro da outra aba (fictício)"); // ainda no atraso de gravar
  const a = await comIa();
  a.limparCopias("conversas_ia", "conta-a");
  purgou();
  await ate(() => composer(r)?.value === "");
  assert.equal(composer(r).value, "");
  digitar(composer(r), composer(r).value + "z");
  await tick(400);
  assert.ok(!guardado().includes("texto inteiro"), guardado());
  assert.ok(guardado().includes('"t":"z"'), "o que se escreve depois vale");

  localStorage.clear(); rota = () => undefined;
  const d = await comIa();
  let t = await telaDaDor(d);
  d.escolher("lombar"); await tick();
  t = await telaDaDor(d);
  digitar(porId(t.r, "dorNota"), "nota da outra aba (fictícia)");
  const e = await comIa();
  e.limparCopias("dores", "conta-a");
  purgou();
  await tick(400);
  assert.equal(porId(t.r, "dorNota"), undefined, "o painel fecha");
  assert.ok(!guardado().includes("nota da outra aba"), guardado());
});

// ---------- o Chat retomado em rede lenta ----------
const IA_CHAVE = { usa: [{ provedor: "claude", acesso: ["chave"] }], principal: "claude" };
function servidorDoChat(c1: () => Promise<Response> | Response) {
  const enviados: any[] = [];
  rota = (metodo, caminho, corpo) => {
    if (caminho === "/api/account/ia") return Response.json({ conector: "nenhum", chaves: [{ provedor: "anthropic", ativo: true }] });
    if (caminho === "/api/conversas/c1") return c1();
    if (metodo === "POST" && caminho === "/api/conversas/mensagens") {
      enviados.push(corpo);
      if (corpo.conversaId === "apagada") return Response.json({ error: "conversa não encontrada" }, { status: 404 });
      return Response.json({ conversa: { id: corpo.conversaId === "nova" ? "c2" : corpo.conversaId }, mensagem: { id: "m9" } });
    }
    if (caminho === "/api/chat/responder") return Response.json({ mensagem: { papel: "ia", texto: "resposta da IA (fictícia)" }, propostas: [] });
  };
  return enviados;
}
const comRascunho = (c: string) => localStorage.setItem("ciclo:v1:rascunhos", JSON.stringify({ conta: "conta-a", itens: { chat: { em: Date.now(), v: { t: "pergunta nova (fictícia)", c } } } }));
const antiga = { id: "m1", papel: "usuario", texto: "mensagem antiga (fictícia)", pedidoId: null, criadaEm: 1 };
const vezes = (t: string, x: string) => t.split(x).length - 1;
async function enviarNoChat(m: any) {
  m.S.profile.ia = IA_CHAVE;
  const r = chat(m);
  await tick(80);
  assert.equal(composer(r).value, "pergunta nova (fictícia)");
  composer(r).dispatch("keydown", { key: "Enter", shiftKey: false, isComposing: false });
  await tick(80);
  return r;
}

test("chat em rede lenta: envia na conversa do rascunho e a chegada dela não apaga o que foi enviado", async () => {
  for (const jaTem of [false, true]) { // a lista do servidor pode vir sem a mensagem nova ou já com ela
    localStorage.clear(); comRascunho("c1");
    let chega!: (x: Response) => void;
    const enviados = servidorDoChat(() => new Promise<Response>((r) => { chega = r; }));
    const m = await comIa();
    const r = await enviarNoChat(m);
    assert.equal(enviados[0].conversaId, "c1");
    chega(Response.json({ mensagens: jaTem ? [antiga, { id: "m9", papel: "usuario", texto: "pergunta nova (fictícia)", pedidoId: null, criadaEm: 2 }, { id: "m10", papel: "ia", texto: "resposta da IA (fictícia)", pedidoId: null, criadaEm: 3 }] : [antiga] }));
    await tick(80);
    const t = texto(r);
    for (const x of ["mensagem antiga", "pergunta nova", "resposta da IA"]) assert.equal(vezes(t, x), 1, `${jaTem} ${x}: ${t}`);
    assert.equal(m.estadoDoChat.conversaId, "c1");
  }
});

test("chat: Nova conversa antes de a antiga chegar não é desfeita; conversa apagada não engole a mensagem", async () => {
  comRascunho("c1");
  let chega!: (x: Response) => void;
  servidorDoChat(() => new Promise<Response>((r) => { chega = r; }));
  let m = await comIa(); m.S.profile.ia = IA_CHAVE;
  let r = chat(m); await tick(80);
  m.novaConversa();
  chega(Response.json({ mensagens: [antiga] })); await tick(80);
  assert.ok(!texto(r).includes("mensagem antiga"));

  localStorage.clear(); comRascunho("c1");
  let enviados = servidorDoChat(() => Response.json({ error: "x" }, { status: 404 }));
  m = await comIa();
  await enviarNoChat(m);
  assert.equal(enviados[0].conversaId, "nova");

  localStorage.clear(); comRascunho("apagada");
  enviados = servidorDoChat(() => Response.json({}));
  rota = ((antes) => (metodo: string, caminho: string, corpo: any) => (caminho === "/api/conversas/apagada" ? new Promise<Response>(() => {}) : antes(metodo, caminho, corpo)))(rota);
  m = await comIa();
  r = await enviarNoChat(m);
  assert.deepEqual(enviados.map((x) => x.conversaId), ["apagada", "nova"]);
  assert.match(texto(r), /resposta da IA/);
});

test("chat: #chat?texto= troca o rascunho com Desfazer, sem dizer que o do link é recuperado", async () => {
  comRascunho("c1");
  const m = await comIa();
  const toast = montar(m, m.Toast);
  const r = montar(m, m.Chat, { route: { screen: "chat", parts: ["chat"], query: { texto: "pedido vindo do link (fictício)" } } });
  await tick(120);
  assert.equal(composer(r).value, "pedido vindo do link (fictício)");
  assert.equal(botao(r, /Descartar mensagem/), undefined);
  assert.match(texto(toast), /trocada/);
  botao(toast, "Desfazer")!.click();
  await tick(80);
  assert.equal(composer(r).value, "pergunta nova (fictícia)");
  await tick(400);
  assert.ok(guardado().includes("pergunta nova"));
});

test("depois do Descartar o foco vai para o campo", async () => {
  Object.defineProperty(No.prototype, "isConnected", { configurable: true, get() { return this.parentNode !== null || montados.some(([, r]) => r === this); } });
  const casa = (e: No, seletor: string) => e.localName === seletor.split(/[.:]/)[0] && !(e.localName === "input" && ["hidden", "file", "search"].includes(e.getAttribute("type") ?? ""));
  (No.prototype as any).querySelector = function (s: string) { return this.todos().find((e: No) => s.split(",").some((x) => casa(e, x.trim()))) ?? null; };
  let focado: No | null = null;
  const antes = No.prototype.focus;
  No.prototype.focus = function () { focado = this; };
  try {
    comRascunho("c1"); servidorDoChat(() => Response.json({ mensagens: [] }));
    const m = await comIa(); m.S.profile.ia = IA_CHAVE;
    const r = chat(m); await tick(80);
    botao(r, /Descartar mensagem/)!.click();
    await tick(200);
    assert.ok(focado === composer(r), "foco no composer"); // ok() e não equal(): o diff de dois nós trava o relatório

    localStorage.clear(); rota = () => undefined;
    localStorage.setItem("ciclo:v1:rascunhos", JSON.stringify({ conta: "conta-a", itens: { "dor:lombar": { em: Date.now(), v: { niv: 2, tipo: "muscular", quando: "sempre", ex: "", nota: "nota (fictícia)" } } } }));
    const d = await comIa();
    const t = await telaDaDor(d);
    // em folha aberta, quem perde o foco o manda ao "fechar" (lib/folha): o campo vale mais
    (No.prototype as any).closest = () => ({ classList: { contains: () => true } });
    (document as any).activeElement = document.createElement("button");
    botao(t.r, /Descartar nota/)!.click();
    await tick(200);
    assert.ok(focado === porId(t.r, "dorNota"), "foco no campo da nota");
  } finally { (document as any).activeElement = null; delete (No.prototype as any).closest; No.prototype.focus = antes; delete (No.prototype as any).querySelector; delete (No.prototype as any).isConnected; }
});

test("folha aberta: o teclado alcança o Desfazer do toast, e só ele fora da folha", async () => {
  const proto = No.prototype as any, doc = document as any;
  const guardados = { contains: proto.contains, qsa: proto.querySelectorAll, focus: proto.focus, qs: doc.querySelector, add: doc.addEventListener };
  let focinDoc: ((e: any) => void) | undefined;
  proto.contains = function (x: No) { return x === this || this.todos().includes(x); };
  proto.querySelectorAll = function () { return this.todos().filter((e: No) => e.localName === "button"); };
  proto.getClientRects = () => [1]; proto.matches = () => false; proto.tabIndex = 0;
  proto.focus = function () { doc.activeElement = this; focinDoc?.({ target: this }); };
  Object.assign(globalThis, { getComputedStyle: () => ({ visibility: "visible" }) });
  const desfazer = document.createElement("button") as unknown as No, fora = document.createElement("button") as unknown as No;
  let comToast = true;
  doc.querySelector = (s: string) => (comToast && s.includes(".toast") ? desfazer : null);
  doc.addEventListener = (t: string, f: (e: any) => void) => { if (t === "focusin") focinDoc = f; };
  try {
    const m = await comIa();
    const raiz = document.createElement("div") as unknown as No;
    let k = 0;
    const desenhar = () => m.render(m.h(m.Folha, { tick: ++k }), raiz);
    montados.push([m, raiz]);
    m.setSheetRerender(desenhar); desenhar();
    m.openSheet(() => m.h("div", {}, m.h("button", {}, "um"), m.h("button", {}, "dois")));
    await tick();
    const [um, dois] = raiz.todos().filter((e) => e.localName === "button");
    const tab = (shiftKey = false) => { const e = Object.assign(new Event("keydown", { cancelable: true }), { key: "Tab", shiftKey }); dispatchEvent(e); return e.defaultPrevented; };
    dois!.focus(); assert.equal(tab(), true); assert.ok(doc.activeElement === desfazer, "do fim da folha para o Desfazer");
    desenhar(); await tick(); assert.ok(doc.activeElement === desfazer, "redesenhar não puxa o foco de volta");
    tab(); assert.ok(doc.activeElement === um, "do Desfazer volta ao começo");
    tab(true); assert.ok(doc.activeElement === desfazer);
    tab(true); assert.ok(doc.activeElement === dois);
    fora.focus(); assert.ok(doc.activeElement === um, "o resto da página continua fechado");
    comToast = false;
    dois!.focus(); tab(); assert.ok(doc.activeElement === um, "sem toast, como antes");
  } finally {
    Object.assign(proto, { contains: guardados.contains, querySelectorAll: guardados.qsa, focus: guardados.focus });
    delete proto.getClientRects; delete proto.matches; delete proto.tabIndex;
    doc.querySelector = guardados.qs; doc.addEventListener = guardados.add; doc.activeElement = null;
  }
});

test("erro dentro da folha fica na folha, com saída; a tela de baixo continua", async () => {
  const m = await comIa();
  const raiz = document.createElement("div") as unknown as No;
  let tickF = 0;
  const desenhar = () => m.render(m.h("div", {}, m.h("main", {}, "tela de baixo"), m.h(m.Folha, { tick: ++tickF })), raiz);
  m.setSheetRerender(desenhar); desenhar();
  const Quebra = () => { throw new TypeError("com texto da pessoa que não pode aparecer"); };
  const calado = console.error; console.error = () => {};
  try {
    for (const conteudo of [() => m.h(Quebra, {}), () => { throw new Error("no próprio conteúdo"); }]) {
      m.openSheet(conteudo);
      await ate(() => !!botao(raiz, "Tentar de novo"));
      assert.match(texto(raiz), /tela de baixo/);
      assert.match(texto(raiz), /Não consegui montar esta folha/);
      // um título só
      assert.deepEqual(raiz.todos().filter((e) => e.localName === "h2").map(texto), ["Algo deu errado"]);
      assert.equal(vezes(texto(raiz), "Algo deu errado"), 1);
      assert.doesNotMatch(texto(raiz), /Não deu para abrir/);
      assert.ok(botao(raiz, "Tentar de novo"));
      assert.ok(!texto(raiz).includes("com texto da pessoa"));
      const fechar = campo(raiz, (e) => e.getAttribute("aria-label") === "Fechar");
      assert.ok(fechar, "tem como sair");
      fechar.click();
      await tick();
      assert.ok(!texto(raiz).includes("Não consegui montar"));
    }
    m.openSheet(() => m.h("p", {}, "folha seguinte boa"));
    await tick();
    assert.match(texto(raiz), /folha seguinte boa/);
  } finally { console.error = calado; }
});

test("lista do que não foi salvo: tipo e hora, sem o conteúdo", async () => {
  const m = await comIa();
  const nome = (id: string) => ({ a1: "Supino reto" })[id];
  const de = (method: string, path: string, body?: unknown) => m.nomeDoRegistro({ method, path, body }, nome);
  assert.equal(de("POST", "/api/sessions/s1/sets", { exerciseId: "a1", setNo: 2 }), "Série 2 de Supino reto");
  assert.equal(de("DELETE", "/api/sessions/s1/sets/a1/3"), "Desfazer: série 3 de Supino reto");
  assert.equal(de("POST", "/api/food", { text: "arroz" }), "Comida");
  assert.equal(de("POST", "/api/pains", { region: "lombar" }), "Dor marcada");
  assert.equal(de("PUT", "/api/checkin/2026-03-12", { note: "segredo" }), "Check-in de 12/03");
  assert.equal(de("POST", "/api/exames", { label: "segredo", text: "segredo" }), "Exame");
  assert.equal(de("POST", "/api/checkout/2026-03-12/agua"), "Água");
});

test("lista: nome vindo do usuário aparece como texto, e a série recusada tem frase própria", async () => {
  const m = await comIa();
  const xss = '<img src=x onerror="alert(1)">';
  m.S.session = { plan: { items: [{ exerciseId: "cus_1", nm: xss }] } };
  recusa = { status: 400, corpo: { error: "exerciseId: inválido" } };
  semRede = true;
  await m.send("POST", "/api/sessions/s1/sets", { exerciseId: "cus_1", setNo: 1, reps: 8 });
  semRede = false;
  await m.flush();
  const raiz = document.createElement("div") as unknown as No;
  let k = 0;
  const desenhar = () => m.render(m.h(m.Folha, { tick: ++k }), raiz);
  m.setSheetRerender(desenhar); desenhar();
  m.abrirLista();
  await tick();
  assert.ok(texto(raiz).includes(`Série 1 de ${xss} não entrou: o servidor não aceitou`));
  assert.equal(raiz.todos().filter((e) => e.localName === "img").length, 0);
  assert.equal(m.textoSerieRecusada({ n: 2, nome: "Remada" }, "Uma série não entrou: o treino já tinha terminado."), "Série 2 de Remada não entrou: o treino já tinha terminado.");
  assert.doesNotMatch(readFileSync(join(WEB, "src/lib/faixa/lista.tsx"), "utf8"), /dangerouslySetInnerHTML|innerHTML/);
});

test("/autorizar diz o mesmo que o login e usa o mesmo prazo", async () => {
  const m = await comIa();
  const erros = [...["NotAllowedError", "AbortError", "TimeoutError", "OperationError", "NotSupportedError", "InvalidStateError", "SecurityError", "Outro"]
    .map((name) => Object.assign(new Error("interno"), { name })), new Error("cancelado")];
  for (const e of erros) assert.equal(m.erroTexto(e), m.erroPasskey(e), `${e.name} ${e.message}`);
  for (const msg of ["Desafio vencido", "Login recusado (rpId)", "Credencial malformada", "Passkey não reconhecida", "Muita calma"])
    assert.equal(m.erroTexto(new m.ErroApi(msg, 400)), m.erroPasskey(new m.HttpError(msg, 400, null)), msg);
  // o sistema nunca responde: o prazo do servidor (+ 5 s, como no login) encerra o pedido e o botão volta
  let abortado = 0;
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { ...navigator, onLine: true, credentials: { get: ({ signal }: { signal: AbortSignal }) => new Promise(() => { signal.addEventListener("abort", () => abortado++); }) } } });
  opcoes = { challenge: "AAAA", timeout: -4_950 };
  for (const pedir of [m.entrarComPasskey, m.confirmarFaceId]) await assert.rejects(pedir(), { name: "TimeoutError" });
  opcoes = null;
  assert.equal(abortado, 2);
  const prazo = /\(publicKey\.timeout \?\? 120_000\) \+ 5_000/;
  for (const f of ["src/screens/autorizar/passkey.ts", "src/screens/entrar/webauthn.ts"]) assert.match(readFileSync(join(WEB, f), "utf8"), prazo, f);
});
