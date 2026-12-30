// #565 Menor de 18 declarado: a conta é marcada (só o booleano), o servidor barra o uso (app, MCP, OAuth, push, rotinas, espelho),
// deixa ver o aviso, exportar, apagar e sair, e só a administração libera ou mantém. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ROTAS_LIVRES_REVISAO } from "@ciclo/core";
import { call, executarPedidos, makeEnv, mcp } from "./fakes.ts";
import { cadastro, contaPorConvite, convite, dono, envConta, ip, registrar, doDono } from "./conta-helpers.ts";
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
  const env = envConta({ TITULAR_EXECUTOR: "1", ...extra }), adm = await dono(env);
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

test("conta antiga (#344): reenvio sem o sinal não marca nem grava a idade; o \"Sim\" confirmado marca mesmo com o valor já salvo", async () => {
  const { env, ana, bia } = await duas();
  env.DB.raw.prepare("UPDATE user SET nascimento = ?2 WHERE id IN (?1, ?3)").run(ana.uid, NASC_MENOR, bia.uid);
  env.DB.raw.prepare("INSERT INTO profile (user_id, data, updated_at) VALUES (?1, ?2, 1) ON CONFLICT(user_id) DO UPDATE SET data = ?2").run(ana.uid, JSON.stringify({ age: 16 }));
  const salvo = () => env.DB.raw.prepare("SELECT data, updated_at FROM profile WHERE user_id = ?").get(ana.uid);
  const antes = JSON.stringify(salvo());
  assert.equal((await as(env, ana.cookie, "PUT", "/api/profile", { data: { age: 16 } })).status, 400, "reenvio automático: recusado, como antes");
  assert.equal((await as(env, ana.cookie, "PATCH", "/api/account/perfil", { nome: "Ana Maria" })).status, 200);
  assert.equal((await as(env, ana.cookie, "PATCH", "/api/account/perfil", { nascimento: NASC_MENOR })).status, 400, "reenvio automático: recusado, como antes");
  assert.equal(marcada(env, ana.uid), 0); assert.equal(JSON.stringify(salvo()), antes);
  for (const c of [false, "true", 1]) assert.equal((await as(env, ana.cookie, "PATCH", "/api/profile", { data: { age: 16 }, confirmado: c })).status, 400, `só o booleano true vale: ${c}`);
  const r = await as(env, ana.cookie, "PATCH", "/api/profile", { data: { age: 16 }, confirmado: true });
  assert.equal(r.status, 423, r.text); assert.equal(marcada(env, ana.uid), 1); assert.equal(JSON.stringify(salvo()), antes);
  const n = await as(env, bia.cookie, "PATCH", "/api/account/perfil", { nascimento: NASC_MENOR, confirmado: true });
  assert.equal(n.status, 423, n.text); assert.equal(marcada(env, bia.uid), 1);
});

