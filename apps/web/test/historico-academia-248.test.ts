// #248 A sugestão de carga olha só o histórico da academia do treino nas máquinas e polias (halter vale em qualquer lugar);
// na 1ª vez numa academia, usa a de outra como estimativa e avisa. Dados fictícios.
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
(globalThis as any).fetch = async () => Response.json({ ok: true });

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-248-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { suggestFor, historicoNaAcademia, registrarHistorico } from "./src/lib/store/regras.ts"; export { S, C } from "./src/lib/store/index.ts";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const EXT = "Leg_Extensions", HALT = "Dumbbell_Bicep_Curl";
const item = (id: string) => { const e = M.C.EXERCISE_BY_ID[id]; return { exerciseId: id, nm: e.nm, muscle: e.m, kind: e.kind, sets: 3, reps: e.r, rest: 60, alts: [] }; };
const sets = (kg: number) => [{ kg, reps: 15 }, { kg, reps: 15 }, { kg, reps: 15 }];
function cena() {
  M.S.session = null; M.S.pastOutra = {}; M.S.past = {};
  M.S.gyms = [{ id: "centro", name: "Centro", equipment: [], busyHours: [] }, { id: "bairro", name: "Bairro", equipment: [], busyHours: [] }];
  M.S.history = { [EXT]: sets(55), [HALT]: sets(14) }; // a mais recente de qualquer lugar
  // #249 duas sessões no topo por academia: é o que confirma o topo e libera a subida
  M.S.historyGym = { [EXT]: [{ gymId: "centro", startedAt: 300, sets: sets(55) }, { gymId: "centro", startedAt: 250, sets: sets(55) }, { gymId: "bairro", startedAt: 200, sets: sets(35) }, { gymId: "bairro", startedAt: 150, sets: sets(35) }] };
  M.S.historyRecent = { [HALT]: [{ gymId: "centro", startedAt: 300, sets: sets(14) }, { gymId: "bairro", startedAt: 250, sets: sets(14) }] };
}

test("máquina: cada academia sugere pela sua última sessão; halter, pela mais recente de qualquer uma", () => {
  cena();
  M.S.ui.gymId = "centro";
  const c = M.suggestFor(item(EXT)), cH = M.suggestFor(item(HALT));
  M.S.ui.gymId = "bairro";
  const b = M.suggestFor(item(EXT)), bH = M.suggestFor(item(HALT));
  assert.equal(c.kg, 60, "centro: bateu 15 em todas com 55 → +5 kg");
  assert.equal(b.kg, 40, "bairro: bateu 15 em todas com 35 → +5 kg (a carga do centro não entra)");
  assert.equal(cH.kg, bH.kg, "halter: igual em qualquer academia");
});

test("1ª vez numa academia nova: estimativa da outra, source familia e o aviso 'confira na 1ª série'", () => {
  cena();
  M.S.gyms.push({ id: "nova", name: "Nova", equipment: [], busyHours: [] });
  M.S.ui.gymId = "nova";
  const s = M.suggestFor(item(EXT));
  assert.equal(s.note, "Carga de outra academia: confira na 1ª série");
  assert.ok(s.kg > 0 && s.kg <= 55, `estimativa ${s.kg}`);
  assert.equal(M.suggestFor(item(HALT)).note.includes("outra academia"), false, "halter não avisa: vale em qualquer lugar");
});

test("sessão em andamento manda: a academia do treino, não a da tela", () => {
  cena();
  M.S.ui.gymId = "centro";
  M.S.session = { id: "x", date: "2026-11-16", startedAt: 1, finishedAt: null, plan: { items: [] }, logs: {}, skipped: {}, gymId: "bairro" };
  assert.equal(M.suggestFor(item(EXT)).kg, 40);
  M.S.session = null;
});

test("ao terminar: vira a última do aparelho na academia dela e some a estimativa", () => {
  cena();
  M.S.gyms.push({ id: "nova", name: "Nova", equipment: [], busyHours: [] });
  M.S.pastOutra[EXT] = { gymId: "centro", sets: sets(55) };
  M.registrarHistorico(EXT, "nova", 400, sets(30));
  assert.deepEqual(M.historicoNaAcademia(EXT, "nova").ultima, sets(30));
  assert.deepEqual(M.historicoNaAcademia(EXT, "centro").ultima, sets(55), "a do centro não muda");
  assert.equal(M.S.pastOutra[EXT], undefined);
});
