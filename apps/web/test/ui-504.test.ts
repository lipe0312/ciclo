// #504 lib/ui: link de Botao, BotaoIcone e Cartao só com esquema seguro (javascript: e data: recusados) e o texto da peça de conexão.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador } from "./mini-dom.ts";
import { hrefSeguro } from "../src/lib/ui/href.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#hoje");
let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-504-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Botao, BotaoIcone } from "./src/lib/ui/botao.tsx"; export { Cartao } from "./src/lib/ui/cartao.tsx"; export { textoConexao } from "./src/lib/faixa/conexao.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

test("hrefSeguro: http(s), #, / e mailto passam; javascript:, data: e vbscript: não", () => {
  for (const ok of ["https://exemplo.com", "http://exemplo.com", "#comida", "/privacidade", "mailto:ola@exemplo.com"]) assert.equal(hrefSeguro(ok), ok);
  for (const ruim of ["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,oi", "vbscript:x", "ftp://x"]) assert.equal(hrefSeguro(ruim), undefined, ruim);
});

test("Botao, BotaoIcone e Cartao não levam href javascript: para o DOM", () => {
  for (const [C, extra] of [[M.Botao, {}], [M.BotaoIcone, { rotulo: "Abrir" }], [M.Cartao, {}]] as const) {
    const raiz = document.createElement("div") as unknown as No;
    M.render(M.h(C, { href: "javascript:alert(1)", ...extra }, "x"), raiz);
    const a = raiz.todos().find((e: any) => e.localName === "a") as any;
    assert.ok(!a?.getAttribute("href"), "href perigoso foi para o DOM");
    M.render(M.h(C, { href: "#comida", ...extra }, "x"), raiz);
    assert.equal((raiz.todos().find((e: any) => e.localName === "a") as any).getAttribute("href"), "#comida");
  }
});

test("conexão: texto curto e claro, nada quando está tudo bem", () => {
  assert.deepEqual(M.textoConexao(false, true, 0, false), ["demo", "Demonstração"]);
  assert.deepEqual(M.textoConexao(true, false, 0, false), ["fora", "Sem conexão · salvando no aparelho"]);
  assert.deepEqual(M.textoConexao(true, true, 2, false), ["fora", "Sem conexão · salvando no aparelho · 2 na fila"]);
  assert.deepEqual(M.textoConexao(true, true, 0, true), ["ok", "De volta online"]);
  assert.equal(M.textoConexao(true, true, 0, false), null);
});
