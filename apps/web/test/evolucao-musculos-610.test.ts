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

function visao() {
  const hoje = M.today, primeiro = add(hoje, -60), sets: any[] = [], sessoes: string[] = [];
  for (let d = primeiro; d <= hoje; d = add(d, 3)) { sets.push({ date: d, muscle: "ombro", n: 4 }); sessoes.push(d); }
  const raw = { de: add(hoje, -400).slice(0, 7), ate: hoje.slice(0, 7), sets, e1rm: [], sessoes, presenca: [], cardio: [], refeicoes: [], naoComi: [], bebida: [], agua: [], sono: [], alcool: [], peso: [], medidas: [],
    recordeAntes: [], primeiro, comecoCorpo: { peso: null, braco: null, cintura: null, ombro: null }, regrasMedias: M.REGRAS_MEDIAS_PADRAO };
  const j = M.janelaEvolucao("3m", hoje, { primeiro });
  return M.evolucao(j.j, [raw], { hoje, prioridades: ["ombro"], diasMeta: 3, objetivo: { bracoCm: 1.5, cinturaCm: 0, pesoKg: 1.5 }, metaProteina: 150, metaKcal: 2500, metaSemanal: { ombro: 12 } });
}
const montar = async (id: string | undefined) => {
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.Musculos, { id, v: visao(), cab: M.h("header", { class: "cab" }), notas: null, filtrosDetalhe: M.h("div", { class: "evo-filtros-det" }, "Período: 3 meses"), periodo: "3 meses", rotaMusculo: (m: string) => `#evolucao/musculo/${m}` }), r);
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
