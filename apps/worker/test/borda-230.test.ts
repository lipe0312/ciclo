// #230 Limite na borda (ADR-0018): binding falso, ordem (429 antes do D1), /64, credencial por rota, conectores, OAuth, sem origem,
// chave sem dado em claro, log de categoria fixa, erro do binding e ambiente local.
import assert from "node:assert/strict";
import { test } from "node:test";
import { call, makeEnv } from "./fakes.ts";

const HOST = "ciclo.exemplo.workers.dev"; // produção: o limite só vale fora de localhost (config, nunca cabeçalho)
const sessao = (c = "a") => `__Host-ciclo=${c.repeat(64)}`;
const token = (c = "1") => `ciclo_${"0123456789abcdef"}_${c.repeat(64)}`;
const IP = "203.0.113.7";

/** Binding falso: conta por chave e nega acima do teto; `falha` simula erro da plataforma. */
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
/** D1 falso que registra toda chamada ao banco e lança. */
function d1Espiao() {
  const chamadas: string[] = [];
  const tocar = (k: string) => () => { chamadas.push(k); throw new Error("D1 não pode ser tocado"); };
  return { chamadas, prepare: tocar("prepare"), batch: tocar("batch"), exec: tocar("exec") };
}
const ip = (v: string, headers: Record<string, string> = {}) => ({ headers: { "CF-Connecting-IP": v, ...headers }, host: HOST });
const get = (env: unknown, path: string, o: Record<string, unknown> = {}) => call(env, "GET", path, { host: HOST, ...o } as never);
const post = (env: unknown, path: string, o: Record<string, unknown> = {}) => call(env, "POST", path, { host: HOST, body: {}, ...o } as never);

test("por origem: estourou → 429 com Retry-After e mensagem genérica; outra origem segue", async () => {
  const env = makeEnv({ RL_IP: rl(3) });
  for (let i = 0; i < 3; i++) assert.equal((await get(env, "/api/health", ip(IP))).status, 200);
  const r = await get(env, "/api/health", ip(IP));
  assert.equal(r.status, 429);
  assert.equal(r.headers.get("Retry-After"), "60");
  assert.equal(r.data.error, "muitas requisições; tente de novo em instantes");
  assert.ok(!r.text.includes(IP));
  assert.equal((await get(env, "/api/health", ip("203.0.113.8"))).status, 200);
});

test("IPv6 agrupado pelo /64: endereços do mesmo /64 dividem o limite", async () => {
  const env = makeEnv({ RL_IP: rl(2) });
  assert.equal((await get(env, "/api/health", ip("2001:db8:1:2:aaaa::1"))).status, 200);
  assert.equal((await get(env, "/api/health", ip("2001:db8:1:2:bbbb::9"))).status, 200);
  assert.equal((await get(env, "/api/health", ip("2001:db8:1:2:cccc::5"))).status, 429);
  assert.equal((await get(env, "/api/health", ip("2001:db8:1:3::1"))).status, 200); // outro /64
});

test("/auth/logout (#228): POST isento de todos os limites da borda (RL_IP e RL_AUTH); as outras rotas /auth seguem neles", async () => {
  const RL_AUTH = rl(0), RL_IP = rl(0), env = makeEnv({ RL_IP, RL_AUTH });
  for (let i = 0; i < 3; i++) assert.equal((await post(env, "/auth/logout", ip(IP))).status, 200, "RL_IP e RL_AUTH negariam tudo, mas o logout não passa por eles");
  assert.equal(RL_AUTH.chaves.length + RL_IP.chaves.length, 0);
  assert.equal((await post(env, "/auth/login/options", ip(IP))).status, 429, "outra rota /auth continua limitada");
  assert.equal((await get(env, "/auth/logout", ip(IP))).status, 429, "só o POST de path exato é isento");
  assert.equal((await post(env, "/auth/logout/x", ip(IP))).status, 429);
});

