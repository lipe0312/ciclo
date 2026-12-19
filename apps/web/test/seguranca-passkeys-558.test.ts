// #558 Segurança no padrão D-06: as passkeys abrem numa folha (FolhaPasskeys). O fluxo não muda: com 2 passkeys cada uma tem o seu
// "Apagar" (BotaoPerigo, fora da linha), e apagar pede os 2 toques e o Face ID; com 1 só, o Apagar fica travado (mínimo de uma).
// Renderizado de verdade (Preact + DOM mínimo). Dados fictícios.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { No, instalarNavegador, texto } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#conta/seguranca");
(globalThis as { window?: unknown }).window ??= globalThis;
const PK = (id: string) => ({ id, createdAt: 1, lastUsedAt: 2, sincronizada: id === "pk-a" });
let passkeys = [PK("pk-a"), PK("pk-b")];
const chamadas: string[] = [];
(globalThis as any).fetch = async (path: string, init?: RequestInit) => {
  chamadas.push(`${init?.method ?? "GET"} ${path}`);
  return path === "/api/account/devices" ? Response.json({ sessions: [], passkeys, codigosRestantes: 8 }) : Response.json({ ok: true });
};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-558-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { FolhaPasskeys } from "./src/screens/conta/seguranca-folhas.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
});

const tick = () => new Promise((r) => setTimeout(r, 5));
async function ate(ok: () => boolean) { for (let i = 0; i < 200 && !ok(); i++) await tick(); }
const travado = (b: any) => !!b.disabled || b.getAttribute("disabled") != null;
const apagar = (r: No) => r.todos().filter((e) => e.localName === "button" && /^Apagar passkey \d$/.test(e.getAttribute("aria-label") ?? ""));

test("2 passkeys: cada uma com o seu Apagar fora da linha; um toque só arma (não apaga)", async () => {
  passkeys = [PK("pk-a"), PK("pk-b")];
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.FolhaPasskeys, { soPasskey: false, onMudou: () => {} }), r);
  await ate(() => texto(r).includes("Passkey 2"));
  const bs = apagar(r);
  assert.equal(bs.length, 2);
  assert.ok(bs.every((b) => !travado(b)), "com 2, as duas dá para apagar");
  assert.ok(!r.todos().some((e) => (e.getAttribute("class") ?? "").includes("lin-valor") && e.todos?.().some((x: No) => x.localName === "button")), "o Apagar não mora no valor da Linha");
  bs[0].click(); await tick();
  assert.ok(!chamadas.some((c) => c.startsWith("DELETE")), "1 toque não apaga: pede o 2º toque (ou segurar) e o Face ID");
  assert.ok(texto(r).includes("Toque de novo: o aparelho não entra mais"));
});

test("1 passkey: o Apagar fica travado e o texto diz por quê", async () => {
  passkeys = [PK("pk-a")];
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.FolhaPasskeys, { soPasskey: false, onMudou: () => {} }), r);
  await ate(() => texto(r).includes("Passkey 1"));
  const bs = apagar(r);
  assert.equal(bs.length, 1);
  assert.ok(travado(bs[0]), "a última passkey não se apaga");
  assert.ok(texto(r).includes("Mantenha ao menos uma"));
});
