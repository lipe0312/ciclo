// #418 Lateral retrátil do computador (D-02 §12.2): medidas, estado inicial (tablet recolhida, escolha guardada no aparelho),
// quadros do FLIP e o botão com aria-expanded. Dados fictícios (só nomes de destinos).
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { instalarNavegador } from "./mini-dom.ts";
import { CHAVE_LATERAL, LATERAL, alternar, larguraOcupada, lateralInicial, quadrosFlip } from "../src/lib/lateral/regras.ts";

test("medidas do §12.2: aberta 274 px (260 + 14), recolhida 98 px (84 + 14)", () => {
  assert.equal(larguraOcupada("aberta"), 274);
  assert.equal(larguraOcupada("recolhida"), 98);
  assert.equal(LATERAL.ponta, 28);
});

test("estado inicial: a escolha guardada vence; sem escolha, abaixo de 1100 px começa recolhida", () => {
  assert.equal(lateralInicial(null, 1024), "recolhida");
  assert.equal(lateralInicial(null, 1099), "recolhida");
  assert.equal(lateralInicial(null, 1100), "aberta");
  assert.equal(lateralInicial(null, 1600), "aberta");
  assert.equal(lateralInicial("aberta", 1024), "aberta");
  assert.equal(lateralInicial("recolhida", 1920), "recolhida");
  assert.equal(lateralInicial("lixo", 1280), "aberta", "valor estranho no aparelho é ignorado");
  assert.equal(alternar("aberta"), "recolhida");
  assert.equal(alternar("recolhida"), "aberta");
});

test("FLIP: o meio do vidro estica na proporção certa e a ponta direita desliza a diferença; as pontas não deformam", () => {
  const r = quadrosFlip("aberta", "recolhida");
  assert.equal(r.dx, 176);
  assert.equal(r.meio, (260 - 56) / (84 - 56));
  // a ponta direita encosta no fim do meio em qualquer quadro (mesma curva nos dois)
  for (const p of [0, 0.3, 1.1]) {
    const s = 1 + (r.meio - 1) * (1 - p), fimMeio = LATERAL.ponta + (84 - 56) * s, inicioPonta = 84 - LATERAL.ponta + r.dx * (1 - p);
    assert.ok(Math.abs(fimMeio - inicioPonta) < 1e-9, `quadro ${p}`);
  }
  const v = quadrosFlip("recolhida", "aberta");
  assert.equal(v.dx, -176);
  assert.equal(v.meio, 28 / 204);
});

test("animação: só transform, 800 ms com --mola-abre; nomes somem em 120 ms e voltam em 250 ms com 80 ms de atraso", () => {
  const flip = readFileSync(join(import.meta.dirname, "../src/lib/lateral/flip.ts"), "utf8");
  assert.match(flip, /--mola-abre/);
  assert.match(flip, /--t-abre", "800ms"/);
  assert.doesNotMatch(flip, /\b(width|left|height)\s*:/, "nada de animar largura ou posição");
  const css = readFileSync(join(import.meta.dirname, "../src/lib/lateral/lateral.css"), "utf8");
  assert.match(css, /width:274px/);
  assert.match(css, /:root\[data-lateral="recolhida"\] \.side\{width:98px\}/);
  assert.match(css, /width:60px/);
  assert.doesNotMatch(css, /:hover/, "só toque");
  const app = readFileSync(join(import.meta.dirname, "../src/app.css"), "utf8");
  assert.match(app, /\.modo-on \.side\{display:none\}/, "modo treino sem lateral");
  assert.match(app, /container:casca\/inline-size/, "grade por contêiner");
});

let M: any;
const g = globalThis as any;
const dados: Record<string, string> = {};
before(async () => {
  instalarNavegador("#hoje");
  // reduzir movimento ligado: troca seca, sem a animação (o mini-DOM não tem Web Animations)
  Object.assign(g, { window: globalThis, innerWidth: 1280, matchMedia: () => ({ matches: true, addEventListener() {}, removeEventListener() {} }) });
  g.document.documentElement.dataset = dados;
  const dir = mkdtempSync(join(tmpdir(), "ciclo-418-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Lateral } from "./src/lib/lateral/index.tsx"; export { h, render } from "preact";`, resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  M = await import(pathToFileURL(out).href); rmSync(dir, { recursive: true, force: true });
});
const tick = () => new Promise((r) => setTimeout(r, 5));

test("botão de 44 px no topo: aria-expanded acompanha o estado, a escolha fica no aparelho e o nome vai no aria-label", async () => {
  g.localStorage.clear();
  const r = g.document.createElement("div");
  M.render(M.h(M.Lateral, { screen: "semana", adm: false }), r);
  await tick();
  const btn = r.todos().find((e: any) => e.localName === "button");
  const links = r.todos().filter((e: any) => e.localName === "a");
  const link = links.find((a: any) => a.getAttribute("aria-current") === "page");
  assert.equal(dados.lateral, "aberta");
  assert.equal(btn.getAttribute("aria-expanded"), "true");
  assert.equal(link.getAttribute("aria-label"), "Treino", "Semana marca Treino; o nome vai no aria-label");
  assert.equal(links.filter((a: any) => a.getAttribute("aria-current")).length, 1);
  assert.ok(links.every((a: any) => a.getAttribute("aria-label")), "recolhida, todo ícone tem nome");
  assert.ok(links.length <= 12);
  btn.click();
  await tick();
  assert.equal(dados.lateral, "recolhida", "troca seca com reduzir movimento");
  assert.equal(btn.getAttribute("aria-expanded"), "false");
  assert.equal(g.localStorage.getItem(CHAVE_LATERAL), "recolhida");
  M.render(null, r);
  g.innerWidth = 1280;
  const r2 = g.document.createElement("div");
  dados.lateral = "";
  M.render(M.h(M.Lateral, { screen: "hoje", adm: false }), r2);
  await tick();
  assert.equal(dados.lateral, "recolhida", "a escolha guardada vale ao abrir de novo");
  assert.equal(r2.todos().find((e: any) => e.localName === "button").getAttribute("aria-expanded"), "false");
});