test("o sinal de confirmação nunca é gravado; com idade de adulto ele não faz nada", async () => {
  const { env, ana } = await duas();
  assert.equal((await as(env, ana.cookie, "PATCH", "/api/profile", { data: { age: 30 }, confirmado: true })).status, 200);
  assert.equal((await as(env, ana.cookie, "PATCH", "/api/account/perfil", { nascimento: "1990-05-05", confirmado: true })).status, 200);
  assert.equal(marcada(env, ana.uid), 0);
  assert.ok(!despejo(env).includes("confirmado"));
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
  await executarPedidos(env); // #617 sem a carência de 7 dias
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
  assert.equal(depois.status, 423); assert.equal(depois.data.error.data.code, "conta_revisao");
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
  const t = await trocar(pendente);
  assert.equal(t.data.error, "temporarily_unavailable"); assert.equal(t.status, 503);
  const renovar = () => form("/oauth/token", { grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: cli });
  const g = await renovar();
  assert.equal(g.data.error, "temporarily_unavailable"); assert.equal(g.status, 503); assert.ok(g.headers.get("retry-after"), "erro temporário: o cliente guarda a conexão");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM mcp_token WHERE user_id = ? AND revoked_at IS NULL").get(ana.uid).n, 1);
  assert.equal((await mcp(env, tokens.access_token, "ciclo_contexto", {})).status, 423);
  env.DB.raw.prepare("UPDATE user SET em_revisao = 0 WHERE id = ?").run(ana.uid);
  assert.ok((await renovar()).data.access_token, "liberada, a mesma conexão volta sozinha");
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
    doDono(env, c.uid); // o espelho é só da conta do dono: a última (Bia) fica sendo ela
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
  const autorizada = (uid: string) => env.DB.raw.prepare("SELECT espelho_autorizado AS a FROM user WHERE id = ?").get(uid).a;
  assert.equal(autorizada(ana.uid), 0, "a marca tira a autorização do espelho"); assert.equal(autorizada(bia.uid), 1);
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
  assert.deepEqual(log, [{ acao: "revisao_aberta", alvo: ana.uid }, { acao: "revisao_mantida", alvo: ana.uid }, { acao: "revisao_liberada", alvo: ana.uid }]);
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

const decidirComo = (env: any, cookie: string) => (id: string, decisao: string) => as(env, cookie, "PUT", `/api/account/people/${id}/revisao`, { decisao });
/** Como se a revisão tivesse sido aberta há 8 dias. */
const envelhecer = (env: any, uid: string) => env.DB.raw.prepare("UPDATE admin_log SET created_at = created_at - ? WHERE acao = 'revisao_aberta' AND alvo = ?").run(8 * 86_400_000, uid);
const registros = (env: any) => env.DB.raw.prepare("SELECT acao, alvo FROM admin_log WHERE acao LIKE 'revisao%' ORDER BY id").all().map((l: any) => ({ ...l }));

test("abertura: um registro (ação, conta e data, sem idade) e o prazo para quem está em revisão e para a administração", async () => {
  const { env, adm, ana, bia } = await duas();
  const antes = Date.now();
  await as(env, ana.cookie, "PATCH", "/api/profile", { data: { age: 16 }, confirmado: true });
  await marcarRevisao(env, ana.uid).catch(() => {}); // já marcada: não abre de novo
  assert.deepEqual(registros(env), [{ acao: "revisao_aberta", alvo: ana.uid }]);
  const em = env.DB.raw.prepare("SELECT created_at AS t FROM admin_log WHERE acao = 'revisao_aberta'").get().t as number;
  assert.ok(em >= antes);
  const eu = (await as(env, ana.cookie, "GET", "/api/account")).data;
  assert.equal(eu.revisaoAte, em + 7 * 86_400_000);
  assert.equal((await as(env, bia.cookie, "GET", "/api/account")).data.revisaoAte, undefined);
  const pessoas = (await as(env, adm.cookie, "GET", "/api/account/people")).data.people;
  assert.equal(pessoas.find((p: any) => p.id === ana.uid).revisaoAte, em + 7 * 86_400_000);
  assert.equal(pessoas.find((p: any) => p.id === bia.uid).revisaoAte, undefined);
});

test("em revisão dá para ver e retirar consentimentos; aceitar continua barrado", async () => {
  const { env, ana } = await duas();
  await assert.rejects(() => marcarRevisao(env, ana.uid), { status: 423 });
  const c = await as(env, ana.cookie, "GET", "/api/account/consents");
  assert.equal(c.status, 200, c.text);
  const r = await as(env, ana.cookie, "POST", "/api/account/consent/revogar", { itens: { saude_dados: true }, confirmar: true });
  assert.notEqual(r.status, 423, r.text);
  assert.equal((await as(env, ana.cookie, "POST", "/api/account/consent", { itens: { saude_dados: true } })).status, 423);
});

test("espelho: não dá para autorizar uma conta em revisão (desligar, sim)", async () => {
  const { env, adm, ana } = await duas();
  await assert.rejects(() => marcarRevisao(env, ana.uid));
  doDono(env, ana.uid);
  const por = (autorizado: boolean) => as(env, adm.cookie, "PUT", `/api/account/people/${ana.uid}/espelho`, { autorizado });
  assert.equal((await por(true)).status, 409);
  assert.equal(env.DB.raw.prepare("SELECT espelho_autorizado AS a FROM user WHERE id = ?").get(ana.uid).a, 0);
  assert.equal((await por(false)).status, 200);
});

test("rotinas: a conta marcada depois de o lote montado não vai à IA", async () => {
  const { env, ana, bia } = await duas();
  const agora = Date.now(), hora = new Date(agora - 3 * 3600e3).getUTCHours();
  for (const u of [ana, bia]) env.DB.raw.prepare("INSERT INTO rotina_chat (user_id, rotina, ligada, hora, provedor, atualizado_em) VALUES (?, 'comida', 1, ?, 'openai', 1)").run(u.uid, hora);
  const prepare = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql: string) => { // marca quando a rotina é reservada: o lote já foi montado
    if (sql.startsWith("UPDATE rotina_chat SET ultima_dia")) env.DB.raw.prepare("UPDATE user SET em_revisao = 1 WHERE id = ?").run(ana.uid);
    return prepare(sql);
  };
  await rodarRotinas(env, agora);
  const situacao = (uid: string) => env.DB.raw.prepare("SELECT status FROM inbox WHERE user_id = ?").get(uid).status;
  assert.equal(situacao(bia.uid), "respondido", "a outra conta passa pelo caminho até o provedor (sem chave: resposta fixa)");
  assert.equal(situacao(ana.uid), "pendente", "nada foi montado nem enviado");
});

test("Manter e Liberar que perdem a corrida respondem conflito, sem registro", async () => {
  for (const decisao of ["liberar", "manter"]) {
    const { env, adm, ana } = await duas();
    await assert.rejects(() => marcarRevisao(env, ana.uid));
    const lote = env.DB.batch.bind(env.DB);
    env.DB.batch = (st: any) => { env.DB.raw.prepare("UPDATE user SET em_revisao = 0 WHERE id = ?").run(ana.uid); return lote(st); }; // outra aba liberou antes
    const r = await decidirComo(env, adm.cookie)(ana.uid, decisao);
    env.DB.batch = lote;
    assert.equal(r.status, 409, `${decisao}: ${r.text}`);
    assert.deepEqual(registros(env).map((l: any) => l.acao), ["revisao_aberta"]);
  }
});

test("administração apaga só conta em revisão, com Face ID recente e confirmação; a dona e as demais nunca passam", async () => {
  const { env, adm, ana, bia } = await duas();
  await assert.rejects(() => marcarRevisao(env, ana.uid));
  envelhecer(env, ana.uid);
  const apagar = (cookie: string, id: string, corpo: unknown = { confirm: "APAGAR", semCopiaPendente: true }) => as(env, cookie, "DELETE", `/api/account/people/${id}/revisao`, corpo);
  const dona = env.DB.raw.prepare("SELECT id FROM user WHERE role = 'owner'").get().id as string;
  const existe = (id: string) => env.DB.raw.prepare("SELECT COUNT(*) AS n FROM user WHERE id = ?").get(id).n as number;
  assert.equal((await apagar(bia.cookie, ana.uid)).status, 403);
  assert.equal((await apagar(adm.cookie, bia.uid)).status, 404, "fora de revisão");
  env.DB.raw.prepare("UPDATE user SET em_revisao = 1 WHERE id = ?").run(dona);
  assert.notEqual((await apagar(adm.cookie, dona)).status, 200, "a dona não");
  env.DB.raw.prepare("UPDATE user SET em_revisao = 0 WHERE id = ?").run(dona);
  assert.equal((await apagar(adm.cookie, ana.uid, {})).status, 400, "sem a confirmação");
  env.DB.raw.prepare("UPDATE sessions SET reauth_at = 1 WHERE user_id = ?").run(dona);
  assert.equal((await apagar(adm.cookie, ana.uid)).status, 403, "sem Face ID recente");
  env.DB.raw.prepare("UPDATE sessions SET reauth_at = ? WHERE user_id = ?").run(Date.now(), dona);
  assert.equal(existe(ana.uid) + existe(bia.uid) + existe(dona), 3);
  const r = await apagar(adm.cookie, ana.uid);
  assert.equal(r.status, 200, r.text);
  assert.equal(existe(ana.uid), 0); assert.equal(existe(bia.uid), 1);
  assert.deepEqual(registros(env), [{ acao: "revisao_aberta", alvo: null }, { acao: "revisao_apagada", alvo: null }], "nada no registro aponta para a conta apagada");
});

test("apagar pela própria pessoa anula o alvo; o export dela traz as decisões sem identificar a administração", async () => {
  const { env, adm, ana, bia } = await duas();
  for (const u of [ana, bia]) await assert.rejects(() => marcarRevisao(env, u.uid));
  await decidirComo(env, adm.cookie)(ana.uid, "manter");
  const exp = (await as(env, ana.cookie, "GET", "/api/account/export")).data;
  assert.deepEqual(exp.revisao_decisoes.map((d: any) => d.acao), ["revisao_aberta", "revisao_mantida"]);
  assert.ok(exp.revisao_decisoes.every((d: any) => Object.keys(d).sort().join() === "acao,created_at"));
  const dona = env.DB.raw.prepare("SELECT id FROM user WHERE role = 'owner'").get().id as string;
  assert.ok(!JSON.stringify(exp).includes(dona));
  assert.equal((await as(env, ana.cookie, "DELETE", "/api/account", { confirm: "APAGAR" })).status, 200);
  await executarPedidos(env);
  assert.deepEqual(registros(env), [{ acao: "revisao_aberta", alvo: null }, { acao: "revisao_aberta", alvo: bia.uid }, { acao: "revisao_mantida", alvo: null }]);
});

const apagarComo = (env: any, cookie: string) => (id: string, extra: Record<string, unknown> = { semCopiaPendente: true }) =>
  as(env, cookie, "DELETE", `/api/account/people/${id}/revisao`, { confirm: "APAGAR", ...extra });
const existe = (env: any, id: string) => env.DB.raw.prepare("SELECT COUNT(*) AS n FROM user WHERE id = ?").get(id).n as number;

test("apagar pela administração: recusa antes dos 7 dias (com a data), depois pede a confirmação da cópia; sem abertura, recusa", async () => {
  const { env, adm, ana, bia } = await duas();
  await assert.rejects(() => marcarRevisao(env, ana.uid));
  const apagar = apagarComo(env, adm.cookie);
  const cedo = await apagar(ana.uid);
  assert.equal(cedo.status, 409, cedo.text); assert.match(cedo.data.error, /a partir de \d\d\/\d\d às \d\d:\d\d/);
  assert.equal(existe(env, ana.uid), 1);
  envelhecer(env, ana.uid);
  assert.equal((await apagar(ana.uid, {})).status, 400);
  assert.equal((await apagar(ana.uid, { semCopiaPendente: "sim" })).status, 400);
  assert.equal(existe(env, ana.uid), 1);
  // liberada e marcada de novo: vale a abertura mais recente
  assert.equal((await decidirComo(env, adm.cookie)(ana.uid, "liberar")).status, 200);
  await assert.rejects(() => marcarRevisao(env, ana.uid));
  assert.equal((await apagar(ana.uid)).status, 409);
  envelhecer(env, ana.uid);
  assert.equal((await apagar(ana.uid)).status, 200);
  assert.equal(existe(env, ana.uid), 0);
  // sem registro de abertura
  await assert.rejects(() => marcarRevisao(env, bia.uid));
  env.DB.raw.prepare("DELETE FROM admin_log WHERE alvo = ?").run(bia.uid);
  assert.equal((await apagar(bia.uid)).status, 409);
  assert.equal(existe(env, bia.uid), 1);
  assert.equal((await as(env, bia.cookie, "DELETE", "/api/account", { confirm: "APAGAR" })).status, 200, "a própria pessoa apaga quando quiser");
});

test("apagar que falha no meio não abre a vaga do convite; tentar de novo termina", async () => {
  const { env, adm, ana } = await duas();
  await assert.rejects(() => marcarRevisao(env, ana.uid));
  envelhecer(env, ana.uid);
  const vagas = async () => (await as(env, adm.cookie, "GET", "/api/account/people")).data.vagas.livres as number;
  const antes = await vagas();
  const lista = env.MEDIA.list.bind(env.MEDIA);
  env.MEDIA.list = async () => { throw new Error("R2 fora (teste)"); };
  const r = await apagarComo(env, adm.cookie)(ana.uid);
  env.MEDIA.list = lista;
  assert.equal(r.status, 500, r.text); assert.equal(existe(env, ana.uid), 1);
  assert.equal(await vagas(), antes, "a conta que ainda não saiu continua ocupando a vaga");
  assert.equal((await apagarComo(env, adm.cookie)(ana.uid)).status, 200);
  assert.equal(await vagas(), antes + 1);
});

test("rotina do Chat: marcada entre uma rodada e outra do mesmo pedido, nada mais vai à IA", async () => {
  const env = makeEnv({ KEK_V1: Buffer.alloc(32, 8).toString("base64") });
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user: "ana", body });
  const real = globalThis.fetch;
  let chats = 0, marcaNaRodada = 0;
  globalThis.fetch = (async (u: string) => {
    if (/\/models(\?|$)/.test(String(u))) return Response.json({ data: [{ id: "gpt-6-sol" }] });
    if (++chats === marcaNaRodada) env.DB.raw.prepare("UPDATE user SET em_revisao = 1").run(); // a marca chega enquanto a IA responde
    return Response.json({ choices: [{ message: chats === 1 ? { content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "ciclo_memoria_listar", arguments: "{}" } }] } : { content: "Resposta fictícia." } }], usage: { prompt_tokens: 900, completion_tokens: 80 } });
  }) as typeof fetch;
  try {
    assert.equal((await c("PUT", "/api/profile", { data: { level: 1 } })).status, 200);
    const chave = "sk-" + "proj-" + "FICTICIA" + "b".repeat(30);
    assert.equal((await c("POST", "/api/account/chaves", { provedor: "openai", apelido: "Chave fictícia", chave, tetoDia: 5, tetoMes: 10 })).status, 201);
    const uid = env.DB.raw.prepare("SELECT id FROM user WHERE email = 'ana@dev.localhost'").get().id as string;
    const agora = Date.now(), hora = new Date(agora - 3 * 3600e3).getUTCHours();
    env.DB.raw.prepare("INSERT INTO rotina_chat (user_id, rotina, ligada, hora, provedor, atualizado_em) VALUES (?, 'comida', 1, ?, 'openai', 1)").run(uid, hora);
    marcaNaRodada = 1;
    await rodarRotinas(env, agora);
    assert.equal(chats, 1, "a 2ª rodada não sai");
    assert.equal(env.DB.raw.prepare("SELECT status FROM inbox WHERE user_id = ?").get(uid).status, "pendente");
  } finally { globalThis.fetch = real; }
});

