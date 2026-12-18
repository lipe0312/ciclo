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
  return Response.json({ ok: true });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-431-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Metricas } from "./src/screens/hoje/metricas.tsx";
      export { H } from "./src/screens/hoje/estado.ts";
      export { Folha, setSheetRerender } from "./src/lib/folha/index.tsx";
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

test("Proteína sem registro: o toque abre a folha com o registro rápido; registrar muda a caixa na hora", async () => {
  const raiz = doc.createElement("div") as No;
  doc.querySelector = (s: string) => (s === ".sheet" ? raiz.porClasse("sheet")[0] : null);
  M.H.view = { medias: [], comida: { hoje: { kcal: 0, prot: 0, logged: false }, media: { days: [] }, avgKcal: null, avgProt: null, kcalPct: null, protPct: null, daysLogged: 0, metaKcal: 2200, metaProt: 140 } };
  const App = () => { M.useStore(); return M.h("div", {}, M.h(M.Metricas, { view: M.H.view }), M.h(M.Folha, { tick: 0 })); };
  const desenha = () => M.render(M.h(App, {}), raiz);
  M.setSheetRerender(desenha); desenha();
  const caixa = () => raiz.todos().find((e) => (e.getAttribute("aria-label") ?? "").startsWith("Proteína:"))!;
  assert.equal(caixa().getAttribute("aria-label"), "Proteína: sem registro hoje. Sem registro hoje. Abrir detalhe");
  assert.equal(caixa().tagName.toLowerCase(), "button", "a caixa é botão (abre a folha), não link para #comida");
  assert.equal(raiz.porClasse("met-det").length, 0, "a folha só abre no toque");
  caixa().click(); for (let i = 0; i < 5; i++) await tick();
  const folha = raiz.porClasse("met-det")[0];
  assert.ok(folha, "a folha abriu");
  assert.match(texto(folha), /Proteína/); assert.match(texto(folha), /O que você comeu\?/);
  assert.equal(folha.todos().filter((e) => e.tagName.toLowerCase() === "a").length, 0, "#525 a folha é curta: sem link para outra tela");
  assert.equal(raiz.porClasse("met-ic").length >= 2, true, "#525 o ícone vai na pastilha (no box e na folha)");
  const campo = folha.todos().find((e) => e.tagName.toLowerCase() === "input")!;
  campo.value = "2 ovos"; campo.dispatch("input"); await tick();
  const antes = M.S.food.length;
  const form = raiz.porClasse("met-det-reg")[0];
  form.dispatch("Submit" in form.ouvintes ? "Submit" : "submit"); await tick(); // o Preact usa o nome do DOM quando o DOM mínimo não tem onsubmit
  assert.equal(M.S.food.length, antes + 1, "entrou na Comida");
  assert.equal(M.H.view.comida.hoje.logged, true);
  assert.match(caixa().getAttribute("aria-label")!, /^Proteína: \d+ g hoje\./);
  M.render(null, raiz);
});

test("água num dia sem checkout: a resposta de álcool já dada segue junto (não vira 'sem resposta'); o checkout em branco apagaria", async () => {
  const dia = "2026-12-10", outro = "2026-12-11";
  M.responderAlcool(dia, false); M.responderAlcool(outro, false);
  corpos.length = 0;
  const novo = M.aguaNoCheckout(undefined, M.emptyCheckout(dia), { resposta: M.respostaAlcool(dia), dia: M.alcoolNoDia(dia)?.alcohol });
  M.saveCheckout(novo); await tick(); await tick();
  assert.equal(M.respostaAlcool(dia), false);
  assert.equal(M.alcoolNoDia(dia)?.alcohol, false);
  const put = corpos.find((c) => c.method === "PUT" && c.path === `/api/checkout/${dia}`);
  assert.ok(put, `PUT do checkout: ${JSON.stringify(corpos.map((c) => c.path))}`);
  assert.equal(put!.body.waterMl, 250); assert.equal(put!.body.alcohol, false);
  // o jeito ingênuo (checkout em branco + água) zera a resposta: é isso que a regra evita
  M.saveCheckout({ ...M.emptyCheckout(outro), waterMl: 250 });
  assert.equal(M.respostaAlcool(outro), null);
});
