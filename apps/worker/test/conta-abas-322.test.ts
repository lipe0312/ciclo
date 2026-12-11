// #322 (acompanhamento da #237) Troca de conta entre abas e corridas do giro do Face ID. A ação sensível e o consentimento valem só
// para a conta que a tela conferiu (X-Ciclo-Conta); o desafio pedido antes do giro por outra aba vale depois dele; a janela da
// corrida da passkey é de 60 s contados do criado_em do desafio; o /auth/login não queima desafio de reauth; a sucessora "viva"
// segue a regra do cookie; e o cookie girado sem provas responde igual ao revogado. Contas A (Ana) e B (Bia). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call } from "./fakes.ts";
import { ORIGEM, contaPorConvite, cookieDe, dono, envConta, ip } from "./conta-helpers.ts";
import { assinar } from "../../../packages/core/test/fake-autenticador.ts";
import { s256 } from "../src/oauth.ts";

const falhas = (env: any) => env.DB.raw.prepare("SELECT COALESCE(SUM(falhas), 0) AS n FROM auth_falhas").get().n as number;
const idDe = async (env: any, cookie: string) => (await call(env, "GET", "/api/account", { user: cookie })).data.account.id as string;

async function duasContas() {
  const env = envConta();
  const donaCookie = (await dono(env)).cookie;
  const a = await contaPorConvite(env, donaCookie, "Ana Fictícia");
  const b = await contaPorConvite(env, donaCookie, "Bia Fictícia");
  return { env, a, b, idA: await idDe(env, a.cookie), idB: await idDe(env, b.cookie) };
}
/** Opções de reauth + assinatura com o cookie dado. */
async function confirmacao(env: any, c: { auth: any }, cookie: string, headers: Record<string, string>) {
  const opt = await call(env, "POST", "/auth/reauth/options", { user: cookie, body: {}, headers });
  assert.equal(opt.status, 200, opt.text);
  return { challengeId: opt.data.challengeId as string, credential: await assinar(c.auth, { ...ORIGEM, challenge: opt.data.options.challenge }) };
}
const reauth = (env: any, cookie: string, body: unknown, headers: Record<string, string>) => call(env, "POST", "/auth/reauth", { user: cookie, body, headers });
const desafio = (env: any, id: string) => env.DB.raw.prepare("SELECT data, expires_at FROM auth_challenge WHERE id = ?1").get(id) as { data: string; expires_at: number } | undefined;

test("item 1: ação com Face ID amarrada à conta da tela; cookie de B com a tela de A → 409 e nenhum código de B gerado", async () => {
  const { env, b, idA, idB } = await duasContas();
  const codigosB = () => env.DB.raw.prepare("SELECT code_hash FROM recovery_codes WHERE user_id = ?1 ORDER BY code_hash").all(idB).map((r: any) => r.code_hash).join();
  const antes = codigosB();
  // a aba de A conferiu A; outra aba entrou como B (o cookie agora é de B, com Face ID agora)
  const r = await call(env, "POST", "/api/account/recovery-codes", { user: b.cookie, body: {}, headers: { "X-Ciclo-Conta": idA } });
  assert.equal(r.status, 409, r.text); assert.equal(r.data.code, "conta_mudou");
  assert.equal(r.data.codigos, undefined); assert.equal(codigosB(), antes, "os códigos de B não mudaram");
  // nem pede o Face ID de B na tela de A
  const o = await call(env, "POST", "/auth/reauth/options", { user: b.cookie, body: {}, headers: { ...ip(), "X-Ciclo-Conta": idA } });
  assert.equal(o.status, 409, o.text); assert.equal(o.data.code, "conta_mudou");
  // a própria conta (ou cliente sem o cabeçalho) segue normal
  const ok = await call(env, "POST", "/api/account/recovery-codes", { user: b.cookie, body: {}, headers: { "X-Ciclo-Conta": idB } });
  assert.equal(ok.status, 201, ok.text); assert.equal(ok.data.codigos.length > 0, true);
  assert.equal((await call(env, "POST", "/api/account/recovery-codes", { user: b.cookie, body: {} })).status, 201);
});

