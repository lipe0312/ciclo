// #743 Descanso, aviso e tela acesa com relógio controlado: bloquear no meio, voltar depois do fim, duas abas, push já entregue,
// economia alternada, wake lock recusado e solto pelo sistema, segurar com alarme por cima. Dados fictícios.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { instalarNavegador } from "./mini-dom.ts";
import { assentar } from "./ate.ts";
import { criaSegurar } from "../src/lib/ui/segurar.ts";

const WEB = join(import.meta.dirname, "..");
const { mem } = instalarNavegador("#treino/ativo");
const g = globalThis as any, doc = g.document;

let agora = 1_800_000_000_000;
Date.now = () => agora;
const relogios: (() => void)[] = [];
const si = g.setInterval;
g.setInterval = (f: () => void, ms: number) => { if (ms === 1000) { relogios.push(f); return 0; } const t = si(f, ms); t.unref?.(); return t; };
const ouvintes: (() => void)[] = [];
doc.addEventListener = (t: string, f: () => void) => { if (t === "visibilitychange") ouvintes.push(f); };
g.fetch = async () => Response.json({ ok: true, saved: true, history: {} });

let apitos = 0, estadoSom = "running";
g.window = g;
g.AudioContext = class {
  currentTime = 0; destination = {};
  get state() { return estadoSom; }
  resume() { return Promise.resolve(); }
  createOscillator() { return { frequency: {}, connect() {}, start() { apitos++; }, stop() {} }; }
  createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }; }
};

// tela acesa
type Trava = { solta: boolean; release(): Promise<void>; addEventListener(t: string, f: () => void): void; sistema(): void };
const travas: Trava[] = [];
let recusa = false;
const novaTrava = (): Trava => {
  let aoSoltar = () => {};
  const t: Trava = { solta: false, release: async () => { if (!t.solta) t.sistema(); }, addEventListener: (_e, f) => { aoSoltar = f; }, sistema: () => { t.solta = true; aoSoltar(); } };
  return t;
};
const vivas = () => travas.filter((t) => !t.solta).length;

// notificações
let bandeja: { close(): void }[] = [], mostradas = 0;
const sw = { getRegistration: async () => ({
  getNotifications: async () => bandeja,
  showNotification: async () => { mostradas++; bandeja = [{ close: () => { bandeja = []; } }]; },
}) };
Object.assign(g.navigator, {
  userActivation: { hasBeenActive: true }, serviceWorker: sw,
  wakeLock: { request: async () => { await null; if (recusa) throw new Error("economia de energia"); const t = novaTrava(); travas.push(t); return t; } },
});
g.Notification = { permission: "granted" };

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-743-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export * from "./src/screens/treino/sessao.ts"; export { S } from "./src/lib/store/index.ts";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

let n = 0;
const sessao = () => (M.S.session = { id: `sess-ficticia-${++n}`, date: "2026-11-16", startedAt: agora, finishedAt: null, gymId: "g1",
  plan: { name: "Teste", groups: ["sup"], items: [] }, logs: {}, skipped: {}, rest: null, cur: 0 });
const tique = async () => { relogios.forEach((f) => f()); await assentar(20); };
const tela = async (oculta: boolean) => { doc.hidden = oculta; if (oculta) travas.forEach((t) => { if (!t.solta) t.sistema(); }); ouvintes.forEach((f) => f()); await assentar(20); };

beforeEach(async () => {
  if (!M) return;
  M.S.session = null; doc.hidden = false; await tique();
  apitos = 0; mostradas = 0; bandeja = []; recusa = false; estadoSom = "running"; travas.length = 0; g.Notification.permission = "granted";
});

test("bloquear no meio e voltar antes do fim: falta o tempo real, sem aviso", async () => {
  const s = sessao(); M.startRest(90);
  await tela(true); agora += 60_000; await tela(false);
  assert.equal(s.rest.until - agora, 30_000);
  assert.equal(s.rest.fired, false);
  assert.equal(apitos + mostradas, 0);
});

test("voltar depois do fim: concluído na hora, um aviso só (e outra aba não repete)", async () => {
  const s = sessao(); M.startRest(90); const until = s.rest.until;
  await tela(true); agora += 300_000; await tela(false); // nenhum tique escondido: o sistema segurou o relógio
  assert.equal(s.rest.fired, true);
  assert.equal(apitos, 3, "um apito de três notas");
  await tique(); await tela(true); await tela(false);
  assert.equal(apitos, 3);
  s.rest = { until, fired: false }; await tique(); // a outra aba, com a cópia dela
  assert.equal(apitos, 3);
  assert.equal(mostradas, 0);
});

