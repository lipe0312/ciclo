// #565 Menor de 18 declarado: a conta é marcada (só o booleano), o servidor barra o uso (app, MCP, OAuth, push, rotinas, espelho),
// deixa ver o aviso, exportar, apagar e sair, e só a administração libera ou mantém. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ROTAS_LIVRES_REVISAO } from "@ciclo/core";
import { call, makeEnv, mcp } from "./fakes.ts";
import { cadastro, contaPorConvite, convite, dono, envConta, ip, registrar } from "./conta-helpers.ts";
import { routeSignatures } from "../src/api.ts";
import { marcarRevisao } from "../src/conta-revisao.ts";
import { rodarRotinas } from "../src/cerebro-chat.ts";
import { b64u, sendDueRests } from "../src/push.ts";
import { s256 } from "../src/oauth.ts";

const as = (env: any, cookie: string, m: string, p: string, body?: unknown) => call(env, m, p, { user: cookie, body });
const uidDe = async (env: any, cookie: string) => (await as(env, cookie, "GET", "/api/account/export")).data.user.id as string;
const marcada = (env: any, uid: string) => env.DB.raw.prepare("SELECT em_revisao AS m FROM user WHERE id = ?").get(uid).m as number;
const ano = new Date().getUTCFullYear();
const NASC_MENOR = `${ano - 15}-03-07`;
/** O banco inteiro em texto: nada do que foi declarado pode ter ficado em lugar nenhum. */
const despejo = (env: any) => (env.DB.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'busca%'").all() as { name: string }[])
  .map((t) => JSON.stringify(env.DB.raw.prepare(`SELECT * FROM "${t.name}"`).all())).join("\n");
async function duas(extra: Record<string, unknown> = {}) {
  const env = envConta(extra), adm = await dono(env);
  const ana = await contaPorConvite(env, adm.cookie, "Ana Fictícia"), bia = await contaPorConvite(env, adm.cookie, "Bia Fictícia");
  return { env, adm, ana: { ...ana, uid: await uidDe(env, ana.cookie) }, bia: { ...bia, uid: await uidDe(env, bia.cookie) } };
}

test("Primeiros passos/Perfil: idade de menor → 423, só a conta dela marcada e a idade não fica no banco", async () => {
  const { env, ana, bia } = await duas();
  assert.equal((await as(env, ana.cookie, "PATCH", "/api/profile", { data: { heightCm: 160 } })).status, 200);
  const r = await as(env, ana.cookie, "PATCH", "/api/profile", { data: { age: 16, weightKg: 55, minutes: 9999 } });
  assert.equal(r.status, 423, r.text); assert.equal(r.data.code, "conta_revisao");
  assert.ok(!r.text.includes("16"), "a resposta não repete a idade");
  assert.equal(marcada(env, ana.uid), 1); assert.equal(marcada(env, bia.uid), 0);
  const banco = despejo(env);
  assert.ok(!/"age\\?":\s*16/.test(banco), "idade em lugar nenhum");
  assert.ok(!/weightKg/.test(banco), "nada mais do mesmo corpo foi gravado");
  const exp = (await as(env, ana.cookie, "GET", "/api/account/export")).data;
  assert.equal(exp.user.em_revisao, 1, "a marca sai no export");
  assert.equal((await as(env, bia.cookie, "GET", "/api/account/export")).data.user.em_revisao, 0);
});

test("Conta → Perfil: nascimento de menor marca e não é gravado; adulto segue normal", async () => {
  const { env, ana, bia } = await duas();
  assert.equal((await as(env, bia.cookie, "PATCH", "/api/account/perfil", { nascimento: "1990-05-05" })).status, 200);
  assert.equal(marcada(env, bia.uid), 0);
  const r = await as(env, ana.cookie, "PATCH", "/api/account/perfil", { nome: "Outro Nome", nascimento: NASC_MENOR });
  assert.equal(r.status, 423, r.text);
  assert.equal(marcada(env, ana.uid), 1);
  assert.ok(!despejo(env).includes(NASC_MENOR) && !despejo(env).includes("Outro Nome"));
});

test("conta antiga (#344): reenviar o valor que já estava salvo não marca sozinho", async () => {
  const { env, ana } = await duas();
  env.DB.raw.prepare("UPDATE user SET nascimento = ?2 WHERE id = ?1").run(ana.uid, NASC_MENOR);
  env.DB.raw.prepare("INSERT INTO profile (user_id, data, updated_at) VALUES (?1, ?2, 1) ON CONFLICT(user_id) DO UPDATE SET data = ?2").run(ana.uid, JSON.stringify({ age: 16 }));
  assert.equal((await as(env, ana.cookie, "PUT", "/api/profile", { data: { age: 16 } })).status, 400, "segue recusado, como antes");
  assert.equal((await as(env, ana.cookie, "PATCH", "/api/account/perfil", { nome: "Ana Maria" })).status, 200);
  assert.equal((await as(env, ana.cookie, "PATCH", "/api/account/perfil", { nascimento: NASC_MENOR })).status, 400, "segue recusado, como antes");
  assert.equal(marcada(env, ana.uid), 0);
});

test("toda rota de /api (e uma que não existe) fica barrada; passam só as da lista; apagar leva a marca junto", async () => {
  const { env, ana } = await duas();
  await as(env, ana.cookie, "PATCH", "/api/profile", { data: { age: 16 } });
  const livres = new Set<string>(ROTAS_LIVRES_REVISAO);
  for (const sig of [...routeSignatures(), "GET /api/rota-nova-qualquer", "GET /api/espelho/status"].filter((s) => !livres.has(s))) {
    const [m, p] = sig.split(" ");
    const r = await as(env, ana.cookie, m, p.replace(/:\w+/g, "x"), m === "GET" || m === "DELETE" ? undefined : {});
    assert.equal(r.status, 423, `${sig}: ${r.status} ${r.text.slice(0, 80)}`);
  }
  const conta = await as(env, ana.cookie, "GET", "/api/account");
  assert.equal(conta.status, 200); assert.equal(conta.data.emRevisao, true);
  assert.equal((await as(env, ana.cookie, "GET", "/api/account/export")).status, 200);
  // passkey nova não entra; sair de todos e apagar, sim
  assert.equal((await call(env, "POST", "/auth/register/options", { body: {}, headers: { ...ip(), Cookie: ana.cookie } })).status, 423);
  assert.equal((await call(env, "POST", "/auth/reauth/options", { body: {}, headers: { ...ip(), Cookie: ana.cookie } })).status, 200, "Face ID de novo segue: apagar pede");
  const del = await as(env, ana.cookie, "DELETE", "/api/account", { confirm: "APAGAR" });
  assert.equal(del.status, 200, del.text);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM user WHERE id = ?").get(ana.uid).n, 0);
});

test("MCP: idade de menor pela IA marca a conta; depois /mcp e /mcp/media respondem 423", async () => {
  const env = makeEnv();
  const t = (await call(env, "POST", "/api/account/tokens", { user: "ana", body: { label: "teste" } })).data.token;
  const r = await mcp(env, t, "ciclo_perfil_atualizar", { perfil: { age: 15, level: 99 } });
  assert.equal(r.data.result?.isError, true, r.text);
  assert.match(r.data.result.content[0].text, /revisão/);
  assert.equal(env.DB.raw.prepare("SELECT em_revisao AS m FROM user WHERE email = 'ana@dev.localhost'").get().m, 1);
  const depois = await mcp(env, t, "ciclo_contexto", {});
  assert.equal(depois.status, 423); assert.equal(depois.data.code, "conta_revisao");
  assert.equal((await call(env, "POST", "/mcp/media", { bearer: t, raw: new Uint8Array([1]), ct: "image/png" })).status, 423);
});

test("OAuth: conta em revisão não permite conexão nova, não troca código nem gira o refresh (e a conexão não é revogada)", async () => {
  const { env, ana } = await duas();
  const O = "http://localhost:8791", CB = "https://claude.ai/api/mcp/auth_callback", VERIFIER = "verificador-ficticio-".padEnd(64, "x");
  const form = (path: string, o: Record<string, string>) => call(env, "POST", path, { raw: new TextEncoder().encode(new URLSearchParams(o).toString()), ct: "application/x-www-form-urlencoded", headers: ip() });
  const cli = (await call(env, "POST", "/oauth/register", { body: { client_name: "Claude", redirect_uris: [CB], grant_types: ["authorization_code", "refresh_token"] }, headers: ip() })).data.client_id;
  const pedido = async () => {
    const q = new URLSearchParams({ response_type: "code", client_id: cli, redirect_uri: CB, code_challenge: await s256(VERIFIER), code_challenge_method: "S256", state: "e", scope: "ciclo", resource: `${O}/mcp` });
    return (await call(env, "GET", `/oauth/authorize?${q}`, { headers: ip() })).headers.get("location")!.split("=")[1];
  };
  const decidir = async () => call(env, "POST", "/oauth/decidir", { body: { req: await pedido(), permitir: true }, headers: { Cookie: ana.cookie, Origin: O } });
  const codigo = async () => new URL((await decidir()).data.redirect).searchParams.get("code")!;
  const trocar = (code: string) => form("/oauth/token", { grant_type: "authorization_code", code, redirect_uri: CB, client_id: cli, code_verifier: VERIFIER, resource: `${O}/mcp` });
  const tokens = (await trocar(await codigo())).data;
  const pendente = await codigo();
  await assert.rejects(() => marcarRevisao(env, ana.uid), { status: 423 });
  assert.equal((await decidir()).status, 423);
  assert.equal((await trocar(pendente)).data.error, "invalid_grant");
  const g = await form("/oauth/token", { grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: cli });
  assert.equal(g.data.error, "invalid_grant"); assert.equal(g.status, 400);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM mcp_token WHERE user_id = ? AND revoked_at IS NULL").get(ana.uid).n, 1);
  assert.equal((await mcp(env, tokens.access_token, "ciclo_contexto", {})).status, 423);
});

test("cron: descanso (push), rotinas do Chat e export do espelho pulam a conta em revisão e seguem para as outras", async () => {
  const par = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const { env, ana, bia } = await duas({
    VAPID_PUBLIC_KEY: b64u(new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey))),
    VAPID_PRIVATE_KEY: (await crypto.subtle.exportKey("jwk", par.privateKey)).d,
  });
  const agora = Date.now(), hora = new Date(agora - 3 * 3600e3).getUTCHours();
  const tokens: Record<string, string> = {};
  for (const [n, c] of [["ana", ana], ["bia", bia]] as const) {
    env.DB.raw.prepare("INSERT INTO session (user_id, id, date, plan, started_at) VALUES (?, 's', '2026-01-01', '{}', ?)").run(c.uid, agora);
    env.DB.raw.prepare("INSERT INTO rest_timer (user_id, session_id, fire_at) VALUES (?, 's', ?)").run(c.uid, agora - 1000);
    env.DB.raw.prepare("INSERT INTO push_subscription (user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, 'a', 'b', 1)").run(c.uid, `https://fcm.googleapis.com/fcm/send/${n}`);
    env.DB.raw.prepare("INSERT INTO rotina_chat (user_id, rotina, ligada, hora, provedor, atualizado_em) VALUES (?, 'pedidos', 1, ?, 'openai', 1)").run(c.uid, hora);
    env.DB.raw.prepare("UPDATE user SET espelho_autorizado = 1 WHERE id = ?").run(c.uid);
    tokens[n] = (await as(env, c.cookie, "POST", "/api/account/espelho-token", {})).data.token;
  }
  await assert.rejects(() => marcarRevisao(env, ana.uid));
  const chamadas: string[] = [], real = globalThis.fetch;
  globalThis.fetch = (async (u: string) => { chamadas.push(String(u)); return new Response(null, { status: 201 }); }) as typeof fetch;
  try {
    assert.equal(await sendDueRests(env, agora), 1);
    assert.deepEqual(chamadas, ["https://fcm.googleapis.com/fcm/send/bia"]);
  } finally { globalThis.fetch = real; }
  await rodarRotinas(env, agora);
  const dia = (uid: string) => env.DB.raw.prepare("SELECT ultima_dia FROM rotina_chat WHERE user_id = ?").get(uid).ultima_dia;
  assert.equal(dia(ana.uid), null, "a rotina da conta em revisão nem roda");
  assert.notEqual(dia(bia.uid), null);
  const exportar = (t: string) => call(env, "GET", "/api/espelho/export", { bearer: t, headers: ip() });
  assert.equal((await exportar(tokens.ana)).status, 423);
  assert.equal((await exportar(tokens.bia)).status, 200);
});

