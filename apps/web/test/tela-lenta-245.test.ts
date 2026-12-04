// #245 telaLenta: se o módulo termina de baixar entre o render e o efeito, a tela aparece (antes ficava no Esqueleto).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#treino");
const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-245-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { telaLenta } from "./src/lib/tela-lenta/index.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const Tela = () => M.h("p", null, "Tela aberta");

test("módulo que resolve entre o render e o efeito: a tela aparece sozinha", async () => {
  const Lenta = M.telaLenta(() => Promise.resolve({ default: Tela }));
  const raiz = document.createElement("div") as unknown as No;
  M.render(M.h(Lenta, {}), raiz);
  assert.ok(!texto(raiz).includes("Tela aberta"), "o 1º render sai com o Esqueleto");
  await Lenta.preload(); // o download termina antes de o efeito rodar
  await espera(250);
  assert.ok(texto(raiz).includes("Tela aberta"), `a tela devia aparecer, mas veio: ${texto(raiz)}`);
});

test("módulo que resolve depois do efeito também aparece", async () => {
  let liberar!: () => void;
  const Lenta = M.telaLenta(() => new Promise((r) => { liberar = () => r({ default: Tela }); }));
  const raiz = document.createElement("div") as unknown as No;
  M.render(M.h(Lenta, {}), raiz);
  await espera(250);
  liberar();
  await espera(50);
  assert.ok(texto(raiz).includes("Tela aberta"));
});
