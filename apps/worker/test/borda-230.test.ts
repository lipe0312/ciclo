// #230 Limite na borda (ADR-0018): binding falso, ordem (429 antes do D1), /64, por conta, erro do binding e ambiente local.
import assert from "node:assert/strict";
import { test } from "node:test";
import { call, makeEnv } from "./fakes.ts";

const HOST = "ciclo.exemplo.workers.dev"; // produção: o limite só vale fora de localhost (config, nunca cabeçalho)
const COOKIE = "__Host-ciclo=sessao-ficticia-aaaa";

/** Binding falso: conta por chave na janela e nega acima do teto; `falha` simula erro da plataforma. */
function rl(teto: number, falha = false) {
  const n = new Map<string, number>(), chaves: string[] = [];
  return {
    n, chaves,
    async limit({ key }: { key: string }) {
      if (falha) throw new Error("indisponível");
      chaves.push(key); const c = (n.get(key) ?? 0) + 1; n.set(key, c); return { success: c <= teto };
    },
  };
}
/** D1 falso que registra toda chamada ao banco. */
function d1Espiao() {
  const chamadas: string[] = [];
  const tocar = (k: string) => () => { chamadas.push(k); throw new Error("D1 não pode ser tocado"); };
  return { chamadas, prepare: tocar("prepare"), batch: tocar("batch"), exec: tocar("exec") };
}
const ip = (v: string) => ({ headers: { "CF-Connecting-IP": v }, host: HOST });
const get = (env: unknown, path: string, o: Record<string, unknown> = {}) => call(env, "GET", path, { host: HOST, ...o } as never);

test("por origem: estourou → 429 com Retry-After e mensagem genérica; outra origem segue", async () => {
  const RL_IP = rl(3);
  const env = makeEnv({ RL_IP });
  for (let i = 0; i < 3; i++) assert.equal((await get(env, "/api/health", ip("203.0.113.7"))).status, 200);
  const r = await get(env, "/api/health", ip("203.0.113.7"));
  assert.equal(r.status, 429);
  assert.equal(r.headers.get("Retry-After"), "60");
  assert.equal(r.data.error, "muitas requisições; tente de novo em instantes");
  assert.ok(!r.text.includes("203.0.113.7"));
  assert.equal((await get(env, "/api/health", ip("203.0.113.8"))).status, 200);
});

test("IPv6 agrupado pelo /64: endereços do mesmo /64 dividem o limite", async () => {
  const env = makeEnv({ RL_IP: rl(2) });
  assert.equal((await get(env, "/api/health", ip("2001:db8:1:2:aaaa::1"))).status, 200);
  assert.equal((await get(env, "/api/health", ip("2001:db8:1:2:bbbb::9"))).status, 200);
  assert.equal((await get(env, "/api/health", ip("2001:db8:1:2:cccc::5"))).status, 429);
  assert.equal((await get(env, "/api/health", ip("2001:db8:1:3::1"))).status, 200); // outro /64
});

test("/auth e /oauth têm o limite próprio por origem; /api não conta nele", async () => {
  const RL_AUTH = rl(2), env = makeEnv({ RL_IP: rl(100), RL_AUTH });
  for (const p of ["/auth/status", "/oauth/token"]) assert.equal((await get(env, p, ip("198.51.100.4"))).status !== 429, true);
  const r = await get(env, "/auth/status", ip("198.51.100.4"));
  assert.equal(r.status, 429);
  assert.equal((await get(env, "/api/health", ip("198.51.100.4"))).status, 200);
  assert.equal(RL_AUTH.chaves.length, 3);
});

