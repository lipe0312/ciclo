// #403 Dica (ícone + texto) e Lucide sem caixinha: estrutura do componente, CSS e telas por leitura do código-fonte.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#hoje");

const ler = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");

test("Dica (render real): ícone Lucide + palavra, role opcional, as=span não gera div", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-403-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { Dica } from "./src/lib/ui/dica.tsx"; export { h, render } from "preact";`, resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" },
  });
  const M = await import(pathToFileURL(out).href); rmSync(dir, { recursive: true, force: true });
  const montar = (props: Record<string, unknown>, filho: string) => { const r = document.createElement("div") as unknown as No; M.render(M.h(M.Dica, props, filho), r); return r; };
  const r = montar({ estado: "atencao", role: "alert" }, "conferir");
  const d = r.todos().find((e) => e.className.includes("dica"))!;
  assert.equal(d.localName, "div"); assert.equal(d.getAttribute("role"), "alert"); assert.match(d.className, /dica-atencao/);
  assert.equal(r.todos().filter((e) => e.localName === "svg").length, 1, "um ícone"); assert.equal(texto(d), "conferir", "palavra ao lado do ícone");
  assert.equal(r.todos().find((e) => e.localName === "svg")!.getAttribute("aria-hidden"), "true");
  assert.equal(montar({ estado: "feito" }, "ok").todos()[0].getAttribute("role"), null, "sem role por padrão");
  const s = montar({ estado: "info", as: "span", texto: true }, "nota");
  assert.equal(s.todos().filter((e) => e.localName === "div").length, 0, "as=span não gera div");
  assert.equal(s.todos()[0].localName, "span"); assert.match(s.todos()[0].className, /dica-texto/);
});

test("CSS da Dica: grade 16px + 1fr, gap 6, alinhamento à 1ª linha, cores só de --st-*, sem caixa nem :hover", () => {
  const c = ler("lib/ui/dica.css");
  assert.match(c, /grid-template-columns:16px minmax\(0,1fr\)/);
  assert.match(c, /column-gap:6px/);
  assert.match(c, /margin-top:calc\(\(1\.35em - 16px\) \/ 2\)/);
  assert.match(c, /font-size:13px;font-weight:600;line-height:1\.35/);
  assert.doesNotMatch(c, /:hover/);
  const base = c.split("\n").find((l) => l.startsWith(".dica{"))!;
  assert.doesNotMatch(base, /border|background|radius/);
  assert.doesNotMatch(c, /#[0-9a-fA-F]{3,8}\b/, "nada de hex solto");
  assert.match(c, /var\(--st-feito/); assert.match(c, /var\(--st-atencao/); assert.match(c, /var\(--st-falta/);
  assert.doesNotMatch(c, /dica-linha/);
});

test("Lucide: traço 1,8, pontas redondas, grade 24 e LICENSE (ISC) junto", () => {
  const t = ler("lib/ui/lucide/index.tsx");
  assert.match(t, /stroke-width="1\.8"/); assert.match(t, /viewBox="0 0 24 24"/); assert.match(t, /stroke-linecap="round"/);
  assert.ok(existsSync(new URL("../src/lib/ui/lucide/LICENSE", import.meta.url)));
  assert.match(ler("lib/ui/lucide/LICENSE"), /ISC License/);
});

test("telas: sem pílula de estado (badge ok/warn/bad com texto) nos trechos trocados e marco do caminho sem círculo com fundo", () => {
  for (const f of ["diario/checkin", "diario/checkout", "diario/saude", "diario/recap", "comida/metas", "hoje/avisos", "hoje/inicio", "hoje/topo", "hoje/metricas", "treino/alternativas", "treino/troca", "treino/index"]) {
    const t = ler(`screens/${f}.tsx`);
    assert.match(t, /<Dica /, f);
    assert.doesNotMatch(t, /class="badge (ok|warn|bad)">[a-zç ]*(feito|pendente|respondido|dor|já faz)/, f);
  }
  const css = ler("screens/hoje/hoje.css");
  assert.doesNotMatch(css.split("\n").find((l) => l.startsWith(".hm-ponto{"))!, /background|border-radius|border:/);
});
