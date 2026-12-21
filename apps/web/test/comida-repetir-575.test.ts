// #575 Repetir hoje o que se come sempre, na tela: o chip "Igual a ontem · refeição" abre a prévia com "Adicionar" (nunca grava direto) e, depois da 3ª
// repetição igual, aparece a linha "Salvar como refeição?". Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#comida");
Object.assign(globalThis, { window: globalThis });
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });
globalThis.fetch = async (path) => String(path).startsWith("/api/food?") ? Response.json({ entries: [] }) : Response.json({ ok: true });
const EXPORTS = `export { Conversa } from "./src/screens/comida/registro.tsx";
  export { S, today } from "./src/lib/store/index.ts";
  export { foodRows, DIET, hourNow } from "./src/lib/store/regras.ts";
  export { guessMeal } from "@ciclo/core";
  export { Folha, setSheetRerender } from "./src/lib/folha/index.tsx";
  export { addDays } from "./src/lib/util.ts";
  export { h, render } from "preact";`;
let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-575-")), out = join(dir, "m.mjs");
  try {
    await build({ stdin: { contents: EXPORTS, resolveDir: join(import.meta.dirname, ".."), loader: "ts" }, bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out,
      jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"] });
    M = await import(pathToFileURL(out).href);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
const tick = () => new Promise((r) => setTimeout(r, 5));
const botao = (r: No, t: string) => r.todos().find((e) => e.localName === "button" && texto(e).includes(t));
async function montar() {
  const r = document.createElement("div") as unknown as No;
  const render = () => M.render(M.h("div", {}, M.h(M.Conversa, { dia: M.today }), M.h(M.Folha, { tick: 0 })), r);
  M.setSheetRerender(render); render();
  for (let i = 0; i < 12; i++) await tick();
  return r;
}
const MEALS = ["cafe", "almoco", "lanche", "jantar", "ceia"] as const;
const linha = (id: string, date: string, meal: string, text: string) => ({ id, date, text, kcal: 400, prot: 30, meal, source: "local", confidence: null });

test("o chip 'Igual a ontem · refeição' abre a prévia com Adicionar e não grava nada até o toque", async () => {
  const ontem = M.addDays(M.today, -1), refeicao = M.guessMeal("", M.hourNow());
  M.S.food = MEALS.map((m) => linha(`o-${m}`, ontem, m, `prato fictício de ${m}`));
  const r = await montar();
  const chip = botao(r, "Ontem · ");
  assert.ok(chip, "o chip está na fileira");
  assert.ok(texto(chip!).includes("Ontem · "), texto(chip!));
  const antes = M.foodRows().length;
  chip!.click(); for (let i = 0; i < 12; i++) await tick();
  assert.equal(M.foodRows().length, antes, "tocar no chip não grava");
  assert.ok(botao(r, "Adicionar"), "a prévia tem Adicionar");
  assert.match(texto(r), new RegExp(`prato fictício de ${refeicao}`), "os itens de ontem vieram copiados");
  assert.match(texto(r), /400\s*kcal/, "a prévia mostra as kcal já registradas, não 0 (o prato não é reconhecido pelo estimador)");
  botao(r, "Adicionar")!.click(); for (let i = 0; i < 6; i++) await tick();
  assert.equal(M.foodRows().length, antes + 1, "só o Adicionar registra");
  const nova = M.foodRows().find((f: any) => f.date === M.today && f.meal === refeicao);
  assert.deepEqual([nova.kcal, nova.prot], [400, 30], "o registro novo leva os mesmos números de ontem");
});

test("depois da 3ª repetição igual aparece 'Salvar como refeição?' (e some se a refeição já está salva)", async () => {
  const meal = "jantar";
  M.DIET.templates = [];
  M.S.food = [linha("h", M.today, meal, "sopa de legumes e frango"), linha("a", M.addDays(M.today, -3), meal, "Sopa de legumes e frango"), linha("b", M.addDays(M.today, -6), meal, "sopa de legumes e frango")];
  let r = await montar();
  assert.ok(botao(r, "Salvar como refeição?"), "a linha discreta pergunta");
  assert.match(texto(r), /repetiu jantar igual 3 vezes/);
  botao(r, "Salvar como refeição?")!.click(); await tick();
  assert.match(texto(r), /Nome \(ex\.: Marmita/, "leva à folha de dar nome à refeição salva");
  assert.match(texto(r), /sopa de legumes e frango/);
  M.DIET.templates = [{ id: "t1", name: "Sopa", meal, text: "sopa de legumes e frango", kcal: null, prot: null }];
  r = await montar();
  assert.equal(botao(r, "Salvar como refeição?"), undefined, "já está salva");
  M.DIET.templates = [];
  M.S.food = M.S.food.slice(0, 2);
  r = await montar();
  assert.equal(botao(r, "Salvar como refeição?"), undefined, "só 2 vezes");
});