test("item 2: /oauth/decidir com o nome de A na tela e o cookie de B → 409, sem código e sem gastar o pedido", async () => {
  const { env, a, b, idA, idB } = await duasContas();
  const O = "http://localhost:8791", CB = "https://claude.ai/api/mcp/auth_callback";
  const cli = await call(env, "POST", "/oauth/register", { body: { client_name: "Claude", redirect_uris: [CB], grant_types: ["authorization_code"] }, headers: ip() });
  assert.equal(cli.status, 201, cli.text);
  const q = new URLSearchParams({ response_type: "code", client_id: cli.data.client_id, redirect_uri: CB, code_challenge: await s256("v".repeat(64)), code_challenge_method: "S256", state: "e", scope: "ciclo", resource: `${O}/mcp` });
  const req = (await call(env, "GET", `/oauth/authorize?${q}`, { headers: ip() })).headers.get("location")!.split("=")[1];
  const info = await call(env, "GET", `/oauth/pedido/${req}`, { headers: { Cookie: a.cookie } });
  assert.deepEqual(info.data.conta, { id: idA, nome: "Ana Fictícia" }, "a tela recebe o id da conta cujo nome mostra");
  const codigos = () => env.DB.raw.prepare("SELECT COUNT(*) AS n FROM oauth_code").get().n as number;
  const r = await call(env, "POST", "/oauth/decidir", { body: { req, permitir: true }, headers: { Cookie: b.cookie, Origin: O, "X-Ciclo-Conta": idA } });
  assert.equal(r.status, 409, r.text); assert.equal(r.data.code, "conta_mudou");
  assert.equal(codigos(), 0, "nenhum código para B");
  const ok = await call(env, "POST", "/oauth/decidir", { body: { req, permitir: true }, headers: { Cookie: b.cookie, Origin: O, "X-Ciclo-Conta": idB } });
  assert.equal(ok.status, 200, "o pedido não foi gasto: com a conta certa (a tela recarregou o nome), segue");
  assert.equal(env.DB.raw.prepare("SELECT user_id FROM oauth_code").get().user_id, idB);
});

test("item 4: desafio pedido antes do giro (outra aba) e confirmado depois com o cookie novo → 200 sem falha; o de A não serve a B", async () => {
  const { env, a, b, idA } = await duasContas();
  const h = ip();
  const daAba2 = await confirmacao(env, a, a.cookie, h); // aba 2 pede o desafio com o cookie antigo
  const venceu = await reauth(env, a.cookie, await confirmacao(env, a, a.cookie, h), h); // aba 1 gira
  assert.equal(venceu.status, 200, venceu.text);
  const novo = cookieDe(venceu), antes = falhas(env);
  // B não usa o desafio da antecessora de A (nem o queima)
  const deB = await reauth(env, b.cookie, daAba2, h);
  assert.equal(deB.status, 400, deB.text);
  assert.equal(falhas(env), antes + 1);
  const r = await reauth(env, novo, daAba2, h); // o navegador já manda o cookie novo
  assert.equal(r.status, 200, r.text); assert.ok(cookieDe(r), "gira de novo: Face ID desta sessão");
  assert.equal(falhas(env), antes + 1, "sem falha injusta");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?1").get(idA).n, 1, "sobra uma sessão de A");
  assert.equal((await call(env, "GET", "/api/account", { user: cookieDe(r) })).status, 200);
  // passada a marca do giro (60 s), o desafio da antecessora volta a ser de outra sessão: 400 e falha
  const velho = await confirmacao(env, a, cookieDe(r), h);
  const gira = await reauth(env, cookieDe(r), await confirmacao(env, a, cookieDe(r), h), h);
  env.DB.raw.prepare("UPDATE auth_challenge SET expires_at = ?1 WHERE json_extract(data, '$.mode') = 'girada'").run(Date.now() - 1);
  assert.equal((await reauth(env, cookieDe(gira), velho, h)).status, 400);
});

test("item 5: criado_em gravado no desafio; corrida só com a passkey usada há ≤ 60 s e depois do desafio", async () => {
  const { env, a, b, idA } = await duasContas();
  const h = ip();
  env.DB.raw.prepare("UPDATE passkeys SET counter = 5 WHERE user_id = ?1").run(idA);
  a.auth.counter = 5;
  const c = await confirmacao(env, a, a.cookie, h); // contador 6
  const d = JSON.parse(desafio(env, c.challengeId)!.data);
  assert.equal(typeof d.criado_em, "number");
  const agora = Date.now();
  // desafio de 2 min atrás; a passkey foi usada há 90 s (depois dele, mas fora dos 60 s) → aviso de clone, com falha
  env.DB.raw.prepare("UPDATE auth_challenge SET data = ?2, expires_at = ?3 WHERE id = ?1").run(c.challengeId, JSON.stringify({ ...d, criado_em: agora - 120_000 }), agora + 180_000);
  env.DB.raw.prepare("UPDATE passkeys SET counter = 9, last_used_at = ?2 WHERE user_id = ?1").run(idA, agora - 90_000);
  const antes = falhas(env);
  const r = await reauth(env, a.cookie, c, h);
  assert.equal(r.status, 401, r.text); assert.match(r.data.error, /clonada/); assert.equal(falhas(env), antes + 1);
  // a janela conta do criado_em (não de expires_at - 5 min): desafio de 30 s atrás com expires_at "novo", uso há 10 s → 409 sem falha
  const c2 = await confirmacao(env, a, a.cookie, h); // contador 7
  const d2 = JSON.parse(desafio(env, c2.challengeId)!.data);
  env.DB.raw.prepare("UPDATE auth_challenge SET data = ?2, expires_at = ?3 WHERE id = ?1").run(c2.challengeId, JSON.stringify({ ...d2, criado_em: Date.now() - 30_000 }), Date.now() + 300_000);
  env.DB.raw.prepare("UPDATE passkeys SET counter = 9, last_used_at = ?2 WHERE user_id = ?1").run(idA, Date.now() - 10_000);
  const r2 = await reauth(env, a.cookie, c2, h);
  assert.equal(r2.status, 409, r2.text); assert.equal(r2.data.code, "passkey_corrida"); assert.equal(falhas(env), antes + 1);
  // a janela é da passkey de A: B, sem corrida, segue normal
  const c3 = await confirmacao(env, b, b.cookie, h);
  assert.equal((await reauth(env, b.cookie, c3, h)).status, 200, "B segue normal");
});

