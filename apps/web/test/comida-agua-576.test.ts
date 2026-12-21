// #576 Água no resumo: +250 ml soma no MESMO registro do Diário (o check-out), Desfazer volta, e dentro do limite de 10 L. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const { loc } = instalarNavegador("#comida");
loc.search = "?demo";
Object.assign(globalThis, { window: globalThis });
Object.assign(No.prototype, { contains: () => false, querySelectorAll: () => [] });
const EXPORTS = `export { AguaDoDia } from "./src/screens/comida/agua-jejum.tsx";
  export { D, hojeDiario, emptyCheckout, soAgua } from "./src/lib/diario/estado.ts";
  export { h, render } from "preact";`;
let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-576-")), out = join(dir, "m.mjs");
  try {
    await build({ stdin: { contents: EXPORTS, resolveDir: join(import.meta.dirname, ".."), loader: "ts" }, bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out,
      jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"] });
    M = await import(pathToFileURL(out).href);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
const tick = () => new Promise((r) => setTimeout(r, 8));
const botao = (r: No, t: string) => r.todos().find((e) => e.localName === "button" && texto(e) === t);

test("+250 ml soma no check-out de hoje (a mesma água do Diário), Desfazer volta, e o limite de 10 L não passa", async () => {
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.AguaDoDia, {}), r);
  for (let i = 0; i < 12; i++) await tick();
  const dia = M.hojeDiario();
  M.D.checkouts[dia] = { ...M.emptyCheckout(dia), waterMl: 1500 };
  M.render(M.h(M.AguaDoDia, {}), r); await tick();
  assert.match(texto(r), /Água 1,5 \/ 2,5 L/);
  assert.ok(botao(r, "Desfazer")!.hasAttribute("disabled"), "sem toque confirmado, o Desfazer fica desligado");
  botao(r, "+250 ml")!.click(); for (let i = 0; i < 8; i++) await tick();
  assert.equal(M.D.checkouts[dia].waterMl, 1750, "o check-out do Diário já tem o valor somado");
  assert.match(texto(r), /Água 1,75 \/ 2,5 L/);
  botao(r, "+250 ml")!.click(); for (let i = 0; i < 8; i++) await tick();
  assert.equal(M.D.checkouts[dia].waterMl, 2000);
  botao(r, "Desfazer")!.click(); for (let i = 0; i < 8; i++) await tick();
  assert.equal(M.D.checkouts[dia].waterMl, 1750, "Desfazer tira só o último copo");
  M.D.checkouts[dia] = { ...M.D.checkouts[dia], waterMl: 10000 };
  botao(r, "+250 ml")!.click(); for (let i = 0; i < 8; i++) await tick();
  assert.equal(M.D.checkouts[dia].waterMl, 10000, "passou de 10 L: não grava");
});

test("sem check-out hoje: +250 ml cria o registro com só a água (o resto fica sem resposta)", async () => {
  const r = document.createElement("div") as unknown as No;
  const dia = M.hojeDiario();
  delete M.D.checkouts[dia];
  M.render(M.h(M.AguaDoDia, {}), r); await tick();
  assert.match(texto(r), /Água 0 \/ 2,5 L/);
  botao(r, "+250 ml")!.click(); for (let i = 0; i < 8; i++) await tick();
  const co = M.D.checkouts[dia];
  assert.equal(co.waterMl, 250);
  assert.equal(co.trained, null);
  assert.equal(co.mood, null);
});

test("a linha criada só pela água não conta como check-out feito (o lembrete continua)", () => {
  const dia = M.hojeDiario();
  assert.equal(M.soAgua({ ...M.emptyCheckout(dia), waterMl: 250, source: "resumo" }), true);
  assert.equal(M.soAgua({ ...M.emptyCheckout(dia), waterMl: 250, source: "resumo", mood: 4 }), false, "com humor já é check-out");
  assert.equal(M.soAgua({ ...M.emptyCheckout(dia), waterMl: 250, source: "app" }), false, "feito pelo próprio check-out");
  assert.equal(M.soAgua({ ...M.emptyCheckout(dia), waterMl: 250, source: "resumo", trained: true }), false, "treinou + água conta como feito");
  assert.equal(M.soAgua({ ...M.emptyCheckout(dia), waterMl: 250, source: "resumo", trained: false }), false, "'não fui' + água também");
  assert.equal(M.soAgua(undefined), false);
});
