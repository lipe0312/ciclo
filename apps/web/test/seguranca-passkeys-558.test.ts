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
let resposta: ((path: string, init?: RequestInit) => Response | undefined) | null = null;
(globalThis as any).fetch = async (path: string, init?: RequestInit) => {
  chamadas.push(`${init?.method ?? "GET"} ${path}`);
  const r = resposta?.(path, init);
  if (r) return r;
  return path === "/api/account/devices" ? Response.json({ sessions: [], passkeys, codigosRestantes: 8 }) : Response.json({ ok: true });
};
const estado = (o: Record<string, unknown> = {}) => () => ({ soPasskey: false, passkeys: passkeys.length, ...o });
const nada = async () => {};

let M: any;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-558-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { FolhaPasskeys, FolhaGoogle } from "./src/screens/conta/seguranca-folhas.tsx"; export { h, render } from "preact";`, resolveDir: WEB, loader: "ts" },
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
  M.render(M.h(M.FolhaPasskeys, { estado: estado(), onMudou: nada }), r);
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
  M.render(M.h(M.FolhaPasskeys, { estado: estado(), onMudou: nada }), r);
  await ate(() => texto(r).includes("Passkey 1"));
  const bs = apagar(r);
  assert.equal(bs.length, 1);
  assert.ok(travado(bs[0]), "a última passkey não se apaga");
  assert.ok(texto(r).includes("Mantenha ao menos uma"));
});

test("o 2º toque (fora da guarda de 400 ms) chega ao DELETE passando pelo comFaceId: 403 reauth → Face ID → DELETE de novo", async () => {
  passkeys = [PK("pk-a"), PK("pk-b")]; chamadas.length = 0;
  let deletes = 0;
  resposta = (path, init) => {
    if (init?.method === "DELETE" && path === "/api/account/passkeys/pk-a") {
      deletes++; if (deletes === 1) return Response.json({ error: "confirme com o Face ID", code: "reauth" }, { status: 403 });
      passkeys = [PK("pk-b")]; return Response.json({ ok: true });
    }
    if (path === "/auth/reauth/options") return Response.json({ challengeId: "c1", options: { challenge: "AAAA", allowCredentials: [] } });
    return undefined;
  };
  const buf = new Uint8Array([1]).buffer;
  Object.defineProperty(globalThis.navigator, "credentials", { configurable: true, value: { get: async () => ({ id: "cred", type: "public-key", response: { clientDataJSON: buf, authenticatorData: buf, signature: buf, userHandle: null } }) } });
  try {
    const r = document.createElement("div") as unknown as No;
    M.render(M.h(M.FolhaPasskeys, { estado: estado(), onMudou: nada }), r);
    await ate(() => texto(r).includes("Passkey 2"));
    apagar(r)[0].click(); await new Promise((ok) => setTimeout(ok, 450));
    assert.ok(!chamadas.some((c) => c.startsWith("DELETE")), "o 1º toque só arma");
    const armado = r.todos().find((e) => e.localName === "button" && texto(e).includes("Toque de novo")); // armado, o rótulo vira o aviso
    assert.ok(armado); armado.click();
    await ate(() => deletes === 2 && !texto(r).includes("Passkey 2"));
    const seq = chamadas.filter((c) => /DELETE|reauth/.test(c));
    assert.deepEqual(seq, ["DELETE /api/account/passkeys/pk-a", "POST /auth/reauth/options", "POST /auth/reauth", "DELETE /api/account/passkeys/pk-a"]);
    await ate(() => apagar(r).length === 1);
    assert.ok(travado(apagar(r)[0]), "depois de apagar, a que sobrou fica travada (a lista recarregou antes de liberar)");
  } finally { resposta = null; }
});

test("admin_passkey (#288) na folha: lista vazia, sem erro, com o Adicionar", async () => {
  resposta = (path) => path === "/api/account/devices" ? Response.json({ error: "crie a passkey", code: "admin_passkey" }, { status: 403 }) : undefined;
  try {
    const r = document.createElement("div") as unknown as No;
    M.render(M.h(M.FolhaPasskeys, { estado: estado({ soPasskey: true }), onMudou: nada }), r);
    await ate(() => !texto(r).includes("Carregando"));
    assert.equal(apagar(r).length, 0);
    assert.ok(!texto(r).includes("Lista indisponível"));
    assert.ok(r.todos().some((e) => e.localName === "button" && texto(e).includes("Adicionar passkey neste aparelho")));
  } finally { resposta = null; }
});

test("outro erro ao ler: 'Lista indisponível agora.' e o Adicionar travado (não finge lista vazia)", async () => {
  resposta = (path) => path === "/api/account/devices" ? Response.json({ error: "falhou" }, { status: 500 }) : undefined;
  try {
    const r = document.createElement("div") as unknown as No;
    M.render(M.h(M.FolhaPasskeys, { estado: estado(), onMudou: nada }), r);
    await ate(() => texto(r).includes("Lista indisponível agora."));
    const add = r.todos().find((e) => e.localName === "button" && texto(e).includes("Adicionar passkey neste aparelho"));
    assert.ok(add && travado(add));
  } finally { resposta = null; }
});

test("FolhaGoogle: conectado e 0 passkeys → Desconectar travado e o motivo escrito", async () => {
  const google = { disponivel: true, conectado: true, email: "bia@exemplo.com", desde: 1, ultimoUso: 2 };
  const r = document.createElement("div") as unknown as No;
  M.render(M.h(M.FolhaGoogle, { estado: () => ({ soPasskey: false, passkeys: 0, google }), onMudou: nada }), r);
  const b = r.todos().find((e) => e.localName === "button" && texto(e).includes("Desconectar Google"));
  assert.ok(b && travado(b));
  assert.ok(texto(r).includes("É o seu único jeito de entrar"));
});
