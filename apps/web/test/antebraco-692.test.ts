// #692 (ADR-0024) Antebraço nas telas: aparece só para quem treinou, sem meta e sem cobrança de 2×; o mapa pinta; o Terminar de um treino só de punho
// não pergunta o pump do bíceps; e nenhuma lista de escolha ganhou antebraço. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#treino");
// o relógio da sessão (setInterval em sessao.ts) não pode segurar o processo do teste
const si = globalThis.setInterval;
(globalThis as any).setInterval = (f: () => void, ms: number) => { const t = si(f, ms); (t as any).unref?.(); return t; };
Object.assign(globalThis, { window: globalThis });
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });

const WEB = join(import.meta.dirname, "..");
const EXPORTS = `export { default as Musculos } from "./src/screens/evolucao/musculo.tsx"; export { Volume } from "./src/screens/semana/volume.tsx";
export { openFinish } from "./src/screens/treino/folhas.tsx"; export { Folha, setSheetRerender } from "./src/lib/folha/index.tsx";
export { evolucao, janelaEvolucao } from "@ciclo/core/evolucao"; export { REGRAS_MEDIAS_PADRAO } from "@ciclo/core/comida-medias";
export { S, C, today } from "./src/lib/store/index.ts"; export { lastGroup } from "./src/lib/store/regras.ts"; export { h, render } from "preact";`;
let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-692-")), out = join(dir, "m.mjs");
  await build({ stdin: { contents: EXPORTS, resolveDir: WEB, loader: "ts" }, bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"] });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const tick = () => new Promise((r) => setTimeout(r, 5));
const monta = async (comp: unknown, props: Record<string, unknown> = {}) => {
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(comp, props), r);
  for (let i = 0; i < 4; i++) await tick();
  return r;
};
const PUNHO = "Palms-Up_Barbell_Wrist_Curl_Over_A_Bench";

test("Semana: a linha do antebraço só existe com série, sem meta, e não entra em '2×' nem em 'só 1 vez'", async () => {
  M.S.profile.priorities = ["biceps"];
  const dois = Object.fromEntries(M.C.MUSCULOS_DO_PLANO.map((m: string) => [m, 2]));
  const s = (punho: boolean) => ({ targets: M.C.weeklyTargets(1, ["biceps"]), meta: null,
    projected: { done: { ...Object.fromEntries(M.C.MUSCULOS_DO_PLANO.map((m: string) => [m, 8])), ...(punho ? { antebraco: 4 } : {}) }, freq: { ...dois, ...(punho ? { antebraco: 1 } : {}) } },
    estimulos: { ...Object.fromEntries(M.C.MUSCULOS_DO_PLANO.map((m: string) => [m, [4, 4]])), ...(punho ? { antebraco: [4] } : {}) } });
  const sem = texto(await monta(M.Volume, { s: s(false) })), r = await monta(M.Volume, { s: s(true) }), com = texto(r);
  assert.ok(!sem.includes("Antebraço"), "quem não treina não vê");
  assert.match(sem, /11 de 11 músculos/);
  assert.match(com, /11 de 11 músculos/);
  assert.match(com, /Antebraço/);
  assert.ok(!/só 1 vez|1 vez na semana/i.test(com), com);
  const linha = r.todos().find((e) => e.localName === "button" && String(e.attrs["aria-label"]).startsWith("Antebraço"))!;
  assert.match(String(linha.attrs["aria-label"]), /4 séries.*sem meta$/);
  assert.ok(r.todos().some((e) => String(e.attrs.class).includes("gr-v-tri sem-meta")), "sem a marca de meta");
});

test("mapa da Evolução: antebraço treinado é pintado e a legenda explica; sem treino, nada muda", async () => {
  const hoje = M.today as string, sets = (extra: unknown[]) => [{ date: hoje, muscle: "ombro", n: 8 }, ...extra];
  const v = (extra: unknown[]) => M.evolucao(M.janelaEvolucao("semana", hoje, { primeiro: hoje }).j, [{ de: hoje.slice(0, 7), ate: hoje.slice(0, 7), sets: sets(extra), e1rm: [], sessoes: [hoje], presenca: [], cardio: [], refeicoes: [], naoComi: [],
    bebida: [], agua: [], sono: [], alcool: [], peso: [], medidas: [], recordeAntes: [], primeiro: hoje, comecoCorpo: { peso: null, braco: null, cintura: null, ombro: null }, regrasMedias: M.REGRAS_MEDIAS_PADRAO }],
    { hoje, prioridades: ["ombro"], diasMeta: 3, objetivo: { bracoCm: 0, cinturaCm: 0, pesoKg: 0 }, metaProteina: 0, metaKcal: 0, metaSemanal: M.C.weeklyTargets(1, ["ombro"]) });
  const tela = async (extra: unknown[]) => {
    const r = await monta(M.Musculos, { id: undefined, v: v(extra), cab: null, notas: null, filtrosDetalhe: null, periodo: "Semana", rotaMusculo: (m: string) => `#evolucao/musculo/${m}` });
    const b = r.todos().find((e) => e.localName === "button" && texto(e).includes("Ver no mapa"));
    b?.click(); for (let i = 0; i < 3; i++) await tick();
    return r;
  };
  const pintadas = (r: No) => r.todos().filter((e) => /\bd[123]\b|cp-d[123]/.test(String(e.attrs.class)) && !String(e.attrs.class).includes("mu-sw")).length;
  const sem = await tela([]), com = await tela([{ date: hoje, muscle: "antebraco", n: 4 }]);
  assert.ok(!texto(sem).includes("músculo sem meta"));
  assert.ok(texto(com).includes("músculo sem meta"), "legenda");
  assert.ok(pintadas(com) > pintadas(sem), `regiões pintadas: ${pintadas(sem)} → ${pintadas(com)}`);
});

test("Terminar: treino só de punho pergunta só o antebraço; com bíceps feito, pergunta os dois", async () => {
  const item = (exerciseId: string) => { const e = M.C.EXERCISE_BY_ID[exerciseId]; return { exerciseId, nm: e.nm, muscle: e.m, kind: e.kind, sets: 3, reps: e.r, rest: e.rest, alts: [] }; };
  const tela = async (feitos: string[]) => {
    const itens = [item("Incline_Dumbbell_Curl"), item(PUNHO)];
    M.S.session = { id: "x", date: M.today, startedAt: Date.now(), finishedAt: null, skipped: {}, plan: { name: "Treino", groups: ["sup"], items: itens }, logs: Object.fromEntries(feitos.map((id) => [id, [{ kg: 10, reps: 12, done: true }]])) };
    M.S.ui.fb = null;
    M.setSheetRerender(() => {});
    M.openFinish();
    const r = await monta(M.Folha);
    M.S.session = null;
    return r.todos().filter((e) => String(e.attrs.class).includes("fin-rot")).map(texto);
  };
  assert.deepEqual(await tela([PUNHO]), ["Antebraço"]);
  assert.deepEqual(await tela(["Incline_Dumbbell_Curl", PUNHO]), ["Bíceps", "Antebraço"]);
});

test("grupo do dia no app: a sessão só de punho é pulada", () => {
  const antes = M.S.week.sessions;
  M.S.week.sessions = [{ date: "2020-01-06", groups: ["inf"] }, { date: "2020-01-07", groups: ["sup"], foraDoPlano: true }];
  assert.equal(M.lastGroup(), "inf");
  M.S.week.sessions = antes;
});

test("nenhuma lista de escolha ou contagem do app usa todos os músculos registrados", () => {
  // MUSCLE_IDS só na Biblioteca (filtro da busca, por onde se acham os 4 exercícios): o resto usa MUSCULOS_DO_PLANO ou musculosComVolume
  for (const f of ["perfil/index.tsx", "treino/gerar.tsx", "semana/index.tsx", "semana/volume.tsx", "semana/demo.ts", "claude/caixa.tsx"])
    assert.ok(!readFileSync(join(WEB, "src/screens", f), "utf8").includes("MUSCLE_IDS"), f);
  assert.ok(readFileSync(join(WEB, "src/screens/treino/biblioteca.tsx"), "utf8").includes("MUSCLE_IDS"));
});
