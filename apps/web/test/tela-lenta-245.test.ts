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

// #260 import() rejeitado (perdeu a conexão entre o HTML e o chunk): erro amigável, links do rodapé e nova tentativa.
test("import rejeitado: mostra o erro, o rodapé e abre ao tentar de novo", async () => {
  let falhar = true;
  const rod = M.h("span", null, M.h("a", { href: "#termos" }, "Termos"), M.h("a", { href: "#privacidade" }, "Privacidade"));
  const Lenta = M.telaLenta(() => (falhar ? Promise.reject(new Error("rede")) : Promise.resolve({ default: Tela })), { rodape: rod });
  const raiz = document.createElement("div") as unknown as No;
  M.render(M.h(Lenta, {}), raiz);
  await espera(250);
  assert.ok(texto(raiz).includes("Não deu para abrir esta tela"), texto(raiz));
  assert.ok(texto(raiz).includes("Termos") && texto(raiz).includes("Privacidade"), "o rodapé com os links aparece");
  falhar = false;
  raiz.porClasse("botao")[0].click();
  await espera(250);
  assert.ok(texto(raiz).includes("Tela aberta"), texto(raiz));
});

test("import rejeitado sem sinal: mensagem offline amigável", async () => {
  const antes = navigator.onLine;
  const raiz = document.createElement("div") as unknown as No;
  try {
    Object.defineProperty(globalThis.navigator, "onLine", { value: false, configurable: true });
    const Lenta = M.telaLenta(() => Promise.reject(new Error("rede")));
    M.render(M.h(Lenta, {}), raiz);
    await espera(250);
  } finally {
    Object.defineProperty(globalThis.navigator, "onLine", { value: antes, configurable: true });
  }
  assert.ok(texto(raiz).includes("ainda não foi guardada"), texto(raiz));
});

test("trocar a rota com a tela em erro reinicia a tentativa", async () => {
  const g = globalThis as any;
  const ouv: Record<string, () => void> = {};
  const [add, rem] = [g.addEventListener, g.removeEventListener];
  g.addEventListener = (t: string, f: () => void) => { ouv[t] = f; };
  g.removeEventListener = (t: string) => { delete ouv[t]; };
  try {
    let falhar = true;
    const Lenta = M.telaLenta(() => (falhar ? Promise.reject(new Error("rede")) : Promise.resolve({ default: Tela })));
    const raiz = document.createElement("div") as unknown as No;
    M.render(M.h(Lenta, {}), raiz);
    await espera(250);
    assert.ok(texto(raiz).includes("Não deu para abrir"), texto(raiz));
    falhar = false;
    ouv.hashchange(); // #termos -> #privacidade
    await espera(250);
    assert.ok(texto(raiz).includes("Tela aberta"), texto(raiz));
  } finally { g.addEventListener = add; g.removeEventListener = rem; }
});

// #326 aba com HTML antigo: o chunk não existe mais; "Tentar de novo" com sinal recarrega a página em vez de pedir o mesmo arquivo.
test("chunk que sumiu: Tentar de novo recarrega a página (com sinal); sem sinal não recarrega", async () => {
  const g = globalThis as any;
  const antes = g.location;
  let recargas = 0;
  g.location = { ...(antes ?? {}), reload: () => { recargas++; } };
  try {
    const Lenta = M.telaLenta(() => Promise.reject(new Error("chunk sumiu")));
    const raiz = document.createElement("div") as unknown as No;
    M.render(M.h(Lenta, {}), raiz);
    await espera(250);
    const r0 = recargas; // a recarga automática (#506) tem guarda própria; aqui só conta o toque
    raiz.porClasse("botao")[0].click();
    await espera(100);
    assert.equal(recargas, r0 + 1, "o toque recarregou a página");
    Object.defineProperty(g.navigator, "onLine", { value: false, configurable: true });
    raiz.porClasse("botao")[0].click();
    await espera(100);
    assert.equal(recargas, r0 + 1, "sem sinal não recarrega");
  } finally { g.location = antes; Object.defineProperty(g.navigator, "onLine", { value: true, configurable: true }); }
});
