// #573 Carboidrato e gordura na tela: linha discreta abaixo da proteína; registro antigo (sem o dado) mostra "—", nunca 0;
// dia com registro sem o dado diz "incompleto"; a meta personalizada só aparece quando a pessoa liga. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#comida");
(globalThis as any).fetch = async () => Response.json({ ok: true });

test("linha de carboidrato e gordura: valor, \"—\" sem o dado, incompleto e meta personalizada", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-573-")), out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { LinhaMacros, mostrarMacros } from "./src/screens/comida/macros.tsx"; export { S } from "./src/lib/store/index.ts"; export { h, render } from "preact";`,
      resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  const M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
  const desenhar = (p: Record<string, unknown>) => { const r = new No(1, "div"); M.render(M.h(M.LinhaMacros, p), r); return texto(r).replace(/\s+/g, " "); };

  assert.match(desenhar({ carb: 42.2, gord: 3 }), /Carboidrato 42,2 g\W+Gordura 3 g/);
  const antigo = desenhar({ carb: null, gord: null });
  assert.match(antigo, /Carboidrato —/);
  assert.match(antigo, /Gordura —/);
  assert.doesNotMatch(antigo, /\b0 g/); // nunca um zero falso
  assert.match(desenhar({ carb: 45, gord: 8, parcial: true }), /incompleto/);
  // meta: desligada por padrão (só o valor); ligada, "de 250 g"
  assert.equal(M.mostrarMacros(), true);
  assert.doesNotMatch(desenhar({ carb: 120, gord: 40, comMeta: true }), / de \d/);
  M.S.profile.diet.carbMeta = 250;
  assert.match(desenhar({ carb: 120, gord: 40, comMeta: true }), /Carboidrato 120 g de 250 g/);
  assert.doesNotMatch(desenhar({ carb: 120, gord: 40, comMeta: true }), /Gordura 40 g de/);
  // revisão: com as metas ligadas e o dia incompleto, a linha quebra entre blocos curtos (nunca estoura o cartão de 176 px a 390)
  M.S.profile.diet.gordMeta = 60;
  const r = new No(1, "div"); M.render(M.h(M.LinhaMacros, { carb: 85.7, gord: 15.7, parcial: true, comMeta: true }), r);
  const blocos = r.porClasse("cm-mac-b").map((b: No) => texto(b).replace(/\s+/g, " ").trim());
  assert.ok(blocos.includes("de 200 g".replace("200", "250")) && blocos.some((b: string) => /incompleto/.test(b)), JSON.stringify(blocos));
  for (const b of blocos) assert.ok(b.length <= 14, `bloco sem quebra longo demais: "${b}"`);
  assert.ok(!blocos.some((b: string) => /Carboidrato.*Gordura|g.*incompleto/.test(b)));
  delete M.S.profile.diet.gordMeta;
  delete M.S.profile.diet.carbMeta;
});
