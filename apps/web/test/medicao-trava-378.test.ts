// #378 A trava da medição não abre sem as telas: publicar os textos exige que #privacidade e #termos/medicao mostrem os textos gerados
// de docs/legal. Enquanto a trava estiver fechada, passa; publicou sem a tela mostrar, falha.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { medicaoPublicada } from "@ciclo/core/medicao-publicada";
import { LEGAIS } from "../../../docs/legal/gerado/textos.gerado.ts";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#privacidade");
(globalThis as any).fetch = async () => Response.json({ controlador: { nome: "Ana Teste", email: null }, versoes: {} });

type Inline = { k: string; v?: string; c?: Inline[] };
const plano = (c: Inline[]): string => c.map((i) => i.v ?? plano(i.c ?? [])).join("");
/** Os parágrafos e os itens de lista do texto gerado (sem os que têm variável a preencher). */
const semVar = (c: Inline[]) => (JSON.stringify(c).includes('"var"') ? [] : [plano(c).replace(/\s+/g, " ").trim()]);
const blocos = (id: string) => LEGAIS.find((d) => d.id === id)!.blocos as any[];
const paragrafos = (id: string) => blocos(id).flatMap((b) => (b.k === "p" ? semVar(b.c) : [])).filter((p) => p.length > 40);
const itens = (id: string) => blocos(id).flatMap((b) => (b.k === "ul" || b.k === "ol" ? (b.li as Inline[][]).flatMap(semVar) : []));
const trechos = (id: string) => [...paragrafos(id), ...itens(id)];
const mostra = (tela: string, id: string) => trechos(id).every((p) => tela.includes(p));

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-378l-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { default as Legal } from "./src/screens/legal/index.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});
const raizes: No[] = [];
after(() => { for (const r of raizes) M.render(null, r); });
const tela = async (screen: string, parts: string[] = []) => {
  const r = document.createElement("div") as unknown as No; raizes.push(r);
  M.render(M.h(M.Legal, { route: { screen, parts, query: {} } }), r);
  await new Promise((ok) => setTimeout(ok, 150)); // #633 o texto de docs/legal baixa à parte, depois do 1º desenho
  return texto(r);
};

test("a medição só abre se #privacidade e #termos/medicao mostrarem os textos gerados", async () => {
  for (const id of ["privacidade", "medicao"]) {
    assert.ok(paragrafos(id).length >= 3 && itens(id).length >= 3, `sem parágrafos ou itens para conferir em ${id}`);
    assert.ok(mostra(trechos(id).join(" "), id)); // a própria conferência reconhece o texto
    assert.ok(!mostra(paragrafos(id).join(" "), id), `tela sem as listas não basta (${id})`);
  }
  const ok = mostra(await tela("privacidade"), "privacidade") && mostra(await tela("termos", ["medicao"]), "medicao");
  assert.ok(!medicaoPublicada() || ok, "os textos foram publicados, mas #privacidade e #termos/medicao não os mostram: a medição não pode abrir");
});
