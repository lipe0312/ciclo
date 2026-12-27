// #504 lib/ui: link de Botao, BotaoIcone e Cartao só com esquema seguro (javascript:, data: e //outro-site recusados), link travado
// não navega e o texto da peça de conexão.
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
  for (const ruim of ["javascript:alert(1)", " JavaScript:alert(1)", "data:text/html,oi", "vbscript:x", "ftp://x", "//exemplo.com", "/\\exemplo.com"]) assert.equal(hrefSeguro(ruim), undefined, ruim);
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

test("Botao com href travado (disabled, carregando ou motivo) não navega", () => {
  for (const p of [{ disabled: true }, { carregando: true }, { motivo: "Preencha o nome antes" }]) {
    const raiz = document.createElement("div") as unknown as No;
    let tocou = false;
    M.render(M.h(M.Botao, { href: "#comida", onClick: () => { tocou = true; }, ...p }, "Ir"), raiz);
    const a = raiz.todos().find((e: any) => e.localName === "a") as any;
    const ev = a.dispatch("click");
    assert.ok(ev.defaultPrevented, `navegou com ${Object.keys(p)[0]}`);
    assert.equal(tocou, false, "o onClick de quem chama não roda");
    assert.equal(a.getAttribute("aria-disabled"), "true");
  }
  const raiz = document.createElement("div") as unknown as No;
  M.render(M.h(M.Botao, { href: "#comida" }, "Ir"), raiz);
  assert.ok(!(raiz.todos().find((e: any) => e.localName === "a") as any).dispatch("click").defaultPrevented, "o link livre navega");
});

test("conexão: texto curto e claro, nada quando está tudo bem", () => {
  assert.deepEqual(M.textoConexao(false, true, 0, false), ["demo", "Demonstração", "", ""]);
  assert.deepEqual(M.textoConexao(true, false, 0, false), ["fora", "Sem conexão", "salvo no aparelho", ""]);
  assert.deepEqual(M.textoConexao(true, false, 2, false), ["fora", "Sem conexão", "salvo no aparelho", "2 alterações na fila"]);
  assert.deepEqual(M.textoConexao(true, true, 2, false), ["pendente", "2 pendentes", "enviar agora", ""]); // #740 com rede não é "sem conexão"
  assert.deepEqual(M.textoConexao(true, true, 0, false, true), ["sync", "Não sincronizou", "tentar de novo", ""]);
  assert.deepEqual(M.textoConexao(true, true, 0, true), ["ok", "De volta online", "", ""]);
  assert.equal(M.textoConexao(true, true, 0, false), null);
});