// ---- junção com a #622 (correção "Era um erro?" e export completo) ----
const tokenDe = async (env: any, cookie: string) => (await call(env, "POST", "/api/account/tokens", { headers: { Cookie: cookie }, body: { label: "junção" } })).data.token as string;
const peso = async (env: any, cookie: string, kg: number) => assert.equal((await as(env, cookie, "PATCH", "/api/profile", { data: { weightKg: kg, age: 30 } })).status, 200);
/** Tudo o que a correção mexe: cadastro, perfil, histórico e prévias. */
const copias = (env: any, uid: string) => JSON.stringify(["SELECT peso_kg, altura_cm, nascimento FROM user WHERE id = ?", "SELECT data FROM profile WHERE user_id = ?",
  "SELECT data FROM profile_history WHERE user_id = ? ORDER BY id", "SELECT payload, used_at FROM mcp_previa WHERE user_id = ?"].map((q) => env.DB.raw.prepare(q).all(uid)));

test("#622 + menor: idade de menor com \"era um erro\" marca a conta e não corrige nada (perfil, cadastro e prévia do MCP)", async () => {
  for (const caso of ["perfil", "conta", "mcp"]) {
    const { env, ana } = await duas();
    await peso(env, ana.cookie, 80);
    const t = await tokenDe(env, ana.cookie), antes = copias(env, ana.uid);
    if (caso === "mcp") {
      const r = await mcp(env, t, "ciclo_perfil_atualizar", { perfil: { age: 16, weightKg: 70 }, eraErro: ["nascimento", "peso"] });
      assert.match(r.data.result.content[0].text, /revisão/, r.text);
    } else {
      const r = caso === "perfil"
        ? await as(env, ana.cookie, "PATCH", "/api/profile", { data: { age: 16, weightKg: 70 }, eraErro: ["nascimento", "peso"] })
        : await as(env, ana.cookie, "PATCH", "/api/account/perfil", { nascimento: NASC_MENOR, pesoKg: 70, eraErro: ["nascimento", "peso"] });
      assert.equal(r.status, 423, `${caso}: ${r.text}`);
    }
    assert.equal(marcada(env, ana.uid), 1, caso);
    assert.equal(copias(env, ana.uid), antes, caso);
  }
});

