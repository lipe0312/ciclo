// #266 Renderizado de verdade (Preact + DOM mínimo): "Limpar espelho do staging" pede um 2º toque (ignorado nos primeiros 400 ms,
// para o duplo toque acidental não apagar) e o Cancelar desfaz o pedido sem chamar o servidor. Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#conta");
const chamadas: string[] = [];
let exigirFaceId = false;
let reauth: Promise<void> = Promise.resolve();
(globalThis as any).fetch = async (path: string, init: RequestInit = {}) => {
  chamadas.push(`${init.method ?? "GET"} ${path}`);
  if (path === "/api/health") return Response.json({ ambiente: "staging" });
  if (path === "/api/dev/espelho" && init.method === "DELETE" && exigirFaceId) { exigirFaceId = false; return Response.json({ code: "reauth" }, { status: 403 }); }
  if (path === "/auth/reauth/options") return Response.json({ challengeId: "c1", options: { challenge: "AAAA", allowCredentials: [] } });
  if (path === "/auth/reauth") { await reauth; return Response.json({ ok: true }); }
  return Response.json({ ok: true });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-266-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { CarregarEspelho } from "./src/screens/conta/espelho.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const tick = () => new Promise((r) => setTimeout(r, 10));
const botao = (r: No, re: RegExp) => r.todos().find((e) => e.tagName === "BUTTON" && re.test(texto(e)));
const apagou = () => chamadas.filter((c) => c === "DELETE /api/dev/espelho").length;
async function montar() {
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.CarregarEspelho, {}), r);
  for (let i = 0; i < 20 && !botao(r, /Limpar espelho/); i++) await tick();
  return r;
}

test("2º toque em Limpar: antes de 400 ms não apaga; depois de 400 ms confirma e chama DELETE", async () => {
  const real = Date.now; let agora = 1_000_000; Date.now = () => agora;
  try {
    chamadas.length = 0;
    const r = await montar();
    assert.ok(botao(r, /Limpar espelho do staging/), "botão Limpar aparece no staging");
    assert.ok(!botao(r, /Cancelar/));
    botao(r, /Limpar espelho do staging/)!.click(); await tick();
    assert.ok(botao(r, /Confirmar limpeza/), "1º toque pede confirmação");
    assert.match(texto(r), /Isso não desfaz/);
    agora += 100; // duplo toque acidental
    botao(r, /Confirmar limpeza/)!.click(); await tick();
    assert.equal(apagou(), 0, "toque dentro de 400 ms não apaga");
    assert.ok(botao(r, /Confirmar limpeza/), "continua pedindo confirmação");
    agora += 400;
    botao(r, /Confirmar limpeza/)!.click(); await tick(); await tick();
    assert.equal(apagou(), 1, "2º toque depois da janela apaga");
    assert.match(texto(r), /Dados do espelho apagados do staging/);
    assert.ok(botao(r, /Limpar espelho do staging/), "volta ao estado inicial");
  } finally { Date.now = real; }
});

test("Cancelar desfaz o pedido de limpeza sem chamar o servidor", async () => {
  chamadas.length = 0;
  const r = await montar();
  botao(r, /Limpar espelho do staging/)!.click(); await tick();
  assert.ok(botao(r, /Cancelar/), "Cancelar aparece junto com a confirmação");
  botao(r, /Cancelar/)!.click(); await tick();
  assert.ok(!botao(r, /Cancelar/) && !botao(r, /Confirmar limpeza/), "pedido desfeito");
  assert.ok(botao(r, /Limpar espelho do staging/));
  assert.doesNotMatch(texto(r), /Isso não desfaz/);
  assert.equal(apagou(), 0);
});

test("#302 limite exato: 399 ms não apaga, 400 ms apaga", async () => {
  const real = Date.now; let agora = 2_000_000; Date.now = () => agora;
  try {
    chamadas.length = 0;
    const r = await montar();
    botao(r, /Limpar espelho do staging/)!.click(); await tick();
    agora += 399;
    botao(r, /Confirmar limpeza/)!.click(); await tick();
    assert.equal(apagou(), 0, "399 ms ainda é duplo toque");
    agora += 1; // 400 ms desde o 1º toque
    botao(r, /Confirmar limpeza/)!.click(); await tick(); await tick();
    assert.equal(apagou(), 1, "400 ms já confirma");
  } finally { Date.now = real; }
});

test("#302 o servidor pediu Face ID: ele é feito antes de repetir o DELETE", async () => {
  const real = Date.now; let agora = 3_000_000; Date.now = () => agora;
  (globalThis as any).navigator.credentials = { get: async () => ({ id: "x", type: "public-key", response: { clientDataJSON: new ArrayBuffer(1), authenticatorData: new ArrayBuffer(1), signature: new ArrayBuffer(1), userHandle: null } }) };
  try {
    chamadas.length = 0; exigirFaceId = true;
    let soltar!: () => void; reauth = new Promise<void>((r) => { soltar = r; });
    const r = await montar();
    botao(r, /Limpar espelho do staging/)!.click(); await tick();
    agora += 500;
    botao(r, /Confirmar limpeza/)!.click();
    for (let i = 0; i < 20 && !chamadas.includes("POST /auth/reauth"); i++) await tick();
    await tick(); await tick();
    assert.equal(apagou(), 1, "reauth ainda não resolveu: o 2º DELETE não pode ter saído");
    soltar();
    for (let i = 0; i < 20 && apagou() < 2; i++) await tick();
    assert.deepEqual(chamadas.filter((c) => c !== "GET /api/health"), ["DELETE /api/dev/espelho", "POST /auth/reauth/options", "POST /auth/reauth", "DELETE /api/dev/espelho"]);
  } finally { Date.now = real; reauth = Promise.resolve(); delete (globalThis as any).navigator.credentials; }
});
