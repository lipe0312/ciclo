// #609 "Por refeição" redesenhado: 5 refeições com ícone de comida, refeição sem registro discreta (traço, sem barra), o Seg troca a
// métrica e o toque rola até o cartão da refeição. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#comida");
Object.assign(globalThis, { window: globalThis });
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });
const EXPORTS = `export { PorRefeicao, ICONE_REFEICAO } from "./src/screens/comida/resumo.tsx";
  export { S, today } from "./src/lib/store/index.ts";
  export { h, render } from "preact";`;
let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-609-")), out = join(dir, "m.mjs");
  try {
    await build({ stdin: { contents: EXPORTS, resolveDir: join(import.meta.dirname, ".."), loader: "ts" }, bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out,
      jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"] });
    M = await import(pathToFileURL(out).href);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
const tick = () => new Promise((r) => setTimeout(r, 5));
const linhas = (r: No) => r.porClasse("cm-ref");
const nome = (e: No) => texto(e.porClasse("cm-ref-n")[0]);

async function montar() {
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.PorRefeicao, { dia: M.today }), r);
  for (let i = 0; i < 4; i++) await tick();
  return r;
}

test("5 refeições na ordem, cada uma com o ícone de comida; sem registro: traço, tom secundário e nenhuma barra", async () => {
  M.S.food = [
    { id: "a", date: M.today, meal: "cafe", kcal: 400, prot: 30, text: "ovos" },
    { id: "b", date: M.today, meal: "almoco", kcal: 700, prot: 50, text: "frango e arroz" },
  ];
  const r = await montar();
  const ls = linhas(r);
  assert.deepEqual(ls.map(nome), ["Café", "Almoço", "Lanche", "Jantar", "Ceia"]);
  assert.deepEqual(M.ICONE_REFEICAO, { cafe: "coffee", almoco: "utensils", lanche: "apple", jantar: "soup", ceia: "moon" });
  assert.equal(r.porClasse("cm-ref-i").length, 5, "um ícone por refeição, sem caixinha");
  assert.match(texto(ls[0]), /30\s*g/);
  assert.match(texto(ls[1]), /50\s*g/);
  const vazia = ls.find((e) => /Lanche/.test(nome(e)))!;
  assert.ok(vazia.className.includes("vazio"), "refeição sem registro fica discreta");
  assert.match(texto(vazia), /—/);
  assert.equal(vazia.porClasse("cm-ref-marca")[0].childNodes.length, 0, "sem barra vazia");
  assert.equal(ls[0].porClasse("cm-ref-marca")[0].childNodes.length, 1, "com registro: marca de proporção");
  assert.equal(r.todos().filter((e) => (e.className ?? "").includes("cm-col")).length, 0, "nada do desenho antigo (colunas/triângulo)");
});

test("o Seg troca Proteína por Calorias e os valores acompanham", async () => {
  const r = await montar();
  const seg = r.todos().find((e) => e.localName === "button" && texto(e) === "Calorias")!;
  seg.click(); for (let i = 0; i < 4; i++) await tick();
  const ls = linhas(r);
  assert.match(texto(ls[0]), /400\s*kcal/);
  assert.match(texto(ls[1]), /700\s*kcal/);
  assert.ok(r.porClasse("cm-refs")[0].hasAttribute("data-troca"), "a troca dispara a cascata");
  assert.match(ls[0].getAttribute("aria-label")!, /Café: 400 kcal, \d+% da meta do dia/);
});

test("tocar numa refeição rola até o cartão dela; sem cartão, o toque avisa (nunca morre calado)", async () => {
  const r = await montar();
  const rolou: string[] = [];
  const cartao = { scrollIntoView: () => rolou.push("café") };
  (document as any).querySelector = (sel: string) => (sel.includes('"cafe"') ? cartao : null);
  linhas(r)[0].click();
  assert.deepEqual(rolou, ["café"]);
  linhas(r)[2].click(); // lanche sem cartão: não rola e não quebra
  assert.deepEqual(rolou, ["café"]);
});

// #614 item 6: as linhas do "Por refeição" e os cartões da conversa dividem o nome .cm-ref; o desenho da linha (grade de 4 colunas,
// sem borda nem fundo) não pode alcançar o cartão.
test("CSS: a grade da linha vale só dentro de .cm-refs, nunca no cartão da conversa", () => {
  const css = readFileSync(new URL("../src/screens/comida/comida.css", import.meta.url), "utf8");
  for (const r of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!/grid-template-columns:20px|transform:scale\(\.98\)|outline-offset:-2px/.test(r[2])) continue;
    if (!r[1].includes(".cm-ref")) continue;
    assert.match(r[1], /\.cm-refs \.cm-ref/, `regra da linha sem escopo: ${r[1].trim()}`);
  }
  assert.match(css, /\.cm-refs \.cm-ref\{[^}]*grid-template-columns:20px/);
});
