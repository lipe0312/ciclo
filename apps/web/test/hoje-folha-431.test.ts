// #431 Renderizado de verdade (Preact + DOM mínimo): tocar em Proteína SEM registro abre a folha (nunca um link para outra tela), com o
// registro rápido ali mesmo; registrar pela folha muda a caixa na hora. E a água do registro rápido não apaga a resposta de álcool de um
// dia sem checkout (o checkout em branco mandaria "sem resposta"). Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#hoje"); // servidor (sem ?demo): a escrita vai para o fetch abaixo
const g = globalThis as any, doc = g.document;
g.window = g;
g.getComputedStyle = () => ({ visibility: "visible" });
Object.assign(No.prototype, { contains(this: No, el: No) { return this.todos().includes(el); }, querySelectorAll() { return []; }, getClientRects: () => [1], tabIndex: 0 });
const corpos: { method: string; path: string; body: any }[] = [];
g.fetch = async (path: string, init: RequestInit = {}) => {
  corpos.push({ method: init.method ?? "GET", path, body: init.body ? JSON.parse(String(init.body)) : null });
  if (path.startsWith("/api/home")) return Response.json({ home: M?.H.view }); // a releitura da Home depois do registro devolve o mesmo
  if (path.startsWith("/api/food?")) return Response.json({ entries: [] }); // #544 o cartão relê só a comida de hoje
  return Response.json({ ok: true });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-431-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Metricas } from "./src/screens/hoje/metricas.tsx";
      export { H } from "./src/screens/hoje/estado.ts";
      export { Folha, setSheetRerender } from "./src/lib/folha/index.tsx";
      export { lerComidaDeHoje } from "./src/screens/hoje/metrica-folha.tsx";
      export { S, today, useStore } from "./src/lib/store/index.ts";
      export { alcoolNoDia, respostaAlcool, responderAlcool } from "./src/lib/store/regras.ts";
      export { emptyCheckout, saveCheckout } from "./src/lib/diario/estado.ts";
      export { aguaNoCheckout } from "./src/screens/hoje/registro.ts";
      export { h, render } from "preact";`, resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
    bundle: true, outfile: out, format: "esm", platform: "neutral", mainFields: ["module", "main"],
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const tick = () => new Promise((r) => setTimeout(r, 15));

test("Proteína sem registro: o toque abre o cartão com UM botão Registrar comida que só leva à Comida (não grava)", async () => {
  const raiz = doc.createElement("div") as No;
  // #586 se alguém ainda ancorar a folha no topo, o 2×2 tem retângulo e as variáveis --met-* aparecem no <html>
  doc.querySelector = (s: string) => (s === ".sheet" ? raiz.porClasse("sheet")[0] : s === ".hm-mets-s" ? { getBoundingClientRect: () => ({ left: 5, top: 50, width: 300 }) } : null);
  M.H.view = { medias: [], comida: { hoje: { kcal: 0, prot: 0, logged: false }, media: { days: [] }, avgKcal: null, avgProt: null, kcalPct: null, protPct: null, daysLogged: 0, metaKcal: 2200, metaProt: 140 } };
  const App = () => { M.useStore(); return M.h("div", {}, M.h(M.Metricas, { view: M.H.view }), M.h(M.Folha, { tick: 0 })); };
  const desenha = () => M.render(M.h(App, {}), raiz);
  M.setSheetRerender(desenha); desenha();
  const caixa = () => raiz.todos().find((e) => (e.getAttribute("aria-label") ?? "").startsWith("Proteína:"))!;
  const grupo = raiz.porClasse("mets")[0].className.split(/\s+/);
  assert.ok(!grupo.includes("volta"), `#544 1ª montagem da sessão: com a cascata (${grupo})`);
  assert.equal(caixa().getAttribute("aria-label"), "Proteína: sem registro hoje. Toque para registrar.");
  assert.equal(caixa().tagName.toLowerCase(), "button", "a caixa é botão (abre a folha), não link para #comida");
  assert.equal(raiz.porClasse("met-det").length, 0, "a folha só abre no toque");
  caixa().click(); for (let i = 0; i < 5; i++) await tick();
  const folha = raiz.porClasse("met-det")[0];
  assert.ok(folha, "a folha abriu");
  assert.match(texto(folha), /Proteína/); assert.match(texto(folha), /Nada registrado hoje\./);
  // #586 folha de métrica vazia: UMA mensagem (sem "—" nem "sem registro hoje" por cima do resumo)
  const semBarras = texto(folha).replace(/[—]+/g, ""); // os "—" das 7 barras ficam ocultos por CSS (.met-det .met-sem-v)
  assert.ok(!/sem registro hoje/i.test(semBarras) && !folha.porClasse("met-v").length, `#586 mensagem única: ${semBarras}`);
  assert.equal(folha.porClasse("met-v").length, 0, "#586 sem bloco de número vazio");
  // #586 a folha é a padrão de baixo (lib/folha): sem cartão no topo, sem --met-*, sem saída pelo alto
  const html = doc.documentElement;
  for (const k of ["--met-x", "--met-y", "--met-l"]) assert.equal(html.style[k], undefined, `#586 sem ${k}`);
  assert.equal(html.dataset.metSai, undefined, "#586 sem data-met-sai");
  const folhaEl = raiz.porClasse("sheet")[0];
  assert.ok(!folhaEl.className.split(/\s+/).includes("grande"), "#586 folha curta de baixo, não a grande do topo");
  assert.ok(!(folhaEl.getAttribute("style") ?? "").includes("top"), "#586 sem posição própria no topo");
  assert.ok(folha.porClasse("met-ic").length >= 1, "#525 o ícone da folha vai na pastilha");
  // #544 UM botão, sem campo, e ele NÃO grava: "Registrar comida" abre a Comida de hoje (#comida, sem data)
  assert.equal(folha.todos().filter((e) => e.tagName.toLowerCase() === "input").length, 0, "#544 sem campo de texto na folha");
  const acoes = folha.todos().filter((e) => ["a", "button"].includes(e.tagName.toLowerCase()) && e.getAttribute("aria-label") !== "Fechar");
  assert.equal(acoes.length, 1, "#544 um botão só");
  assert.match(texto(acoes[0]), /Registrar comida/);
  assert.equal(acoes[0].getAttribute("href"), "#comida", "#544 o dia de hoje (sem data na rota)");
  const antes = M.S.food.length;
  acoes[0].click(); await tick();
  assert.equal(M.S.food.length, antes, "#544 o botão não grava nada");
  M.render(null, raiz);
});

