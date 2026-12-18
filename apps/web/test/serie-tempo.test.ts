// #106/#429 Registro por tempo (Preact + DOM mínimo): prancha só com o tempo (segundos, no mesmo stepper da carga) e polichinelo com o
// seletor Tempo | Reps começando em Tempo. As linhas antigas (campos kg/reps/tempo por série) saíram. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#treino/ativo/0");
// o relógio do modo treino (setInterval em sessao.ts) não pode segurar o processo do teste
const si = globalThis.setInterval;
(globalThis as any).setInterval = (f: () => void, ms: number) => { const t = si(f, ms); (t as any).unref?.(); return t; };
const enviados: { path: string; body: any }[] = [];
(globalThis as any).fetch = async (path: string, init: RequestInit = {}) => {
  enviados.push({ path, body: init.body ? JSON.parse(String(init.body)) : null });
  return Response.json({ ok: true, saved: true });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-106-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: {
      contents: `export { PassoTempo } from "./src/screens/treino/timeline.tsx";
        export { toggleSet, editedSet, doneSets, setModo, modoDe, usaLinhas } from "./src/screens/treino/sessao.ts";
        export { mexerTempo } from "./src/screens/treino/sessao-tirar.ts";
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

const tick = () => new Promise((r) => setTimeout(r, 5));
const SUPINO = "Barbell_Bench_Press_-_Medium_Grip";
const item = (id: string) => { const e = M.C.EXERCISE_BY_ID[id]; return { exerciseId: id, nm: e.nm, muscle: e.m, kind: e.kind, sets: 2, reps: e.r, rest: 60, alts: [] }; };
function sessao() {
  M.S.past = {}; M.S.history = {};
  M.S.session = { id: "a0f1c2d3-1111-4222-8333-944455566677", date: "2026-11-16", startedAt: Date.now(), finishedAt: null,
    plan: { name: "Teste", groups: ["inf"], items: [item(SUPINO), item("Plank"), item("Star_Jump")] }, logs: {}, skipped: {}, rest: null, cur: 0 };
}
function montar(idx: number, k = 0) {
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.PassoTempo, { idx, k, it: M.S.session.plan.items[idx] }), r);
  return r;
}
const rotulos = (n: No) => n.todos().map((e) => e.getAttribute("aria-label")).filter(Boolean);

test("supino (comum): não usa linhas nem seletor Tempo | Reps", () => {
  sessao();
  assert.equal(M.usaLinhas(SUPINO), false);
  assert.equal(M.C.temSeletorMedida(SUPINO), false);
});

test("prancha (só tempo): usa o stepper em segundos; mexer grava no log; concluir grava segundos", async () => {
  sessao();
  assert.equal(M.usaLinhas("Plank"), true);
  assert.equal(M.C.temSeletorMedida("Plank"), false);
  M.S.session.logs.Plank = [{ kg: "", reps: "", done: false, modo: "tempo", seg: "40" }, { kg: "", reps: "", done: false, modo: "tempo", seg: "40" }];
  const n = montar(1);
  assert.ok(rotulos(n).some((r) => r!.startsWith("Tempo: 40 s")), `stepper em segundos: ${rotulos(n)}`);
  assert.ok(rotulos(n).includes("Menos 5 segundos") && rotulos(n).includes("Mais 5 segundos"));
  M.mexerTempo(1, 0, 45);
  assert.equal(M.S.session.logs.Plank[0].seg, "45");
  M.mexerTempo(1, 0, 0);
  assert.equal(M.S.session.logs.Plank[0].seg, "1", "o mínimo é 1 s");
  M.mexerTempo(1, 0, 45);
  M.toggleSet(1, 0); await tick();
  const post = enviados.filter((x) => x.path.endsWith("/sets")).at(-1)!;
  assert.deepEqual({ ex: post.body.exerciseId, seg: post.body.segundos, reps: post.body.reps }, { ex: "Plank", seg: 45, reps: undefined });
  assert.deepEqual(M.doneSets("Plank"), [{ kg: 0, reps: 0, segundos: 45 }]);
});

test("polichinelo (ambos): seletor começa em Tempo; trocar para Reps muda só as pendentes e grava reps", async () => {
  sessao();
  assert.equal(M.C.temSeletorMedida("Star_Jump"), true);
  assert.equal(M.modoDe("Star_Jump"), "tempo");
  M.S.session.logs.Star_Jump = [{ kg: "", reps: "", done: false, modo: "tempo", seg: "60" }, { kg: "", reps: "", done: false, modo: "tempo", seg: "60" }];
  M.toggleSet(2, 0); await tick();
  assert.equal(enviados.filter((x) => x.path.endsWith("/sets")).at(-1)!.body.segundos, 60);
  M.setModo(2, "reps");
  assert.equal(M.modoDe("Star_Jump"), "reps");
  assert.equal(M.S.session.logs.Star_Jump[0].modo, "tempo", "a série feita fica em tempo");
  assert.equal(M.S.session.logs.Star_Jump[1].modo, undefined, "a pendente vira reps");
  M.S.session.logs.Star_Jump[1].reps = "30";
  M.toggleSet(2, 1); await tick();
  const b = enviados.filter((x) => x.path.endsWith("/sets")).at(-1)!.body;
  assert.equal(b.reps, 30); assert.equal(b.segundos, undefined);
  assert.deepEqual(M.doneSets("Star_Jump"), [{ kg: 0, reps: 0, segundos: 60 }, { kg: 0, reps: 30 }]);
});

test("#250 tempo inválido: sair do campo não vira outro valor e o ✓ não conclui; série feita volta ao valor válido", async () => {
  sessao();
  const antes = enviados.length;
  M.S.session.logs.Plank = [{ kg: "", reps: "", done: false, modo: "tempo", seg: "30" }];
  M.S.session.logs.Plank[0].seg = "3601";
  M.editedSet(1, 0);
  assert.equal(M.S.session.logs.Plank[0].seg, "3601", "pendente mantém o inválido no campo");
  M.toggleSet(1, 0); await tick();
  assert.equal(M.S.session.logs.Plank[0].done, false, "não concluiu");
  assert.equal(enviados.length, antes, "nada foi ao servidor");
  M.S.session.logs.Plank = [{ kg: "", reps: "", done: true, modo: "tempo", seg: "90", segOk: "90" }];
  M.S.session.logs.Plank[0].seg = "0";
  M.editedSet(1, 0);
  assert.equal(M.S.session.logs.Plank[0].seg, "90", "feita volta ao último válido");
});

test("#250 sessão antiga com seg 1:30: o stepper mostra 90, não o bruto", () => {
  sessao();
  M.S.session.logs.Plank = [{ kg: "", reps: "", done: false, modo: "tempo", seg: "1:30" }];
  const n = montar(1);
  assert.ok(rotulos(n).some((r) => r!.startsWith("Tempo: 90 s")), `${rotulos(n)}`);
});
