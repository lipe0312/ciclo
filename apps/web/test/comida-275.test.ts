// #275 PUT da bebida recusado (409: o registro mudou em outro aparelho além das tentativas do servidor): o app não volta à
// cópia local velha, relê o dia do servidor e mostra o que está gravado lá. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { instalarNavegador } from "./mini-dom.ts";

instalarNavegador("#comida");
Object.assign(globalThis, { window: globalThis });
const chamadas: { method: string; path: string }[] = [];
let comida: unknown = { entries: [] };
globalThis.fetch = async (path, init = {}) => {
  const method = init.method ?? "GET";
  chamadas.push({ method, path: String(path) });
  if (String(path).startsWith("/api/food?")) return Response.json(comida);
  if (method === "PUT" && String(path).startsWith("/api/food/")) return Response.json({ error: "O registro mudou em outro aparelho.", msg_humana: true }, { status: 409 });
  return Response.json({ ok: true });
};

const EXPORTS = `export { foodRows, editarBebida } from "./src/lib/store/regras.ts";
  export { S, today } from "./src/lib/store/index.ts";
  export { setHttpErrorHandler } from "./src/lib/api/index.ts";`;
let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-275-"));
  const out = join(dir, "m.mjs");
  try {
    await build({
      stdin: { contents: EXPORTS, resolveDir: join(import.meta.dirname, ".."), loader: "ts" },
      bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out,
      jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
    });
    M = await import(pathToFileURL(out).href);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
const tick = () => new Promise(r => setTimeout(r, 5));

test("PUT da bebida 409: relê o dia e mostra o volume do servidor, não a cópia local antiga", async () => {
  const d = M.today, aviso: string[] = [];
  M.setHttpErrorHandler((m: string) => aviso.push(m));
  const base = { id: "b1", date: d, text: "Cerveja", meal: null, bebida: true, prot: 0, source: "local", confidence: null };
  const kcal = (ml: number, teor: number) => Math.round(ml * teor / 100 * 0.789 * 7);
  M.S.food = [{ ...base, ml: 500, teor: 5, kcal: kcal(500, 5) }]; // a tela deste aparelho ainda mostra 500 ml
  comida = { entries: [{ ...base, ml: 300, teor: 12, kcal: kcal(300, 12) }] }; // outro aparelho gravou 300 ml / 12 %
  chamadas.length = 0;
  M.editarBebida(M.S.food[0], "Cerveja", { ml: 300, teor: 5 });
  const recarga = (c: { method: string; path: string }) => c.method === "GET" && c.path === `/api/food?from=${d}&to=${d}`;
  for (let i = 0; i < 40 && !chamadas.some(recarga); i++) await tick();
  await tick();
  assert.ok(chamadas.some((c) => c.method === "PUT" && c.path === "/api/food/b1"), JSON.stringify(chamadas));
  assert.ok(chamadas.some(recarga), "relê o dia");
  assert.deepEqual(aviso, ["O registro mudou em outro aparelho."]);
  assert.deepEqual(M.foodRows().filter((f: any) => f.date === d).map((f: any) => [f.id, f.ml, f.teor]), [["b1", 300, 12]]);
});
