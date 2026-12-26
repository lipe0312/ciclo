// #706 Série pelo Chat (MCP) num dia sem plano e o Treino aberto depois, no Worker real (D1 em memória) com a tela em Preact + DOM mínimo.
// #704 O Terminar pergunta o pump só dos músculos com série registrada. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";
import { call, makeEnv, mcp } from "../../worker/test/fakes.ts";

instalarNavegador("#treino");
// o relógio da sessão (setInterval em sessao.ts) não pode segurar o processo do teste
const si = globalThis.setInterval;
(globalThis as any).setInterval = (f: () => void, ms: number) => { const t = si(f, ms); (t as any).unref?.(); return t; };
Object.assign(globalThis, { window: globalThis });
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });
(document as any).querySelector = () => null;
const env = makeEnv();
(globalThis as any).fetch = async (path: string, init: { method?: string; body?: string } = {}) => {
  const r = await call(env, init.method ?? "GET", String(path), { user: "ana", body: init.body ? JSON.parse(init.body) : undefined });
  return new Response(r.text, { status: r.status, headers: r.headers });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-706-")), out = join(dir, "m.mjs");
  await build({ stdin: { contents: `export { default as Treino } from "./src/screens/treino/index.tsx"; export { openFinish } from "./src/screens/treino/folhas.tsx";
      export { Folha, setSheetRerender, closeSheet } from "./src/lib/folha/index.tsx"; export { S, C, today, loadServer } from "./src/lib/store/index.ts"; export { h, render } from "preact";`,
    resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"] });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const tick = (ms = 10) => new Promise((r) => setTimeout(r, ms));
const monta = async (comp: unknown, props: Record<string, unknown> = {}) => {
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(comp, props), r);
  for (let i = 0; i < 4; i++) await tick();
  return r;
};
const desmonta = (r: No) => M.render(null, r);
const treino = () => monta(M.Treino, { route: { screen: "treino", parts: [], query: {} } });
const pumpPerguntado = (r: No) => r.todos().filter((e) => String(e.attrs.class).includes("fin-rot")).map(texto);
const ROSCA = "Incline_Dumbbell_Curl", SUPINO = "Barbell_Bench_Press_-_Medium_Grip";

test("#706 série pelo Chat num dia sem plano: o Treino abre com os exercícios registrados e dá para terminar", async () => {
  const api = async (method: string, path: string, body?: unknown) => { const r = await call(env, method, path, { user: "ana", body }); assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${r.text}`); return r.data; };
  const dows = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"], i = M.C.weekDates(M.C.mondayOf(M.today)).indexOf(M.today);
  const daysUsual = dows.filter((_, k) => Math.abs(k - i) % 2 === 1); // hoje é folga
  await api("PUT", "/api/profile", { data: { level: 1, priorities: ["ombro"], minutes: 60, daysTarget: daysUsual.length, daysUsual, prefs: {}, pinned: {}, avoid: [], goal: { statement: "objetivo fictício" } } });
  await api("PUT", "/api/gyms/acad1", { name: "Academia Exemplo", equipment: ["halteres", "banco", "polia", "barra"] });
  const token = (await api("POST", "/api/account/tokens", { label: "teste" })).token as string;
  const registrar = async (exercicioId: string) => {
    const r = await mcp(env, token, "ciclo_treino_registrar", { date: M.today, exercicioId, series: [{ kg: 10, reps: 10 }, { kg: 10, reps: 9 }] });
    assert.ok(r.status === 200 && !r.data.result.isError, r.text);
  };
  await registrar(ROSCA);
  assert.equal((env as any).DB.raw.prepare("SELECT plan FROM session").get().plan, "{}", "a sessão nasce sem plano");

  await M.loadServer();
  let tela = await treino();
  assert.match(texto(tela), new RegExp(M.C.EXERCISE_BY_ID[ROSCA].nm));
  assert.match(texto(tela), /2 séries/);
  desmonta(tela);

  await registrar(SUPINO); // o Chat registra mais um com o app já tendo a sessão: recarregar mostra os dois
  await M.loadServer();
  tela = await treino();
  assert.match(texto(tela), new RegExp(M.C.EXERCISE_BY_ID[SUPINO].nm));
  assert.match(texto(tela), /4 séries/);
  desmonta(tela);

  M.setSheetRerender(() => {});
  M.openFinish();
  const folha = await monta(M.Folha);
  assert.deepEqual(pumpPerguntado(folha), ["Peito", "Bíceps"]);
  folha.todos().find((e) => e.attrs["data-uso"] === "concluir_treino")!.click();
  await tick(60);
  desmonta(folha); M.closeSheet();
  assert.ok((env as any).DB.raw.prepare("SELECT finished_at FROM session").get().finished_at, "terminado no servidor");
});

test("#704 Terminar: pump só dos músculos com série registrada; sem série nenhuma, não pergunta", async () => {
  const item = (exerciseId: string) => { const e = M.C.EXERCISE_BY_ID[exerciseId]; return { exerciseId, nm: e.nm, muscle: e.m, kind: e.kind, sets: 3, reps: e.r, rest: e.rest, alts: [] }; };
  const tela = async (feitos: string[]) => {
    M.S.session = { id: "x", date: M.today, startedAt: Date.now(), finishedAt: null, skipped: {}, plan: { name: "Treino", groups: ["sup"], items: [item(ROSCA), item(SUPINO)] },
      logs: { [ROSCA]: [{ kg: 10, reps: 12, done: false }], ...Object.fromEntries(feitos.map((id) => [id, [{ kg: 10, reps: 12, done: true }]])) } };
    M.S.ui.fb = null;
    M.setSheetRerender(() => {});
    M.openFinish();
    const r = await monta(M.Folha);
    const out = { pump: pumpPerguntado(r), txt: texto(r) };
    desmonta(r); M.closeSheet(); M.S.session = null;
    return out;
  };
  assert.deepEqual((await tela([SUPINO])).pump, ["Peito"], "o bíceps pulado não é perguntado");
  const nada = await tela([]);
  assert.deepEqual(nada.pump, []);
  assert.ok(!nada.txt.includes("Pump por músculo"), "sem título solto");
});
