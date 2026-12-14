// #425 A conversa da Comida na tela: claro entra já (com Desfazer), vago vira prévia com Registrar e Ajustar, "não lanchei" conta 0,
// cartão com anel e rótulo da proporção escritos, editar dentro do cartão, Apagar com 2º toque. Dados fictícios.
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
  export { foodRows, NAOCOMI, DIET } from "./src/lib/store/regras.ts";
  export { pendentes, desfazerItem, itemAtual, efetivarNaSaida } from "./src/lib/conversa/index.tsx";
  export { Folha, setSheetRerender } from "./src/lib/folha/index.tsx";
  export { h, render } from "preact";`;
let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-425-")), out = join(dir, "m.mjs");
  try {
    await build({ stdin: { contents: EXPORTS, resolveDir: join(import.meta.dirname, ".."), loader: "ts" }, bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out,
      jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"] });
    M = await import(pathToFileURL(out).href);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
const tick = () => new Promise((r) => setTimeout(r, 5));
const botao = (r: No, t: string) => r.todos().find((e) => e.localName === "button" && texto(e) === t);
const porRotulo = (r: No, t: string) => r.todos().find((e) => e.getAttribute("aria-label") === t);
async function montar() {
  const r = document.createElement("div") as unknown as No;
  const render = () => M.render(M.h("div", {}, M.h(M.Conversa, { dia: M.today }), M.h(M.Folha, { tick: 0 })), r);
  M.setSheetRerender(render); render();
  for (let i = 0; i < 12; i++) await tick(); // o dicionário de porções carrega com a tela
  return r;
}
async function conversa(t: string) {
  M.S.ui.foodDraft = t;
  const r = await montar();
  { const f = r.todos().find((e) => e.localName === "form")!; f.dispatch(f.ouvintes.submit ? "submit" : "Submit"); }
  for (let i = 0; i < 10; i++) await tick();
  return r;
}

test("claro entra já com anel e rótulo escritos, e o Desfazer tira de volta", async () => {
  M.S.food = [];
  const r = await conversa("3 ovos");
  assert.equal(M.foodRows().length, 1, "o que está claro entra sem pedir");
  assert.match(texto(r), /das kcal vêm da proteína/);
  assert.ok(r.todos().some((e) => e.getAttribute("role") === "img" && /das kcal vêm da proteína|Sem calorias/.test(e.getAttribute("aria-label") ?? "")), "anel com o rótulo no aria-label");
  assert.equal(M.pendentes(), 1, "Desfazer por 5 s na fila");
  chamadas.length = 0;
  M.desfazerItem(M.itemAtual().id);
  assert.equal(M.foodRows().length, 0);
  for (let i = 0; i < 6; i++) await tick();
  assert.deepEqual(chamadas.filter((c) => c.method !== "GET"), [], "Desfazer dentro do prazo não manda POST nem DELETE (nada saiu antes)");
});

test("sem Desfazer o registro sai uma vez só (aba fechando), com o texto e a refeição, e a conta é a de quem pediu", async () => {
  M.S.food = []; chamadas.length = 0;
  await conversa("2 ovos");
  assert.equal(chamadas.filter((c) => c.method === "POST").length, 0, "durante o prazo o servidor não sabe do registro");
  M.efetivarNaSaida();
  const posts = chamadas.filter((c) => c.method === "POST" && c.path === "/api/food");
  assert.equal(posts.length, 1);
  assert.equal(posts[0].body.text, "2 ovos");
});

test("a regra \"Pedir aprovação\" da pessoa vale: Sempre pede prévia, Nunca registra até a porção vaga", async () => {
  M.DIET.loaded = true;
  try {
    M.S.food = []; M.DIET.aprovacao = "sempre";
    const r = await conversa("3 ovos");
    assert.equal(M.foodRows().length, 0, "Sempre: nem o claro entra sem toque");
    assert.ok(botao(r, "Registrar"));
    M.S.food = []; M.DIET.aprovacao = "nunca";
    await conversa("um pouco de arroz com frango");
    assert.equal(M.foodRows().length, 1, "Nunca: registra direto, até o vago");
  } finally { M.DIET.loaded = false; M.DIET.aprovacao = "sempre"; }
});

test("\"não jantei ontem\" marca o jantar de ontem, não o de hoje", async () => {
  M.S.food = []; M.NAOCOMI.list = [];
  await conversa("Não jantei ontem");
  const ontem = new Date(Date.parse(`${M.today}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);
  assert.deepEqual(M.NAOCOMI.list, [{ date: ontem, meal: "jantar" }]);
});

test("prévia: informar só kcal com o texto trocado não conserva a proteína do texto antigo", async () => {
  M.S.food = [];
  const r = await conversa("um pouco de arroz com frango");
  await botao(r, "Ajustar")!.click(); await tick();
  const ta = r.todos().find((e) => e.getAttribute("id")?.startsWith("ed-text-"))!; ta.value = "3 ovos"; ta.dispatch("input"); await tick();
  const k = r.todos().find((e) => e.getAttribute("id")?.startsWith("ed-kcal-"))!; k.value = "400"; k.dispatch("input"); await tick();
  await botao(r, "Registrar")!.click(); for (let i = 0; i < 4; i++) await tick();
  const f = M.foodRows()[0];
  assert.equal(f.kcal, 400);
  assert.ok(f.prot > 10 && f.prot < 30, `a proteína vem dos ovos (${f.prot} g), não do arroz com frango`);
});

test("prévia com parte desconhecida mostra o que ficou de fora", async () => {
  M.S.food = [];
  const r = await conversa("3 ovos e zorbito");
  assert.match(texto(r), /Não reconheci: zorbito/);
  assert.equal(M.foodRows().length, 0);
});

test("porção vaga vira prévia com Registrar e Ajustar; nada entra antes do toque", async () => {
  M.S.food = [];
  const r = await conversa("um pouco de arroz com frango");
  assert.equal(M.foodRows().length, 0);
  assert.ok(botao(r, "Registrar") && botao(r, "Ajustar"));
  await botao(r, "Registrar")!.click(); for (let i = 0; i < 4; i++) await tick();
  assert.equal(M.foodRows().length, 1);
});

test("\"não lanchei\" marca não comi (conta 0) e não registra comida", async () => {
  M.S.food = []; M.NAOCOMI.list = [];
  await conversa("Não lanchei");
  assert.equal(M.foodRows().length, 0);
  assert.deepEqual(M.NAOCOMI.list.map((n: { meal: string }) => n.meal), ["lanche"]);
});

test("editar no próprio cartão e Apagar só no 2º toque", async () => {
  M.S.food = [{ id: "a", date: M.today, text: "arroz", meal: "almoco", kcal: 300, prot: 6, source: "local", confidence: null }];
  const r = await montar();
  await porRotulo(r, "Editar: arroz")!.click(); await tick();
  assert.ok(botao(r, "Salvar") && botao(r, "Salvar como refeição"));
  await botao(r, "Apagar")!.click(); await tick();
  assert.equal(M.foodRows().length, 1, "1º toque só pede confirmação");
  await botao(r, "Confirmar: apagar")!.click(); await tick();
  assert.equal(M.foodRows().length, 0);
});
