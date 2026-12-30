import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";
import { sugerirBebida } from "../src/screens/comida/bebida-regras.ts";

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
  const dir = mkdtempSync(join(tmpdir(), "ciclo-197-"));
  const out = join(dir, "m.mjs");
  try {
    await build({
      stdin: {
        contents: `export { CheckoutCard } from "./src/screens/diario/checkout.tsx";
          export { Conversa } from "./src/screens/comida/registro.tsx";
          export { Recap } from "./src/screens/diario/recap.tsx";
          export { Saude } from "./src/screens/diario/saude.tsx";
          export { D, loadDiario, bootDiario, saveRecap } from "./src/lib/diario/estado.ts";
          export { adicionarBebida, editarBebida, foodRows, alcoolNoDia } from "./src/lib/store/regras.ts";
          export { carregarEvolucao } from "./src/screens/evolucao/estado.ts";
          export { S, today } from "./src/lib/store/index.ts";
          export { Folha, setSheetRerender } from "./src/lib/folha/index.tsx";
          export { efetivarNaSaida } from "./src/lib/conversa/index.tsx";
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
/** #629 A Folha baixa o movimento (./movimento.ts) 300 ms depois de montar: sem esperar, o caminho do fechar dependia da velocidade
 *  da máquina. Pronto = o arrasto já ouve a folha; o limite só evita ficar preso se isso nunca acontecer. */
async function folhaPronta(r: No) {
  for (const fim = Date.now() + 30_000; !r.porClasse("sheet")[0]?.ouvintes.touchstart?.length; await tick())
    assert.ok(Date.now() < fim, "o movimento da folha não ficou pronto");
}
async function montar(Componente: unknown, props = {}) {
  const r = document.createElement("div") as unknown as No;
  let tick = 0;
  const render = () => M.render(M.h("div", {}, M.h(Componente, props), M.h(M.Folha, { tick: tick++ })), r);
  M.setSheetRerender(render);
  render();
  await folhaPronta(r);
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

test("sugestões por texto livre identificam os presets sem confundir outros alimentos", () => {
  for (const nome of ["vodka", "gin", "whisky", "CACHAÇA"]) assert.equal(sugerirBebida(`Uma porção de ${nome}`), "destilado");
  assert.equal(sugerirBebida("cervejas"), "cerveja");
  assert.equal(sugerirBebida("vinho"), "vinho");
  assert.equal(sugerirBebida("drink"), "outra");
  assert.equal(sugerirBebida("vinagre com água e gengibre"), null);
});

test("checkout usa sim/não, preserva a resposta explícita e registra a quantidade pelo atalho", async () => {
  chamadas.length = 0;
  const d = M.today;
  diario = { checkins: [], checkouts: [{ date: d, waterMl: 2000, alcohol: true, alcoholReported: false }], exams: [], reminder: {},
    alcool: [{ date: d, alcohol: true, ml: 100, kcal: 221, estimado: true }] };
  M.D.sel = d;
  await M.loadDiario();
  const r = await montar(M.CheckoutCard), seg = porAtributo(r, "aria-label", "Bebeu álcool?");
  assert.equal(botao(seg, "sim")?.getAttribute("aria-pressed"), "true");
  assert.match(texto(r), /100 ml · 221 kcal · estimativa/);
  assert.doesNotMatch(texto(r), /doses/);
  await clicar(botao(r, "Atualizar checkout"));
  assert.equal(chamadas.find(c => c.path.startsWith("/api/checkout/"))?.body.alcohol, false);
  assert.equal(chamadas.find(c => c.path.startsWith("/api/checkout/"))?.body.waterMl, 2000);

  await clicar(botao(r, "Adicionar outra bebida")); // #527 com bebida já contada, o atalho vira "Adicionar outra bebida" (preview d04)
  await preencher(r, "bebida-texto", "Cerveja fictícia");
  assert.equal(porAtributo(r, "id", "bebida-ml").value, "350");
  assert.equal(porAtributo(r, "id", "bebida-teor").value, "5");
  await clicar(porAtributo(r.porClasse("sheet")[0], "aria-label", "Aumentar multiplicador"));
  await preencher(r, "bebida-teor", "4,5");
  await enviarBebida(r);
  assert.deepEqual(chamadas.find(c => c.method === "POST" && c.path === "/api/food")?.body,
    { date: d, text: "Cerveja fictícia", bebida: true, ml: 700, teor: 4.5 });
  const saude = await montar(M.Saude);
  assert.match(texto(saude), /Álcool800 ml · 395 kcal · estimativa1 dia/);
});

test("recap consolida a bebida nova com as existentes, preserva o registro anterior e aceita ml sem teor", async () => {
  chamadas.length = 0;
  const d = M.today;
  const alcool = [{ date: d, alcohol: true, ml: 150, kcal: 64, estimado: false }];
  const anteriores = [{ id: "comida", bebidaDiario: false, ml: 100, teor: 12, kcal: 64 }, { id: "recap", bebidaDiario: true, ml: 50, teor: null, kcal: null }]
    .map(f => ({ ...f, date: d, text: "Bebida de teste", bebida: true, meal: null, prot: 0, source: "local", confidence: null }));
  comida = { entries: anteriores, alcool };
  diario = { checkins: [], checkouts: [], exams: [], alcool, reminder: { recap: { from: d, to: d, kind: "semana" } } };
  await M.loadDiario();
  const r = await montar(M.Recap);
  await clicar(botao(r, "Próximo")); // sono
  const seg = r.todos().find(e => e.getAttribute("aria-label")?.startsWith("Bebeu álcool"))!;
  assert.equal(botao(seg, "não")?.getAttribute("aria-pressed"), "false");
  assert.equal(botao(seg, "sim")?.getAttribute("aria-pressed"), "true");
  assert.match(texto(r), /150 ml · 64 kcal/);
  await clicar(botao(r, "Registrar quantidade (opcional)"));
  await clicar(botao(r, "Outra"));
  await enviarBebida(r);
  assert.match(texto(r), /Informe o volume total/);
  await preencher(r, "bebida-ml", "50");
  await enviarBebida(r);
  assert.match(texto(r), /200 ml · 64 kcal/);
  assert.equal(chamadas.some(c => c.method === "POST"), false);
  assert.equal(M.D.checkouts[d], undefined);
  await clicar(botao(r, "Próximo"));
  if (botao(r, "Pular")) await clicar(botao(r, "Pular")); // comida, quando faltou
  await clicar(botao(r, "Concluir"));
  const salvo = chamadas.find(c => c.method === "POST" && c.path === "/api/diario/recap")!;
  const id = salvo.body.dias[0].bebidasAdicionar[0].id;
  assert.match(id, /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/);
  assert.deepEqual(salvo.body.dias, [{ date: d, alcohol: true, bebidasAdicionar: [{ id, ml: 50, teor: null }] }]);
  assert.deepEqual(M.foodRows().filter((f: { bebida: boolean }) => f.bebida).map((f: { id: string }) => f.id), ["comida", "recap", id]);
  comida = { entries: [] };
});

test("Registrar abre a sugestão de bebida e oferece salvar o texto como comida", async () => {
  chamadas.length = 0;
  M.S.ui.foodDraft = "1 taça de vinho";
  const r = await montar(M.Conversa, { dia: M.today });
  await enviarBebida(r); // o composer envia pelo submit do formulário
  assert.equal(porAtributo(r, "id", "bebida-ml").value, "150");
  assert.equal(porAtributo(r, "id", "bebida-teor").value, "12");
  assert.equal(chamadas.some(c => c.method === "POST" && c.path === "/api/food"), false);
  await clicar(botao(r, "Registrar como comida"));
  M.efetivarNaSaida(); // o registro tem Desfazer de 5 s: o envio sai no fim do prazo (aqui, forçado como a aba fechando)
  const post = chamadas.find(c => c.method === "POST" && c.path === "/api/food")!;
  assert.equal(post.body.text, "1 taça de vinho");
  assert.equal(post.body.bebida, undefined);
});

test("Evolução da demo lê o mesmo dia de álcool e reflete edição mesmo com a série em cache", async () => {
  const busca = location.search;
  let demo: any;
  try { location.search = "?demo"; demo = await carregarWeb(); } finally { location.search = busca; }
  const base = await demo.carregarEvolucao("semana");
  assert.equal(base.ok, true);
  const mlBase = base.view.saude.alcoolMl.valor ?? 0, diasBase = base.view.saude.alcoolDias.valor;
  demo.adicionarBebida(demo.today, "Vinho fictício", { ml: 150, teor: 12 });
  const adicionado = await demo.carregarEvolucao("semana");
  assert.equal(adicionado.view.saude.alcoolMl.valor, mlBase + 150);
  assert.equal(adicionado.view.saude.alcoolDias.valor, diasBase + 1);
  const bebida = demo.foodRows().find((f: { text: string }) => f.text === "Vinho fictício");
  demo.editarBebida(bebida, bebida.text, { ml: 50, teor: null });
  const editado = await demo.carregarEvolucao("semana");
  assert.equal(editado.view.saude.alcoolMl.valor, mlBase + 50);
  assert.equal(editado.view.saude.alcoolDias.valor, diasBase + 1);
});

test("#223 demo: dose legada do checkout vira bebida do diário uma vez e a regravação do recap não conta de novo", async () => {
  const busca = location.search;
  const dia = "2026-11-09"; // fora da janela do seed: só a dose legada existe
  localStorage.setItem("ciclo:v2:demo:diario", JSON.stringify({ checkins: {}, exams: [], reminder: {},
    checkouts: { [dia]: { date: dia, trained: false, cardio: null, waterMl: null, alcohol: 2, smoke: null, smokeQty: null, caffeineLate: null, mood: null, sleptWell: null, note: null } } }));
  let demo: any;
  try { location.search = "?demo"; demo = await carregarWeb(); } finally { location.search = busca; }
  await demo.bootDiario();
  const legadas = demo.foodRows().filter((f: any) => f.date === dia && f.bebida);
  assert.equal(legadas.length, 1);
  assert.deepEqual([legadas[0].bebidaDiario, legadas[0].estimado, legadas[0].ml, legadas[0].teor], [true, true, 100, 40]);
  assert.equal(demo.alcoolNoDia(dia).ml, 100);
  const id = "11111111-1111-4111-8111-111111111111";
  const recap = { from: dia, to: dia, dias: [{ date: dia, alcohol: true, bebidasAdicionar: [{ id, ml: 50, teor: null }] }] };
  await demo.saveRecap(recap);
  await demo.saveRecap(recap); // reenvio do mesmo recap
  await demo.bootDiario();
  assert.equal(demo.foodRows().filter((f: any) => f.date === dia && f.bebida).length, 2);
  assert.equal(demo.alcoolNoDia(dia).ml, 150, "a dose legada (100) e o recap (50) contam uma vez cada");
});

test("#304 demo: a migração reiniciada com bebida do recap já migrada não dobra a dose do checkout", async () => {
  const busca = location.search;
  const dia = "2026-11-08";
  const checkout = { date: dia, trained: false, cardio: null, waterMl: null, alcohol: 2, smoke: null, smokeQty: null, caffeineLate: null, mood: null, sleptWell: null, note: null };
  const iniciar = async (linha: Record<string, unknown>) => {
    localStorage.setItem("ciclo:v2:demo:diario", JSON.stringify({ checkins: {}, exams: [], reminder: {}, checkouts: { [dia]: { ...checkout } } }));
    let demo: any;
    try { location.search = "?demo"; demo = await carregarWeb(); } finally { location.search = busca; } // módulo novo: demoCarregando zerado
    demo.S.food = [{ id: "bebida-x", date: dia, text: "Bebida", prot: 0, meal: null, source: "local", confidence: null, ...linha }];
    await demo.bootDiario();
    return demo;
  };
  const confere = (demo: any, ml: number) => {
    const linhas = demo.foodRows().filter((f: any) => f.date === dia && f.bebida);
    assert.deepEqual(linhas.map((f: any) => [f.id, f.ml]), [["bebida-x", ml]], "uma só linha, com a quantidade na bebida-x");
    assert.equal(demo.D.checkouts[dia].alcohol, true, "o checkout numérico virou booleano");
    assert.equal(demo.alcoolNoDia(dia).ml, ml);
  };
  try {
    // recap antigo ainda sem quantidade: recebe a dose uma vez
    confere(await iniciar({ kcal: null }), 100);
    // mesma bebida já migrada (ml 50) e checkout ainda numérico: nem soma nem sobrescreve
    confere(await iniciar({ kcal: 221, bebida: true, bebidaDiario: true, estimado: true, ml: 50, teor: 40 }), 50);
  } finally { localStorage.removeItem("ciclo:v2:demo:diario"); }
});
