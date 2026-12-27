// #740 Envio único: o que tira um item da fila, quanto ele espera, quem depende de quem e a chave de deduplicação. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ENVIO_TENTATIVAS, ENVIO_TETO_MS, chaveEnvioValida, dependeDe, destinoDoEnvio, impressaoDoEnvio, prazoDoPedido, recuoDoEnvio, retryAfterMs } from "../src/envio-unico.ts";

test("destino: só sucesso ou recusa definitiva tiram o item; o resto espera", () => {
  const d = (status: number, code?: string, method = "POST") => destinoDoEnvio(method, status, code);
  for (const s of [200, 201]) assert.equal(d(s), "feito");
  for (const s of [500, 502, 503, 504, 408, 425, 429]) assert.equal(d(s), "tentar", String(s));
  for (const c of ["entrar", "faceid", "sessao_renovada", undefined]) assert.equal(d(401, c), "esperar", `401 ${c}`);
  assert.equal(d(423, "conta_revisao"), "esperar"); assert.equal(d(403, "aceite"), "esperar"); assert.equal(d(409, "conta_mudou"), "esperar");
  assert.equal(d(403, "reauth"), "esperar");
  for (const s of [400, 403, 404, 409, 413, 422]) assert.equal(d(s), "recusado", String(s));
  assert.equal(d(404, undefined, "DELETE"), "feito", "apagar o que já não existe é o resultado pedido (resposta perdida)");
});

test("recuo: cresce, tem teto, varia e respeita o Retry-After", () => {
  const meio = (n: number) => recuoDoEnvio(n, 0.5);
  for (let n = 1; n < 6; n++) assert.ok(meio(n + 1) > meio(n));
  assert.ok(recuoDoEnvio(50, 1) <= ENVIO_TETO_MS);
  assert.notEqual(recuoDoEnvio(3, 0), recuoDoEnvio(3, 1), "aparelhos não voltam todos juntos");
  assert.ok(recuoDoEnvio(1, 0) >= 1000);
  assert.ok(ENVIO_TENTATIVAS >= 5 && ENVIO_TENTATIVAS <= 12);
  assert.equal(retryAfterMs("30", 0), 30_000);
  assert.equal(retryAfterMs("Thu, 01 Jan 1970 00:01:00 GMT", 0), 60_000);
  for (const v of [null, "", "x", "-3"]) assert.equal(retryAfterMs(v, 0), 0);
});

test("dependência: a série espera a sessão; exercícios, dias e contas diferentes não se prendem", () => {
  const i = (method: string, path: string, body: unknown = {}, conta = "ana") => ({ method, path, body, conta });
  const abre = i("POST", "/api/sessions", { id: "s1" }), serie = (ex: string, conta = "ana") => i("POST", "/api/sessions/s1/sets", { exerciseId: ex, setNo: 1 }, conta);
  const fim = i("POST", "/api/sessions/s1/finish"), tira = i("DELETE", "/api/sessions/s1/sets/Supino/1");
  assert.equal(dependeDe(serie("Supino"), abre), true);
  assert.equal(dependeDe(fim, serie("Supino")), true);
  assert.equal(dependeDe(tira, serie("Supino")), true, "desfazer não passa na frente do registro");
  assert.equal(dependeDe(serie("Remada"), serie("Supino")), false);
  assert.equal(dependeDe(serie("Supino", "bia"), abre), false);
  assert.equal(dependeDe(i("POST", "/api/sessions", { id: "s2" }), fim), true, "a sessão nova espera o fim da anterior");
  assert.equal(dependeDe(i("POST", "/api/food"), i("POST", "/api/food")), false, "dois registros novos são independentes");
  assert.equal(dependeDe(i("PUT", "/api/food/f1"), i("PUT", "/api/food/f1")), true);
  assert.equal(dependeDe(i("PUT", "/api/checkin/2026-01-05"), i("PUT", "/api/checkin/2026-01-04")), false);
  assert.equal(dependeDe(i("POST", "/api/checkout/2026-01-05/agua"), i("PUT", "/api/checkout/2026-01-05")), true);
  assert.equal(dependeDe(i("PUT", "/api/checkout/2026-01-05"), i("POST", "/api/diario/recap")), true);
  assert.equal(dependeDe(i("POST", "/api/plan-edits"), i("PUT", "/api/day-plan/2026-01-05")), true);
  assert.equal(dependeDe(i("POST", "/api/food"), abre), false);
});

test("prazo: todo pedido tem fim; IA e arquivo esperam mais", () => {
  const p = prazoDoPedido("/api/checkin/2026-01-05", false);
  assert.ok(p >= 15_000 && p <= 30_000);
  assert.ok(prazoDoPedido("/api/chat/responder", false) > p);
  assert.ok(prazoDoPedido("/api/media?exerciseId=x", true) > prazoDoPedido("/api/chat/responder", false));
});

test("chave: formato fechado; a impressão muda com rota e corpo e não traz o corpo", async () => {
  assert.equal(chaveEnvioValida("0b9f3a52-1111-4222-8333-944444444444"), true);
  for (const v of ["", "curta", "a".repeat(65), "tem espaço aqui no meio", "x'; DROP TABLE y--xxxx", null, 3]) assert.equal(chaveEnvioValida(v), false);
  const a = await impressaoDoEnvio("chave-ficticia-0001", "POST /api/food", '{"text":"arroz"}');
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(a, await impressaoDoEnvio("chave-ficticia-0001", "POST /api/food", '{"text":"arroz"}'));
  assert.notEqual(a, await impressaoDoEnvio("chave-ficticia-0001", "POST /api/food", '{"text":"feijao"}'));
  assert.notEqual(a, await impressaoDoEnvio("chave-ficticia-0001", "POST /api/inbox", '{"text":"arroz"}'));
  assert.notEqual(a, await impressaoDoEnvio("chave-ficticia-0002", "POST /api/food", '{"text":"arroz"}'), "o mesmo corpo não se reconhece entre chaves");
});
