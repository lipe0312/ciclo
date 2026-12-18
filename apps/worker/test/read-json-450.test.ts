// #450 readJson: tipo de conteúdo comparado como tipo exato (sem diferenciar maiúsculas, aceitando parâmetros) e corpo lido com teto,
// sem materializar tudo antes do 413. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { HttpError, readJson } from "../src/http.ts";

const pedido = (ct: string | null, corpo: BodyInit, extra: Record<string, string> = {}) =>
  new Request("https://exemplo.test/x", { method: "POST", headers: { ...(ct ? { "Content-Type": ct } : {}), ...extra }, body: corpo });
const status = async (p: Promise<unknown>) => { try { await p; return 0; } catch (e) { return e instanceof HttpError ? e.status : -1; } };

test("aceita application/json com maiúsculas e parâmetros", async () => {
  assert.deepEqual(await readJson(pedido("Application/JSON", '{"a":1}')), { a: 1 });
  assert.deepEqual(await readJson(pedido("application/json; charset=utf-8", '{"a":1}')), { a: 1 });
  assert.deepEqual(await readJson(pedido(" APPLICATION/JSON ;charset=UTF-8", '{"a":1}')), { a: 1 });
});

test("recusa tipo parecido ou ausente com 415", async () => {
  assert.equal(await status(readJson(pedido("application/jsonp", "{}"))), 415);
  assert.equal(await status(readJson(pedido("text/application/json", "{}"))), 415);
  assert.equal(await status(readJson(pedido("application/json-seq", "{}"))), 415);
  assert.equal(await status(readJson(pedido("text/plain", "{}"))), 415);
  assert.equal(await status(readJson(new Request("https://exemplo.test/x", { method: "POST", body: new Uint8Array() }))), 415);
});

test("413 por Content-Length declarado e por corpo real maior que o teto", async () => {
  assert.equal(await status(readJson(pedido("application/json", "{}", { "Content-Length": "999999" }), 100)), 413);
  assert.equal(await status(readJson(pedido("application/json", JSON.stringify({ a: "x".repeat(500) })), 100)), 413);
});

test("413 sem Content-Length lê só até o teto, não o corpo inteiro", async () => {
  let lidos = 0;
  const fluxo = new ReadableStream<Uint8Array>({
    pull(c) { lidos++; c.enqueue(new Uint8Array(64).fill(120)); if (lidos > 10_000) c.close(); },
  });
  const req = new Request("https://exemplo.test/x", { method: "POST", headers: { "Content-Type": "application/json" }, body: fluxo, duplex: "half" } as RequestInit);
  assert.equal(await status(readJson(req, 256)), 413);
  assert.ok(lidos < 20, `leu ${lidos} blocos antes do 413`);
});

test("corpo no teto exato passa; JSON inválido 400", async () => {
  const ok = '{"a":"' + "x".repeat(10) + '"}';
  assert.deepEqual(await readJson(pedido("application/json", ok), new TextEncoder().encode(ok).length), { a: "xxxxxxxxxx" });
  assert.equal(await status(readJson(pedido("application/json", "{oops"))), 400);
});
