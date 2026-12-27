// #743 Trabalho de tela no descanso: no Econômico o anel não redesenha 4 vezes por segundo (fica no relógio de 1 s) e, com o app
// fora da tela, nada redesenha. Tela de verdade (Preact + DOM mínimo) com os dois relógios na mão do teste. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { instalarNavegador, texto, type No } from "./mini-dom.ts";
import { assentar } from "./ate.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#treino/ativo/0");
const g = globalThis as any;
g.document.querySelector = () => null;
let agora = 1_800_000_000_000;
Date.now = () => agora;
const relogios = new Map<number, Set<() => void>>([[250, new Set()], [1000, new Set()]]);
const si = g.setInterval, ci = g.clearInterval;
g.setInterval = (f: () => void, ms: number) => { const r = relogios.get(ms); if (r) { r.add(f); return f; } const t = si(f, ms); t.unref?.(); return t; };
g.clearInterval = (t: unknown) => { if (typeof t === "function") relogios.forEach((r) => r.delete(t as () => void)); else ci(t); };
g.fetch = async () => Response.json({ ok: true, saved: true, history: {} });

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-743e-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Timeline } from "./src/screens/treino/timeline.tsx"; export { S, C } from "./src/lib/store/index.ts"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

test("anel do descanso: 250 ms no Alto, só o relógio de 1 s no Econômico, nada com o app escondido", async () => {
  const ID = "Barbell_Bench_Press_-_Medium_Grip", e = M.C.EXERCISE_BY_ID[ID];
  M.S.session = { id: "a0f1c2d3-1111-4222-8333-944455566677", date: "2026-11-16", startedAt: agora, finishedAt: null, gymId: "g1",
    plan: { name: "Teste", groups: ["sup"], items: [{ exerciseId: ID, nm: e.nm, muscle: e.m, kind: e.kind, sets: 2, reps: e.r, rest: 90, alts: [] }] },
    logs: {}, skipped: {}, rest: { until: agora + 90_000, fired: false, total: 90_000, ex: ID, serie: 0 }, cur: 0 };
  const r = g.document.createElement("div") as No;
  M.render(M.h(M.Timeline, { idx: 0 }), r);
  await assentar(90);
  const anel = () => texto(r.porClasse("ad-n")[0]);
  const passa = async (s: number, ms: number) => { agora += s * 1000; relogios.get(ms)!.forEach((f) => f()); await assentar(60); };
  const graf = (v: string) => g.document.documentElement.setAttribute("data-graf", v);
  graf("alto"); await passa(2, 250); assert.match(anel(), /^01:28/);
  graf("eco"); await passa(2, 250); assert.match(anel(), /^01:28/, "Econômico não redesenha a cada 250 ms");
  await passa(0, 1000); assert.match(anel(), /^01:26/, "o tempo segue certo pelo relógio de 1 s");
  g.document.hidden = true; await passa(5, 1000); await passa(0, 250); assert.match(anel(), /^01:26/);
  g.document.hidden = false;
});
