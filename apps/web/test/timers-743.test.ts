// #743 Descanso, aviso e tela acesa com relógio controlado: bloquear no meio, voltar depois do fim, duas abas, push já entregue,
// economia alternada, wake lock recusado e solto pelo sistema, segurar com alarme por cima. Dados fictícios.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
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
  resume() { return Promise.resolve(); } // suspenso continua suspenso (ligação, alarme, sem toque)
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
let bandeja: { close(): void; data?: { em: number }; timestamp?: number }[] = [], mostradas = 0, consulta: Promise<void> = Promise.resolve();
const aviso = (em?: number) => ({ data: em == null ? undefined : { em }, close() { bandeja = bandeja.filter((x) => x !== this); } });
const sw = { getRegistration: async () => ({
  getNotifications: async () => { await consulta; return [...bandeja]; },
  showNotification: async (_t: string, o: { data?: { em: number } }) => { mostradas++; bandeja = [aviso(o.data?.em)]; },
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
  apitos = 0; mostradas = 0; bandeja = []; recusa = false; estadoSom = "running"; consulta = Promise.resolve(); mem.clear(); travas.length = 0; g.Notification.permission = "granted";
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
  await tela(true); agora += 120_000; bandeja = [aviso(agora - 50_000)];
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

const semSom = () => new Promise((r) => setTimeout(r, 1200));

test("push atrasado do descanso anterior (ou sem carimbo) não cala o atual", async () => {
  sessao(); M.startRest(60); const a = agora;
  await assentar(20); agora += 70_000; await tique(); assert.equal(apitos, 3);
  M.startRest(90); await assentar(20); agora += 5_000;
  bandeja = [aviso(a + 75_000)]; // o push de A chega depois de B começar
  await tela(true); g.Notification.permission = "default"; agora += 120_000; await tela(false);
  assert.equal(apitos, 6);
  g.Notification.permission = "granted";
  M.startRest(60); await assentar(20); bandeja = [aviso()]; agora += 61_000; await tique();
  assert.equal(apitos, 9);
});

test("som suspenso e sem notificação: não consome o aviso; apita quando o som volta", async () => {
  g.Notification.permission = "denied";
  const s = sessao(); M.startRest(30); estadoSom = "suspended"; agora += 31_000; await tique(); await semSom();
  assert.equal(apitos, 0);
  assert.equal(s.rest.fired, false, "segue pendente");
  estadoSom = "running"; await tique(); await tique();
  assert.equal(apitos, 3);
});

test("som suspenso com o app na frente e permissão: avisa pela notificação", async () => {
  sessao(); M.startRest(30); estadoSom = "suspended"; agora += 31_000; await tique(); await semSom();
  assert.deepEqual([mostradas, apitos], [1, 0]);
  await tique(); assert.equal(mostradas, 1);
});

test("+15 enquanto a bandeja é consultada: o vencimento antigo não apita", async () => {
  const s = sessao(); M.startRest(30); await assentar(20);
  let soltar = () => {}; consulta = new Promise((r) => (soltar = r));
  agora += 31_000; await tique();
  M.adjustRest(15_000); soltar(); consulta = Promise.resolve(); await assentar(40);
  assert.equal(apitos, 0);
  agora += 16_000; await tique();
  assert.equal(apitos, 3);
  assert.ok(s.rest.fired);
});

test("aba congelada volta depois de A e B avisados: não repete A", async () => {
  const s = sessao(); M.startRest(30); const copiaA = JSON.parse(JSON.stringify(s));
  agora += 31_000; await tique(); M.startRest(30); agora += 31_000; await tique();
  assert.equal(apitos, 6);
  M.S.session = copiaA; await tique();
  assert.equal(apitos, 6);
});

test("sw: o aviso leva o carimbo; com o app na frente o push não soa de novo", async () => {
  const fonte = readFileSync(join(WEB, "public/sw.js"), "utf8");
  for (const [visivel, silencioso] of [["visible", true], ["hidden", false]] as const) {
    const ouvir: Record<string, (e: unknown) => void> = {}, vistos: any[] = [];
    const self = { addEventListener: (t: string, f: (e: unknown) => void) => { ouvir[t] = f; }, clients: { matchAll: async () => [{ visibilityState: visivel }] }, registration: { showNotification: async (_t: string, o: unknown) => { vistos.push(o); } } };
    new Function("self", "location", "fetch", "caches", fonte)(self, { hostname: "ciclo.exemplo", origin: "https://ciclo.exemplo" }, g.fetch, {});
    let fim: Promise<unknown> = Promise.resolve();
    ouvir.push({ waitUntil: (p: Promise<unknown>) => { fim = p; } });
    await fim;
    assert.equal(vistos[0].tag, "rest");
    assert.equal(vistos[0].data.em, agora);
    assert.equal(vistos[0].silent, silencioso);
    assert.equal(vistos[0].renotify, !silencioso);
  }
});