test("navegador (/auth, /oauth/authorize): limite próprio por origem; /api não conta nele", async () => {
  const RL_AUTH = rl(2), env = makeEnv({ RL_IP: rl(100), RL_AUTH });
  assert.equal((await get(env, "/auth/status", ip(IP))).status, 200);
  assert.notEqual((await get(env, "/oauth/authorize", ip(IP))).status, 429);
  assert.equal((await get(env, "/auth/status", ip(IP))).status, 429);
  assert.equal((await get(env, "/api/health", ip(IP))).status, 200);
  assert.equal(RL_AUTH.chaves.length, 3);
});

test("/api: conta por cookie de sessão de formato válido; só o cookie vale (Bearer não), contas separadas", async () => {
  const RL_CONTA = rl(2), env = makeEnv({ RL_CONTA });
  const a = ip("192.0.2.1", { Cookie: sessao("a") });
  assert.equal((await get(env, "/api/health", a)).status, 200);
  assert.equal((await get(env, "/api/health", a)).status, 200);
  assert.equal((await get(env, "/api/health", a)).status, 429);
  assert.equal((await get(env, "/api/health", ip("192.0.2.1", { Cookie: sessao("b") }))).status, 200);
  // Bearer em /api não cria contador (a sessão A com token B não consome a cota de A nem de B)
  const n = RL_CONTA.chaves.length;
  await get(env, "/api/health", ip("192.0.2.1", { Authorization: `Bearer ${token()}` }));
  assert.equal(RL_CONTA.chaves.length, n);
});

test("/mcp: só o Bearer vale; cookie variando não escapa nem consome a cota da sessão", async () => {
  const RL_CONTA = rl(2), RL_IP = rl(1), env = makeEnv({ RL_CONTA, RL_IP });
  const h = (c: string) => ip(IP, { Authorization: `Bearer ${token()}`, Cookie: sessao(c) });
  assert.notEqual((await post(env, "/mcp", h("a"))).status, 429);
  assert.notEqual((await post(env, "/mcp", h("b"))).status, 429);
  assert.equal((await post(env, "/mcp", h("c"))).status, 429, "Bearer fixo, cookie aleatório: mesmo contador");
  assert.equal(RL_IP.chaves.length, 0, "Bearer válido não passa pelo limite por origem (conectores dividem poucos IPs)");
  assert.equal(new Set(RL_CONTA.chaves).size, 1);
  // a sessão A em /api não foi consumida pelos /mcp com token B
  assert.equal((await get(makeEnv({ RL_CONTA }), "/api/health", ip(IP, { Cookie: sessao("a") }))).status, 200);
  const mcpMedia = await post(env, "/mcp/media", h("d"));
  assert.equal(mcpMedia.status, 429);
});

test("/mcp: muitos usuários pelo mesmo IP de conector (cada um com seu token) não se bloqueiam", async () => {
  const env = makeEnv({ RL_IP: rl(2), RL_CONTA: rl(5) });
  for (const t of "123456789abc".split("")) assert.notEqual((await post(env, "/mcp", ip("198.51.100.20", { Authorization: `Bearer ${token(t)}` }))).status, 429, t);
});

test("credencial de formato inválido não cria contador próprio: só o limite por origem", async () => {
  const RL_CONTA = rl(1), RL_IP = rl(3), env = makeEnv({ RL_CONTA, RL_IP });
  for (let i = 0; i < 3; i++) assert.notEqual((await post(env, "/mcp", ip(IP, { Authorization: `Bearer lixo-${i}` }))).status, 429);
  assert.equal((await post(env, "/mcp", ip(IP, { Authorization: "Bearer lixo-9" }))).status, 429, "Bearer inválido cai no limite por origem");
  const env2 = makeEnv({ RL_CONTA: rl(1), RL_IP: rl(100) });
  for (let i = 0; i < 5; i++) assert.equal((await get(env2, "/api/health", ip(IP, { Cookie: `__Host-ciclo=curto${i}` }))).status, 200);
  assert.equal(RL_CONTA.chaves.length, 0);
});

