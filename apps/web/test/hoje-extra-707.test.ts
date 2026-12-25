// #707 Dia extra no topo do Hoje: terminado diz que o treino foi feito e abre o resumo; com a sessão aberta, "Continuar treino".
// A semana é a do core. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#hoje");
Object.assign(globalThis, { window: globalThis });

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-707-")), out = join(dir, "m.mjs");
  await build({ stdin: { contents: `export { Hero } from "./src/screens/hoje/topo.tsx"; export { adotarSemana } from "./src/screens/semana/estado.ts";
    export { S, C, today } from "./src/lib/store/index.ts"; export { h, render } from "preact";`, resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"] });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

/** Topo do Hoje num dia extra, com séries registradas; `aberta` = a sessão ainda não terminou. */
async function topoNoExtra(aberta: boolean, abertasNaSemana = false) {
  const { C } = M, hoje = M.today as string;
  const profile = { daysUsual: ["seg", "qua", "sex"], daysTarget: 3, minutes: 60, priorities: ["biceps"], dayGym: {}, gyms: [{ id: "a1", equipment: C.EQUIPMENT.map((e: any) => e.id) }] };
  const inp = { weekStart: C.mondayOf(hoje), today: hoje, sets: {}, attendance: {}, profile, targets: C.weeklyTargets(1, ["biceps"]), overrides: { [hoje]: { kind: "extra" } } };
  const plan = C.planWeek(inp);
  const feito = { ...inp, sets: { [hoje]: { peito: 3 } }, attendance: abertasNaSemana ? {} : { [hoje]: "fui" }, ...(abertasNaSemana ? { abertas: [hoje] } : {}) };
  const s = { ...C.weekView(feito, plan), version: 1, versions: [], progression: { changes: [], deload: { on: false, reason: null } } };
  const dia = s.days.find((d: any) => d.date === hoje);
  M.adotarSemana(s);
  M.S.session = { id: "x", date: hoje, startedAt: Date.now() - 6e5, finishedAt: aberta ? null : Date.now(), plan: dia.plan, logs: {} };
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.Hero, { view: { series: null, semanaPassada: null } }), r);
  for (let i = 0; i < 4; i++) await new Promise((ok) => setTimeout(ok, 5));
  M.S.session = null;
  const botao = r.todos().find((e) => e.localName === "a" && /treino/i.test(texto(e)))!;
  return { dia, topo: texto(r), botao: texto(botao), href: botao.getAttribute("href") };
}

test("dia extra terminado: mostra feito e abre o resumo", async () => {
  const { dia, topo, botao, href } = await topoNoExtra(false);
  assert.deepEqual([dia.kind, dia.status, !!dia.plan], ["extra", "extra", true]);
  assert.match(topo, /Feito\. Bom descanso\./);
  assert.equal(botao, "Ver o resumo do treino");
  assert.equal(href, "#treino/resumo");
});

for (const [nome, abertas] of [["presença já marcada no dia", false], ["só a sessão aberta", true]] as const)
  test(`dia extra com a sessão aberta (${nome}): Continuar treino`, async () => {
    const { topo, botao, href } = await topoNoExtra(true, abertas);
    assert.equal(botao, "Continuar treino");
    assert.equal(href, "#treino");
    assert.ok(!/Feito/.test(topo), topo);
  });
