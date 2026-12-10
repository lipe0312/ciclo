// #249 A tela só sugere mais carga com o topo confirmado e diz quantos treinos faltam ("Topo 1 de 2: repita a carga para confirmar").
// Terminar o treino entra na contagem. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { instalarNavegador } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#treino");
// o relógio do modo treino (setInterval em sessao.ts) não pode segurar o processo do teste
const si = globalThis.setInterval;
(globalThis as any).setInterval = (f: () => void, ms: number) => { const t = si(f, ms); (t as any).unref?.(); return t; };
(globalThis as any).fetch = async () => Response.json({ ok: true });

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-249-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { suggestFor, historicoNaAcademia, registrarHistorico } from "./src/lib/store/regras.ts"; export { doneSets } from "./src/screens/treino/sessao.ts"; export { S, C } from "./src/lib/store/index.ts";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const HALT = "Dumbbell_Bicep_Curl", EXT = "Leg_Extensions"; // rosca 8–12 (passo 1) · extensora 12–15 (passo 5, por academia)
const item = (id: string) => { const e = M.C.EXERCISE_BY_ID[id]; return { exerciseId: id, nm: e.nm, muscle: e.m, kind: e.kind, sets: 3, reps: e.r, rest: 60, alts: [] }; };
const sets = (kg: number, reps = 12) => [{ kg, reps }, { kg, reps }, { kg, reps }];
function cena() {
  M.S.session = null; M.S.pastOutra = {}; M.S.past = {}; M.S.history = {}; M.S.historyGym = {}; M.S.historyRecent = {}; M.S.ui.gymId = "centro";
  M.S.gyms = [{ id: "centro", name: "Centro", equipment: [], busyHours: [] }, { id: "bairro", name: "Bairro", equipment: [], busyHours: [] }];
}

test("1 sessão no topo: mantém a carga e mostra o progresso; 2 seguidas: sobe", () => {
  cena();
  M.S.history[HALT] = sets(12); M.S.historyRecent[HALT] = [{ gymId: "centro", startedAt: 2, sets: sets(12) }];
  const um = M.suggestFor(item(HALT));
  assert.deepEqual([um.kg, um.reps, um.note], [12, 12, "Topo 1 de 2: repita a carga para confirmar"]);
  M.S.historyRecent[HALT].push({ gymId: "centro", startedAt: 1, sets: sets(12) });
  const dois = M.suggestFor(item(HALT));
  assert.deepEqual([dois.kg, dois.reps], [13, 8]);
  assert.match(dois.note, /\+1 kg/);
});

test("fora do topo ou carga diferente: o texto de sempre, sem contagem", () => {
  cena();
  M.S.history[HALT] = sets(12, 9); M.S.historyRecent[HALT] = [{ gymId: "centro", startedAt: 2, sets: sets(12, 9) }, { gymId: "centro", startedAt: 1, sets: sets(12) }];
  const s = M.suggestFor(item(HALT));
  assert.deepEqual([s.kg, s.reps, s.note], [12, 10, "Mesma carga, +1 rep na série mais fraca."]);
});

test("máquina: a contagem é da academia do treino; a sessão de outra academia nem conta nem zera", () => {
  cena();
  M.S.history[EXT] = sets(50, 15);
  M.S.historyGym[EXT] = [{ gymId: "centro", startedAt: 4, sets: sets(50, 15) }, { gymId: "bairro", startedAt: 3, sets: sets(20, 8) }, { gymId: "centro", startedAt: 2, sets: sets(50, 15) }];
  assert.equal(M.suggestFor(item(EXT)).kg, 55, "centro: 2 seguidas (a do bairro, abaixo do fundo, não zera)");
  M.S.ui.gymId = "bairro";
  assert.match(M.suggestFor(item(EXT)).note, /Mesma carga/, "bairro: a sessão fraca de lá, sem a do centro");
});

test("terminar o treino entra na contagem: 1º topo mostra 1 de 2; o 2º sobe; guarda só as últimas N", () => {
  cena();
  M.registrarHistorico(HALT, "centro", 100, sets(12));
  assert.match(M.suggestFor(item(HALT)).note, /Topo 1 de 2/);
  M.registrarHistorico(HALT, "centro", 200, sets(12));
  assert.equal(M.suggestFor(item(HALT)).kg, 13);
  M.registrarHistorico(HALT, "centro", 300, sets(13, 8));
  assert.equal(M.S.historyRecent[HALT].length, M.C.SESSOES_PARA_SUBIR);
  assert.equal(M.suggestFor(item(HALT)).kg, 13, "subiu e voltou ao fundo: começa de novo");
  assert.match(M.suggestFor(item(HALT)).note, /Mesma carga/);
  // máquina: as últimas N de cada academia
  M.registrarHistorico(EXT, "centro", 1, sets(50, 15)); M.registrarHistorico(EXT, "bairro", 2, sets(30, 15)); M.registrarHistorico(EXT, "centro", 3, sets(50, 15)); M.registrarHistorico(EXT, "centro", 4, sets(50, 15));
  assert.deepEqual(M.S.historyGym[EXT].map((g: any) => [g.gymId, g.startedAt]), [["centro", 4], ["centro", 3], ["bairro", 2]]);
  assert.equal(M.suggestFor(item(EXT)).kg, 55);
});

