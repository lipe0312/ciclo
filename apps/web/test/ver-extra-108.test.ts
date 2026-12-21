// #108 Renderizado de verdade (Preact + DOM mínimo): o dia com treino salvo pelo Chat/MCP abre exatamente esse treino;
// o dia sem treino mostra "Gerar treino" (sem "Ver extra") e abrir a Semana/Hoje não gera nada: só GET. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#semana");
// a barra de abas do Treino mede e rola o <nav> (o DOM mínimo não tem layout): stubs só para não quebrar
const P = No.prototype as any;
Object.defineProperty(P, "classList", { configurable: true, get: () => ({ toggle() {}, add() {}, remove() {}, contains: () => false }) });
P.querySelector ??= () => null;
P.querySelectorAll ??= () => []; P.contains ??= () => false;
// o toque na faixa usa closest('.fx a[href^="#semana/dia/"]'): no DOM mínimo, o próprio <a> dentro de .fx
// o Carrossel mede os filhos do trilho num timer de scroll (onScroll do Hoje): sem layout, lista vazia basta
if (!("children" in P)) Object.defineProperty(P, "children", { configurable: true, get: () => [] });
P.addEventListener ??= () => {}; P.removeEventListener ??= () => {};
// a lista mede os filhos pelo layout (children/offsetLeft): sem layout, tudo 0 (antes quebrava de terça a domingo)
if (!("children" in P)) Object.defineProperty(P, "children", { configurable: true, get(this: No) { return this.childNodes.filter((c) => c.nodeType === 1); } });
P.closest ??= function (this: No) {
  let n: No | null = this.parentNode, dentro = false;
  for (; n; n = n.parentNode) if (n.className.split(/\s+/).includes("fx")) dentro = true;
  return this.tagName === "A" && (this.getAttribute("href") ?? "").startsWith("#semana/dia/") && dentro ? this : null;
};
const G = globalThis as any;
G.requestAnimationFrame ??= (f: () => void) => setTimeout(f, 0); G.cancelAnimationFrame ??= (t: number) => clearTimeout(t);
(document as any).querySelector ??= () => null; (document as any).querySelectorAll ??= () => [];
const chamadas: string[] = [];
let semana: unknown = null;
(globalThis as any).fetch = async (path: string, init: RequestInit = {}) => {
  chamadas.push(`${init.method ?? "GET"} ${path}`);
  if (init.method === "POST") return new Promise<Response>(() => {}); // o toque só precisa sair daqui (sem toast no DOM mínimo)
  if (path.startsWith("/api/week")) return Response.json({ week: semana });
  return Response.json({ ok: true });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-108-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { default as Semana } from "./src/screens/semana/index.tsx";
        export { Hero } from "./src/screens/hoje/topo.tsx";
        export { garantirSemana } from "./src/screens/semana/estado.ts";
        export { Folha, setSheetRerender, closeSheet } from "./src/lib/folha/index.tsx";
        export { S, C, today, monday } from "./src/lib/store/index.ts";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const tick = () => new Promise((r) => setTimeout(r, 5));
function montar(comp: unknown, props: Record<string, unknown> = {}) {
  const r = document.createElement("div") as unknown as No;
  let n = 0;
  const desenha = () => M.render(M.h("div", {}, M.h(comp, props), M.h(M.Folha, { tick: n++ })), r);
  M.setSheetRerender(desenha);
  desenha();
  return r;
}
/** A folha aberta (a tela e a folha são montadas juntas, como na casca do app). */
const folha = (r: No) => r.porClasse("sheet")[0];
const aberta = (r: No) => folha(r).className.split(/\s+/).includes("open");
const linhaDoDia = (r: No, re: RegExp) => r.porClasse("linha").find((e) => re.test(texto(e)))!;
const radio = (r: No, re: RegExp) => folha(r).porClasse("sem-radio").find((l) => re.test(texto(l)))!.todos().find((e) => e.tagName === "INPUT")!;
const doBotao = (n: No, re: RegExp) => n.todos().find((e) => e.tagName === "BUTTON" && re.test(texto(e)));
async function escolher(r: No, re: RegExp) { radio(r, re).dispatch("change"); await tick(); }
async function confirmar(r: No, re: RegExp) { const b = doBotao(folha(r), re); assert.ok(b, `botão ${re} na folha`); b.click(); await tick(); }
const botoes = (n: No) => n.todos().filter((e) => e.tagName === "BUTTON" || e.tagName === "A").map(texto);

/** Semana fictícia: hoje é dia livre e outro dia sem treino recebeu um treino salvo pelo Chat (via MCP). */
function montarSemana() {
  const C = M.C, dows = C.DOWS as string[], dates = C.weekDates(M.monday) as string[];
  const hoje = dates.indexOf(M.today);
  const outro = (hoje + 3) % 7;
  const treino = dows.filter((_, i) => i !== hoje && i !== outro).slice(0, 3);
  const ALL = C.EQUIPMENT.map((e: any) => e.id);
  const profile = { daysUsual: treino, daysTarget: 3, minutes: 60, priorities: ["ombro"], dayGym: {}, gyms: [{ id: "a1", equipment: ALL }] };
  const base = { weekStart: M.monday, today: M.today, sets: {}, attendance: {}, profile, targets: C.weeklyTargets(1, ["ombro"]) };
  const ref = C.planWeek(base).days.find((d: any) => d.plan)!.plan;
  const salvo = C.resumirDia({ ...ref, name: "Braços do Chat (fictício)", items: ref.items.slice(0, 2), why: ["motivo fictício"] });
  const inp = { ...base, fixed: { [dates[outro]]: { plan: salvo, source: "claude" } } };
  const v = C.weekView(inp, C.planWeek(inp));
  return { week: { ...v, version: 1, versions: [], progression: { changes: [], deload: { on: false, reason: null } } }, hoje: dates[hoje], outro: dates[outro], salvo };
}

test("dia sem treino: Gerar treino mora na folha do dia (toque na linha → escolher → Continuar) e abrir a Semana e o Hoje não gera nada", async () => {
  M.closeSheet();
  const s = montarSemana();
  semana = s.week; chamadas.length = 0;
  await M.garantirSemana(true); await tick();
  const lista = montar(M.Semana, { route: { screen: "semana", parts: [], query: {} } }); await tick();
  // #431 o cartão do topo da Hoje (no lugar do carrossel): hoje livre oferece Gerar treino, nunca um extra
  const hero = montar(M.Hero, { view: { comida: { hoje: { kcal: 0, prot: 0, logged: false }, metaKcal: 2200, metaProt: 140 } } }); await tick();
  assert.ok(botoes(hero).some((b) => /Gerar treino/.test(b)), "botão Gerar treino no dia livre da Hoje");
  assert.ok(!botoes(hero).some((b) => /Ver extra/.test(b)), "sem Ver extra");
  M.closeSheet();
  // #526 a Semana lista os 7 dias como Linha (uma ação: o toque); nada de botão de ação por dia
  assert.equal(lista.porClasse("linha").length, 7, "uma Linha por dia");
  assert.ok(!botoes(lista).some((b) => /Gerar treino|Ver extra/.test(b)), "a lista não tem botão de ação por dia");
  const det = montar(M.Semana, { route: { screen: "semana", parts: ["dia", s.hoje], query: {} } }); await tick();
  assert.match(texto(det), /Sem treino/);
  assert.ok(botoes(det).some((b) => /Gerar treino/.test(b)));
  assert.ok(chamadas.every((c) => c.startsWith("GET ")), `só leitura ao abrir: ${chamadas.join(", ")}`);
  assert.equal(M.S.ui.planSource === "semana" && M.S.plan?.name?.startsWith("Extra"), false, "o Hoje não recebe um extra calculado");

  // dia com treino não oferece Gerar treino; o dia livre oferece, e só o toque gera: POST na rota do dia
  const l2 = montar(M.Semana, { route: { screen: "semana", parts: [], query: {} } }); await tick();
  linhaDoDia(l2, /Braços do Chat/).click(); await tick();
  assert.ok(aberta(l2), "tocar na linha abre a folha do dia");
  assert.ok(!folha(l2).porClasse("sem-radio").some((l) => /Gerar treino/.test(texto(l))), "dia com treino não tem Gerar treino");
  M.closeSheet(); await tick();
  linhaDoDia(l2, /Dia livre/).click(); await tick();
  assert.ok(aberta(l2));
  assert.ok(chamadas.every((c) => c.startsWith("GET ")), "abrir a folha não grava");
  await escolher(l2, /Gerar treino/);
  await confirmar(l2, /^Continuar$/);
  assert.ok(chamadas.includes(`POST /api/week/day/${s.hoje}/gerar-treino`), chamadas.join(", "));
});

test("regressão: o dia com treino salvo pelo Chat abre exatamente esse treino (linha → folha → Ver o treino → detalhe com os mesmos exercícios)", async () => {
  M.closeSheet();
  const s = montarSemana();
  semana = s.week;
  await M.garantirSemana(true); await tick();
  const lista = montar(M.Semana, { route: { screen: "semana", parts: [], query: {} } }); await tick();
  const linha = linhaDoDia(lista, /Braços do Chat/);
  assert.ok(linha, "o dia salvo aparece como Linha com o nome do treino");
  linha.click(); await tick();
  assert.ok(aberta(lista), "tocar na linha abre a folha, não outra página");
  assert.notEqual(location.hash, `#semana/dia/${s.outro}`);
  await escolher(lista, /Ver o treino/);
  await confirmar(lista, /^Continuar$/);
  assert.equal(location.hash, `#semana/dia/${s.outro}`, "Ver o treino abre o detalhe do dia");
  const det = montar(M.Semana, { route: { screen: "semana", parts: ["dia", s.outro], query: {} } }); await tick();
  assert.match(texto(det), /Braços do Chat \(fictício\)/);
  assert.match(texto(det), /montado pelo Chat/);
  for (const it of s.salvo.items) assert.ok(texto(det).includes(it.nm), `${it.nm} no detalhe`);
  assert.equal(det.porClasse("sem-ex").length, s.salvo.items.length + s.salvo.prehab.length, "só os exercícios salvos");
});

test("#526 tocar no anel da faixa abre a folha do dia (não a página)", async () => {
  M.closeSheet();
  const s = montarSemana();
  semana = s.week;
  await M.garantirSemana(true); await tick();
  const lista = montar(M.Semana, { route: { screen: "semana", parts: [], query: {} } }); await tick(); await tick();
  const anel = lista.porClasse("fx-d").find((e) => (e.getAttribute("href") ?? "").endsWith(s.outro))!;
  assert.ok(anel, "anel do dia");
  const ev = lista.porClasse("sem-tela")[0].dispatch("click", { target: anel, button: 0 }); await tick();
  assert.ok(ev.defaultPrevented, "o toque no anel não navega");
  assert.ok(aberta(lista), "abre a folha do dia");
  assert.match(texto(folha(lista)), /Braços do Chat/);
});

test("#526 Trocar dia: o título diz o dia, o .pri é Confirmar troca e folga vira Confirmar folga (perigo)", async () => {
  M.closeSheet();
  const s = montarSemana();
  semana = s.week; chamadas.length = 0;
  await M.garantirSemana(true); await tick();
  const lista = montar(M.Semana, { route: { screen: "semana", parts: [], query: {} } }); await tick();
  doBotao(lista, /^Trocar dia$/)!.click(); await tick();
  assert.ok(aberta(lista));
  assert.match(texto(folha(lista)), /Trocar o (dia|treino) de hoje/, "hoje está livre: a troca age sobre hoje e diz isso");
  assert.ok(doBotao(folha(lista), /^Confirmar troca$/), "o botão primário se chama Confirmar troca");
  // o fluxo nunca termina sem ação: ao menos "Planejar"; "Trazer um treino" só aparece se há outro dia de treino ainda aberto
  // (a semana de teste depende do dia da semana de hoje: de sexta a domingo não sobra outro dia aberto)
  const temOutroAberto = (s.week.days as any[]).some((d) => d.date > M.today && d.date !== s.hoje && d.kind !== "folga" && d.status !== "feito");
  assert.ok(folha(lista).porClasse("sem-radio").length >= 1, "ao menos uma opção");
  assert.equal(folha(lista).porClasse("sem-radio").some((l) => /Trazer um treino/.test(texto(l))), temOutroAberto, "Trazer um treino só com outro dia aberto");
  // dia de folga/livre: Planejar o próprio dia continua disponível
  assert.ok(folha(lista).porClasse("sem-radio").some((l) => /Planejar treino|Treinar hoje/.test(texto(l))), "planejar o próprio dia");
  await escolher(lista, /Treinar hoje|Planejar treino/);
  await confirmar(lista, /^Confirmar troca$/);
  assert.ok(chamadas.includes(`POST /api/week/day/${s.hoje}`), chamadas.join(", "));

  // dia de treino: a opção de folga troca o botão para Confirmar folga e só ela grava
  M.closeSheet(); chamadas.length = 0; await tick();
  linhaDoDia(lista, /Braços do Chat/).click(); await tick();
  if (s.outro <= M.today) { // dia que já passou: a folha não oferece folga (nada a mudar além de presença e ver)
    assert.ok(!folha(lista).porClasse("sem-radio").some((l) => /Marcar folga/.test(texto(l))), "dia passado sem folga");
    return;
  }
  await escolher(lista, /Marcar folga/);
  assert.ok(!doBotao(folha(lista), /^Continuar$/), "com a folga escolhida o botão deixa de ser Continuar");
  const b = doBotao(folha(lista), /^Confirmar folga$/)!;
  assert.ok(b, "Confirmar folga");
  assert.match(b.className, /perigo/);
  assert.ok(chamadas.every((c) => c.startsWith("GET ")), "escolher a opção não grava");
  b.click(); await tick();
  assert.ok(chamadas.includes(`POST /api/week/day/${s.outro}`), chamadas.join(", "));
});

test("#435: a projeção mostra a primeira e a segunda vez, avisa quando só há uma e preserva extras na tabela", async () => {
  const { week } = montarSemana();
  semana = {
    ...week,
    projected: { done: { ombro: 12, biceps: 4 }, freq: { ombro: 3, biceps: 1 } },
    estimulos: { ombro: [3, 4, 5], biceps: [4] },
  };
  await M.garantirSemana(true);
  const lista = montar(M.Semana, { route: { screen: "semana", parts: [], query: {} } });
  await tick();
  assert.equal(lista.porClasse("fx-d").length, 7);
  const volume = lista.porClasse("sem-volume")[0];
  assert.match(texto(volume), /16 séries/);
  const barras = volume.porClasse("gr-v-lin").map((b) => b.getAttribute("aria-label"));
  assert.ok(barras.some((l) => l?.includes("3 na 1ª vez e 4 na 2ª")));
  assert.match(texto(volume.porClasse("dica-atencao")[0]), /só 1 vez/);
  volume.todos().find((n) => n.getAttribute("aria-label") === "Ver o volume da semana como tabela")!.click();
  await tick();
  assert.ok(volume.todos().some((n) => n.tagName === "TR" && texto(n).endsWith("3×") && n.childNodes[3].textContent === "12"));

  const { estimulos: _, ...cacheAntigo } = week;
  semana = cacheAntigo;
  await M.garantirSemana(true);
  const cache = montar(M.Semana, { route: { screen: "semana", parts: [], query: {} } }).porClasse("sem-volume")[0];
  assert.equal(cache.porClasse("gr-v-lin").length, 0);
  assert.match(texto(cache), /TotalMetaVezes/);
});