test("conectores (servidor a servidor): /oauth/token|register|revoke e /.well-known só no RL_SRV; 429 no formato OAuth", async () => {
  const RL_SRV = rl(2), RL_IP = rl(1), RL_AUTH = rl(1), env = makeEnv({ RL_SRV, RL_IP, RL_AUTH });
  assert.notEqual((await post(env, "/oauth/token", ip("198.51.100.20"))).status, 429);
  assert.notEqual((await post(env, "/oauth/register", ip("198.51.100.20"))).status, 429);
  const r = await post(env, "/oauth/token", ip("198.51.100.20"));
  assert.equal(r.status, 429);
  assert.equal(r.data.error, "temporarily_unavailable");
  assert.equal(r.data.error_description, "muitas requisições; tente de novo em instantes");
  assert.equal(r.headers.get("Retry-After"), "60");
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal(RL_IP.chaves.length + RL_AUTH.chaves.length, 0);
  assert.notEqual((await get(makeEnv({ RL_SRV: rl(1) }), "/.well-known/oauth-authorization-server", ip(IP))).status, 429);
  // /oauth/authorize (navegador) também usa o formato OAuth e o RL_AUTH
  const nav = makeEnv({ RL_IP: rl(100), RL_AUTH: rl(0) });
  const a = await get(nav, "/oauth/authorize", ip(IP));
  assert.equal(a.status, 429); assert.equal(a.data.error, "temporarily_unavailable");
  assert.equal(a.headers.get("Access-Control-Allow-Origin"), null);
  assert.equal((await get(makeEnv({ RL_IP: rl(0) }), "/auth/status", ip(IP))).data.code, "limite", "fora do /oauth o formato é o do app");
});

test("ordem: o 429 sai antes de tocar o D1 (D1 falso registra chamadas)", async () => {
  const DB = d1Espiao();
  const rotas = [["GET", "/api/health"], ["GET", "/api/today"], ["POST", "/api/inbox"], ["POST", "/auth/login"], ["GET", "/oauth/authorize"], ["GET", "/qualquer"]] as const;
  for (const [m, p] of rotas) assert.equal((await call(makeEnv({ DB, RL_IP: rl(0) }), m, p, { ...ip("192.0.2.9"), body: m === "POST" ? {} : undefined } as never)).status, 429, p);
  assert.equal((await post(makeEnv({ DB, RL_CONTA: rl(0) }), "/mcp", ip(IP, { Authorization: `Bearer ${token()}` }))).status, 429);
  assert.equal((await get(makeEnv({ DB, RL_CONTA: rl(0) }), "/api/today", ip(IP, { Cookie: sessao() }))).status, 429);
  assert.equal((await post(makeEnv({ DB, RL_SRV: rl(0) }), "/oauth/token", ip(IP))).status, 429);
  assert.deepEqual(DB.chamadas, []);
});

test("sem CF-Connecting-IP válido em produção: chave compartilhada 'sem-origem' (estourou, nada chega ao D1)", async () => {
  const RL_IP = rl(2), DB = d1Espiao(), env = makeEnv({ DB, RL_IP });
  await get(env, "/auth/status", { host: HOST }); await get(env, "/auth/status", { host: HOST, headers: { "CF-Connecting-IP": "lixo" } });
  const antes = DB.chamadas.length; // as duas primeiras (dentro do teto) chegam ao D1; a terceira não
  assert.equal((await get(env, "/auth/status", { host: HOST })).status, 429);
  assert.equal(new Set(RL_IP.chaves).size, 1);
  assert.equal(DB.chamadas.length, antes);
});

test("a chave não carrega IP, cookie nem token em claro (HMAC com AUTH_PEPPER; sem ele, SHA-256)", async () => {
  const claros = [IP, "2001:db8:1:2", sessao("a").split("=")[1], token()];
  for (const AUTH_PEPPER of ["pepper-ficticio-de-teste", undefined]) {
    const RL_IP = rl(100), RL_CONTA = rl(100), env = makeEnv({ RL_IP, RL_CONTA, AUTH_PEPPER });
    await get(env, "/api/health", ip(IP, { Cookie: sessao("a") }));
    await get(env, "/api/health", ip("2001:db8:1:2::5"));
    await post(env, "/mcp", ip(IP, { Authorization: `Bearer ${token()}` }));
    const todas = [...RL_IP.chaves, ...RL_CONTA.chaves];
    assert.equal(todas.length, 4);
    for (const k of todas) { assert.match(k, /^[0-9a-f]{32}$/); for (const c of claros) assert.ok(!k.includes(c)); }
  }
  const a = rl(100), b = rl(100);
  await get(makeEnv({ RL_IP: a, AUTH_PEPPER: "um" }), "/api/health", ip(IP)); await get(makeEnv({ RL_IP: b, AUTH_PEPPER: "dois" }), "/api/health", ip(IP));
  assert.notEqual(a.chaves[0], b.chaves[0], "o pepper entra na chave");
});