test("série por tempo: sem sugestão de carga nem texto de progressão", () => {
  cena();
  M.S.history.Plank = [{ kg: 0, reps: 0, segundos: 60 }]; M.S.historyRecent.Plank = [{ gymId: null, startedAt: 2, sets: [{ kg: 0, reps: 0, segundos: 60 }] }, { gymId: null, startedAt: 1, sets: [{ kg: 0, reps: 0, segundos: 60 }] }];
  const s = M.suggestFor(item("Plank"));
  assert.deepEqual([s.kg, s.note], [null, ""]);
});

test("ordem pelo dia do treino: a sessão do dia mais novo manda, mesmo com started_at menor", () => {
  cena();
  M.S.historyRecent[HALT] = [{ gymId: "centro", startedAt: 900, dia: "2026-11-08", sets: sets(12) }, { gymId: "centro", startedAt: 500, dia: "2026-11-12", sets: sets(14) }];
  assert.deepEqual(M.historicoNaAcademia(HALT, "centro").ultima, sets(14));
});

test("fechar o treino: a série por tempo guarda os segundos e não as reps pré-preenchidas (a mesma conta do doneSets que o Terminar usa)", () => {
  cena();
  M.S.session = { id: "x", date: "2026-11-16", startedAt: 1, finishedAt: null, plan: { items: [] }, skipped: {}, gymId: "centro",
    logs: { Plank: [{ kg: "", reps: 12, done: true, modo: "tempo", seg: "45" }, { kg: "", reps: 12, done: false, modo: "tempo", seg: "45" }], [HALT]: [{ kg: "12", reps: "10", done: true }] } };
  assert.deepEqual(M.doneSets("Plank"), [{ kg: 0, reps: 0, segundos: 45 }]);
  assert.deepEqual(M.doneSets(HALT), [{ kg: 12, reps: 10 }]);
  M.S.session = null;
});

test("cache local: sem a lista por academia, o topo de uma academia não conta na outra", () => {
  cena();
  // sem historyGym (aparelho ainda sem a lista do servidor): o que há em `past` não diz de que academia veio
  M.S.past[EXT] = [sets(50, 15), sets(50, 15)];
  M.S.history[EXT] = sets(50, 15);
  M.S.ui.gymId = "bairro";
  assert.match(M.suggestFor(item(EXT)).note, /Topo 1 de 2|Mesma carga|outra academia|1ª série/, "uma sessão de origem incerta nunca confirma sozinha");
  assert.notEqual(M.suggestFor(item(EXT)).kg, 55);
  M.registrarHistorico(EXT, "bairro", 500, sets(50, 15), "2026-11-16");
  assert.deepEqual(M.S.historyGym[EXT].map((g: any) => g.gymId), ["bairro"], "só a sessão registrada, na academia dela");
  assert.match(M.suggestFor(item(EXT)).note, /Topo 1 de 2/, "bairro: 1 de 2; as 2 de origem incerta não entram");
  M.S.ui.gymId = "centro";
  assert.equal(M.historicoNaAcademia(EXT, "centro").ultima, null, "a sessão do bairro não vale no centro");
  assert.notEqual(M.suggestFor(item(EXT)).kg, 55);
});

test("meta fixa na tela: 10/10/9 com meta 10 não conta", () => {
  cena();
  const it = { ...item(HALT), reps: [10, 10] as [number, number] };
  M.S.history[HALT] = [{ kg: 12, reps: 10 }, { kg: 12, reps: 10 }, { kg: 12, reps: 9 }];
  M.S.historyRecent[HALT] = [{ gymId: "centro", startedAt: 2, sets: M.S.history[HALT] }, { gymId: "centro", startedAt: 1, sets: sets(12, 10) }];
  assert.equal(M.suggestFor(it).kg, 12);
  assert.doesNotMatch(M.suggestFor(it).note, /Topo/);
});

test("exercício por tempo do catálogo nunca progride por reps, nem sem segundos gravados", () => {
  cena();
  M.S.history.Plank = [{ kg: 0, reps: 12 }]; M.S.historyRecent.Plank = [{ gymId: null, startedAt: 2, sets: [{ kg: 0, reps: 12 }] }, { gymId: null, startedAt: 1, sets: [{ kg: 0, reps: 12 }] }];
  const s = M.suggestFor(item("Plank"));
  assert.deepEqual([s.kg, s.note], [null, ""]);
});
