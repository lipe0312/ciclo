// #636 Treino em andamento, com a tela de verdade (Preact + DOM mínimo): a troca aparece e funciona com o treino rodando (mesmo
// sem `alts` no plano), a última série leva sozinho ao próximo exercício e a lista marca "vai". Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
const { loc } = instalarNavegador("#treino/ativo/0");
(document as any).querySelector = () => null;
const si = globalThis.setInterval;
(globalThis as any).setInterval = (f: () => void, ms: number) => { const t = si(f, ms); (t as any).unref?.(); return t; };
const enviados: { path: string; method: string; body: any }[] = [];
(globalThis as any).fetch = async (path: string, init: RequestInit = {}) => {
  enviados.push({ path, method: init.method ?? "GET", body: init.body ? JSON.parse(String(init.body)) : null });
  return Response.json({ ok: true, saved: true, history: {} });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-636-")), out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { Timeline } from "./src/screens/treino/timeline.tsx";
        export { Swap } from "./src/screens/treino/troca.tsx";
        export { S, C } from "./src/lib/store/index.ts";
        export { h, render } from "preact";`,
      resolveDir: WEB, loader: "ts",
    },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const tick = () => new Promise((r) => setTimeout(r, 60));
const SUPINO = "Barbell_Bench_Press_-_Medium_Grip", LATERAL = "Side_Lateral_Raise", MARTELO = "Hammer_Curls";
const item = (id: string) => { const e = M.C.EXERCISE_BY_ID[id]; return { exerciseId: id, nm: e.nm, muscle: e.m, kind: e.kind, sets: 2, reps: e.r, rest: 60, alts: [] }; };
function sessao(ids = [SUPINO, LATERAL, MARTELO]) {
  M.S.past = {}; M.S.history = {}; M.S.historyGym = {}; M.S.historyRecent = {}; M.S.pains = [];
  M.S.gyms = [{ id: "g1", name: "Academia fictícia", equipment: M.C.EQUIPMENT.map((e: any) => e.id) }]; M.S.ui.gymId = "g1";
  M.S.session = { id: "a0f1c2d3-1111-4222-8333-944455566677", date: "2026-11-16", startedAt: Date.now(), finishedAt: null, gymId: "g1",
    plan: { name: "Teste", groups: ["sup"], items: ids.map(item), setsTotal: ids.length * 2 }, logs: {}, skipped: {}, rest: null, cur: 0 };
  return M.S.session;
}
const montar = (comp: unknown, props: Record<string, unknown>) => { const r = document.createElement("div") as unknown as No; M.render(M.h(comp, props), r); return r; };
const botao = (r: No, rotulo: string) => r.todos().find((e) => e.localName === "button" && (texto(e) === rotulo || e.getAttribute("aria-label") === rotulo));
const feito = (r: No) => r.todos().find((e) => e.hasAttribute("data-feito"))!;
const nomesTroca = (r: No) => r.todos().filter((e) => e.localName === "h3" && e.parentNode?.parentNode?.attrs.class?.split(" ").includes("alt")).map(texto);

test("troca com o treino rodando: lista mesmo sem `alts`, o já feito primeiro, e o Trocar muda a sessão e o servidor", async () => {
  const s = sessao();
  const banco = M.C.BANCO_ALTERNATIVAS[LATERAL].map(([x]: [string]) => x);
  M.S.history = { [banco[2]]: [{ kg: 8, reps: 12 }] };
  loc.hash = "#treino/ativo/1";
  const r = montar(M.Swap, { idx: 1 });
  const nm = (id: string) => M.C.EXERCISE_BY_ID[id].nm;
  assert.deepEqual(nomesTroca(r).slice(0, 3), [nm(banco[2]), nm(banco[0]), nm(banco[1])]);
  r.todos().find((e) => e.localName === "button" && texto(e) === "Trocar")!.click();
  await tick();
  assert.deepEqual(M.S.session.plan.items.map((i: any) => i.exerciseId), [SUPINO, banco[2], MARTELO]);
  const put = enviados.filter((x) => x.method === "PUT" && x.path === `/api/sessions/${s.id}/plan`).at(-1)!;
  assert.equal(put.body.plan.items[1].exerciseId, banco[2]);
});

test("última série feita: avança sozinho para o próximo pendente; antes disso fica", async () => {
  sessao();
  loc.hash = "#treino/ativo/0";
  let r = montar(M.Timeline, { idx: 0 });
  await tick(); feito(r).click(); await tick();
  assert.equal(loc.hash, "#treino/ativo/0", "falta a série 2");
  M.S.session.rest = null;
  r = montar(M.Timeline, { idx: 0 });
  await tick(); feito(r).click(); await tick();
  assert.equal(loc.hash, "#treino/ativo/1");
  assert.ok(M.S.session.rest, "o descanso segue correndo");
  assert.equal(M.S.session.cur, 1);
});

test("último exercício: não sai do lugar (o Terminar continua como era)", async () => {
  sessao([SUPINO]);
  loc.hash = "#treino/ativo/0";
  for (let k = 0; k < 2; k++) { M.S.session.rest = null; const r = montar(M.Timeline, { idx: 0 }); await tick(); feito(r).click(); await tick(); }
  assert.equal(loc.hash, "#treino/ativo/0");
  assert.ok(botao(montar(M.Timeline, { idx: 0 }), "Terminar treino"), "o descanso da última série oferece o Terminar");
});

test('lista do treino: o exercício da vez mostra "vai"; se o atual já foi feito, o próximo pendente', () => {
  sessao();
  const selo = () => montar(M.Timeline, { idx: null }).porClasse("b-card").map((c) => c.porClasse("b-vai").map(texto).join());
  assert.deepEqual(selo(), ["vai", "", ""]);
  M.S.session.cur = 1;
  assert.deepEqual(selo(), ["", "vai", ""]);
  M.S.session.logs[LATERAL] = [{ kg: "8", reps: "12", done: true }, { kg: "8", reps: "12", done: true }];
  assert.deepEqual(selo(), ["", "", "vai"]);
});

test("exercício aberto: o Trocar é a troca de verdade (sem a folha de navegação)", () => {
  sessao();
  const r = montar(M.Timeline, { idx: 0 });
  assert.ok(botao(r, "Trocar exercício"));
  M.S.session.logs[SUPINO] = [{ kg: "40", reps: "8", done: true }, { kg: "40", reps: "8", done: true }];
  assert.ok(!botao(montar(M.Timeline, { idx: 0 }), "Trocar exercício"), "completo: não há o que trocar");
});

const acabar = (ex: string) => { M.S.session.rest = { until: Date.now() - 1000, fired: true, total: 60_000, ex, serie: 0 }; };
const faixas = (r: No) => r.porClasse("desc-faixa").map(texto);
const noAberto = (r: No) => r.porClasse("b-aberto")[0];

test('descanso acabou, na lista: uma linha "Descanso acabou" no topo, sem "vai"; o selo do cartão da vez segue só "vai"', () => {
  sessao(); acabar(SUPINO);
  const r = montar(M.Timeline, { idx: null });
  assert.deepEqual(faixas(r), ["Descanso acabou"]);
  assert.deepEqual(r.porClasse("b-card").map((c) => c.porClasse("b-vai").map(texto).join()), ["vai", "", ""]);
});

const meia = () => { sessao(); M.S.session.logs[SUPINO] = [{ kg: "40", reps: "8", done: true }, { kg: "40", reps: "8", done: false }]; acabar(SUPINO); };
const espera = (ms: number) => new Promise((f) => setTimeout(f, ms));
/** Conta os focos pedidos no "Feito". */
function vigiarFeito() {
  const antes = (document as any).querySelector, n = { focos: 0 };
  (document as any).querySelector = (s: string) => (s === "[data-feito]" ? { focus: () => n.focos++ } : null);
  return { n, fim: () => { (document as any).querySelector = antes; } };
}

test('#640 fim do descanso: o anel enche e diz "Vai!" com a série que vem; depois a onda, o foco no Feito e a linha limpa', async () => {
  meia();
  const foco = vigiarFeito(), r = montar(M.Timeline, { idx: 0 });
  await tick();
  const anel = r.porClasse("desc")[0];
  assert.ok(anel?.className.split(" ").includes("vai"), "o anel entra em 'Vai!'");
  assert.equal(texto(r.porClasse("ad-n")[0]), "Vai!série 2");
  assert.deepEqual(faixas(noAberto(r)), [], "a linha ainda não apareceu");
  assert.equal(foco.n.focos, 0);
  await espera(800);
  assert.equal(r.porClasse("ex-desc").length, 0, "o anel saiu do palco");
  assert.deepEqual(faixas(noAberto(r)), ["Descanso acabou"]);
  assert.ok(noAberto(r).className.split(" ").includes("volta"), "a onda de volta sai do cartão aberto");
  assert.ok(foco.n.focos > 0, "o foco foi ao Feito");
  assert.doesNotMatch(texto(noAberto(r)), /vai/i);
  await espera(900);
  assert.ok(!noAberto(r).className.split(" ").includes("volta"), "a onda acaba");
  assert.ok(M.S.session.rest, "o estado continua");
  assert.deepEqual(faixas(noAberto(r)), ["Descanso acabou"]);
  assert.ok(feito(r), "com o Feito da próxima série à mão");
  // reabrir o exercício não repete o "Vai!"
  const de_novo = montar(M.Timeline, { idx: 0 });
  await tick();
  assert.equal(de_novo.porClasse("desc").length, 0);
  noAberto(de_novo).porClasse("desc-faixa")[0].todos().find((e) => e.localName === "button")!.click();
  assert.equal(M.S.session.rest, null);
  foco.fim();
});

test('#640 com "reduzir movimento": o "Vai!" passa mais curto, sem onda, e o foco vai ao Feito', async () => {
  meia();
  const antes = (globalThis as any).matchMedia, foco = vigiarFeito();
  (globalThis as any).matchMedia = (q: string) => ({ matches: q.includes("reduced-motion"), addEventListener() {}, removeEventListener() {} });
  const r = montar(M.Timeline, { idx: 0 });
  await tick();
  assert.equal(texto(r.porClasse("ad-n")[0]), "Vai!série 2");
  await espera(500);
  assert.equal(r.porClasse("ex-desc").length, 0);
  assert.deepEqual(faixas(noAberto(r)), ["Descanso acabou"]);
  assert.ok(!noAberto(r).className.split(" ").includes("volta"), "sem onda");
  assert.ok(foco.n.focos > 0);
  (globalThis as any).matchMedia = antes; foco.fim();
});

test('#640 as animações do "Vai!" só existem sem "reduzir movimento"; no Econômico duram até 300 ms', () => {
  const css = readFileSync(join(WEB, "src/screens/treino/treino.css"), "utf8");
  const bloco = css.match(/@media \(prefers-reduced-motion:no-preference\)\{\s*\.desc\.vai[\s\S]*?\n\}/)?.[0] ?? "";
  for (const nome of ["enche-vai", "pulsa-vai", "onda-volta"]) {
    assert.match(css, new RegExp(`@keyframes ${nome}\\{`));
    assert.match(bloco, new RegExp(`animation:${nome} `));
    assert.equal((css.match(new RegExp(`animation:${nome} `, "g")) ?? []).length, (bloco.match(new RegExp(`animation:${nome} `, "g")) ?? []).length, `${nome} fora do bloco`);
  }
  assert.match(css, /:root\[data-graf="eco"\] \.desc\.vai \.ad-v,[^{]*\.b-aberto\.volta \[data-feito\]\{animation-duration:\.3s\}/);
});

test("descanso acabou de outro exercício (depois do avanço): aparece no aberto até registrar a próxima série", async () => {
  sessao(); acabar(SUPINO); M.S.session.cur = 1;
  const r = montar(M.Timeline, { idx: 1 });
  await tick();
  assert.deepEqual(faixas(noAberto(r)), ["Descanso acabou"]);
  feito(r).click(); await tick();
  assert.equal(M.S.session.rest.ex, LATERAL, "o descanso novo toma o lugar");
});

test("o pulso do fim do descanso: só sem 'reduzir movimento', sem repetir no Econômico, e só transform e opacity", () => {
  const css = readFileSync(join(WEB, "src/screens/treino/treino.css"), "utf8");
  const bloco = css.slice(css.indexOf("@keyframes fim-pulso"));
  assert.match(bloco, /^@keyframes fim-pulso\{(?:[\d%,]+\{(?:(?:transform|opacity):[^;}]+;?)+\})+\}/);
  assert.match(bloco, /@media \(prefers-reduced-motion:no-preference\)\{[^@]*animation:fim-pulso var\(--dur-pulso\)[^@]*:root\[data-graf="eco"\] \.df-fim i::after\{animation-iteration-count:1\}/);
  assert.equal((css.match(/animation:fim-pulso/g) ?? []).length, 1, "não há pulso fora do bloco");
});

test("'Sempre' só fixa o exercício se a troca na sessão valeu", async () => {
  sessao(); M.S.profile.pinned = {};
  loc.hash = "#treino/ativo/1";
  const r = montar(M.Swap, { idx: 1 });
  botao(r, "Sempre")!.click(); await tick();
  M.S.session.logs[LATERAL] = [{ kg: "8", reps: "12", done: true }, { kg: "8", reps: "12", done: true }]; // completou enquanto a folha estava aberta
  r.todos().find((e) => e.localName === "button" && texto(e) === "Trocar")!.click(); await tick();
  assert.equal(M.S.session.plan.items[1].exerciseId, LATERAL);
  assert.deepEqual(M.S.profile.pinned, {});
});
