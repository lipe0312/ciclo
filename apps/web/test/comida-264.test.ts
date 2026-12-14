// #264 front da estimativa do recap: bebida sozinha não preenche a refeição (tela e demo) e o PUT recusado (409: o jantar
// real trocou a estimativa em outro aparelho) desfaz a edição, não anuncia sucesso e recarrega o dia. Dados fictícios.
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
const chamadas: { method: string; path: string; body: any }[] = [];
let diario: unknown = { checkins: [], checkouts: [], exams: [], alcool: [], reminder: {} };
let comida: unknown = { entries: [] };
let put: { status: number; body: unknown } = { status: 200, body: { ok: true } };
globalThis.fetch = async (path, init = {}) => {
  const method = init.method ?? "GET";
  chamadas.push({ method, path: String(path), body: init.body ? JSON.parse(String(init.body)) : null });
  if (String(path).startsWith("/api/diario?")) return Response.json(diario);
  if (String(path).startsWith("/api/food-items")) return Response.json({ itens: [] });
  if (String(path).startsWith("/api/food?")) return Response.json(comida);
  if (method === "PUT" && String(path).startsWith("/api/food/")) return Response.json(put.body, { status: put.status });
  return Response.json({ ok: true });
};

const EXPORTS = `export { Conversa } from "./src/screens/comida/registro.tsx";
  export { Recap } from "./src/screens/diario/recap.tsx";
  export { D, loadDiario, bootDiario, saveRecap } from "./src/lib/diario/estado.ts";
  export { foodRows, editFood } from "./src/lib/store/regras.ts";
  export { S, today } from "./src/lib/store/index.ts";
  export { Folha, setSheetRerender } from "./src/lib/folha/index.tsx";
  export { Toast } from "./src/lib/ui/index.tsx";
  export { setHttpErrorHandler } from "./src/lib/api/index.ts";
  export { h, render } from "preact";`;
