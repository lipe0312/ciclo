// Revisão da onda 6 (Corpo): o rascunho do Chat com dor nunca vai ao localStorage; remarcar a região antes dos 5 s do "Passou"
// cancela o "Passou" pendente (o timer não encerra a marcação nova). Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { instalarNavegador } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#corpo");
const enviados: { method: string; path: string; body: any }[] = [];
(globalThis as any).fetch = async (path: string, init: RequestInit = {}) => {
  enviados.push({ method: String(init.method ?? "GET"), path, body: init.body ? JSON.parse(String(init.body)) : null });
  return Response.json(/\/api\/pains$/.test(path) ? { id: "servidor-1" } : { ok: true });
};
const gravados: string[] = []; // tudo que foi para o localStorage
const ls = (globalThis as any).localStorage, setItem = ls.setItem.bind(ls);
ls.setItem = (k: string, v: string) => { gravados.push(String(v)); setItem(k, v); };
const guardado = () => gravados.join("\n");

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-corpo-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { passou } from "./src/screens/corpo/index.tsx"; export { gravarDor } from "./src/screens/corpo/marcar.tsx"; export { S, commit } from "./src/lib/store/index.ts";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

test("o rascunho do Chat (com a dor escrita, sem enviar) fica em memória e não entra no localStorage", () => {
  M.S.ui.inboxDraft = "Estou com dor: lombar (forte, aguda).";
  M.commit();
  assert.equal(M.S.ui.inboxDraft, "Estou com dor: lombar (forte, aguda).", "em memória segue valendo");
  assert.ok(gravados.length > 0, "o commit gravou o estado");
  assert.ok(!guardado().includes("lombar"), "dado de saúde fora do localStorage");
});

test("comida e nota do check-in também ficam fora da chave diária; a dor articular do fim do treino e o resto do ui seguem", () => {
  gravados.length = 0;
  M.S.ui.foodDraft = "almocei feijoada com dor de barriga";
  M.S.ui.ckDraft = { date: "2026-11-16", sleep: 3, note: "ombro estalando de novo" };
  M.S.ui.fb = { pump: {}, effort: 2, joint: true };
  M.S.ui.minutes = 45;
  M.commit();
  const g = guardado();
  assert.ok(!/feijoada|estalando/.test(g), "rascunhos de saúde fora");
  assert.ok(g.includes('"joint":true'), "#739 a resposta de dor articular volta com a sessão do dia (o dia seguinte a apaga)");
  assert.ok(!g.includes('"sleep":3'), "#739 o check-in em aberto não mora na chave diária (que não é por conta): lib/store/rascunhos.ts");
  assert.ok(g.includes('"minutes":45') && g.includes('"effort":2'), "o resto do ui continua gravado");
  assert.equal(M.S.ui.fb.joint, true, "em memória segue valendo");
});

test("Passou e remarcar a MESMA região antes dos 5 s: a marcação nova não é encerrada", async () => {
  const t0 = Date.now();
  const orig = globalThis.setTimeout;
  let timer: (() => void) | null = null;
  // timers de 5 s são falsos e cancelaveis: o 1º é o do "Passou"; o do toast vem depois
  const falsos = new Map<number, () => void>(), origClear = globalThis.clearTimeout; let seq = 0;
  (globalThis as any).setTimeout = (f: () => void, ms: number) => { if (ms !== 5000) return orig(f, ms); falsos.set(++seq, f); if (!timer) timer = () => falsos.get(1)?.(); return seq as any; };
  (globalThis as any).clearTimeout = (id: any) => { if (falsos.delete(id)) return; origClear(id); };
  try {
    M.S.pains = [{ id: "p1", region: "ombro_d", intensity: 2, created_at: t0 }];
    M.passou(M.S.pains[0]);
    assert.equal(M.S.pains.length, 0);
    M.gravarDor({ region: "ombro_d", intensity: 3 });
    await new Promise((r) => orig(r, 10));
    assert.equal(M.S.pains.length, 1, "a marcação nova existe");
    if (timer) (timer as () => void)(); // o relógio dos 5 s dispararia aqui
    await new Promise((r) => orig(r, 10));
    assert.ok(!enviados.some((x) => /\/resolve$/.test(x.path)), "o servidor não recebe 'resolve' da dor remarcada");
    assert.equal(M.S.pains.length, 1);
  } finally { (globalThis as any).setTimeout = orig; (globalThis as any).clearTimeout = origClear; }
});
