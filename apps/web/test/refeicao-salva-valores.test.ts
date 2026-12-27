// "Salvar como refeição" guarda as calorias e a proteína que o cartão mostra (as corrigidas pela pessoa), e não uma conta nova pela tabela:
// sem isso, um prato que o app não conhece entrava sem kcal toda vez que o atalho era usado. Dados fictícios.
import { test, before, beforeEach } from "node:test";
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
let enviados: any[] = [];
globalThis.fetch = async (path, init) => {
  if (String(path) === "/api/meal-templates") enviados.push(JSON.parse(String(init!.body)));
  return String(path).startsWith("/api/food?") ? Response.json({ entries: [] }) : Response.json({ ok: true, id: "t-servidor" });
};
let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-salva-")), out = join(dir, "m.mjs");
  try {
    await build({ stdin: { contents: `export { Conversa } from "./src/screens/comida/registro.tsx"; export { S, today } from "./src/lib/store/index.ts";
      export { DIET, saveTemplate } from "./src/lib/store/regras.ts"; export { Folha, setSheetRerender } from "./src/lib/folha/index.tsx"; export { h, render } from "preact";`, resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
      bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"] });
    M = await import(pathToFileURL(out).href);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
beforeEach(() => { localStorage.clear(); enviados = []; M.DIET.templates = []; });
const espera = async (n = 12) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 5)); };
const botao = (r: No, t: string) => r.todos().find((e) => e.localName === "button" && (texto(e).includes(t) || String(e.getAttribute("aria-label") ?? "").includes(t)))!;
const campo = (r: No, id: string) => r.todos().find((e) => e.localName === "input" && String(e.getAttribute("id") ?? (e as any).id).startsWith(id))! as any;
const escrever = async (e: any, v: string) => { e.value = v; e.dispatch("input"); await espera(2); };
async function montar(linha: object) {
  M.S.food = [{ id: "f1", date: M.today, meal: "lanche", source: "local", confidence: null, ...linha }];
  const r = document.createElement("div") as unknown as No;
  const render = () => M.render(M.h("div", {}, M.h(M.Conversa, { dia: M.today }), M.h(M.Folha, { tick: 0 })), r);
  M.setSheetRerender(render); render(); await espera();
  return r;
}
async function salvarComo(r: No, nome: string) {
  botao(r, "Salvar como refeição").click(); await espera(3);
  await escrever(campo(r, "tpl-name"), nome);
  r.todos().filter((e) => e.localName === "button" && texto(e).trim() === "Salvar").at(-1)!.click(); await espera();
}

test("o valor já corrigido no registro vai para a refeição salva", async () => {
  const r = await montar({ text: "coxinha da padaria", kcal: 250, prot: 8 });
  botao(r, "Editar").click(); await espera(3);
  await salvarComo(r, "Coxinha");
  assert.deepEqual(enviados, [{ name: "Coxinha", text: "coxinha da padaria", meal: "lanche", kcal: 250, protein: 8 }]);
  assert.deepEqual(M.DIET.templates.map((t: any) => [t.kcal, t.prot]), [[250, 8]]);
});

test("o valor digitado na edição, ainda sem salvar o registro, também vai", async () => {
  const r = await montar({ text: "coxinha da padaria", kcal: null, prot: null });
  botao(r, "Editar").click(); await espera(3);
  await escrever(campo(r, "ed-kcal-"), "310"); await escrever(campo(r, "ed-prot-"), "9,5");
  await salvarComo(r, "Coxinha");
  assert.deepEqual([enviados[0].kcal, enviados[0].protein], [310, 9.5]);
});

test("sem valor nenhum, usa a mesma estimativa da tela; prato desconhecido fica sem número, não com zero", async () => {
  M.saveTemplate("Café", "2 ovos", "cafe"); M.saveTemplate("Mistério", "coxinha da padaria", null); await espera();
  assert.equal(enviados[0].kcal, 146);
  assert.deepEqual(enviados[1], { name: "Mistério", text: "coxinha da padaria", meal: null });
});

test("zero digitado é zero, não vira estimativa", async () => {
  const r = await montar({ text: "2 ovos", kcal: 146, prot: 12 });
  botao(r, "Editar").click(); await espera(3);
  await escrever(campo(r, "ed-prot-"), "0");
  await salvarComo(r, "Ovos");
  assert.deepEqual([enviados[0].kcal, enviados[0].protein], [146, 0]);
  assert.equal(M.DIET.templates[0].prot, 0);
});

test("texto trocado sem digitar valor: sai a estimativa do texto novo, não o total antigo", async () => {
  const r = await montar({ text: "coxinha da padaria", kcal: 250, prot: 8 });
  botao(r, "Editar").click(); await espera(3);
  const t = r.todos().find((e) => e.localName === "textarea")! as any;
  await escrever(t, "2 ovos");
  await salvarComo(r, "Ovos");
  assert.deepEqual([enviados[0].text, enviados[0].kcal], ["2 ovos", 146]);
});
