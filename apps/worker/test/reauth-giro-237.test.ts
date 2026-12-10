// #237 (follow-up da #225) O Face ID de novo (/auth/reauth) gira o token. Duas confirmações simultâneas com o mesmo cookie antigo:
// uma ganha (200, cookie novo), a outra perde (409 "sessao_girada", sem cookie e sem contar falha do IP) e sobra UMA sessão.
// O 409 só vale quando a sessão antiga foi de fato girada; revogada no meio (sair, sair de todos, encerrar) segue 401 "entrar"
// e conta falha. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call } from "./fakes.ts";
import { ORIGEM, contaPorConvite, cookieDe, dono, entrar, envConta, ip } from "./conta-helpers.ts";
import { assinar } from "../../../packages/core/test/fake-autenticador.ts";

const falhas = (env: any) => env.DB.raw.prepare("SELECT COALESCE(SUM(falhas), 0) AS n FROM auth_falhas").get().n as number;
const ehGiro = (st: { sql: string }[]) => st.some((s) => /INSERT INTO sessions/.test(s.sql) && /FROM sessions WHERE id_hash/.test(s.sql));

async function preparar() {
  const env = envConta();
  const d = await contaPorConvite(env, (await dono(env)).cookie, "Ana Fictícia");
  const uid = (await call(env, "GET", "/api/account", { user: d.cookie })).data.account.id as string;
  return { env, d, uid };
}
/** Opções + assinatura de uma confirmação de Face ID com o cookie dado (cada uma com o seu desafio). */
async function confirmacao(env: any, d: { auth: any }, cookie: string, headers: Record<string, string>) {
  const opt = await call(env, "POST", "/auth/reauth/options", { user: cookie, body: {}, headers });
  assert.equal(opt.status, 200, opt.text);
  const credential = await assinar(d.auth, { ...ORIGEM, challenge: opt.data.options.challenge });
  return { challengeId: opt.data.challengeId, credential };
}

test("corrida (#237): dois reauth simultâneos com o cookie antigo → 200 e 409 sem anotar falha; sobra uma sessão", async () => {
  const { env, d, uid } = await preparar();
  const mesmoIp = ip();
  const [a, b] = [await confirmacao(env, d, d.cookie, mesmoIp), await confirmacao(env, d, d.cookie, mesmoIp)];
  // as duas leem a sessão antiga antes de qualquer giro: o batch de cada uma espera a outra chegar
  const orig = env.DB.batch;
  let solta: (() => void) | null = null, chegaram = 0;
  env.DB.batch = async (st: { sql: string }[]) => {
    if (ehGiro(st) && ++chegaram === 1) await new Promise<void>((r) => { solta = r; });
    else if (ehGiro(st)) solta!();
    return orig(st);
  };
  const antes = falhas(env);
  const rs = await Promise.all([a, b].map((body) => call(env, "POST", "/auth/reauth", { user: d.cookie, body, headers: mesmoIp })));
  env.DB.batch = orig;
  assert.equal(chegaram, 2, "as duas passaram pela sessão antiga");
  const ok = rs.filter((r) => r.status === 200), perdeu = rs.filter((r) => r.status !== 200);
  assert.equal(ok.length, 1, rs.map((r) => r.text).join(" | "));
  assert.equal(perdeu[0].status, 409); assert.equal(perdeu[0].data.code, "sessao_girada");
  assert.equal(perdeu[0].headers.get("set-cookie"), null, "o perdedor não ganha cookie");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?1").get(uid).n, 1, "sobra uma sessão");
  assert.equal(falhas(env), antes, "perder a corrida não soma no bloqueio do IP");
  assert.equal((await call(env, "GET", "/api/account", { user: cookieDe(ok[0]) })).status, 200, "o cookie do vencedor vale");
  assert.equal((await call(env, "GET", "/api/account", { user: d.cookie })).status, 401, "o antigo segue morto");
});

test("sessão revogada no meio do reauth (não girada) → 401 entrar e conta falha", async () => {
  const { env, d, uid } = await preparar();
  const h = ip();
  const body = await confirmacao(env, d, d.cookie, h);
  const orig = env.DB.batch;
  env.DB.batch = async (st: { sql: string }[]) => {
    if (ehGiro(st)) env.DB.raw.prepare("DELETE FROM sessions WHERE user_id = ?1").run(uid); // "sair de todos" ganhou a corrida
    return orig(st);
  };
  const antes = falhas(env);
  const r = await call(env, "POST", "/auth/reauth", { user: d.cookie, body, headers: h });
  env.DB.batch = orig;
  assert.equal(r.status, 401); assert.equal(r.data.code, "entrar");
  assert.equal(falhas(env), antes + 1, "conta como falha, como antes");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?1").get(uid).n, 0, "nada ressuscita");
});

test("outro aparelho com Face ID recente não faz o 409: o giro tem de ser desta sessão", async () => {
  const { env, d, uid } = await preparar();
  const sid = env.DB.raw.prepare("UPDATE sessions SET created_at = created_at - 3600000 WHERE user_id = ?1 RETURNING id").get(uid).id as string;
  const outro = await entrar(env, d.auth); // segundo aparelho com Face ID agora (reauth_at = agora, via passkey)
  assert.equal(outro.status, 200, outro.text);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?1 AND reauth_via = 'passkey' AND id != ?2").get(uid, sid).n, 1);
  const h = ip();
  const body = await confirmacao(env, d, d.cookie, h);
  const orig = env.DB.batch;
  env.DB.batch = async (st: { sql: string }[]) => {
    if (ehGiro(st)) env.DB.raw.prepare("DELETE FROM sessions WHERE id = ?1").run(sid); // o outro aparelho encerrou esta sessão
    return orig(st);
  };
  const antes = falhas(env);
  const r = await call(env, "POST", "/auth/reauth", { user: d.cookie, body, headers: h });
  env.DB.batch = orig;
  assert.equal(r.status, 401, r.text); assert.equal(r.data.code, "entrar");
  assert.equal(falhas(env), antes + 1);
  assert.equal((await call(env, "GET", "/api/account", { user: outro.cookie })).status, 200, "o outro aparelho segue");
});
