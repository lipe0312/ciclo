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
let resposta: Record<string, { kg: number; reps: number }[][]> = {}; // o que o servidor devolve em /api/history/last (o recorte da academia é dele)
(globalThis as any).fetch = async (path: string, init: RequestInit = {}) => {
  enviados.push({ path, body: init.body ? JSON.parse(String(init.body)) : null });
  return /\/api\/history\/last/.test(path) ? Response.json({ history: resposta }) : Response.json({ ok: true, saved: true });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-420-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { toggleSet, doneSets, valoresSerie, mexerSerie, loadRefs, ultimoTreino, addSet } from "./src/screens/treino/sessao.ts"; export { S, C } from "./src/lib/store/index.ts";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

let seq = 0;
const tick = () => new Promise((r) => setTimeout(r, 5));
const SUPINO = "Barbell_Bench_Press_-_Medium_Grip";
/** `past` = o que o servidor responde; `respondeu` = o app já recebeu a resposta (senão só há o S.past velho do localStorage). */
async function sessao(past: { kg: number; reps: number }[][], respondeu = true) {
  const e = M.C.EXERCISE_BY_ID[SUPINO];
  M.S.history = {}; M.S.historyGym = {}; M.S.historyRecent = {}; M.S.pastOutra = {}; M.S.account = { id: respondeu ? "conta-a" : `conta-sem-resposta-${++seq}` }; resposta = { [SUPINO]: past };
  M.S.past = respondeu ? {} : { [SUPINO]: past };
  M.S.session = { id: "a0f1c2d3-1111-4222-8333-944455566677", date: "2026-11-16", startedAt: Date.now(), finishedAt: null,
    plan: { name: "Teste", groups: ["inf"], items: [{ exerciseId: SUPINO, nm: e.nm, muscle: e.m, kind: e.kind, sets: 4, reps: e.r, rest: 60, alts: [] }] }, logs: {}, skipped: {}, rest: null, cur: 0, gymId: null };
  if (respondeu) await M.loadRefs();
  return M.S.session.plan.items[0];
}
const ULTIMO = [{ kg: 60, reps: 8 }, { kg: 60, reps: 8 }, { kg: 62.5, reps: 6 }, { kg: 60, reps: 7 }];

test("a série N mostra a série N do último treino, em fantasma", async () => {
  const it = await sessao([ULTIMO]);
  assert.deepEqual(M.valoresSerie(it, 2), { kg: 62.5, reps: 6, kgFantasma: true, repsFantasma: true });
});

test('"Feito" sem digitar registra o fantasma (carga e reps do último treino)', async () => {
  const it = await sessao([ULTIMO]);
  M.toggleSet(0, 0); M.toggleSet(0, 2); await tick();
  assert.deepEqual(M.doneSets(SUPINO), [{ kg: 60, reps: 8, n: 1 }, { kg: 62.5, reps: 6, n: 3 }], "as séries 1 e 3 (a 2 ficou de fora): o número real vai junto");
  const post = enviados.filter((x) => x.path.endsWith("/sets")).at(-1)!.body;
  assert.deepEqual({ kg: post.kg, reps: post.reps, setNo: post.setNo }, { kg: 62.5, reps: 6, setNo: 3 });
  assert.equal(M.valoresSerie(it, 0).kgFantasma, false, "série feita é sólida");
});

test("mexer deixa o valor sólido e a carga nova segue nas séries que ninguém mexeu", async () => {
  const it = await sessao([ULTIMO]);
  M.mexerSerie(0, 0, "kg", 65);
  assert.deepEqual(M.valoresSerie(it, 0), { kg: 65, reps: 8, kgFantasma: false, repsFantasma: true });
  assert.deepEqual(M.valoresSerie(it, 1), { kg: 65, reps: 8, kgFantasma: true, repsFantasma: true });
  M.toggleSet(0, 1);
  assert.deepEqual(M.doneSets(SUPINO), [{ kg: 65, reps: 8, n: 2 }], "Feito na série 2 registra a carga nova");
});

test("corrigir uma série feita grava a correção no servidor", async () => {
  await sessao([ULTIMO]);
  M.toggleSet(0, 0);
  const antes = enviados.length;
  M.mexerSerie(0, 0, "reps", 9); await tick();
  assert.equal(M.doneSets(SUPINO)[0].reps, 9);
  assert.ok(enviados.length > antes && enviados.at(-1)!.body.reps === 9);
});

test("1ª vez: sem fantasma, vale a sugestão do log (sólida) e a carga mexida segue adiante", async () => {
  const it = await sessao([]);
  const v = M.valoresSerie(it, 0);
  assert.equal(v.kgFantasma, false); assert.equal(v.repsFantasma, false);
  M.mexerSerie(0, 0, "kg", 40);
  assert.equal(M.valoresSerie(it, 3).kg, 40);
});

test("S.past do localStorage, sem resposta do servidor para esta conta e academia, não vira fantasma nem é registrado", async () => {
  const it = await sessao([ULTIMO], false);
  assert.equal(M.valoresSerie(it, 0).kgFantasma, false, "sem resposta do recorte: nada de fantasma");
  M.S.session.logs[SUPINO] = undefined; // log novo: a sugestão é a de sempre
  M.toggleSet(0, 0); await tick();
  assert.notEqual(M.doneSets(SUPINO)[0].kg, 60, 'o "Feito" não pode registrar a carga do histórico sem o recorte');
  await M.loadRefs();
  assert.equal(M.valoresSerie(it, 1).kg, 60, "com a resposta do servidor o fantasma aparece");
});

test("trocar de academia ou de conta apaga o fantasma até o servidor responder de novo", async () => {
  const it = await sessao([ULTIMO]);
  assert.equal(M.valoresSerie(it, 0).kgFantasma, true);
  M.S.session.gymId = "academia-b";
  assert.equal(M.valoresSerie(it, 0).kgFantasma, false, "outra academia");
  await M.loadRefs(); assert.equal(M.valoresSerie(it, 0).kgFantasma, true, "respondeu para a academia B");
  M.S.account = { id: "conta-b" };
  assert.equal(M.valoresSerie(it, 0).kgFantasma, false, "outra conta");
});

test("máquina só da outra academia: sem fantasma e o 'Feito' não registra a carga de lá", async () => {
  const MAQ = "Leg_Extensions", e = M.C.EXERCISE_BY_ID[MAQ];
  await sessao([]);
  M.S.historyGym = { [MAQ]: [{ gymId: "academia-a", startedAt: 1, sets: [{ kg: 80, reps: 10 }] }] };
  M.S.session.gymId = "academia-b";
  const it = { exerciseId: MAQ, nm: e.nm, muscle: e.m, kind: e.kind, sets: 3, reps: e.r, rest: 60, alts: [] };
  M.S.session.plan.items.push(it);
  assert.equal(M.valoresSerie(it, 0).kgFantasma, false);
  assert.equal(M.ultimoTreino(MAQ).sets, null);
  M.S.session.gymId = "academia-a";
  assert.equal(M.valoresSerie(it, 0).kg, 80, "na academia A vale");
});

test("Reps do seletor Tempo | Reps: o campo digitado vale (sem fantasma por cima)", async () => {
  const e = M.C.EXERCISE_BY_ID["Star_Jump"];
  await sessao([]);
  M.S.past = { Star_Jump: [[{ kg: 0, reps: 20 }]] }; resposta = { Star_Jump: [[{ kg: 0, reps: 20 }]] };
  const it = { exerciseId: "Star_Jump", nm: e.nm, muscle: e.m, kind: e.kind, sets: 2, reps: e.r, rest: 60, alts: [] };
  M.S.session.plan.items.push(it); M.S.session.medida = { Star_Jump: "reps" }; await M.loadRefs();
  const logs = M.S.session.logs; logs.Star_Jump = undefined;
  M.valoresSerie(it, 0); M.S.session.logs.Star_Jump[0].reps = "15"; // o campo antigo só grava o valor
  M.toggleSet(1, 0); await tick();
  assert.deepEqual(M.doneSets("Star_Jump")[0], { kg: 0, reps: 15 });
});

test('chip "+": a série nova nasce com a carga que a série de agora mostra', async () => {
  const it = await sessao([ULTIMO]);
  M.mexerSerie(0, 0, "kg", 65); M.toggleSet(0, 0); await tick();
  M.S.session.logs[SUPINO][1].kg = "55"; // a sugestão do log difere do fantasma
  M.addSet(0);
  assert.equal(M.S.session.logs[SUPINO].length, 5);
  assert.equal(M.valoresSerie(it, 4).kg, 65, "carga exibida (propagada da 1ª), não os 55 do log");
});

test("faixas que o servidor aceita: reps até 100 e carga até 600", async () => {
  const it = await sessao([ULTIMO]);
  M.mexerSerie(0, 0, "reps", 101); assert.equal(M.valoresSerie(it, 0).reps, 100);
  M.mexerSerie(0, 0, "kg", 900); assert.equal(M.valoresSerie(it, 0).kg, 600);
  M.mexerSerie(0, 0, "kg", -5); assert.equal(M.valoresSerie(it, 0).kg, 0);
});

test("série desfeita no meio: o histórico guarda o número real das séries", async () => {
  await sessao([]);
  M.toggleSet(0, 0); M.toggleSet(0, 1); M.toggleSet(0, 2); await tick();
  M.toggleSet(0, 0); await tick(); // desfaz a 1ª: sobram a 2 e a 3
  assert.deepEqual(M.doneSets(SUPINO).map((x: any) => x.n), [2, 3]);
});

test("o último treino veio do servidor com lacuna (séries 1 e 3, número real em `n`): a série 2 não herda a carga da 3", async () => {
  const it = await sessao([[{ n: 1, kg: 60, reps: 8 }, { n: 3, kg: 70, reps: 5 }] as any]);
  const v2 = M.valoresSerie(it, 1);
  assert.ok(!v2.kgFantasma && !v2.repsFantasma && v2.kg !== 70 && v2.reps !== 5, "sem fantasma na série pulada");
  assert.deepEqual(M.valoresSerie(it, 2), { kg: 70, reps: 5, kgFantasma: true, repsFantasma: true });
});