test("binding que lança erro: a requisição passa com o status normal (limites do D1 seguem atrás)", async () => {
  const env = makeEnv({ RL_IP: rl(0, true), RL_AUTH: rl(0, true), RL_CONTA: rl(0, true), RL_SRV: rl(0, true) });
  assert.equal((await get(env, "/api/health", ip("192.0.2.1", { Cookie: sessao() }))).status, 200);
  assert.equal((await get(env, "/auth/status", ip("192.0.2.1"))).status, 200);
  assert.equal((await post(env, "/mcp", ip("192.0.2.1", { Authorization: `Bearer ${token()}` }))).status, 401);
  assert.notEqual((await post(env, "/oauth/token", ip("192.0.2.1"))).status, 429);
});

test("local e binding ausente: sem limite (config, não cabeçalho); staging conta como produção", async () => {
  const RL_IP = rl(0), cabecalho = { "CF-Connecting-IP": "192.0.2.1" };
  assert.equal((await call(makeEnv({ RL_IP }), "GET", "/api/health", { headers: cabecalho })).status, 200); // localhost
  assert.equal((await get(makeEnv({ RL_IP, ENVIRONMENT: "test" }), "/api/health", ip("192.0.2.1"))).status, 200);
  assert.equal((await get(makeEnv({ RL_IP, ENVIRONMENT: "local" }), "/api/health", ip("192.0.2.1"))).status, 200);
  assert.equal((await get(makeEnv(), "/api/health", ip("192.0.2.1"))).status, 200); // sem binding
  assert.equal((await get(makeEnv({ RL_IP, ENVIRONMENT: "staging" }), "/api/health", ip("192.0.2.1"))).status, 429);
  assert.equal(RL_IP.chaves.length, 1);
});

test("cabeçalhos do cliente não desligam o limite em host de produção", async () => {
  const forjados = { "X-Forwarded-Host": "localhost:8791", "X-Forwarded-Proto": "http", "X-Forwarded-For": "127.0.0.1", "X-Original-Host": "localhost", "Forwarded": "host=localhost", "CF-Connecting-IP": "127.0.0.1" };
  const env = makeEnv({ RL_IP: rl(1), DEV_NO_AUTH: "1" });
  assert.equal((await get(env, "/api/health", { host: HOST, headers: forjados })).status, 200);
  assert.equal((await get(env, "/api/health", { host: HOST, headers: forjados })).status, 429);
  const viaHost = makeEnv({ RL_IP: rl(0) });
  assert.equal((await call(viaHost, "GET", "/api/health", { host: "ciclo.exemplo.workers.dev", headers: { Host: "localhost" } } as never)).status, 429);
});

test("log só com o limite e uma categoria fixa (api, mcp, auth, oauth, outra): nunca texto da URL", async () => {
  const logs: unknown[][] = [], orig = console.warn;
  console.warn = (...a: unknown[]) => { logs.push(a); };
  try {
    const env = makeEnv({ RL_IP: rl(0), RL_SRV: rl(0), RL_CONTA: rl(0) });
    await get(env, "/api/exercicios/ana.ficticia@exemplo.com/midia", ip(IP));
    await get(env, "/auth/status", ip(IP)); await get(env, "/oauth/authorize", ip(IP));
    await get(env, "/qualquer/coisa/com-token", ip(IP));
    await post(env, "/oauth/token", ip(IP));
    await post(env, "/mcp", ip(IP, { Authorization: `Bearer ${token()}` }));
  } finally { console.warn = orig; }
  assert.deepEqual(logs, [
    ["limite_borda", "ip", "api"], ["limite_borda", "ip", "auth"], ["limite_borda", "ip", "oauth"], ["limite_borda", "ip", "outra"],
    ["limite_borda", "servidor", "oauth"], ["limite_borda", "conta", "mcp"],
  ]);
});