test("#586 box sem registro: UMA mensagem só, sem o '—' nem 'sem registro hoje' repetidos", async () => {
  const raiz = doc.createElement("div") as No;
  M.render(M.h(M.Metricas, { view: M.H.view }), raiz); await tick();
  const caixas = raiz.porClasse("met");
  assert.equal(caixas.length, 4);
  for (const c of caixas) {
    const t = texto(c);
    assert.equal((t.match(/[Tt]oque para registrar/g) ?? []).length, 1, `uma mensagem só: ${t}`);
    assert.ok(!/—|sem registro hoje/i.test(t), `sem texto repetido: ${t}`);
  }
  M.render(null, raiz);
});

test("#544 a cascata dos boxes roda só na 1ª montagem da sessão; voltar à Hoje entra parado (.volta)", async () => {
  // a 1ª montagem da sessão foi a do teste de cima (a cascata ficou feita); estas são "voltas" à Hoje
  for (let i = 0; i < 2; i++) {
    const raiz = doc.createElement("div") as No;
    M.render(M.h(M.Metricas, { view: M.H.view }), raiz); await tick(); await tick();
    const cls = raiz.porClasse("mets")[0].className.split(/\s+/);
    M.render(null, raiz);
    assert.ok(cls.includes("volta"), `montagem ${i + 2}: sem cascata (${cls})`);
  }
});

test("#544 reler a comida de hoje só ACRESCENTA: a linha local ainda na fila não some, a do servidor não entra em dobro", async () => {
  const hoje = M.today;
  const fila = { id: "local-na-fila", date: hoje, text: "2 ovos", kcal: 150, prot: 12, meal: "cafe", source: "local", confidence: null };
  const subiu = { id: "srv-1", date: hoje, text: "arroz e frango", kcal: 600, prot: 40, meal: "almoco", source: "local", confidence: null };
  M.S.food = [fila, subiu];
  const resposta = [{ ...subiu }, { id: "srv-2", date: hoje, text: "iogurte", kcal: 120, prot: 8, meal: "lanche", source: "web", confidence: null },
    { id: "srv-3", date: hoje, text: "2 ovos", kcal: 150, prot: 12, meal: "cafe", source: "web", confidence: null }]; // a fila acabou de subir com outro id
  const f0 = g.fetch;
  g.fetch = async (path: string) => (path.startsWith("/api/food?") ? Response.json({ entries: resposta }) : f0(path));
  await M.lerComidaDeHoje();
  g.fetch = f0;
  assert.deepEqual(M.S.food.map((e: any) => e.id).sort(), ["local-na-fila", "srv-1", "srv-2"]);
});