test("item 6: /auth/login com o desafio do reauth → 400 sem consumi-lo (A e B); o filtro do DELETE é obrigatório", async () => {
  const { env, a, b } = await duasContas();
  const h = ip();
  const c = await confirmacao(env, a, a.cookie, h);
  for (const auth of [a.auth, b.auth]) {
    const opt = await call(env, "POST", "/auth/login/options", { body: {}, headers: h });
    const credential = await assinar(auth, { ...ORIGEM, challenge: opt.data.options.challenge });
    const r = await call(env, "POST", "/auth/login", { body: { challengeId: c.challengeId, credential }, headers: h });
    assert.equal(r.status, 400, r.text); assert.equal(r.headers.get("set-cookie"), null);
    assert.ok(desafio(env, c.challengeId), "o desafio do reauth continua no banco");
  }
  assert.equal((await reauth(env, a.cookie, c, h)).status, 200, "e ainda vale para quem o pediu");
});

test("item 7: sucessora do giro fora da regra do cookie (180 dias; administração 12 h) → 401 entrar e falha, não 409", async () => {
  const { env, a, idA } = await duasContas();
  const h = ip();
  const [x, y] = [await confirmacao(env, a, a.cookie, h), await confirmacao(env, a, a.cookie, h)];
  assert.equal((await reauth(env, a.cookie, x, h)).status, 200);
  // a sucessora tem expires_at no futuro, mas o login original passou do teto de 180 dias
  env.DB.raw.prepare("UPDATE sessions SET created_at = ?2 WHERE user_id = ?1").run(idA, Date.now() - 181 * 86_400_000);
  const antes = falhas(env);
  const r = await reauth(env, a.cookie, y, h);
  assert.equal(r.status, 401, r.text); assert.equal(r.data.code, "entrar"); assert.equal(falhas(env), antes + 1);

  const env2 = envConta();
  const adm = await dono(env2, "Admin Fictício");
  const idAdm = await idDe(env2, adm.cookie);
  const [p, s] = [await confirmacao(env2, adm, adm.cookie, h), await confirmacao(env2, adm, adm.cookie, h)];
  assert.equal((await reauth(env2, adm.cookie, p, h)).status, 200);
  env2.DB.raw.prepare("UPDATE sessions SET created_at = ?2 WHERE user_id = ?1").run(idAdm, Date.now() - 13 * 3_600_000);
  const r2 = await reauth(env2, adm.cookie, s, h);
  assert.equal(r2.status, 401, r2.text); assert.equal(r2.data.code, "entrar");
});

test("item 8: cookie girado sem as provas e cookie revogado respondem igual (401 entrar, mesmo corpo)", async () => {
  const { env, a, b } = await duasContas();
  const h = ip();
  const [x, y] = [await confirmacao(env, a, a.cookie, h), await confirmacao(env, a, a.cookie, h)];
  assert.equal((await reauth(env, a.cookie, x, h)).status, 200);
  // girado: desafio de B (outra conta) com o cookie antigo de A
  const deB = await confirmacao(env, b, b.cookie, h);
  const girado = await reauth(env, a.cookie, { ...y, challengeId: deB.challengeId }, h);
  // revogado: B sai e usa o cookie dele, já sem sessão
  assert.equal((await call(env, "POST", "/auth/logout", { user: b.cookie, body: {} })).status, 200);
  const revogado = await reauth(env, b.cookie, deB, h);
  assert.equal(girado.status, 401); assert.equal(revogado.status, 401);
  assert.equal(girado.text, revogado.text);
});
