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
let opcoes: object | null = null;
globalThis.fetch = async (p, init: any = {}) => {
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
        export { openSheet, closeSheet, Folha, setSheetRerender } from "./src/lib/folha/index.tsx";
        export { LimiteTela } from "./src/lib/erro-app/limite.tsx";
        export { default as Chat } from "./src/screens/claude/index.tsx";
        export { FormExame } from "./src/screens/diario/exames.tsx";
        export { D as dor, Marcar, escolher, daConta } from "./src/screens/corpo/marcar.tsx";
        export { AvisoRascunho } from "./src/lib/store/aviso-rascunho.tsx";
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
beforeEach(() => { localStorage.clear(); recusa = null; semRede = false; });

const tick = (ms = 40) => new Promise((r) => setTimeout(r, ms));
const guardado = () => localStorage.getItem("ciclo:v1:rascunhos") ?? "";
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

test("laudo: texto e nome voltam, só para a conta dona; sair apaga", async () => {
  const a = await comIa();
  let r = montar(a, a.FormExame, { inicial: "" });
  await tick();
  digitar(porId(r, "exLabel"), "Exame fictício");
  digitar(porId(r, "exText"), "Glicemia 90 mg/dL (fictício)");
  await tick(400);
  assert.ok(guardado().includes("Glicemia"));
  assert.deepEqual(Object.keys(localStorage).filter((k) => /exame|laudo/i.test(k)), [], "sem chave própria");

  const b = await comIa();
  r = montar(b, b.FormExame, { inicial: "" });
  await tick();
  assert.equal(porId(r, "exText").value, "Glicemia 90 mg/dL (fictício)");
  assert.equal(porId(r, "exLabel").value, "Exame fictício");

  const c = await comIa();
  c.S.account = { id: "conta-b" };
  r = montar(c, c.FormExame, { inicial: "" });
  await tick();
  assert.equal(porId(r, "exText").value, "");
  assert.ok(!guardado().includes("Glicemia"), "o da outra conta saiu do aparelho");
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
async function telaDoExame(m: any) {
  const toast = montar(m, m.Toast);
  const r = montar(m, () => m.h(m.LimiteTela, { chave: "diario" }, m.h(m.FormExame, { inicial: "" })));
  await tick(60);
  return { r, toast };
}

test("descartar tem Desfazer: o texto volta na tela e no aparelho", async () => {
  const a = await comIa();
  let t = await telaDoExame(a);
  digitar(porId(t.r, "exText"), "laudo que quase se perdeu (fictício)");
  await tick(400);
  const b = await comIa();
  t = await telaDoExame(b);
  botao(t.r, /Descartar texto/)!.click();
  await tick(700);
  assert.equal(porId(t.r, "exText").value, "");
  assert.equal(guardado(), "");
  botao(t.toast, "Desfazer")!.click();
  await tick(100);
  assert.equal(porId(t.r, "exText").value, "laudo que quase se perdeu (fictício)");
  assert.ok(guardado().includes("quase se perdeu"));
});

test("Desfazer não passa por cima do que foi escrito depois nem entrega a outra conta", async () => {
  const a = await comIa();
  a.gravarRascunho("x", "antigo"); a.gravarRascunho("y", "de A"); a.descarregar();
  let desfazer = a.fotografar();
  a.apagarRascunho("x");
  await tick(600);
  a.gravarRascunho("x", "novo, digitado depois"); a.descarregar();
  desfazer();
  assert.equal(a.lerRascunho("x"), "novo, digitado depois");

  desfazer = a.fotografar();
  a.apagarRascunho("y");
  a.S.account = { id: "conta-b" };
  assert.equal(desfazer(), false);
  assert.equal(a.lerRascunho("y"), undefined);
  assert.ok(!guardado().includes("de A"));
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
      await tick();
      assert.match(texto(raiz), /tela de baixo/);
      assert.match(texto(raiz), /Não consegui montar esta folha/);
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
