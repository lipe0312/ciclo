// #610 Evolução › Músculos na tela: o seletor de Período também aparece no detalhe do músculo (em 390 a lista some), o modo mapa sobrevive à troca de
// período (a tela monta de novo), o detalhe traz o último treino série a série, e abrir Músculos não marca conquistas como vistas. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#evolucao/musculo");
Object.assign(globalThis, { window: globalThis });
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });
const EXPORTS = `export { default as Musculos } from "./src/screens/evolucao/musculo.tsx";
  export { evolucao, janelaEvolucao } from "@ciclo/core/evolucao";
  export { REGRAS_MEDIAS_PADRAO } from "@ciclo/core/comida-medias";
  export { S, today } from "./src/lib/store/index.ts";
  export { weeklyTargets } from "@ciclo/core";
  export { degrauMapa } from "@ciclo/core/evolucao-musculo";
  export { h, render } from "preact";`;
let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-610-")), out = join(dir, "m.mjs");
  try {
    await build({ stdin: { contents: EXPORTS, resolveDir: join(import.meta.dirname, ".."), loader: "ts" }, bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out,
      jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"] });
    M = await import(pathToFileURL(out).href);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
const tick = () => new Promise((r) => setTimeout(r, 5));
const add = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

function visao(metaSemanal: Record<string, number> | undefined = { ombro: 12 }) {
  const hoje = M.today, primeiro = add(hoje, -60), sets: any[] = [], sessoes: string[] = [];
  for (let d = primeiro; d <= hoje; d = add(d, 3)) { sets.push({ date: d, muscle: "ombro", n: 4 }); sessoes.push(d); }
  const raw = { de: add(hoje, -400).slice(0, 7), ate: hoje.slice(0, 7), sets, e1rm: [], sessoes, presenca: [], cardio: [], refeicoes: [], naoComi: [], bebida: [], agua: [], sono: [], alcool: [], peso: [], medidas: [],
    recordeAntes: [], primeiro, comecoCorpo: { peso: null, braco: null, cintura: null, ombro: null }, regrasMedias: M.REGRAS_MEDIAS_PADRAO };
  const j = M.janelaEvolucao("3m", hoje, { primeiro });
  return M.evolucao(j.j, [raw], { hoje, prioridades: ["ombro"], diasMeta: 3, objetivo: { bracoCm: 1.5, cinturaCm: 0, pesoKg: 1.5 }, metaProteina: 150, metaKcal: 2500, metaSemanal });
}
const montar = async (id: string | undefined, v = visao()) => {
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.Musculos, { id, v, cab: M.h("header", { class: "cab" }), notas: null, filtrosDetalhe: M.h("div", { class: "evo-filtros-det" }, "Período: 3 meses"), periodo: "3 meses", rotaMusculo: (m: string) => `#evolucao/musculo/${m}` }), r);
  for (let i = 0; i < 4; i++) await tick();
  return r;
};
const botao = (r: No, t: string) => r.todos().find((e) => e.localName === "button" && texto(e).includes(t));

test("o detalhe do músculo traz o seletor de Período (no celular a lista e o cabeçalho somem)", async () => {
  const r = await montar("ombro");
  const det = r.porClasse("mu-detalhe")[0];
  assert.ok(texto(det).includes("Período: 3 meses"), "o seletor está dentro do detalhe");
  assert.ok(det.porClasse("evo-filtros-det").length === 1);
});

test("o detalhe restaura o último treino série a série e a carga da melhor série (com o cartão de força convivendo)", async () => {
  M.S.history = { Cable_Seated_Lateral_Raise: [{ kg: 8, reps: 10 }, { kg: 8, reps: 9 }, { kg: 7, reps: 10 }] };
  M.S.past = {};
  const r = await montar("ombro");
  const det = texto(r.porClasse("mu-detalhe")[0]);
  assert.match(det, /Séries/);
  assert.match(det, /Último treino/, "o cartão do último treino série a série");
});

test("o modo mapa fica entre as trocas de período (a tela monta de novo)", async () => {
  let r = await montar(undefined);
  botao(r, "Ver no mapa")!.click(); for (let i = 0; i < 3; i++) await tick();
  assert.ok(botao(r, "Ver em lista"), "virou mapa");
  r = await montar(undefined); // trocar o período recarrega: a tela monta de novo
  assert.ok(botao(r, "Ver em lista"), "continua no mapa");
  botao(r, "Ver em lista")!.click(); for (let i = 0; i < 3; i++) await tick();
  r = await montar(undefined);
  assert.ok(botao(r, "Ver no mapa"), "e a volta para a lista também fica");
});

test("abrir Músculos não marca conquistas como vistas (a aba não as mostra)", () => {
  const src = readFileSync(new URL("../src/screens/evolucao/index.tsx", import.meta.url), "utf8");
  assert.match(src, /if \(!musculo && v\?\.conquistas\.length\) marcarVistas/);
});

test("#667 período com semanas passadas: a lista sai sem meta e sem NaN (a meta é a desta semana)", async () => {
  const v = visao({});
  for (const l of v.musculos.linhas) assert.equal(l.meta, 0);
  const r = await montar(undefined, v), lista = r.porClasse("mu-mestre")[0];
  assert.match(texto(lista), /\d+ séries/);
  assert.doesNotMatch(texto(r), /meta|\d+ de \d+ séries|o plano pede|NaN/);
  assert.equal(lista.porClasse("sem-meta").length, lista.porClasse("gr-v-um").length, "nenhuma barra, cheia ou vazia, traz a marca da meta");
});

test("#667 o mapa fica nos períodos longos, pintado pelo alvo recomendado e rotulado assim, nunca como meta", async () => {
  M.S.profile = { ...M.S.profile, level: 1, priorities: ["ombro"] };
  const mapa = async (v: any) => {
    let r = await montar(undefined, v);
    botao(r, "Ver no mapa")!.click(); for (let i = 0; i < 3; i++) await tick();
    const m = r.porClasse("mu-mapa-c")[0], figs = r.todos().filter((e) => (e.getAttribute("class") ?? "").split(" ").includes("mu-mapa"));
    const o = { txt: texto(m), rotulos: figs.map((e) => e.getAttribute("aria-label") ?? "").join(" "), cor: (d: number) => m.porClasse(`cp-d${d}`).length };
    botao(r, "Ver em lista")!.click(); for (let i = 0; i < 3; i++) await tick();
    return o;
  };
  const longo = visao({}), l = longo.musculos.linhas.find((x: any) => x.muscle === "ombro"), alvo = M.weeklyTargets(1, ["ombro"]).ombro;
  const a = await mapa(longo), d = M.degrauMapa(l.mediaSemanal, alvo);
  assert.ok(d > 0 && a.cor(d) > 0, `ombro (${l.mediaSemanal} de ${alvo}) pintado no degrau ${d}`);
  assert.match(a.txt, /recomendado/); assert.match(a.rotulos, /recomendado/);
  assert.doesNotMatch(a.txt + a.rotulos, /meta(?!de)|batid/, "não fala em meta");
  const s = await mapa(visao()); // com meta (Semana): como antes
  assert.match(s.txt, /meta batida/); assert.doesNotMatch(s.txt + s.rotulos, /recomendado/);
});

test("#667 a meta desta semana não é aplicada ao histórico (Evolução fora da Semana e resumo de treino)", () => {
  const ler = (f: string) => readFileSync(new URL(`../src/screens/${f}`, import.meta.url), "utf8");
  assert.match(ler("evolucao/estado.ts"), /comMeta = periodo === "semana"[\s\S]*metaSemanal: comMeta \? metasDaSemana\(\) : undefined/);
  const vol = ler("treino-resumo/index.tsx").split("function VolumeBloco")[1].split("function ForcaBloco")[0];
  assert.doesNotMatch(vol.match(/<Colunas [^\n]*/)![0], /meta/, "as colunas são de várias semanas");
});

test("#703 uma série num período longo (média 0,0) pinta o mapa no tom mais fraco; sem série, apagado", async () => {
  const mapa = async (total: number) => {
    const v = visao({});
    for (const l of v.musculos.linhas) Object.assign(l, l.muscle === "ombro" ? { total, mediaSemanal: total ? 0 : null } : { total: 0, mediaSemanal: null });
    const r = await montar(undefined, v);
    botao(r, "Ver no mapa")!.click(); for (let i = 0; i < 3; i++) await tick();
    const m = r.porClasse("mu-mapa-c")[0], cores = [1, 2, 3].map((d) => m.porClasse(`cp-d${d}`).length);
    botao(r, "Ver em lista")!.click(); for (let i = 0; i < 3; i++) await tick();
    return cores;
  };
  const nada = await mapa(0), uma = await mapa(1);
  assert.ok(uma[0] > nada[0], "a região do ombro ganha o 1º degrau");
  assert.deepEqual(uma.slice(1), nada.slice(1), "e nenhum degrau mais forte");
});
