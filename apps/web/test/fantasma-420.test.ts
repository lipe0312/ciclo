// #420 O fantasma no registro do modo treino, de ponta a ponta na sessão (sem DOM): a série N mostra o valor da série N do último
// treino; "Feito" registra o fantasma sem digitar; mexer deixa o valor sólido e a carga nova segue nas não mexidas. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { instalarNavegador } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#treino/ativo");
const si = globalThis.setInterval;
(globalThis as any).setInterval = (f: () => void, ms: number) => { const t = si(f, ms); (t as any).unref?.(); return t; };
const enviados: { path: string; body: any }[] = [];
(globalThis as any).fetch = async (path: string, init: RequestInit = {}) => { enviados.push({ path, body: init.body ? JSON.parse(String(init.body)) : null }); return Response.json({ ok: true, saved: true }); };

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-420-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { toggleSet, doneSets, valoresSerie, mexerSerie } from "./src/screens/treino/sessao.ts"; export { S, C } from "./src/lib/store/index.ts";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const tick = () => new Promise((r) => setTimeout(r, 5));
const SUPINO = "Barbell_Bench_Press_-_Medium_Grip";
function sessao(past: { kg: number; reps: number }[][]) {
  const e = M.C.EXERCISE_BY_ID[SUPINO];
  M.S.history = {}; M.S.historyGym = {}; M.S.historyRecent = {}; M.S.past = { [SUPINO]: past };
  M.S.session = { id: "a0f1c2d3-1111-4222-8333-944455566677", date: "2026-11-16", startedAt: Date.now(), finishedAt: null,
    plan: { name: "Teste", groups: ["inf"], items: [{ exerciseId: SUPINO, nm: e.nm, muscle: e.m, kind: e.kind, sets: 4, reps: e.r, rest: 60, alts: [] }] }, logs: {}, skipped: {}, rest: null, cur: 0, gymId: null };
  return M.S.session.plan.items[0];
}
const ULTIMO = [{ kg: 60, reps: 8 }, { kg: 60, reps: 8 }, { kg: 62.5, reps: 6 }, { kg: 60, reps: 7 }];

test("a série N mostra a série N do último treino, em fantasma", () => {
  const it = sessao([ULTIMO]);
  assert.deepEqual(M.valoresSerie(it, 2), { kg: 62.5, reps: 6, kgFantasma: true, repsFantasma: true });
});

test('"Feito" sem digitar registra o fantasma (carga e reps do último treino)', async () => {
  const it = sessao([ULTIMO]);
  M.toggleSet(0, 0); M.toggleSet(0, 2); await tick();
  assert.deepEqual(M.doneSets(SUPINO), [{ kg: 60, reps: 8 }, { kg: 62.5, reps: 6 }]);
  const post = enviados.filter((x) => x.path.endsWith("/sets")).at(-1)!.body;
  assert.deepEqual({ kg: post.kg, reps: post.reps, setNo: post.setNo }, { kg: 62.5, reps: 6, setNo: 3 });
  assert.equal(M.valoresSerie(it, 0).kgFantasma, false, "série feita é sólida");
});

test("mexer deixa o valor sólido e a carga nova segue nas séries que ninguém mexeu", () => {
  const it = sessao([ULTIMO]);
  M.mexerSerie(0, 0, "kg", 65);
  assert.deepEqual(M.valoresSerie(it, 0), { kg: 65, reps: 8, kgFantasma: false, repsFantasma: true });
  assert.deepEqual(M.valoresSerie(it, 1), { kg: 65, reps: 8, kgFantasma: true, repsFantasma: true });
  M.toggleSet(0, 1);
  assert.deepEqual(M.doneSets(SUPINO), [{ kg: 65, reps: 8 }], "Feito na série 2 registra a carga nova");
});

test("corrigir uma série feita grava a correção no servidor", async () => {
  sessao([ULTIMO]);
  M.toggleSet(0, 0);
  const antes = enviados.length;
  M.mexerSerie(0, 0, "reps", 9); await tick();
  assert.equal(M.doneSets(SUPINO)[0].reps, 9);
  assert.ok(enviados.length > antes && enviados.at(-1)!.body.reps === 9);
});

test("1ª vez: sem fantasma, vale a sugestão do log (sólida) e a carga mexida segue adiante", () => {
  const it = sessao([]);
  const v = M.valoresSerie(it, 0);
  assert.equal(v.kgFantasma, false); assert.equal(v.repsFantasma, false);
  M.mexerSerie(0, 0, "kg", 40);
  assert.equal(M.valoresSerie(it, 3).kg, 40);
});
