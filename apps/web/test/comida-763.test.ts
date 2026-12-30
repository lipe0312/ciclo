// #763 Na tela: cadastrar o alimento que o app não conhece, "você quis dizer?" (só troca com toque), origem do número e
// nome do alimento sempre como texto (nunca HTML). Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#comida");
Object.assign(globalThis, { window: globalThis });
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });
const chamadas: { method: string; path: string; body?: any }[] = [];
globalThis.fetch = async (path, init = {}) => {
  chamadas.push({ method: init.method ?? "GET", path: String(path), body: init.body ? JSON.parse(String(init.body)) : undefined });
  if (String(path).startsWith("/api/food?")) return Response.json({ entries: [] });
  return Response.json({ ok: true });
};
const EXPORTS = `export { Conversa } from "./src/screens/comida/registro.tsx";
  export { S, today } from "./src/lib/store/index.ts";
  export { foodRows, FOODBASE } from "./src/lib/store/regras.ts";
  export { BaseAlimentos } from "./src/screens/comida/base.tsx";
  export { Folha, setSheetRerender, closeSheet } from "./src/lib/folha/index.tsx";
  export { h, render } from "preact";`;
let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-763-")), out = join(dir, "m.mjs");
  try {
    await build({ stdin: { contents: EXPORTS, resolveDir: join(import.meta.dirname, ".."), loader: "ts" }, bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out,
      jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"] });
    M = await import(pathToFileURL(out).href);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
const tick = () => new Promise((r) => setTimeout(r, 5));
const esperar = async () => { for (let i = 0; i < 12; i++) await tick(); };
const botao = (r: No, t: string) => r.todos().find((e) => e.localName === "button" && texto(e).includes(t));
async function montar() {
  const r = document.createElement("div") as unknown as No;
  const render = () => M.render(M.h("div", {}, M.h(M.Conversa, { dia: M.today }), M.h(M.Folha, { tick: 0 })), r);
  M.setSheetRerender(render); render();
  await esperar();
  return r;
}
async function enviar(t: string) {
  M.S.ui.foodDraft = t;
  const r = await montar();
  const f = r.todos().find((e) => e.localName === "form")!; f.dispatch(f.ouvintes.submit ? "submit" : "Submit");
  await esperar();
  return r;
}
const digitar = (r: No, id: string, v: string) => {
  const e = r.todos().find((x) => x.getAttribute("id") === id)! as any;
  e.value = v; e.dispatch(e.ouvintes.input ? "input" : "Input");
};

test("erro de digitação: oferece o parecido e só troca com o toque, numa prévia que ainda não registrou", async () => {
  M.S.food = [];
  const r = await enviar("arros");
  assert.equal(M.foodRows().length, 0);
  assert.ok(botao(r, "Você quis dizer “arroz”?"), texto(r));
  botao(r, "Você quis dizer “arroz”?")!.click(); await esperar();
  assert.ok(botao(r, "Ajustar") && botao(r, "Registrar"), "vira prévia do texto corrigido");
  assert.equal(M.foodRows().length, 0, "confirmar a palavra não registra sozinho");
});

test("cadastrar o alimento não reconhecido: grava na base, passa a reconhecer e o nome é sempre texto", async () => {
  M.S.food = []; M.FOODBASE.itens = []; chamadas.length = 0;
  const r = await enviar("coxinha");
  botao(r, "Cadastrar alimento")!.click(); await esperar();
  digitar(r, "pr-nome", "Coxinha <img src=x onerror=alert(1)>");
  digitar(r, "pr-kcal", "260"); digitar(r, "pr-prot", "9");
  botao(r, "Salvar")!.click(); await esperar();
  const put = chamadas.find((c) => c.method === "PUT" && c.path.startsWith("/api/food-items/meu-"));
  assert.ok(put, JSON.stringify(chamadas));
  assert.deepEqual([put.body.kcal, put.body.prot, put.body.carb, put.body.g], [260, 9, null, null]);
  assert.equal(M.FOODBASE.itens.length, 1);
  assert.equal(r.todos().filter((e) => e.localName === "img").length, 0, "o nome não vira elemento");
});

test("valores escritos: o cartão diz que o número é da pessoa, nunca '≈ estimativa'", async () => {
  M.S.food = []; M.FOODBASE.itens = [];
  const r = await enviar("coxinha 250 kcal 8 g de proteína");
  assert.equal(M.foodRows().length, 1);
  assert.equal(M.foodRows()[0].kcal, 250);
  assert.match(texto(r), /informado por você/);
  assert.doesNotMatch(texto(r), /≈ estimativa/);
});

test("quantidade acima do limite não entra sozinha: prévia pede para conferir", async () => {
  M.S.food = [];
  const r = await enviar("20 ovos");
  assert.equal(M.foodRows().length, 0);
  assert.match(texto(r), /Confira a quantidade: ovo/i);
  assert.match(texto(r), /20 ovos/);
});

test("Alimentos: o que o rótulo não disse não aparece como 0 g", () => {
  const r = document.createElement("div") as unknown as No;
  M.FOODBASE.itens = [{ key: "meu-abc123", nome: "Barra", curto: "Barra", termos: ["barra"], kcal: 317, prot: 33, carb: 0, gord: 0, fonte: "usuario", usos: 0, unidades: [{ nome: "porção", g: 60, semCarb: true, semGord: true }] }];
  M.render(M.h(M.BaseAlimentos, {}), r);
  const linha = r.todos().find((e) => e.localName === "button" && texto(e).includes("Barra"))!;
  assert.match(texto(linha), /190 kcal/);
  assert.doesNotMatch(texto(linha), /carbo|gord/);
});
