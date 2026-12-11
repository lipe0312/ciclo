// #237 (follow-up da #225) O Face ID de novo (/auth/reauth) gira o token. Duas confirmações com o mesmo cookie antigo: uma ganha
// (200, cookie novo), a outra perde (409 "sessao_girada", sem cookie e sem contar falha do IP), leia ela a sessão antes ou depois
// do giro, e sobra UMA sessão. O 409 exige a marca do giro do hash deste cookie (revogada = 401 e falha) e passkey válida.
// Corrida no contador da passkey = 409 "passkey_corrida", sem falha. Dados fictícios.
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

test("colisão (#237 F): outra sessão com a mesma criação e via, Face ID agora; esta revogada no meio → 401, não 409", async () => {
  const { env, d, uid } = await preparar();
  const outro = await entrar(env, d.auth); // segundo aparelho com Face ID agora (reauth_at = agora, via passkey)
  assert.equal(outro.status, 200, outro.text);
  const [a, b] = env.DB.raw.prepare("SELECT id, created_at FROM sessions WHERE user_id = ?1 ORDER BY created_at").all(uid);
  env.DB.raw.prepare("UPDATE sessions SET created_at = ?2, via = 'passkey' WHERE user_id = ?1").run(uid, b.created_at); // mesma criação e via
  const h = ip();
  const body = await confirmacao(env, d, d.cookie, h);
  const orig = env.DB.batch;
  env.DB.batch = async (st: { sql: string }[]) => {
    if (ehGiro(st)) env.DB.raw.prepare("DELETE FROM sessions WHERE id = ?1").run(a.id); // o outro aparelho encerrou esta sessão
    return orig(st);
  };
  const antes = falhas(env);
  const r = await call(env, "POST", "/auth/reauth", { user: d.cookie, body, headers: h });
  env.DB.batch = orig;
  assert.equal(r.status, 401, r.text); assert.equal(r.data.code, "entrar");
  assert.equal(falhas(env), antes + 1);
  assert.equal((await call(env, "GET", "/api/account", { user: outro.cookie })).status, 200, "o outro aparelho segue");
});

test("depois do giro (#237 D), sem as provas não há 409: assinatura errada ou desafio de outra sessão contam falha", async () => {
  const { env, d, uid } = await preparar();
  const h = ip();
  const [a, b] = [await confirmacao(env, d, d.cookie, h), await confirmacao(env, d, d.cookie, h)];
  const venceu = await call(env, "POST", "/auth/reauth", { user: d.cookie, body: a, headers: h });
  assert.equal(venceu.status, 200, venceu.text);
  const antes = falhas(env);
  // assinatura errada não vira 409: conta falha como sempre
  const ruim = { ...b, credential: { ...b.credential, response: { ...b.credential.response, signature: a.credential.response.signature } } };
  const r0 = await call(env, "POST", "/auth/reauth", { user: d.cookie, body: ruim, headers: h });
  assert.equal(r0.status, 401, r0.text); assert.equal(falhas(env), antes + 1);
  const c = await confirmacao(env, d, cookieDe(venceu), h); // desafio de OUTRA sessão (a nova) não serve para o cookie antigo
  const r1 = await call(env, "POST", "/auth/reauth", { user: d.cookie, body: c, headers: h });
  // #322 sem as provas, o cookie girado responde como o revogado (401 entrar), não 400
  assert.equal(r1.status, 401, r1.text); assert.equal(r1.data.code, "entrar"); assert.equal(falhas(env), antes + 2);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?1").get(uid).n, 1);
});

test("perdedor depois do giro com o desafio pedido pela sessão antiga → 409 sem falha; marca vencida ou sessão revogada → 401", async () => {
  const { env, d, uid } = await preparar();
  const h = ip();
  const [a, b, c] = [await confirmacao(env, d, d.cookie, h), await confirmacao(env, d, d.cookie, h), await confirmacao(env, d, d.cookie, h)];
  const venceu = await call(env, "POST", "/auth/reauth", { user: d.cookie, body: a, headers: h });
  assert.equal(venceu.status, 200, venceu.text);
  const antes = falhas(env);
  const r = await call(env, "POST", "/auth/reauth", { user: d.cookie, body: b, headers: h });
  assert.equal(r.status, 409, r.text); assert.equal(r.data.code, "sessao_girada");
  assert.equal(r.headers.get("set-cookie"), null); assert.equal(falhas(env), antes);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?1").get(uid).n, 1, "não ganha sessão");
  // passado o minuto da marca, o cookie antigo volta a ser só um cookie morto
  env.DB.raw.prepare("UPDATE auth_challenge SET expires_at = ?1 WHERE json_extract(data, '$.mode') = 'girada'").run(Date.now() - 1);
  const r2 = await call(env, "POST", "/auth/reauth", { user: d.cookie, body: c, headers: h });
  assert.equal(r2.status, 401); assert.equal(r2.data.code, "entrar"); assert.equal(falhas(env), antes + 1);
});

const marcas = (env: any) => env.DB.raw.prepare("SELECT id FROM auth_challenge WHERE json_extract(data, '$.mode') = 'girada'").all().map((r: { id: string }) => r.id);

