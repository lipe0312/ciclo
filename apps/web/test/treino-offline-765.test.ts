// #765 Acrescentar e reordenar sem internet, no Worker real (D1 em memória): quando a fila sobe, o treino do dia antigo do aparelho
// não desfaz o que foi feito na sessão; mudança de verdade (Chat, outro aparelho) continua valendo (#121, #638). Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador } from "./mini-dom.ts";
import { assentar } from "./ate.ts";
import { call, makeEnv } from "../../worker/test/fakes.ts";

// Relógio numa quarta ao meio-dia (São Paulo), andando: a conta fictícia treina seg, qua e sex, e num dia de folga a semana não tem
// plano onde reaplicar o treino salvo. Antes de o app e o Worker carregarem: os dois leem a data daqui.
const Real = Date, desvio = Real.parse("2026-12-30T12:00:00-03:00") - Real.now();
globalThis.Date = class extends Real {
  constructor(...a: unknown[]) { if (a.length) super(...(a as [number])); else super(Real.now() + desvio); }
  static now() { return Real.now() + desvio; }
} as DateConstructor;
instalarNavegador("#treino");
const si = globalThis.setInterval;
(globalThis as any).setInterval = (f: () => void, ms: number) => { const t = si(f, ms); (t as any).unref?.(); return t; };
const st = globalThis.setTimeout;
(globalThis as any).setTimeout = (f: () => void, ms: number) => { const t = st(f, ms); if (ms > 1000) (t as any).unref?.(); return t; };
Object.assign(globalThis, { window: globalThis });
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });
(document as any).querySelector = () => null;
const env = makeEnv();
let semRede = false, recusar = false;
(globalThis as any).fetch = async (path: string, init: { method?: string; body?: string; headers?: Record<string, string> } = {}) => {
  if (semRede) throw new TypeError("Failed to fetch");
  if (recusar && init.method === "PUT" && String(path).startsWith("/api/day-plan/")) return Response.json({ error: "plan inválido" }, { status: 400 });
  const r = await call(env, init.method ?? "GET", String(path), { user: "ana", body: init.body ? JSON.parse(init.body) : undefined });
  return new Response(r.text, { status: r.status, headers: r.headers });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-765off-")), out = join(dir, "m.mjs");
  await build({ stdin: { contents: `export * as ajustar from "./src/screens/treino/ajustar.tsx"; export { startSession } from "./src/screens/treino/sessao.ts";
      export { Folha, setSheetRerender, closeSheet } from "./src/lib/folha/index.tsx"; export { flush, queue } from "./src/lib/api/index.ts";
      export { S, C, today, loadServer } from "./src/lib/store/index.ts"; export { h, render } from "preact";`,
    resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"] });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const tick = () => assentar(60);
const SUPINO = "Barbell_Bench_Press_-_Medium_Grip", ROSCA = "Incline_Dumbbell_Curl", LATERAL = "Side_Lateral_Raise", MARTELO = "Hammer_Curls";
const item = (id: string) => { const e = M.C.EXERCISE_BY_ID[id]; return { exerciseId: id, nm: e.nm, muscle: e.m, kind: e.kind, sets: 3, reps: e.r, rest: e.rest, alts: [] }; };
const plano = (ids: string[]) => M.C.resumirDia({ name: "Teste", mode: "normal", groups: ["sup"], prehab: [], why: [], dropped: [], missing: [], cap: 9, estMinutes: 30, weekClosePct: 0, suggestCompensatory: false, items: ids.map(item) });
const api = async (method: string, path: string, body?: unknown) => { const r = await call(env, method, path, { user: "ana", body }); assert.ok(r.status < 300, `${method} ${path}: ${r.status} ${r.text}`); return r.data; };
const naSessao = () => M.S.session.plan.items.map((i: any) => i.exerciseId);
const abrirFolha = async (f: () => void) => {
  const r = document.createElement("div") as unknown as No;
  M.closeSheet(); M.setSheetRerender(() => {}); f(); M.render(M.h(M.Folha, { tick: 0 }), r); await tick(); return r;
};
const sincronizar = async () => { semRede = false; await M.flush(); await tick(); await M.loadServer(); await tick(); };

const escolher = async (ex: string) => {
  const r = await abrirFolha(() => M.ajustar.openAcrescentar());
  const busca = r.todos().find((e) => e.getAttribute("aria-label") === "Buscar exercício")!;
  busca.value = item(ex).nm; busca.dispatch("input"); await tick();
  r.todos().find((e) => e.localName === "button" && e.textContent.includes(item(ex).nm))!.click(); await tick();
};
const feito = [ROSCA, SUPINO, LATERAL, MARTELO];
/** Treino do dia sincronizado; sem internet: acrescenta, começa, acrescenta de novo e reordena. */
async function semInternet() {
  semRede = false; await M.flush(); await tick();
  if (M.S.session) await api("DELETE", `/api/sessions/${M.S.session.id}`);
  M.S.session = null; M.S.ui.avisoSessao = null; M.S.ui.treinoVisto = null;
  await M.loadServer(); await tick(); // a semana nasce aqui
  await api("PUT", `/api/day-plan/${M.today}`, { plan: plano([SUPINO, ROSCA]), gymId: "acad1", source: "claude" });
  await M.loadServer(); await tick();
  assert.deepEqual(M.S.plan.items.map((i: any) => i.exerciseId), [SUPINO, ROSCA], "treino do dia sincronizado");
  semRede = true;
  await escolher(LATERAL);
  await M.startSession(); await tick();
  await escolher(MARTELO);
  const r = await abrirFolha(() => M.ajustar.openOrdem());
  r.todos().find((e) => e.getAttribute("aria-label") === `Descer ${item(SUPINO).nm}`)!.click(); await tick();
  assert.deepEqual(naSessao(), feito);
}
async function conferir() {
  assert.deepEqual(naSessao(), feito, "a rede voltou e nada se desfez");
  assert.equal(M.S.ui.avisoSessao ?? null, null);
  assert.deepEqual((await api("GET", `/api/sessions/${M.S.session.id}`)).plan.items.map((i: any) => i.exerciseId), feito);
}

test("#765 sem internet: o app reabre e lê o servidor antes de a fila subir: nada se desfaz", async () => {
  await api("PUT", "/api/profile", { data: { level: 1, priorities: ["ombro"], minutes: 60, daysTarget: 3, daysUsual: ["seg", "qua", "sex"], prefs: {}, pinned: {}, avoid: [], goal: { statement: "objetivo fictício" } } });
  await api("PUT", "/api/gyms/acad1", { name: "Academia Exemplo", equipment: M.C.EQUIPMENT.map((e: any) => e.id) });
  await semInternet();
  semRede = false; await M.loadServer(); await tick();
  assert.deepEqual(naSessao(), feito, "com o treino do dia antigo ainda no servidor");
  await sincronizar();
  await conferir();
});

test("#765 sem internet: a fila sobe antes da leitura: nada se desfaz", async () => {
  await semInternet();
  await sincronizar();
  await conferir();
});

test("#638 outro aparelho muda o plano da sessão: vale o de lá", async () => {
  const id = M.S.session.id, atual = (await api("GET", `/api/sessions/${id}`)).plan;
  await api("PUT", `/api/sessions/${id}/plan`, { base: atual.versao, plan: { ...atual, versao: "outro-aparelho", items: [...atual.items].reverse() } });
  await M.loadServer(); await tick();
  assert.deepEqual(naSessao(), [MARTELO, LATERAL, SUPINO, ROSCA]);
});

test("#121 o Chat muda o treino do dia de verdade: entra na sessão", async () => {
  await api("PUT", `/api/day-plan/${M.today}`, { plan: plano([MARTELO, SUPINO]), gymId: "acad1", source: "claude" });
  await M.loadServer(); await tick();
  assert.deepEqual(naSessao(), [MARTELO, SUPINO]);
  assert.match(M.S.ui.avisoSessao, /O treino do dia mudou/);
});

/** Edição do treino do dia presa na fila; o Chat muda o treino enquanto ela está lá. */
async function presaNaFila(prender: (item: any) => void | Promise<void>) {
  M.queue.length = 0;
  await semInternet();
  const dia = () => M.queue.find((q: any) => q.path === `/api/day-plan/${M.today}`);
  assert.ok(dia(), "a edição está na fila");
  semRede = false;
  await prender(dia());
  await api("PUT", `/api/day-plan/${M.today}`, { plan: plano([MARTELO]), gymId: "acad1", source: "claude" });
  await M.loadServer(); await tick();
}

test("#765 edição recusada e parada na fila não esconde a mudança de verdade do treino do dia", async () => {
  await presaNaFila(async (item) => { recusar = true; await M.flush(); await tick(); recusar = false; assert.ok(item.falha, "recusada, fica marcada"); });
  assert.ok(naSessao().includes(MARTELO) && !naSessao().includes(LATERAL), `vale o do Chat: ${naSessao()}`);
  assert.match(M.S.ui.avisoSessao, /O treino do dia mudou/);
});

test("#765 edição que esgotou as tentativas também não esconde a mudança", async () => {
  await presaNaFila((item) => { item.tentativas = 8; });
  assert.ok(naSessao().includes(MARTELO) && !naSessao().includes(LATERAL), `vale o do Chat: ${naSessao()}`);
  M.queue.length = 0;
});
