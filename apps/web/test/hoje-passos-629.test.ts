// #629 Trocar de largura remonta a Hoje: "Seus próximos passos" já baixado tem de vir no mesmo desenho, sem sumir por um quadro
// (era o que derrubava os passos 18 e 19 do roteiro primeiro-acesso, e piscava na tela ao virar o aparelho).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

instalarNavegador("#hoje");
(globalThis as any).fetch = async () => Response.json({ ok: true });

test("remontar o slot mostra o cartão na hora, sem esperar o import de novo", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-629-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { ProximosPassosNoSlot } from "./src/screens/hoje/avisos.tsx"; export { h, render } from "preact";`, resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  const M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
  const passos = [{ id: "ia", icone: "spark", titulo: "Conectar a sua IA", texto: "Passo fictício", href: "#mais" }];
  const montar = () => { const r = new No(1, "div"); M.render(M.h(M.ProximosPassosNoSlot, { passos }), r); return r; };
  const primeira = montar();
  for (let i = 0; i < 1000 && !texto(primeira); i++) await new Promise((r) => setTimeout(r, 5));
  assert.match(texto(primeira), /Seus próximos passos/);
  M.render(null, primeira);
  assert.match(texto(montar()), /Seus próximos passos/, "o cartão sumiu ao remontar");
});