test("o push já avisou com o app bloqueado: a volta não apita", async () => {
  sessao(); M.startRest(60); await assentar(20);
  await tela(true); agora += 120_000; bandeja = [{ close: () => { bandeja = []; } }];
  await tela(false);
  assert.equal(apitos, 0);
  assert.equal(bandeja.length, 0, "a notificação sai da bandeja");
});

test("escondido e com permissão: só a notificação; sem permissão: só o apito; voltar não soma", async () => {
  sessao(); M.startRest(30); await tela(true); agora += 31_000; await tique();
  assert.deepEqual([mostradas, apitos], [1, 0]);
  await tela(false);
  assert.deepEqual([mostradas, apitos], [1, 0]);
  g.Notification.permission = "default";
  M.startRest(30); await assentar(20); await tela(true); agora += 31_000; await tique(); await tela(false);
  assert.deepEqual([mostradas, apitos], [1, 3]);
});

test("recarregar: o descanso guardado segue pela hora de término e o fim não se repete", async () => {
  const s = sessao(); M.startRest(90);
  const guardado = JSON.parse(JSON.stringify(s));
  agora += 100_000; M.S.session = JSON.parse(JSON.stringify(guardado)); await tique();
  assert.equal(apitos, 3);
  M.S.session = JSON.parse(JSON.stringify(guardado)); await tique(); // recarregou antes de salvar o "já avisado" na sessão
  assert.equal(apitos, 3);
  assert.ok([...mem.keys()].includes("ciclo.descanso.avisado"));
});

test("alternar economia no meio do descanso não mexe no fim", async () => {
  const s = sessao(); M.startRest(90); const until = s.rest.until;
  doc.documentElement.setAttribute("data-graf", "eco"); agora += 20_000; await tique();
  doc.documentElement.setAttribute("data-graf", "alto"); agora += 20_000; await tique();
  assert.equal(s.rest.until, until); assert.equal(s.rest.fired, false);
  doc.documentElement.removeAttribute("data-graf");
});

test("tela acesa: pedidos juntos não vazam, volta ao retornar e solta no fim", async () => {
  const s = sessao();
  await Promise.all([M.keepAwake(), M.keepAwake(), M.keepAwake()]); await tique();
  assert.equal(travas.length, 1);
  await tela(true); assert.equal(vivas(), 0, "o sistema soltou");
  await M.keepAwake(); assert.equal(vivas(), 0, "escondido não pede");
  await tela(false); assert.equal(vivas(), 1, "voltou com treino ativo");
  s.finishedAt = agora; await tique();
  assert.equal(vivas(), 0, "terminou: a tela pode apagar");
  await tela(true); await tela(false);
  assert.equal(vivas(), 0);
});

test("tela acesa recusada: sem exceção nem referência presa; a próxima tentativa funciona", async () => {
  recusa = true; sessao();
  await M.keepAwake(); await tique();
  assert.equal(vivas(), 0);
  recusa = false; await M.keepAwake();
  assert.equal(vivas(), 1);
});

test("treino que acaba com o pedido no ar não deixa a tela presa", async () => {
  const s = sessao();
  const p = M.keepAwake(); s.finishedAt = agora; await p;
  assert.equal(vivas(), 0);
});

test("segurar para confirmar: app por cima cancela o gesto, mesmo sem pointercancel", async () => {
  let confirmou = 0;
  const ouvir = new Set<() => void>(), antes = [doc.addEventListener, doc.removeEventListener];
  doc.addEventListener = (_t: string, f: () => void) => ouvir.add(f);
  doc.removeEventListener = (_t: string, f: () => void) => ouvir.delete(f);
  const s = criaSegurar(() => confirmou++, { reduzir: () => false, agora: () => agora });
  const el = { classList: { add() {}, remove() {} } };
  s.desce({ button: 0, currentTarget: el, pointerId: 1 } as never);
  assert.equal(ouvir.size, 1);
  for (const f of [...ouvir]) f();
  await new Promise((r) => setTimeout(r, 900));
  assert.equal(confirmou, 0);
  assert.equal(ouvir.size, 0);
  [doc.addEventListener, doc.removeEventListener] = antes;
});
