// #328 Acompanhamento da #242: (1) o código de checkClientData que vai na mensagem 400 é fechado, nunca texto do clientData;
// (2) uma rota /auth/google/<lixo> fora da lista fixa não grava o caminho no log; (3) a guarda de log só aceita `.name`.
// Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv } from "./fakes.ts";
import { criar, novoAutenticador } from "../../../packages/core/test/fake-autenticador.ts";
import { CAD, DONO_EMAIL, ORIGEM, SETUP, entrar, envConta, ip, registrar } from "./conta-helpers.ts";

const CANARIO = "CANARIO328";
const LIXO = "canarioletras"; // sem dígito nem @: o filtro de segmento do log (#452) deixaria passar o caminho

async function espiar(f: () => Promise<void>): Promise<string[]> {
  const c = console as unknown as Record<string, (...a: unknown[]) => void>, nomes = ["log", "info", "warn", "error", "debug"], orig = nomes.map((k) => c[k]);
  const linhas: string[] = [];
  nomes.forEach((k) => { c[k] = (...a: unknown[]) => { linhas.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")); }; });
  try { await f(); } finally { nomes.forEach((k, i) => { c[k] = orig[i]; }); }
  return linhas;
}

test("registro: clientData com tipo, desafio e origem hostis → só o código fechado na mensagem 400 (#328)", async () => {
  const env = envConta();
  const casos: [string, Record<string, unknown>][] = [
    ["desafio", { challenge: `${CANARIO}-desafio` }],
    ["origem", { origin: `https://${CANARIO}.exemplo` }],
    ["tipo", { type: `${CANARIO}.tipo` }],
  ];
  for (const [esperado, mexer] of casos) {
    const opt = await call(env, "POST", "/auth/register/options", { body: { setup: SETUP, email: DONO_EMAIL, nome: "Dona Fictícia", ...CAD }, headers: ip() });
    assert.equal(opt.status, 200, opt.text);
    const cred = await criar(await novoAutenticador(), { ...ORIGEM, challenge: opt.data.options.challenge, ...mexer });
    const r = await call(env, "POST", "/auth/register", { body: { challengeId: opt.data.challengeId, credential: cred }, headers: ip() });
    assert.equal(r.status, 400, r.text);
    assert.equal(r.data.error, `passkey recusada (${esperado})`);
    assert.ok(!r.text.includes(CANARIO), r.text);
  }
});

test("login: clientData com desafio e origem hostis → só o código fechado na mensagem 400 (#328)", async () => {
  const env = envConta();
  const dona = await registrar(env, { setup: SETUP, email: DONO_EMAIL, nome: "Dona Fictícia", ...CAD });
  assert.equal(dona.status, 201, JSON.stringify(dona.data));
  for (const [esperado, mexer] of [["desafio", { challenge: `${CANARIO}-desafio` }], ["origem", { origin: `https://${CANARIO}.exemplo` }], ["tipo", { type: `${CANARIO}.tipo` }]] as const) {
    const r = await entrar(env, dona.auth, { ...mexer });
    assert.equal(r.status, 401, r.text);
    assert.equal(r.data.error, `login recusado (${esperado})`);
    assert.ok(!r.text.includes(CANARIO), r.text);
  }
});

test("log: /auth/google/<lixo> fora da lista fixa não grava o caminho; as rotas conhecidas seguem com o próprio caminho (#328)", async () => {
  const env = makeEnv({ DEV_NO_AUTH: undefined, GOOGLE_CLIENT_ID: "id.apps.exemplo", GOOGLE_CLIENT_SECRET: "x".repeat(30) });
  (env.DB as any).prepare = () => { throw new Error("D1_ERROR: falha ficticia"); };
  const rotas: [string, string][] = [
    [`/auth/google/${LIXO}`, "/auth/(outra)"],
    [`/auth/google/${LIXO}/mais`, "/auth/(outra)"],
    [`/auth/${LIXO}`, "/auth/(outra)"],
    ["/auth/google/inicio", "/auth/google/inicio"],
    ["/auth/logout", "/auth/logout"],
  ];
  for (const [path, logado] of rotas) {
    let r: any;
    const l = await espiar(async () => { r = await call(env, "POST", path, { body: {}, headers: ip(), user: `__Host-ciclo=${"a".repeat(64)}` }); });
    assert.equal(r.status, 500, `${path}: ${r.text}`);
    assert.ok(l.some((x) => x === `auth ${logado} Error amb=producao ref=${r.data.ref}`), `${path}: ${l.join(" | ")}`);
    assert.ok(!(l.join("\n") + r.text).includes(LIXO), `${path} vazou: ${l.join(" | ")}`);
  }
});
