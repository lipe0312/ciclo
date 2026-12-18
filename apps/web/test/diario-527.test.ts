// #527 Diário fiel ao preview: a água vazia não grava a média ao salvar; o "Pronto" do cardio não apaga o que mudou com a folha aberta.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#diario");
Object.assign(globalThis, { window: globalThis });
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });
const chamadas: { method: string; path: string; body: any }[] = [];
let diario: unknown;
let comida: unknown = { entries: [] };
globalThis.fetch = async (path, init = {}) => {
  chamadas.push({ method: init.method ?? "GET", path: String(path), body: init.body ? JSON.parse(String(init.body)) : null });
  if (String(path).startsWith("/api/diario?")) return Response.json(diario);
  if (String(path).startsWith("/api/food-items")) return Response.json({ itens: [] });
  if (String(path).startsWith("/api/food?")) return Response.json(comida);
  if (String(path) === "/api/diario/recap") return Response.json(null);
  return Response.json({ ok: true });
};

let M: any;
before(async () => { M = await carregarWeb(); });

async function carregarWeb() {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-527-"));
  const out = join(dir, "m.mjs");
  try {
    await build({
      stdin: {
        contents: `export { CheckoutCard } from "./src/screens/diario/checkout.tsx";
          export { Saude } from "./src/screens/diario/saude.tsx";
          export { D, loadDiario, bootDiario, saveRecap } from "./src/lib/diario/estado.ts";
          export { adicionarBebida, editarBebida, foodRows, alcoolNoDia } from "./src/lib/store/regras.ts";
          export { S, today } from "./src/lib/store/index.ts";
          export { Folha, setSheetRerender } from "./src/lib/folha/index.tsx";
          export { h, render } from "preact";`,
        resolveDir: join(import.meta.dirname, ".."), loader: "ts",
      },
      bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out,
      jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
    });
    return await import(pathToFileURL(out).href);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const tick = () => new Promise(r => setTimeout(r, 5));
const botao = (r: No, t: string) => r.todos().find(e => e.localName === "button" && texto(e) === t);
const porAtributo = (r: No, nome: string, valor: string) => r.todos().find(e => e.getAttribute(nome) === valor)!;
function montar(Componente: unknown, props = {}) {
  const r = document.createElement("div") as unknown as No;
  let tick = 0;
  const render = () => M.render(M.h("div", {}, M.h(Componente, props), M.h(M.Folha, { tick: tick++ })), r);
  M.setSheetRerender(render);
  render();
  return r;
}
async function clicar(b: No | undefined) { assert.ok(b); b.click(); await tick(); }
async function preencher(r: No, id: string, v: string) {
  const campo = porAtributo(r, "id", id); campo.value = v; campo.dispatch("input"); await tick();
}
async function enviarBebida(r: No) {
  const f = r.todos().find(e => e.localName === "form")!;
  f.dispatch(f.ouvintes.submit ? "submit" : "Submit");
  await tick();
}


const ontem = (n: number) => new Date(Date.parse(`${M.today}T12:00:00Z`) - n * 864e5).toISOString().slice(0, 10);
const put = () => chamadas.find((c) => c.method === "PUT" && c.path.startsWith("/api/checkout/"));

test("água vazia: salvar o checkout NÃO grava a média sugerida (só entra se tocar em Usar a média ou ajustar)", async () => {
  chamadas.length = 0;
  diario = { checkins: [], checkouts: [1, 2, 3].map((n) => ({ date: ontem(n), waterMl: 2000, trained: false })), exams: [], reminder: {}, alcool: [] };
  M.D.sel = M.today;
  await M.loadDiario();
  const r = montar(M.CheckoutCard);
  assert.match(texto(r), /Usar a média · 2 L/);
  await clicar(botao(r, "Salvar checkout"));
  assert.ok(put(), "não salvou");
  assert.equal(put()!.body.waterMl ?? null, null, "gravou a média sem a pessoa tocar");
  chamadas.length = 0;
  const r2 = montar(M.CheckoutCard);
  await clicar(botao(r2, "Usar a média · 2 L"));
  await clicar(botao(r2, "Atualizar checkout") ?? botao(r2, "Salvar checkout"));
  assert.equal(put()!.body.waterMl, 2000, "tocou em Usar a média e o valor não foi");
});