test("por conta: chave = hash do cookie ou do Bearer (nunca o valor), contas separadas, só /api e /mcp", async () => {
  const RL_CONTA = rl(2), env = makeEnv({ RL_CONTA });
  const a = { host: HOST, headers: { Cookie: COOKIE, "CF-Connecting-IP": "192.0.2.1" } };
  assert.notEqual((await get(env, "/api/health", a)).status, 429);
  assert.notEqual((await get(env, "/api/health", a)).status, 429);
  assert.equal((await get(env, "/api/health", a)).status, 429);
  assert.notEqual((await get(env, "/api/health", { host: HOST, headers: { Cookie: "__Host-ciclo=outra-sessao-bbbb" } })).status, 429);
  const bearer = { host: HOST, headers: { Authorization: "Bearer ciclo_token_ficticio" } };
  await call(env, "POST", "/mcp", { ...bearer, body: {} } as never); await call(env, "POST", "/mcp", { ...bearer, body: {} } as never);
  assert.equal((await call(env, "POST", "/mcp", { ...bearer, body: {} } as never)).status, 429);
  assert.ok(RL_CONTA.chaves.every((k) => /^[0-9a-f]{32}$/.test(k)), "só hash");
  const antes = RL_CONTA.chaves.length;
  await get(env, "/auth/status", a); await get(env, "/api/health", { host: HOST }); // /auth e sem credencial: não entram
  assert.equal(RL_CONTA.chaves.length, antes);
});

test("ordem: o 429 sai antes de tocar o D1 (D1 falso registra chamadas)", async () => {
  const DB = d1Espiao(), env = makeEnv({ DB, RL_IP: rl(0) });
  for (const [m, p] of [["GET", "/api/health"], ["GET", "/api/today"], ["POST", "/api/inbox"], ["POST", "/auth/login"], ["POST", "/oauth/token"], ["POST", "/mcp"]] as const) {
    const r = await call(env, m, p, { ...ip("192.0.2.9"), body: m === "POST" ? {} : undefined } as never);
    assert.equal(r.status, 429, p);
  }
  const porConta = makeEnv({ DB, RL_CONTA: rl(0) });
  assert.equal((await get(porConta, "/api/today", { host: HOST, headers: { Cookie: COOKIE } })).status, 429);
  assert.deepEqual(DB.chamadas, []);
});

test("binding que lança erro: a requisição passa (os limites do D1 seguem atrás)", async () => {
  const env = makeEnv({ RL_IP: rl(0, true), RL_AUTH: rl(0, true), RL_CONTA: rl(0, true) });
  const r = await get(env, "/api/health", { host: HOST, headers: { Cookie: COOKIE, "CF-Connecting-IP": "192.0.2.1" } });
  assert.equal(r.status, 200);
  assert.equal((await get(env, "/auth/status", ip("192.0.2.1"))).status !== 429, true);
});

test("local e binding ausente: sem limite (config, não cabeçalho); staging conta como produção", async () => {
  const RL_IP = rl(0);
  const local = makeEnv({ RL_IP });
  assert.equal((await call(local, "GET", "/api/health", { headers: { "CF-Connecting-IP": "192.0.2.1" } })).status, 200); // localhost
  assert.equal((await call(makeEnv({ RL_IP, ENVIRONMENT: "test" }), "GET", "/api/health", { host: HOST })).status, 200);
  assert.equal((await get(makeEnv(), "/api/health", ip("192.0.2.1"))).status, 200); // sem binding
  assert.equal((await get(makeEnv({ RL_IP, ENVIRONMENT: "staging" }), "/api/health", ip("192.0.2.1"))).status, 429);
  assert.equal(RL_IP.chaves.length, 1);
});

test("log só com categoria e rota (sem IP, token nem id)", async () => {
  const logs: unknown[][] = [], orig = console.warn;
  console.warn = (...a: unknown[]) => { logs.push(a); };
  try { await get(makeEnv({ RL_IP: rl(0) }), "/api/exercicios/abc123/midia", ip("203.0.113.55")); } finally { console.warn = orig; }
  assert.deepEqual(logs, [["limite_borda", "ip", "/api/exercicios"]]);
});
