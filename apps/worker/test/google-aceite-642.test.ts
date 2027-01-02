// #642 Aceite próprio do Google pelo Worker real, com o Google falso: em rascunho o login segue igual; em vigor (simulado por
// env.catalogoConsent) falha fechada em criar, conectar e entrar, e quem já usa o Google recebe o pedido. Retirar desconecta no mesmo
// lote e nunca deixa a conta sem jeito de entrar, nem com dois pedidos juntos. Tudo fictício.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { CATALOGO } from "@ciclo/core/consentimento";
import type { Catalogo } from "@ciclo/core/consentimento";
import { GOOGLE_CLIENT_FICTICIO, call, googleFalso } from "./fakes.ts";
import { CAD, ORIGEM, convite, cookieDe, envConta, ip, registrar, treino } from "./conta-helpers.ts";
import { assinar } from "../../../packages/core/test/fake-autenticador.ts";

const V = CATALOGO.transferencia_google.versao;
const ligado = (versao = V): Catalogo => ({ ...CATALOGO, transferencia_google: { ...CATALOGO.transferencia_google, vigente: true, versao } });
const ACEITE = { itens: { transferencia_google: true }, versoes: { transferencia_google: V } };
/** O cadastro no formato novo (itens + versões), com o Google marcado ou não. */
const cadastroNovo = (google: boolean) => {
  const itens = ["termos", "privacidade", "maior18", ...(google ? ["transferencia_google"] : [])] as (keyof Catalogo)[];
  return { sobrenome: "Fictícia", maior18: true, itens: Object.fromEntries(itens.map((i) => [i, true])), versoes: Object.fromEntries(itens.map((i) => [i, CATALOGO[i].versao])) };
};
let g: ReturnType<typeof googleFalso> | null = null;
afterEach(() => { g?.restaurar(); g = null; });