test("#622/#635 + menor: a idade errada de menor em valorErrado é aceita e descartada: não volta na prévia nem fica gravada", async () => {
  const { env, ana } = await duas();
  await peso(env, ana.cookie, 80);
  const t = await tokenDe(env, ana.cookie);
  const r = await mcp(env, t, "ciclo_perfil_atualizar", { perfil: { age: 31 }, eraErro: ["nascimento"], valorErrado: { nascimento: 16 } });
  const pv = JSON.parse(r.data.result.content[0].text);
  assert.equal(pv.previa, true, r.text);
  assert.ok(!JSON.stringify(pv.correcoes).includes("16"));
  assert.doesNotMatch(env.DB.raw.prepare("SELECT payload FROM mcp_previa WHERE user_id = ?").get(ana.uid).payload, /\b16\b/);
  const web = await as(env, ana.cookie, "PATCH", "/api/profile", { data: { age: 31 }, eraErro: ["nascimento"], valorErrado: { nascimento: [30, 16] }, de: { age: 31 } });
  assert.equal(web.status, 200, web.text);
  assert.equal(marcada(env, ana.uid), 0);
});

test("#622 + revisão: conta marcada não corrige (app e MCP, nem confirmando prévia antiga), mas exporta tudo com a marca e as decisões", async () => {
  const { env, ana } = await duas();
  await peso(env, ana.cookie, 80);
  const t = await tokenDe(env, ana.cookie);
  const previa = JSON.parse((await mcp(env, t, "ciclo_perfil_atualizar", { perfil: { weightKg: 70 }, eraErro: ["peso"] })).data.result.content[0].text);
  assert.ok(previa.token, "prévia criada antes da marca");
  await assert.rejects(() => marcarRevisao(env, ana.uid));
  const antes = copias(env, ana.uid);
  assert.equal((await as(env, ana.cookie, "PATCH", "/api/profile", { data: { weightKg: 70 }, eraErro: ["peso"] })).status, 423);
  assert.equal((await as(env, ana.cookie, "PATCH", "/api/account/perfil", { pesoKg: 70, eraErro: ["peso"] })).status, 423);
  assert.equal((await mcp(env, t, "ciclo_perfil_atualizar", { confirmar: previa.token })).status, 423);
  assert.equal(copias(env, ana.uid), antes);
  const exp = await as(env, ana.cookie, "GET", "/api/account/export");
  assert.equal(exp.status, 200, exp.text);
  assert.equal(exp.data.user.em_revisao, 1);
  assert.deepEqual(exp.data.revisao_decisoes.map((d: any) => Object.keys(d).sort()), [["acao", "created_at"]]);
  for (const k of ["medicao_detalhada", "medicao_do_dia", "profile_history", "mcp_previa", "admin_log", "consent"]) assert.ok(k in exp.data, k);
});