test("a marca do giro nunca vale como desafio: o id dela como challengeId é recusado e a marca fica", async () => {
  const { env, d } = await preparar();
  const h = ip();
  const venceu = await call(env, "POST", "/auth/reauth", { user: d.cookie, body: await confirmacao(env, d, d.cookie, h), headers: h });
  assert.equal(venceu.status, 200, venceu.text);
  const [marca] = marcas(env);
  assert.match(marca, /^[0-9a-f]{64}$/);
  const c = await confirmacao(env, d, cookieDe(venceu), h);
  for (const [p, user] of [["/auth/reauth", cookieDe(venceu)], ["/auth/reauth", d.cookie], ["/auth/login", undefined]] as const) {
    const r = await call(env, "POST", p, { user, body: { ...c, challengeId: marca }, headers: h });
    assert.equal(r.status, user === d.cookie ? 401 : 400, `${p}: ${r.text}`); // #322 o cookie girado responde como o revogado
  }
  assert.deepEqual(marcas(env), [marca], "a marca não foi consumida");
});

test("marca do giro com a sucessora revogada (sair de todos) → 401 entrar e falha, não 409", async () => {
  const { env, d, uid } = await preparar();
  const h = ip();
  const [a, b] = [await confirmacao(env, d, d.cookie, h), await confirmacao(env, d, d.cookie, h)];
  assert.equal((await call(env, "POST", "/auth/reauth", { user: d.cookie, body: a, headers: h })).status, 200);
  env.DB.raw.prepare("DELETE FROM sessions WHERE user_id = ?1").run(uid); // "Sair de todos" depois do giro
  const antes = falhas(env);
  const r = await call(env, "POST", "/auth/reauth", { user: d.cookie, body: b, headers: h });
  assert.equal(r.status, 401, r.text); assert.equal(r.data.code, "entrar"); assert.equal(falhas(env), antes + 1);
});

test("desafio de outra sessão (mesma conta) ou de outra conta → 400 e falha, sem queimar o desafio do dono dele", async () => {
  const env = envConta();
  const donaCookie = (await dono(env)).cookie;
  const d = await contaPorConvite(env, donaCookie, "Ana Fictícia");
  const e = await contaPorConvite(env, donaCookie, "Bia Fictícia");
  const h = ip();
  const outra = await entrar(env, d.auth); // a Ana em outro aparelho
  const deOutraSessao = await confirmacao(env, d, outra.cookie, h);
  const daBia = await confirmacao(env, e, e.cookie, h);
  const antes = falhas(env);
  const r1 = await call(env, "POST", "/auth/reauth", { user: d.cookie, body: deOutraSessao, headers: h });
  assert.equal(r1.status, 400, r1.text);
  const r2 = await call(env, "POST", "/auth/reauth", { user: d.cookie, body: { ...daBia, credential: deOutraSessao.credential }, headers: h });
  assert.equal(r2.status, 400, r2.text);
  assert.equal(falhas(env), antes + 2);
  // os desafios seguem valendo para quem os pediu
  assert.equal((await call(env, "POST", "/auth/reauth", { user: outra.cookie, body: deOutraSessao, headers: h })).status, 200);
  assert.equal((await call(env, "POST", "/auth/reauth", { user: e.cookie, body: daBia, headers: h })).status, 200);
});

test("contador menor que o gravado na corrida (6 vs 7) no Face ID de novo → 409 sem falha; fora da janela do desafio, aviso de clone", async () => {
  const { env, d, uid } = await preparar();
  const h = ip();
  env.DB.raw.prepare("UPDATE passkeys SET counter = 5 WHERE user_id = ?1").run(uid);
  d.auth.counter = 5;
  const a = await confirmacao(env, d, d.cookie, h); // contador 6
  const b = await confirmacao(env, d, d.cookie, h); // contador 7
  const antes = falhas(env);
  const venceu = await call(env, "POST", "/auth/reauth", { user: d.cookie, body: b, headers: h }); // o 7 grava primeiro
  assert.equal(venceu.status, 200, venceu.text);
  const r = await call(env, "POST", "/auth/reauth", { user: d.cookie, body: a, headers: h });
  assert.equal(r.status, 409, r.text); assert.equal(r.data.code, "passkey_corrida"); assert.equal(falhas(env), antes);
  // a passkey foi usada ANTES do desafio sair (não é corrida deste Face ID): segue o aviso de clone, com falha
  const novo = cookieDe(venceu);
  const c = await confirmacao(env, d, novo, h); // contador 8
  env.DB.raw.prepare("UPDATE passkeys SET counter = 9, last_used_at = ?2 WHERE user_id = ?1").run(uid, Date.now() - 10 * 60_000);
  const r2 = await call(env, "POST", "/auth/reauth", { user: novo, body: c, headers: h });
  assert.equal(r2.status, 401, r2.text); assert.match(r2.data.error, /clonada/); assert.equal(falhas(env), antes + 1);
});

test("corrida no contador da passkey (#237 E): assinatura válida, contador gravado por outro pedido → 409 sem falha", async () => {
  const { env, d, uid } = await preparar();
  env.DB.raw.prepare("UPDATE passkeys SET counter = 5 WHERE user_id = ?1").run(uid);
  d.auth.counter = 5; // autenticador com contador (chave física): a próxima assinatura sai com 6
  const orig = env.DB.prepare;
  env.DB.prepare = (sql: string) => {
    if (/^UPDATE passkeys SET counter/.test(sql)) env.DB.raw.prepare("UPDATE passkeys SET counter = 6 WHERE user_id = ?1").run(uid); // o outro pedido gravou antes
    return orig(sql);
  };
  const antes = falhas(env);
  const r = await entrar(env, d.auth);
  env.DB.prepare = orig;
  assert.equal(r.status, 409, r.text); assert.equal(r.data.code, "passkey_corrida");
  assert.equal(falhas(env), antes, "a corrida não soma no bloqueio do IP");
  assert.equal(r.headers.get("set-cookie"), null);
  // sem corrida (o contador não andou), o mesmo pedido entra normalmente
  assert.equal((await entrar(env, d.auth)).status, 200);
});