async function carregarWeb() {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-264-"));
  const out = join(dir, "m.mjs");
  try {
    await build({
      stdin: { contents: EXPORTS, resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
      bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out,
      jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
    });
    return await import(pathToFileURL(out).href);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
let M: any;
before(async () => { M = await carregarWeb(); });

const tick = () => new Promise(r => setTimeout(r, 5));
const botao = (r: No, t: string) => r.todos().find(e => e.localName === "button" && texto(e) === t);
const porAtributo = (r: No, nome: string, valor: string) => r.todos().find(e => e.getAttribute(nome) === valor);
function montar(Componente: unknown, props = {}) {
  const r = document.createElement("div") as unknown as No;
  let n = 0;
  const render = () => M.render(M.h("div", {}, M.h(Componente, props), M.h(M.Folha, { tick: n++ }), M.h(M.Toast, {})), r);
  M.setSheetRerender(render);
  render();
  return r;
}
async function clicar(b: No | undefined) { assert.ok(b); b.click(); await tick(); }
const linha = (o: Record<string, unknown>) => ({ date: M.today, prot: 0, source: "local", confidence: null, bebida: false, kcal: 0, ...o });
const cerveja = () => linha({ id: "cerveja", text: "Cerveja", meal: "jantar", bebida: true, ml: 350, teor: 5, kcal: 140 });

test("recap: cerveja sozinha no jantar não conta como jantar feito; o \"Não lembro\" do jantar aparece", async () => {
  const d = M.today;
  comida = { entries: [cerveja(), ...["cafe", "almoco", "lanche"].map((m) => linha({ id: m, text: "comida", meal: m, kcal: 400 }))] };
  diario = { checkins: [], checkouts: [], exams: [], alcool: [], reminder: { recap: { from: d, to: d, kind: "semana" } } };
  await M.loadDiario();
  M.S.food = (comida as { entries: unknown[] }).entries;
  const r = montar(M.Recap);
  await clicar(botao(r, "Próximo")); // sono
  await clicar(botao(r, "Próximo")); // álcool
  assert.ok(porAtributo(r, "id", `rc-${d}-jantar`), "o jantar está na lista do que faltou");
  assert.equal(porAtributo(r, "id", `rc-${d}-almoco`), undefined, "o almoço com prato não está");
  assert.ok(botao(r, "Não lembro"));
});

test("demo: o \"Não lembro\" do recap entra no jantar que só tem bebida, com a média sem a bebida", async () => {
  const busca = location.search;
  let demo: any;
  try { location.search = "?demo"; demo = await carregarWeb(); } finally { location.search = busca; }
  await demo.bootDiario();
  const dia = "2026-11-09";
  demo.S.food = [{ id: "b", date: dia, text: "Cerveja", meal: "jantar", bebida: true, kcal: 5000, prot: 0, source: "local", confidence: null }];
  await demo.saveRecap({ from: dia, to: dia, refeicoes: [{ date: dia, meal: "jantar", naoLembro: true }] });
  const est = demo.foodRows().filter((f: any) => f.date === dia && f.confidence === "estimativa");
  assert.equal(est.length, 1, "a estimativa foi inserida");
  assert.ok(est[0].kcal < 5000, "a cerveja não entrou na média do jantar");
});

test("PUT 409: desfaz a edição otimista, não anuncia \"Registro atualizado\" e recarrega o dia", async () => {
  const d = M.today, aviso: string[] = [];
  M.setHttpErrorHandler((m: string) => aviso.push(m));
  const nl = linha({ id: "nl", text: "Não lembro (estimativa)", meal: "jantar", kcal: 650, prot: 20, confidence: "estimativa" });
  const real = linha({ id: "real", text: "peixe", meal: "jantar", kcal: 650, prot: 40 });
  M.S.food = [{ ...nl }];
  comida = { entries: [{ ...nl }] }; // a tela aberta neste aparelho ainda mostra a estimativa
  const r = montar(M.Conversa, { dia: d, setDia: () => {} });
  for (let i = 0; i < 10; i++) await tick(); // carga da Comida que a tela dispara
  await clicar(porAtributo(r, "aria-label", "Editar: Não lembro (estimativa)"));
  const prot = porAtributo(r, "id", "ed-prot-nl")!; prot.value = "25"; prot.dispatch("input"); await tick();
  // enquanto isso, outro aparelho registrou o jantar real: o servidor recusa e já não mostra a estimativa trocada
  comida = { entries: [real] };
  put = { status: 409, body: { error: "Essa estimativa já foi trocada pelo registro da refeição.", msg_humana: true } };
  chamadas.length = 0;
  await clicar(botao(r, "Salvar"));
  const recarga = (c: { method: string; path: string }) => c.method === "GET" && c.path === `/api/food?from=${d}&to=${d}`;
  for (let i = 0; i < 40 && !chamadas.some(recarga); i++) await tick(); // a fila offline (flush) vem antes do PUT
  await tick();
  assert.ok(chamadas.some((c) => c.method === "PUT" && c.path === "/api/food/nl"), JSON.stringify(chamadas.map((c) => `${c.method} ${c.path}`)));
  assert.ok(chamadas.some(recarga), "recarregou o dia");
  assert.doesNotMatch(texto(r), /Registro atualizado/);
  assert.deepEqual(aviso, ["Essa estimativa já foi trocada pelo registro da refeição."]);
  assert.deepEqual(M.foodRows().filter((f: any) => f.date === d).map((f: any) => [f.id, f.prot]), [["real", 40]]);
  put = { status: 200, body: { ok: true } };
});

test("PUT aceito segue anunciando \"Registro atualizado\"", async () => {
  const d = M.today;
  M.S.food = [linha({ id: "x", text: "arroz", meal: "almoco", kcal: 300, prot: 6 })];
  comida = { entries: [...M.S.food] };
  put = { status: 200, body: { ok: true } };
  const r = montar(M.Conversa, { dia: d, setDia: () => {} });
  for (let i = 0; i < 10; i++) await tick();
  await clicar(porAtributo(r, "aria-label", "Editar: arroz"));
  const prot = porAtributo(r, "id", "ed-prot-x")!; prot.value = "8"; prot.dispatch("input"); await tick();
  await clicar(botao(r, "Salvar"));
  for (let i = 0; i < 40 && !/Registro atualizado/.test(texto(r)); i++) await tick();
  assert.match(texto(r), /Registro atualizado/);
  assert.equal(M.foodRows().find((f: any) => f.id === "x").prot, 8);
});