test("administração: vê a marca, mantém ou libera com Face ID recente e registro sem idade; os demais levam 403", async () => {
  const { env, adm, ana, bia } = await duas();
  await as(env, ana.cookie, "PATCH", "/api/account/perfil", { nascimento: NASC_MENOR });
  const decidir = (cookie: string, id: string, decisao: unknown) => as(env, cookie, "PUT", `/api/account/people/${id}/revisao`, { decisao });
  assert.equal((await decidir(bia.cookie, ana.uid, "liberar")).status, 403);
  assert.equal((await decidir(ana.cookie, ana.uid, "liberar")).status, 423, "a própria conta não se libera");
  const pessoas = (await as(env, adm.cookie, "GET", "/api/account/people")).data.people;
  assert.equal(pessoas.find((p: any) => p.id === ana.uid).emRevisao, true);
  assert.equal(pessoas.find((p: any) => p.id === bia.uid).emRevisao, false);
  assert.equal((await decidir(adm.cookie, ana.uid, "apagar")).status, 400);
  assert.equal((await decidir(adm.cookie, bia.uid, "liberar")).status, 404, "só quem está em revisão");
  env.DB.raw.prepare("UPDATE sessions SET reauth_at = 1 WHERE user_id IN (SELECT id FROM user WHERE role = 'owner')").run();
  assert.equal((await decidir(adm.cookie, ana.uid, "liberar")).status, 403, "sem Face ID recente");
  env.DB.raw.prepare("UPDATE sessions SET reauth_at = ? WHERE user_id IN (SELECT id FROM user WHERE role = 'owner')").run(Date.now());
  assert.deepEqual((await decidir(adm.cookie, ana.uid, "manter")).data, { ok: true, emRevisao: true });
  assert.equal(marcada(env, ana.uid), 1);
  assert.deepEqual((await decidir(adm.cookie, ana.uid, "liberar")).data, { ok: true, emRevisao: false });
  assert.equal(marcada(env, ana.uid), 0);
  assert.equal((await as(env, ana.cookie, "GET", "/api/version")).status, 200, "liberada, volta a usar");
  const log = env.DB.raw.prepare("SELECT acao, alvo FROM admin_log WHERE acao LIKE 'revisao%' ORDER BY id").all().map((l: any) => ({ ...l }));
  assert.deepEqual(log, [{ acao: "revisao_mantida", alvo: ana.uid }, { acao: "revisao_liberada", alvo: ana.uid }]);
});

test("a conta de administração nunca se marca: senão ninguém liberaria ninguém", async () => {
  const { env, adm } = await duas();
  const id = env.DB.raw.prepare("SELECT id FROM user WHERE role = 'owner'").get().id as string;
  await marcarRevisao(env, id);
  assert.equal(marcada(env, id), 0);
  assert.equal((await as(env, adm.cookie, "PATCH", "/api/account/perfil", { nascimento: NASC_MENOR })).status, 400);
  assert.equal(marcada(env, id), 0);
  // cadastro por convite com nascimento de menor: nenhuma conta nasce (não há o que marcar)
  const inv = (await convite(env, adm.cookie)).data;
  const c = await registrar(env, cadastro(inv, "Menor Fictícia", { nascimento: NASC_MENOR }));
  assert.equal(c.status, 400);
});