async function base() {
  const env = envConta({ GOOGLE_CLIENT_ID: GOOGLE_CLIENT_FICTICIO, GOOGLE_CLIENT_SECRET: "segredo-ficticio" });
  g = googleFalso();
  const d = await treino(env);
  const inv = await convite(env, d.admin.cookie);
  return { env, d, corpo: { convite: inv.data.codigo, email: inv.data.email, nome: "Ana" } };
}
const as = (env: any, cookie: string, m: string, p: string, body?: unknown) => call(env, m, p, { body, headers: { ...ip(), Cookie: cookie } });
const iniciar = (env: any, body: Record<string, unknown>, cookie = "") => call(env, "POST", "/auth/google/inicio", { body, headers: { ...ip(), ...(cookie ? { Cookie: cookie } : {}) } });
async function voltar(env: any, r: any, sub: string, email: string, cookie = "") {
  const url = r.data?.url ?? r.headers.get("location");
  const q = new URL(url).searchParams, s = Math.floor(Date.now() / 1000);
  const code = g!.codigo({ iss: "https://accounts.google.com", aud: GOOGLE_CLIENT_FICTICIO, azp: GOOGLE_CLIENT_FICTICIO, sub, email, email_verified: true, iat: s, exp: s + 3600, auth_time: s - 5, nonce: q.get("nonce") }, q.get("code_challenge")!);
  const v = await call(env, "GET", `/auth/google/callback?code=${encodeURIComponent(code)}&state=${q.get("state")}`, { headers: { ...ip(), Cookie: [cookieDe(r), cookie].filter(Boolean).join("; ") } });
  return { loc: v.headers.get("location") ?? "", cookie: v.headers.getSetCookie().map((x: string) => x.split(";")[0]).find((x: string) => /^__Host-ciclo=[0-9a-f]{64}$/.test(x)) ?? "" };
}
/** Face ID de novo com a passkey: gira a sessão e devolve o cookie novo. */
async function provar(env: any, cookie: string, auth: any): Promise<string> {
  const o = await as(env, cookie, "POST", "/auth/reauth/options", {});
  const r = await as(env, cookie, "POST", "/auth/reauth", { challengeId: o.data.challengeId, credential: await assinar(auth, { ...ORIGEM, challenge: o.data.options.challenge }) });
  assert.equal(r.status, 200, r.text);
  return cookieDe(r);
}
/** Conta só com Google, criada com o item ainda em rascunho. */
async function anaSoGoogle(b: Awaited<ReturnType<typeof base>>) {
  const r = await voltar(b.env, await iniciar(b.env, { intencao: "criar", ...b.corpo, ...CAD }), "g-ana", b.corpo.email);
  assert.match(r.loc, /^\/#personalizar/);
  return { cookie: r.cookie, uid: b.env.DB.raw.prepare("SELECT user_id FROM user_google WHERE sub = 'g-ana'").get().user_id as string };
}
const n = (env: any, sql: string, ...a: unknown[]) => env.DB.raw.prepare(sql).get(...a).n as number;
const vinculos = (env: any, uid: string) => n(env, "SELECT COUNT(*) AS n FROM user_google WHERE user_id = ?", uid);
const passkeys = (env: any, uid: string) => n(env, "SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?", uid);
const historico = (env: any, uid: string) => env.DB.raw.prepare("SELECT acao, controle, versao FROM consent WHERE user_id = ? AND doc = 'transferencia_google' ORDER BY id").all(uid).map((x: any) => ({ ...x }));
const uidDe = async (env: any, cookie: string) => (await as(env, cookie, "GET", "/api/account")).data.account.id as string;
const pendentes = async (env: any, cookie: string) => (await as(env, cookie, "GET", "/api/account/consents")).data.pendentes as string[];

test("rascunho (hoje): criar, entrar e conectar sem nenhum aceite do Google seguem iguais, e nada é gravado do item", async () => {
  const b = await base(), ana = await anaSoGoogle(b);
  const e = await voltar(b.env, await iniciar(b.env, { intencao: "entrar" }), "g-ana", b.corpo.email);
  assert.equal(e.loc, "/#hoje?entrou=1");
  const link = await call(b.env, "GET", "/auth/google/inicio?intencao=entrar", { headers: ip() });
  assert.match(link.headers.get("location")!, /^https:\/\/accounts\.google\.com\//);
  assert.equal((await as(b.env, e.cookie, "GET", "/api/account")).data.aceitePendente, false);
  assert.equal((await as(b.env, e.cookie, "GET", "/api/gyms")).status, 200, "o app não fica bloqueado");
  const v = await voltar(b.env, await iniciar(b.env, { intencao: "vincular" }, b.d.cookie), "g-dona", "dona.google@exemplo.com", b.d.cookie);
  assert.match(v.loc, /google=conectado/);
  assert.equal(n(b.env, "SELECT COUNT(*) AS n FROM consent WHERE doc = 'transferencia_google'"), 0);
  assert.deepEqual(historico(b.env, ana.uid), []);
});

test("em vigor, criar: sem marcar o item (ou com a versão velha) nem chega ao Google; marcado, o aceite nasce com a conta", async () => {
  const b = await base(); b.env.catalogoConsent = ligado();
  const sem = await iniciar(b.env, { intencao: "criar", ...b.corpo, ...cadastroNovo(false) });
  assert.equal(sem.status, 400); assert.equal(sem.data.code, "autorizar_google"); assert.equal(sem.data.url, undefined);
  const antigo = await iniciar(b.env, { intencao: "criar", ...b.corpo, ...CAD });
  assert.equal(antigo.status, 400, "app antigo também não passa");
  const c = cadastroNovo(true), velha = await iniciar(b.env, { intencao: "criar", ...b.corpo, ...c, versoes: { ...c.versoes, transferencia_google: "2020-01-01" } });
  assert.equal(velha.status, 409); assert.equal(velha.data.code, "versao_mudou");
  assert.equal(n(b.env, "SELECT COUNT(*) AS n FROM auth_challenge WHERE kind = 'google'"), 0, "nenhum pedido ao Google começou");
  const r = await voltar(b.env, await iniciar(b.env, { intencao: "criar", ...b.corpo, ...c }), "g-ana", b.corpo.email);
  assert.match(r.loc, /^\/#personalizar/);
  const uid = await uidDe(b.env, r.cookie);
  assert.deepEqual(historico(b.env, uid), [{ acao: "aceito", controle: "cadastro", versao: V }]);
  assert.deepEqual(await pendentes(b.env, r.cookie), []);
});

test("em vigor, criar: o item entrou em vigor (ou mudou de versão) com a pessoa no Google → a conta não nasce e o convite não é gasto", async () => {
  const b = await base();
  const antes = await iniciar(b.env, { intencao: "criar", ...b.corpo, ...CAD });
  b.env.catalogoConsent = ligado();
  assert.equal((await voltar(b.env, antes, "g-ana", b.corpo.email)).loc, "/#entrar?google=autorizar");
  const comAceite = await iniciar(b.env, { intencao: "criar", ...b.corpo, ...cadastroNovo(true) });
  b.env.catalogoConsent = ligado("2099-01-01");
  assert.equal((await voltar(b.env, comAceite, "g-ana", b.corpo.email)).loc, "/#entrar?google=autorizar");
  assert.equal(n(b.env, "SELECT COUNT(*) AS n FROM user WHERE email = ?", b.corpo.email), 0);
  assert.equal(n(b.env, "SELECT COUNT(*) AS n FROM invites WHERE used_at IS NOT NULL"), 1, "só o convite da dona");
});

test("em vigor, conectar: exige o aceite, grava antes de ir ao Google e não conecta se ele for retirado no meio", async () => {
  const b = await base(); b.env.catalogoConsent = ligado();
  const uid = await uidDe(b.env, b.d.cookie);
  for (const body of [{}, { itens: {} }, { itens: { transferencia_google: "true" }, versoes: ACEITE.versoes }, { itens: "x" }]) {
    const r = await iniciar(b.env, { intencao: "vincular", ...body }, b.d.cookie);
    assert.equal(r.status, 400, JSON.stringify(body)); assert.equal(r.data.code, "autorizar_google");
  }
  assert.equal((await iniciar(b.env, { intencao: "vincular", itens: ACEITE.itens, versoes: { transferencia_google: "2020-01-01" } }, b.d.cookie)).data.code, "versao_mudou");
  assert.deepEqual(historico(b.env, uid), [], "recusa não grava");
  const ini = await iniciar(b.env, { intencao: "vincular", ...ACEITE }, b.d.cookie);
  assert.equal(ini.status, 200, ini.text);
  assert.deepEqual(historico(b.env, uid), [{ acao: "aceito", controle: "na_hora", versao: V }]);
  // outra aba retira enquanto a pessoa está no Google
  assert.equal((await as(b.env, b.d.cookie, "POST", "/api/account/consent/revogar", { itens: { transferencia_google: true }, controle: "privacidade" })).status, 200);
  assert.match((await voltar(b.env, ini, "g-dona", "dona.google@exemplo.com", b.d.cookie)).loc, /google=autorizar/);
  assert.equal(vinculos(b.env, uid), 0);
  const de_novo = await iniciar(b.env, { intencao: "vincular", ...ACEITE }, b.d.cookie);
  assert.match((await voltar(b.env, de_novo, "g-dona", "dona.google@exemplo.com", b.d.cookie)).loc, /google=conectado/);
  assert.equal(vinculos(b.env, uid), 1);
});

test("em vigor, entrar: sem a versão do aviso exibido ninguém vai ao Google, pelo botão ou pelo link", async () => {
  const b = await base(); await anaSoGoogle(b); b.env.catalogoConsent = ligado();
  for (const aviso of [undefined, "2020-01-01", true]) {
    const r = await iniciar(b.env, { intencao: "entrar", aviso });
    assert.equal(r.status, 409, String(aviso)); assert.equal(r.data.code, "aviso_google");
  }
  for (const q of ["", "&aviso=2020-01-01"]) assert.equal((await call(b.env, "GET", `/auth/google/inicio?intencao=entrar${q}`, { headers: ip() })).headers.get("location"), "/#entrar?google=autorizar");
  assert.match((await call(b.env, "GET", `/auth/google/inicio?intencao=entrar&aviso=${V}`, { headers: ip() })).headers.get("location")!, /^https:\/\/accounts\.google\.com\//);
});

test("em vigor, quem já usa o Google recebe o pedido ao entrar: até decidir só lê, exporta, aceita ou desconecta", async () => {
  const b = await base(), ana = await anaSoGoogle(b); b.env.catalogoConsent = ligado();
  const e = await voltar(b.env, await iniciar(b.env, { intencao: "entrar", aviso: V }), "g-ana", b.corpo.email);
  assert.ok(e.cookie, "entra: ninguém fica trancado do lado de fora");
  const conta = await as(b.env, e.cookie, "GET", "/api/account");
  assert.equal(conta.status, 200); assert.equal(conta.data.aceitePendente, true);
  const uso = await as(b.env, e.cookie, "POST", "/api/inbox", { text: "pedido fictício" });
  assert.equal(uso.status, 403); assert.equal(uso.data.code, "aceite");
  assert.equal((await as(b.env, e.cookie, "GET", "/api/account/export")).status, 200);
  assert.deepEqual(await pendentes(b.env, e.cookie), ["transferencia_google"]);
  // a dona, sem Google, não é incomodada
  assert.deepEqual(await pendentes(b.env, b.d.cookie), []);
  assert.equal((await as(b.env, b.d.cookie, "GET", "/api/gyms")).status, 200);
  const ok = await as(b.env, e.cookie, "POST", "/api/account/consent", { ...ACEITE, controle: "reaceite" });
  assert.equal(ok.status, 200, ok.text); assert.deepEqual(ok.data.pendentes, []);
  assert.equal((await as(b.env, e.cookie, "GET", "/api/gyms")).status, 200);
  assert.deepEqual(historico(b.env, ana.uid), [{ acao: "aceito", controle: "reaceite", versao: V }]);
});

test("em vigor, quem não quer: com uma passkey nova, desconecta pela própria tela do pedido e o uso volta", async () => {
  const b = await base(), ana = await anaSoGoogle(b); b.env.catalogoConsent = ligado();
  const nao = await as(b.env, ana.cookie, "DELETE", "/api/account/google");
  assert.equal(nao.status, 409); assert.equal(nao.data.code, "ultimo_acesso"); assert.equal(vinculos(b.env, ana.uid), 1);
  const pk = await registrar(b.env, {}, { cookie: ana.cookie });
  assert.equal(pk.status, 201, "criar a passkey não espera o aceite");
  const ck = await provar(b.env, ana.cookie, pk.auth);
  assert.equal((await as(b.env, ck, "DELETE", "/api/account/google")).status, 200);
  assert.equal(vinculos(b.env, ana.uid), 0);
  assert.equal((await as(b.env, ck, "GET", "/api/gyms")).status, 200);
});

test("retirar o aceite desconecta de verdade: some o vínculo, caem as outras sessões do Google e o Google não entra mais", async () => {
  const b = await base(); b.env.catalogoConsent = ligado();
  const r = await voltar(b.env, await iniciar(b.env, { intencao: "criar", ...b.corpo, ...cadastroNovo(true) }), "g-ana", b.corpo.email);
  let ck = r.cookie;
  const uid = await uidDe(b.env, ck), retirar = () => as(b.env, ck, "POST", "/api/account/consent/revogar", { itens: { transferencia_google: true }, controle: "privacidade" });
  const so = await retirar();
  assert.equal(so.status, 409); assert.equal(so.data.code, "ultimo_acesso");
  assert.equal(vinculos(b.env, uid), 1); assert.equal(historico(b.env, uid).length, 1, "recusado: o aceite continua valendo");
  const pk = await registrar(b.env, {}, { cookie: ck });
  assert.equal(pk.status, 201); ck = await provar(b.env, ck, pk.auth);
  const outra = await voltar(b.env, await iniciar(b.env, { intencao: "entrar", aviso: V }), "g-ana", b.corpo.email);
  assert.equal((await as(b.env, ck, "POST", "/api/account/consent/revogar", { itens: { transferencia_google: true, termos: true } })).status, 400);
  // sem Face ID recente não mexe em jeito de entrar
  b.env.DB.raw.prepare("UPDATE sessions SET reauth_at = 1 WHERE user_id = ?").run(uid);
  assert.equal((await retirar()).data.code, "reauth"); assert.equal(vinculos(b.env, uid), 1);
  b.env.DB.raw.prepare("UPDATE sessions SET reauth_at = ? WHERE user_id = ?").run(Date.now(), uid);
  const ok = await retirar();
  assert.equal(ok.status, 200, ok.text); assert.deepEqual(ok.data.revogados, ["transferencia_google"]); assert.deepEqual(ok.data.pendentes, []);
  assert.equal(vinculos(b.env, uid), 0);
  assert.deepEqual(historico(b.env, uid).map((x: any) => x.acao), ["aceito", "revogado"]);
  assert.equal((await as(b.env, outra.cookie, "GET", "/api/account")).status, 401, "a outra sessão do Google caiu");
  assert.equal((await as(b.env, ck, "GET", "/api/account")).status, 200, "quem pediu continua");
  assert.match((await voltar(b.env, await iniciar(b.env, { intencao: "entrar", aviso: V }), "g-ana", b.corpo.email)).loc, /google=desconhecido/);
});

test("desconectar em Segurança também retira o aceite", async () => {
  const b = await base(); b.env.catalogoConsent = ligado();
  const uid = await uidDe(b.env, b.d.cookie);
  await voltar(b.env, await iniciar(b.env, { intencao: "vincular", ...ACEITE }, b.d.cookie), "g-dona", "dona.google@exemplo.com", b.d.cookie);
  assert.equal((await as(b.env, b.d.cookie, "DELETE", "/api/account/google")).status, 200);
  assert.deepEqual(historico(b.env, uid).map((x: any) => x.acao), ["aceito", "revogado"]);
  assert.deepEqual(await pendentes(b.env, b.d.cookie), []);
});

test("dois pedidos juntos: retirar o Google e apagar passkeys nunca deixa a conta sem jeito de entrar", async () => {
  const b = await base(); b.env.catalogoConsent = ligado();
  const r = await voltar(b.env, await iniciar(b.env, { intencao: "criar", ...b.corpo, ...cadastroNovo(true) }), "g-ana", b.corpo.email);
  const uid = await uidDe(b.env, r.cookie);
  const pk = await registrar(b.env, {}, { cookie: r.cookie });
  assert.equal(pk.status, 201); assert.equal((await registrar(b.env, {}, { cookie: r.cookie })).status, 201);
  const ck = await provar(b.env, r.cookie, pk.auth);
  const ids = b.env.DB.raw.prepare("SELECT id FROM passkeys WHERE user_id = ?").all(uid).map((x: any) => x.id as string);
  const revogar = () => as(b.env, ck, "POST", "/api/account/consent/revogar", { itens: { transferencia_google: true } });
  await Promise.all([revogar(), ...ids.map((id: string) => as(b.env, ck, "DELETE", `/api/account/passkeys/${encodeURIComponent(id)}`)), revogar(), as(b.env, ck, "DELETE", "/api/account/google")]);
  assert.equal(passkeys(b.env, uid), 1); assert.equal(vinculos(b.env, uid), 0);
  assert.deepEqual(historico(b.env, uid).map((x: any) => x.acao), ["aceito", "revogado"], "uma retirada só");
  assert.equal(n(b.env, "SELECT COUNT(*) AS n FROM conta_evento WHERE user_id = ? AND tipo = 'google_desligado'", uid), 1);
});

test("a passkey some entre a conferência e a remoção: o lote não tira o Google nem o aceite", async () => {
  const b = await base(); b.env.catalogoConsent = ligado();
  const r = await voltar(b.env, await iniciar(b.env, { intencao: "criar", ...b.corpo, ...cadastroNovo(true) }), "g-ana", b.corpo.email);
  const uid = await uidDe(b.env, r.cookie);
  const pk = await registrar(b.env, {}, { cookie: r.cookie });
  assert.equal(pk.status, 201); const ck = await provar(b.env, r.cookie, pk.auth);
  const lote = b.env.DB.batch.bind(b.env.DB);
  b.env.DB.batch = async (st: any) => { b.env.DB.raw.prepare("DELETE FROM passkeys WHERE user_id = ?").run(uid); return lote(st); };
  const x = await as(b.env, ck, "POST", "/api/account/consent/revogar", { itens: { transferencia_google: true } });
  b.env.DB.batch = lote;
  assert.equal(x.status, 409, x.text);
  assert.equal(vinculos(b.env, uid), 1); assert.deepEqual(historico(b.env, uid).map((h: any) => h.acao), ["aceito"]);
  assert.equal((await as(b.env, ck, "GET", "/api/account")).status, 200);
});

test("passkey perdida: o login recente do Google não prova; retirar e desconectar pedem a passkey, também em rascunho", async () => {
  for (const vigente of [false, true]) {
    g?.restaurar();
    const b = await base(); if (vigente) b.env.catalogoConsent = ligado();
    const uid = await uidDe(b.env, b.d.cookie), aviso = vigente ? { aviso: V } : {};
    assert.match((await voltar(b.env, await iniciar(b.env, { intencao: "vincular", ...(vigente ? ACEITE : {}) }, b.d.cookie), "g-d", "d@exemplo.com", b.d.cookie)).loc, /conectado/);
    const e = await voltar(b.env, await iniciar(b.env, { intencao: "entrar", ...aviso }), "g-d", "d@exemplo.com");
    for (const [m, p, corpo] of [["DELETE", "/api/account/google"], ["POST", "/api/account/consent/revogar", { itens: { transferencia_google: true } }]] as const) {
      const x = await as(b.env, e.cookie, m, p, corpo);
      if (!vigente && m === "POST") assert.notEqual(x.status, 200, "em rascunho não há aceite para retirar");
      else { assert.equal(x.status, 403, `${vigente} ${m} ${x.text}`); assert.equal(x.data.code, "reauth"); }
      assert.equal(vinculos(b.env, uid), 1, "o jeito de entrar que ela ainda tem continua");
    }
    // sem a passkey à mão: cria outra nesta sessão, confirma com ela e aí desconecta
    const nova = await registrar(b.env, {}, { cookie: e.cookie });
    assert.equal(nova.status, 201);
    assert.equal((await as(b.env, e.cookie, "DELETE", "/api/account/google")).data.code, "reauth", "criar não basta: confirma com ela");
    assert.equal((await as(b.env, await provar(b.env, e.cookie, nova.auth), "DELETE", "/api/account/google")).status, 200);
    assert.equal(vinculos(b.env, uid), 0);
  }
});

test("reset de acesso pela administração tira o vínculo e registra a retirada do aceite, uma vez só", async () => {
  const b = await base(); b.env.catalogoConsent = ligado();
  const r = await voltar(b.env, await iniciar(b.env, { intencao: "criar", ...b.corpo, ...cadastroNovo(true) }), "g-ana", b.corpo.email);
  const uid = await uidDe(b.env, r.cookie), acoes = () => historico(b.env, uid).map((x: any) => x.acao);
  const reset = await as(b.env, b.d.admin.cookie, "POST", `/api/account/people/${uid}/reset`, {});
  assert.equal(reset.status, 201, reset.text);
  assert.equal(vinculos(b.env, uid), 0); assert.deepEqual(acoes(), ["aceito", "revogado"]);
  const nova = await registrar(b.env, { convite: reset.data.codigo });
  assert.equal(nova.status, 201, JSON.stringify(nova.data));
  assert.deepEqual(acoes(), ["aceito", "revogado"]);
  // conectar depois do reset é um aceite novo, e o link de reset usado com o Google conectado também retira
  assert.match((await voltar(b.env, await iniciar(b.env, { intencao: "vincular", ...ACEITE }, nova.cookie), "g-ana", b.corpo.email, nova.cookie)).loc, /conectado/);
  assert.deepEqual(acoes(), ["aceito", "revogado", "aceito"]);
});

test("link de reset usado: o vínculo e o aceite saem no mesmo lote, mesmo se o Google foi conectado depois de o link nascer", async () => {
  const b = await base(); b.env.catalogoConsent = ligado();
  const uid = await uidDe(b.env, b.d.cookie);
  const link = await as(b.env, b.d.admin.cookie, "POST", `/api/account/people/${uid}/reset`, {});
  assert.equal(link.status, 201, link.text);
  // estado de quem conectou no meio (a sessão caiu com o reset, então direto no banco)
  b.env.DB.raw.prepare("INSERT INTO user_google (user_id, sub, email_no_vinculo, created_at) VALUES (?, 'g-d', 'd@exemplo.com', 1)").run(uid);
  b.env.DB.raw.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, acao, controle) VALUES (?, 'transferencia_google', ?, 1, 'aceito', 'na_hora')").run(uid, V);
  assert.equal((await registrar(b.env, { convite: link.data.codigo })).status, 201);
  assert.equal(vinculos(b.env, uid), 0);
  assert.deepEqual(historico(b.env, uid).map((x: any) => x.acao), ["aceito", "revogado"]);
});

test("conectar de novo grava um ato novo, mesmo na mesma versão (a ida anterior não terminou)", async () => {
  const b = await base(); b.env.catalogoConsent = ligado();
  const uid = await uidDe(b.env, b.d.cookie);
  assert.equal((await iniciar(b.env, { intencao: "vincular", ...ACEITE }, b.d.cookie)).status, 200); // abandonada
  const seg = await iniciar(b.env, { intencao: "vincular", ...ACEITE }, b.d.cookie);
  assert.deepEqual(historico(b.env, uid).map((x: any) => x.acao), ["aceito", "aceito"]);
  assert.match((await voltar(b.env, seg, "g-d", "d@exemplo.com", b.d.cookie)).loc, /conectado/);
  assert.equal(historico(b.env, uid).length, 2, "a volta do Google não grava outro");
});

test("criar: o aceite leva a hora do toque, não a da volta do Google", async () => {
  const b = await base(); b.env.catalogoConsent = ligado();
  const antes = Date.now(), ini = await iniciar(b.env, { intencao: "criar", ...b.corpo, ...cadastroNovo(true) }), depois = Date.now();
  const real = Date.now; Date.now = () => real() + 4 * 60_000; // quatro minutos na tela do Google
  let r; try { r = await voltar(b.env, ini, "g-ana", b.corpo.email); } finally { Date.now = real; }
  assert.match(r.loc, /^\/#personalizar/);
  const linhas = b.env.DB.raw.prepare("SELECT c.doc, c.aceito_em AS em FROM consent c JOIN user_google u ON u.user_id = c.user_id WHERE u.sub = 'g-ana'").all() as { doc: string; em: number }[];
  assert.equal(linhas.length, 4);
  for (const l of linhas) assert.ok(l.em >= antes && l.em <= depois, `${l.doc}: ${l.em - antes} ms depois do toque`);
});

test("quem só tem o Google: o servidor diz, para a tela oferecer a passkey antes do apagar", async () => {
  const b = await base(), ana = await anaSoGoogle(b), so = async (c: string) => (await as(b.env, c, "GET", "/api/account/consents")).data.soGoogle;
  assert.equal(await so(ana.cookie), true); assert.equal(await so(b.d.cookie), false);
  assert.equal((await registrar(b.env, {}, { cookie: ana.cookie })).status, 201);
  assert.equal(await so(ana.cookie), false);
});
