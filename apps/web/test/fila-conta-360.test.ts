// #360 (acompanhamento da #322) A fila offline nunca grava item de uma conta em outra, e o 409 conta_mudou da tela recarrega o app.
// (1) Item enfileirado na conta A não sai com a tela em B: fica preso à conta de origem (não some) e sai quando A volta, com o header de A.
// (2) App aberto sem sinal (conta ainda não carregada): o item fica com a última conta deste aparelho e sai com o header dela; com o
//     cookie de B o servidor responde 409 e o item fica (sem recarregar: não foi a tela que errou de conta).
// (3) Escrita da tela com o cookie de outra conta → 409 conta_mudou → o app recarrega sozinho (uma vez).
// Servidor falso, contas A e B fictícias.
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { instalarNavegador } from "./mini-dom.ts";

const WEB = join(import.meta.dirname, "..");
instalarNavegador("#hoje");
type Pedido = { m: string; p: string; conta: string | null; body: any };
const pedidos: Pedido[] = [];
let semRede = false;
let contaDoCookie = "conta-ana";
(globalThis as any).fetch = async (p: string, init?: RequestInit) => {
  if (semRede) throw new TypeError("Failed to fetch");
  const conta = (init?.headers as Record<string, string> | undefined)?.["X-Ciclo-Conta"] ?? null;
  pedidos.push({ m: init?.method ?? "GET", p, conta, body: init?.body ? JSON.parse(String(init.body)) : null });
  // o servidor de verdade (#360): escrita com a conta da tela diferente da do cookie = 409, nada gravado
  if (conta && conta !== contaDoCookie) return Response.json({ error: "a conta mudou", code: "conta_mudou" }, { status: 409 });
  return Response.json({ ok: true });
};

let M: any;
let recargas = 0;
before(async () => {
  const dir = mkdtempSync(join(tmpdir(), "ciclo-360-"));
  const out = join(dir, "m.mjs");
  await build({
    stdin: { contents: `export { api, send, flush, queue, perfilDaConta, recarga } from "./src/lib/api/index.ts";
      export { exportHref } from "./src/screens/conta/dados.tsx";`, resolveDir: WEB, loader: "ts" },
    bundle: true, format: "esm", platform: "neutral", mainFields: ["module", "main"], outfile: out, write: true, logLevel: "silent",
    jsx: "automatic", jsxImportSource: "preact", loader: { ".css": "empty" }, external: ["leaflet"],
  });
  M = await import(pathToFileURL(out).href);
  rmSync(dir, { recursive: true, force: true });
  M.recarga.app = () => { recargas++; };
});
beforeEach(() => { pedidos.length = 0; recargas = 0; semRede = false; contaDoCookie = "conta-ana"; M.queue.length = 0; M.perfilDaConta.atual = () => "conta-ana"; });

const escritas = () => pedidos.filter((x) => x.p === "/api/checkins");

test("item 1: enfileirado na conta A não sai com a tela em B; fica preso a A e sai quando A volta", async () => {
  semRede = true;
  assert.equal(await M.send("POST", "/api/checkins", { date: "2026-01-05" }), null, "sem rede: foi para a fila");
  assert.equal(M.queue.length, 1);
  assert.equal(M.queue[0].conta, "conta-ana", "o item leva a conta de origem");
  // outra aba entrou como B; esta aba recarregou e mostra B
  semRede = false; contaDoCookie = "conta-bia"; M.perfilDaConta.atual = () => "conta-bia";
  await M.flush();
  assert.equal(escritas().length, 0, "nada de A vai com a sessão de B");
  assert.equal(M.queue.length, 1, "o item não some: fica preso à conta A");
  // uma escrita de B não leva o item de A junto
  await M.send("POST", "/api/checkins", { date: "2026-01-06" });
  assert.deepEqual(escritas().map((x) => [x.conta, x.body.date]), [["conta-bia", "2026-01-06"]]);
  assert.equal(M.queue.length, 1);
  // A volta: o item sai com o header de A e a fila esvazia
  pedidos.length = 0; contaDoCookie = "conta-ana"; M.perfilDaConta.atual = () => "conta-ana";
  await M.flush();
  assert.deepEqual(escritas().map((x) => [x.conta, x.body.date]), [["conta-ana", "2026-01-05"]]);
  assert.equal(M.queue.length, 0);
  assert.equal(recargas, 0);
});

test("item 2: app aberto sem sinal (conta não carregada) → o item fica com a última conta do aparelho; cookie de B = 409 e ele fica", async () => {
  await M.api("GET", "/api/state"); // a tela já abriu a conta A neste aparelho
  pedidos.length = 0;
  M.perfilDaConta.atual = () => null; // reabriu sem sinal: /api/state ainda não voltou
  semRede = true;
  await M.send("POST", "/api/checkins", { date: "2026-01-07" });
  assert.equal(M.queue[0]?.conta, "conta-ana", "a última conta deste aparelho");
  semRede = false; contaDoCookie = "conta-bia";
  await M.flush();
  assert.deepEqual(escritas().map((x) => x.conta), ["conta-ana"], "sai com o header da conta de origem, nunca sem ele");
  assert.equal(M.queue.length, 1, "recusado por conta_mudou: continua na fila, preso a A");
  assert.equal(recargas, 0, "não foi a tela que errou de conta: não recarrega (nem em laço)");
});

test("item 3: escrita da tela com o cookie de outra conta → 409 conta_mudou e o app recarrega sozinho", async () => {
  contaDoCookie = "conta-bia";
  const e = await M.send("POST", "/api/checkins", { date: "2026-01-08" }).catch((x: unknown) => x);
  assert.equal(e?.status, 409); assert.equal(e.data?.code, "conta_mudou");
  assert.equal(recargas, 1);
  assert.equal(M.queue.length, 0, "erro HTTP não vai para a fila (o servidor não gravou; a tela recarrega na conta certa)");
});

test("export: o link de download leva a conta da tela (?conta=); sem conta carregada, o de sempre", () => {
  assert.equal(M.exportHref("conta-ana"), "/api/account/export?conta=conta-ana");
  assert.equal(M.exportHref(null), "/api/account/export");
});
