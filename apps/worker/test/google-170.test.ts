// #170 Entrar com Google pelo Worker real, com o Google falso no fetch (fakes.ts): criar por convite, entrar de novo, vincular a
// uma conta de passkey, desvincular, todas as recusas da issue, sem os secrets (404 e google:false) e nada de token/código/e-mail no log.
// Tudo fictício (client id, subs e e-mails de exemplo).
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { GOOGLE_CLIENT_FICTICIO, call, googleFalso } from "./fakes.ts";
import { CAD, convite, cookieDe, dono, envConta, ip, treino } from "./conta-helpers.ts";
import { entrar as entrarPasskey } from "./conta-helpers.ts";
import { zerarChavesGoogle } from "../src/google-chaves.ts";
import { ORIGEM } from "./conta-helpers.ts";
import { assinar } from "../../../packages/core/test/fake-autenticador.ts";

const G = { GOOGLE_CLIENT_ID: GOOGLE_CLIENT_FICTICIO, GOOGLE_CLIENT_SECRET: "segredo-ficticio" };
let g: ReturnType<typeof googleFalso> | null = null;
afterEach(() => { g?.restaurar(); g = null; });
const S = () => Math.floor(Date.now() / 1000);
const claims = (o: Record<string, unknown>) => ({ iss: "https://accounts.google.com", aud: GOOGLE_CLIENT_FICTICIO, azp: GOOGLE_CLIENT_FICTICIO, sub: "g-sub-padrao",
  email: "ninguem@exemplo.com", email_verified: true, iat: S(), exp: S() + 3600, auth_time: S() - 5, given_name: "Fictícia", family_name: "Teste", picture: "https://exemplo.com/foto.png", ...o });

type Inicio = { status: number; data: any; state: string; nonce: string; challenge: string; gcookie: string; url: string };
/** Começa o login: POST (criar/vincular, como o app faz) ou GET (link "Continuar com Google" do entrar). */
async function inicio(env: any, intencao: string, o: { body?: Record<string, unknown>; cookie?: string; get?: boolean; headers?: Record<string, string> } = {}): Promise<Inicio> {
  const headers = { ...(o.headers ?? ip()), ...(o.cookie ? { Cookie: o.cookie } : {}) };
  const r = o.get ? await call(env, "GET", `/auth/google/inicio?intencao=${intencao}`, { headers })
    : await call(env, "POST", "/auth/google/inicio", { body: { intencao, ...o.body }, headers });
  const url = (o.get ? r.headers.get("location") : r.data?.url) ?? "";
  const q = url.startsWith("https://accounts.google.com/") ? new URL(url).searchParams : new URLSearchParams();
  return { status: r.status, data: r.data ?? r.headers.get("location"), state: q.get("state") ?? "", nonce: q.get("nonce") ?? "", challenge: q.get("code_challenge") ?? "", gcookie: cookieDe(r), url };
}
/** Volta do Google: o código falso devolve um id_token com as claims dadas (nonce do pedido, salvo se trocado). */
async function retorno(env: any, ini: Inicio, c: Record<string, unknown>, o: { cookie?: string; semCookieG?: boolean; state?: string; extra?: string; headers?: Record<string, string> } = {}) {
  const code = g!.codigo(claims({ nonce: ini.nonce, ...c }), ini.challenge);
  const ck = [o.semCookieG ? "" : ini.gcookie, o.cookie ?? ""].filter(Boolean).join("; ");
  const r = await call(env, "GET", `/auth/google/callback?code=${encodeURIComponent(code)}&state=${o.state ?? ini.state}${o.extra ?? ""}`, { headers: { ...(o.headers ?? ip()), ...(ck ? { Cookie: ck } : {}) } });
  const set = r.headers.getSetCookie();
  const sessao = set.map((x) => x.split(";")[0]).find((x) => /^__Host-ciclo=[0-9a-f]{64}$/.test(x)) ?? "";
  return { status: r.status, loc: r.headers.get("location") ?? "", cookie: sessao, set, code };
}
const conta = (env: any, cookie: string) => call(env, "GET", "/api/account", { headers: { Cookie: cookie } });
const devices = async (env: any, cookie: string) => (await call(env, "GET", "/api/account/devices", { headers: { Cookie: cookie } })).data;
const falhasDoIp = (env: any) => env.DB.raw.prepare("SELECT COALESCE(SUM(falhas), 0) AS n FROM auth_falhas WHERE key LIKE 'f:%'").get().n as number;

/** Conta de treino da dona por passkey (#234: convidada pela administração, d.admin) + convite novo (e-mail fictício) + corpo de cadastro para criar com Google. */
async function base(extra: Record<string, unknown> = {}) {
  const env = envConta({ ...G, ...extra });
  g = googleFalso();
  const d = await treino(env);
  const inv = await convite(env, d.admin.cookie);
  assert.equal(inv.status, 201, inv.text);
  const corpo = { convite: inv.data.codigo, email: inv.data.email, nome: "Ana", ...CAD };
  return { env, d, inv, corpo };
}

test("sem GOOGLE_CLIENT_ID/SECRET: google:false, todas as rotas 404 e Conta diz indisponível", async () => {
  for (const extra of [{}, { GOOGLE_CLIENT_ID: GOOGLE_CLIENT_FICTICIO }, { GOOGLE_CLIENT_SECRET: "s" }]) {
    const env = envConta(extra);
    assert.equal((await call(env, "GET", "/auth/status")).data.google, false);
    assert.equal((await call(env, "GET", "/auth/google/inicio?intencao=entrar", { headers: ip() })).status, 404);
    assert.equal((await call(env, "GET", "/auth/google/callback?code=x&state=" + "a".repeat(32), { headers: ip() })).status, 404);
    assert.equal((await call(env, "POST", "/auth/google/inicio", { body: { intencao: "entrar" }, headers: ip() })).status, 404);
    const d = await dono(env);
    assert.equal((await devices(env, d.cookie)).google.disponivel, false);
  }
  assert.equal((await call(envConta(G), "GET", "/auth/status")).data.google, true);
});

test("caminho feliz: criar por convite, entrar de novo, vincular à conta de passkey e desvincular com passkey sobrando", async () => {
  const { env, d, inv, corpo } = await base();
  // criar: PKCE S256 + state 128 bits + cookie __Host-ciclo-g; o e-mail do Google = e-mail do convite (maiúsculas não importam)
  const c1 = await inicio(env, "criar", { body: corpo });
  assert.equal(c1.status, 200, JSON.stringify(c1.data));
  assert.match(c1.state, /^[0-9a-f]{32}$/);
  assert.match(c1.gcookie, /^__Host-ciclo-g=[0-9a-f]{32}$/);
  const q = new URL(c1.url).searchParams;
  assert.equal(q.get("code_challenge_method"), "S256");
  assert.equal(q.get("scope"), "openid email");
  assert.equal(q.get("redirect_uri"), "http://localhost:8791/auth/google/callback");
  assert.equal(q.get("prompt"), "select_account");
  assert.equal(q.get("max_age"), "300", "pede o auth_time do login no Google");
  const r1 = await retorno(env, c1, { sub: "g-ana", email: inv.data.email.toUpperCase() });
  assert.equal(r1.status, 302); assert.equal(r1.loc, "/#personalizar?entrou=1", "#398 conta nova pelo Google passa pelo passo do tema");
  assert.ok(r1.set.some((x) => /^__Host-ciclo-g=; .*Max-Age=0/.test(x)), "o cookie do state é apagado");
  assert.ok(r1.set.some((x) => /^__Host-ciclo=.*HttpOnly; Secure; SameSite=Lax/.test(x)));
  const a1 = await conta(env, r1.cookie);
  assert.equal(a1.status, 200, a1.text); assert.equal(a1.data.account.name, "Ana");
  // token endpoint: host fixo, sem seguir redirect, com client_secret e code_verifier (o falso confere o PKCE)
  assert.equal(g!.chamadas.length, 1);
  assert.equal(g!.chamadas[0].url, "https://oauth2.googleapis.com/token");
  assert.equal(g!.chamadas[0].redirect, "manual");
  const row = env.DB.raw.prepare("SELECT u.email, u.name, u.role, u.fase_id, g.sub, g.email_no_vinculo FROM user u JOIN user_google g ON g.user_id = u.id WHERE g.sub = 'g-ana'").get();
  assert.equal(row.email, inv.data.email); assert.equal(row.name, "Ana", "o nome é o do cadastro, não o do Google"); assert.equal(row.role, "user");
  assert.equal(row.fase_id, "piloto-2027", "a conta entra na fase do convite (#165)");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM user_google").get().n, 1);
  assert.ok(!JSON.stringify(env.DB.raw.prepare("SELECT * FROM user_google").all()).includes("foto"), "nada de foto nem perfil");
  assert.equal(env.DB.raw.prepare("SELECT used_at IS NOT NULL AS u FROM invites WHERE id = ?").get(inv.data.id).u, 1, "convite gasto no mesmo batch");
  assert.equal(env.DB.raw.prepare("SELECT via FROM sessions WHERE user_id = (SELECT user_id FROM user_google WHERE sub = 'g-ana')").get().via, "google");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM consent WHERE user_id = (SELECT user_id FROM user_google WHERE sub = 'g-ana')").get().n, 3, "aceite gravado (termos, privacidade e 18+, #204)");
  const dv = await devices(env, r1.cookie);
  assert.equal(dv.google.disponivel, true); assert.equal(dv.google.conectado, true); assert.equal(dv.google.email, inv.data.email);

  // entrar de novo (link GET → 302 para o Google): procura só pelo sub
  const e1 = await inicio(env, "entrar", { get: true });
  assert.equal(e1.status, 302); assert.match(e1.url, /^https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?/);
  const r2 = await retorno(env, e1, { sub: "g-ana", email: "outro-email-qualquer@exemplo.com" });
  assert.equal(r2.loc, "/#hoje?entrou=1");
  const a2 = await conta(env, r2.cookie);
  assert.equal(a2.status, 200); assert.equal(a2.data.account.email, inv.data.email, "mesma conta (pelo sub), não pelo e-mail do Google");
  assert.notEqual(r2.cookie, r1.cookie, "sessão nova");
  // o login com Google marca o reauth só com auth_time recente (max_age): a ação sensível passa sem Face ID
  assert.equal((await call(env, "POST", "/api/account/recovery-codes", { body: {}, headers: { Cookie: r2.cookie } })).status, 201);
  // sem auth_time (ou velho), entra, mas a ação sensível pede confirmação
  for (const at of [undefined, S() - 3600]) {
    const ex = await inicio(env, "entrar", { get: true });
    const rx = await retorno(env, ex, { sub: "g-ana", auth_time: at });
    assert.equal(rx.loc, "/#hoje?entrou=1");
    const sens = await call(env, "POST", "/api/account/recovery-codes", { body: {}, headers: { Cookie: rx.cookie } });
    assert.equal(sens.status, 403, String(at)); assert.equal(sens.data.code, "reauth");
  }

  // vincular à conta da dona (passkey), com a sessão dela (Face ID recente do cadastro)
  const v1 = await inicio(env, "vincular", { cookie: d.cookie });
  assert.equal(v1.status, 200, JSON.stringify(v1.data));
  const r3 = await retorno(env, v1, { sub: "g-dona", email: "dona.google@exemplo.com" }, { cookie: d.cookie });
  assert.equal(r3.loc, "/#conta/seguranca?google=conectado");
  assert.equal(r3.cookie, "", "vincular não cria sessão nova");
  assert.equal((await devices(env, d.cookie)).google.conectado, true);
  // e agora a dona também entra com o Google, em dois aparelhos
  const e2 = await inicio(env, "entrar", { get: true });
  const g1 = await retorno(env, e2, { sub: "g-dona", email: "dona.google@exemplo.com" });
  assert.equal(g1.loc, "/#hoje?entrou=1");
  const e3 = await inicio(env, "entrar", { get: true });
  const g2 = await retorno(env, e3, { sub: "g-dona", email: "dona.google@exemplo.com" });

  // desvincular: a dona tem passkey → ok; as sessões abertas pelo Google caem no mesmo batch, menos a atual
  // #642 o login do Google não serve de prova: a sessão dele confirma com a passkey (Face ID de novo gira o cookie)
  assert.equal((await call(env, "DELETE", "/api/account/google", { headers: { Cookie: g1.cookie } })).data.code, "reauth");
  const op = await call(env, "POST", "/auth/reauth/options", { body: {}, headers: { ...ip(), Cookie: g1.cookie } });
  g1.cookie = cookieDe(await call(env, "POST", "/auth/reauth", { body: { challengeId: op.data.challengeId, credential: await assinar(d.auth, { ...ORIGEM, challenge: op.data.options.challenge }) }, headers: { ...ip(), Cookie: g1.cookie } }));
  assert.equal((await call(env, "DELETE", "/api/account/google", { headers: { Cookie: g1.cookie } })).status, 200);
  assert.equal((await conta(env, g1.cookie)).status, 200, "a sessão atual fica");
  assert.equal((await conta(env, g2.cookie)).status, 401, "a outra sessão do Google cai");
  assert.equal((await conta(env, d.cookie)).status, 200, "a sessão da passkey fica");
  // a Ana só tem Google → recusa (não fica sem acesso)
  assert.equal((await devices(env, d.cookie)).google.conectado, false);
  const ult = await call(env, "DELETE", "/api/account/google", { headers: { Cookie: r1.cookie } });
  assert.equal(ult.status, 409); assert.equal(ult.data.code, "ultimo_acesso");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM user_google WHERE sub = 'g-ana'").get().n, 1);
  assert.equal((await call(env, "DELETE", "/api/account/google", { headers: { Cookie: d.cookie } })).status, 404, "nada para desconectar");
});

test("recusas do callback: state reutilizado, sem cookie, nonce, aud, iss, exp, email_verified, e-mail ≠ convite", async () => {
  const { env, corpo } = await base();
  // state reutilizado: o 1º uso é cancelado pela pessoa; o 2º encontra o state já gasto
  const c0 = await inicio(env, "criar", { body: corpo });
  assert.equal((await retorno(env, c0, {}, { extra: "&error=access_denied" })).loc, "/#entrar?google=cancelado");
  assert.equal((await retorno(env, c0, { email: corpo.email })).loc, "/#entrar?google=state");
  // sem o cookie __Host-ciclo-g (outro navegador): recusa, e o state some do banco mesmo assim
  const c1 = await inicio(env, "criar", { body: corpo });
  assert.equal((await retorno(env, c1, { email: corpo.email }, { semCookieG: true })).loc, "/#entrar?google=state");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM auth_challenge WHERE id = ?").get(c1.state).n, 0, "gasto na leitura");
  // cookie de outro state
  const c2 = await inicio(env, "criar", { body: corpo }), c3 = await inicio(env, "criar", { body: corpo });
  assert.equal((await retorno(env, c2, { email: corpo.email }, { semCookieG: true, cookie: c3.gcookie })).loc, "/#entrar?google=state");
  const casos: [Record<string, unknown>, string][] = [
    [{ nonce: "nonce-de-outro-login" }, "token"],
    [{ aud: "outro-client.apps.googleusercontent.com", azp: undefined }, "token"],
    [{ iss: "https://accounts.google.com.evil.exemplo" }, "token"],
    [{ exp: S() - 3600, iat: S() - 7200 }, "token"],
    [{ email_verified: false }, "email_nao_verificado"],
    [{ email: "outra-pessoa@exemplo.com" }, "email_convite"],
  ];
  for (const [c, cod] of casos) {
    const ini = await inicio(env, "criar", { body: corpo });
    assert.equal(ini.status, 200, JSON.stringify(ini.data));
    const r = await retorno(env, ini, { sub: "g-recusa", email: corpo.email, ...c });
    assert.equal(r.loc, `/#entrar?google=${cod}`, JSON.stringify(c));
    assert.equal(r.cookie, "", "sem sessão");
  }
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM user_google").get().n, 0, "nenhuma conta criada");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM user").get().n, 2, "só a administração e a conta de treino da dona");
  // #172: o e-mail ≠ convite do callback abriu a espera do convite (1 s, por alvo, não por IP)
  const espera = await inicio(env, "criar", { body: corpo });
  assert.equal(espera.status, 429); assert.equal(espera.data.code, "limite");
  env.DB.raw.prepare("UPDATE auth_falhas SET updated_at = updated_at - 2000 WHERE key LIKE 'alvo:%'").run();
  // e-mail ≠ convite no início (o cadastro diz outro e-mail) também é recusado antes do Google
  const x = await inicio(env, "criar", { body: { ...corpo, email: "outra@exemplo.com" } });
  assert.equal(x.status, 403); assert.equal(x.data.code, "convite_email");
});

test("entrar: sub desconhecido e e-mail igual ao de uma conta SEM Google são recusados (nunca vincula por e-mail)", async () => {
  const { env, d } = await base();
  const e1 = await inicio(env, "entrar", { get: true });
  const r1 = await retorno(env, e1, { sub: "g-estranho", email: "estranho@exemplo.com" });
  assert.equal(r1.loc, "/#entrar?google=desconhecido"); assert.equal(r1.cookie, "");
  // a dona existe com este e-mail (passkey), mas sem Google: #172 a MESMA resposta genérica (não revela que o e-mail tem conta)
  const e2 = await inicio(env, "entrar", { get: true });
  const r2 = await retorno(env, e2, { sub: "g-tomada", email: "DONA@exemplo.com" });
  assert.equal(r2.loc, r1.loc); assert.equal(r2.cookie, "");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM user_google").get().n, 0, "nada vinculado sozinho");
  assert.equal((await devices(env, d.cookie)).google.conectado, false);
});

test("vincular: sub de outra conta recusa; sem Face ID recente recusa; sem sessão recusa; sessão trocada no meio recusa", async () => {
  const { env, d, corpo } = await base();
  const c = await inicio(env, "criar", { body: corpo });
  assert.equal((await retorno(env, c, { sub: "g-ana", email: corpo.email })).loc, "/#personalizar?entrou=1");
  // a dona tenta conectar o Google que já é da Ana
  const v1 = await inicio(env, "vincular", { cookie: d.cookie });
  assert.equal((await retorno(env, v1, { sub: "g-ana", email: corpo.email }, { cookie: d.cookie })).loc, "/#conta/seguranca?google=outra_conta");
  // sem sessão
  const s0 = await inicio(env, "vincular");
  assert.equal(s0.status, 401);
  // vincular com uma sessão que não é a do pedido
  const v2 = await inicio(env, "vincular", { cookie: d.cookie });
  assert.equal((await retorno(env, v2, { sub: "g-dona" }, { cookie: "" })).loc, "/#conta/seguranca?google=sessao");
  // sem Face ID recente: o pedido é recusado (POST 403 reauth; o link GET volta para Conta com o aviso)
  const donaId = (await conta(env, d.cookie)).data.account.id;
  env.DB.raw.prepare("UPDATE sessions SET reauth_at = ? WHERE user_id = ?").run(Date.now() - 6 * 60_000, donaId);
  const v3 = await inicio(env, "vincular", { cookie: d.cookie });
  assert.equal(v3.status, 403); assert.equal(v3.data.code, "reauth");
  // vincular só por POST: o link GET não começa nada
  const v4 = await inicio(env, "vincular", { cookie: d.cookie, get: true });
  assert.equal(v4.status, 302); assert.equal(v4.data, "/#conta/seguranca?google=erro");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM user_google WHERE user_id = ?").get(donaId).n, 0);
});

test("token endpoint fora do ar ou com erro → erro limpo, sem sessão", async () => {
  const { env } = await base();
  g!.st.fora = true;
  const e1 = await inicio(env, "entrar", { get: true });
  const r1 = await retorno(env, e1, { sub: "g-x" });
  assert.equal(r1.status, 302); assert.equal(r1.loc, "/#entrar?google=fora"); assert.equal(r1.cookie, "");
  g!.st.fora = false; g!.st.status = 503;
  const e2 = await inicio(env, "entrar", { get: true });
  assert.equal((await retorno(env, e2, { sub: "g-x" })).loc, "/#entrar?google=fora");
  g!.st.status = 0;
  // código que o Google não reconhece (400 invalid_grant)
  const e3 = await inicio(env, "entrar", { get: true });
  const r3 = await call(env, "GET", `/auth/google/callback?code=4/inventado&state=${e3.state}`, { headers: { ...ip(), Cookie: e3.gcookie } });
  assert.equal(r3.headers.get("location"), "/#entrar?google=token");
});

test("limites: o callback conta 5/min por IP e anota falha em state inválido, e-mail divergente e sub desconhecido", async () => {
  const { env, corpo } = await base();
  const mesmo = { "CF-Connecting-IP": "10.9.9.9" };
  const antes = falhasDoIp(env);
  await call(env, "GET", `/auth/google/callback?code=x&state=${"f".repeat(32)}`, { headers: mesmo });           // state inválido
  const c = await inicio(env, "criar", { body: corpo });
  await retorno(env, c, { email: "diverge@exemplo.com" }, { headers: mesmo });                                   // e-mail ≠ convite
  const e = await inicio(env, "entrar", { get: true });
  await retorno(env, e, { sub: "g-ninguem", email: "ninguem2@exemplo.com" }, { headers: mesmo });              // sub desconhecido
  assert.equal(falhasDoIp(env) - antes, 3);
  // 4ª e 5ª passam pelo limite; a 6ª no mesmo minuto não chega a trocar o código
  for (let i = 0; i < 2; i++) await call(env, "GET", `/auth/google/callback?state=${"e".repeat(32)}`, { headers: mesmo });
  const trocas = g!.chamadas.length;
  const e6 = await inicio(env, "entrar", { get: true });
  const r6 = await retorno(env, e6, { sub: "g-ninguem" }, { headers: mesmo });
  assert.equal(r6.loc, "/#entrar?google=limite");
  assert.equal(g!.chamadas.length, trocas, "no limite, nem troca o código");
});

test("nunca no log: código, id_token, client_secret nem e-mail", async () => {
  const logs: string[] = [];
  const orig = { log: console.log, error: console.error, warn: console.warn, info: console.info };
  for (const k of ["log", "error", "warn", "info"] as const) console[k] = (...a: unknown[]) => { logs.push(a.map(String).join(" ")); };
  try {
    const { env, corpo, d } = await base();
    const c = await inicio(env, "criar", { body: corpo });
    const r = await retorno(env, c, { sub: "g-log", email: corpo.email });
    const e = await inicio(env, "entrar", { get: true });
    const r2 = await retorno(env, e, { sub: "g-estranho-log", email: "dona@exemplo.com" });
    g!.st.fora = true;
    const f = await inicio(env, "vincular", { cookie: d.cookie });
    const r3 = await retorno(env, f, { sub: "g-log-2", email: "log2@exemplo.com" }, { cookie: d.cookie });
    const texto = logs.join("\n");
    for (const s of [r.code, r2.code, r3.code, "segredo-ficticio", "acesso-ficticio", "assinatura-ficticia", corpo.email, "dona@exemplo.com", "log2@exemplo.com", "g-log"]) assert.ok(!texto.includes(s), `vazou no log: ${s}`);
  } finally { Object.assign(console, orig); }
});

test("reset de acesso pelo dono: o Google antigo não entra mais na conta", async () => {
  const { env, d, corpo } = await base();
  const c = await inicio(env, "criar", { body: corpo });
  const r = await retorno(env, c, { sub: "g-ana", email: corpo.email });
  assert.equal(r.loc, "/#personalizar?entrou=1");
  const uid = env.DB.raw.prepare("SELECT user_id FROM user_google WHERE sub = 'g-ana'").get().user_id;
  const rs = await call(env, "POST", `/api/account/people/${uid}/reset`, { body: {}, headers: { Cookie: d.admin.cookie } });
  assert.equal(rs.status, 201, rs.text);
  assert.equal((await conta(env, r.cookie)).status, 401, "sessões caem");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM user_google WHERE user_id = ?").get(uid).n, 0, "vínculo apagado no mesmo batch");
  const e = await inicio(env, "entrar", { get: true });
  const r2 = await retorno(env, e, { sub: "g-ana", email: corpo.email });
  assert.notEqual(r2.loc, "/#hoje?entrou=1"); assert.equal(r2.cookie, "", "o sub não entra mais");
});

// #234 a conta de administração entra só com passkey: não vincula Google, e um Google ligado a ela (à mão) não abre sessão
test("#234 administração: vincular Google recusado; login Google numa conta owner recusado", async () => {
  const env = envConta(G);
  g = googleFalso();
  const d = await dono(env);
  const v = await inicio(env, "vincular", { cookie: d.cookie });
  assert.equal(v.status, 403, JSON.stringify(v.data)); assert.equal(v.data.code, "conta_admin");
  const adminId = (await conta(env, d.cookie)).data.account.id;
  env.DB.raw.prepare("INSERT INTO user_google (user_id, sub, email_no_vinculo, created_at) VALUES (?, 'g-admin', 'admin.google@exemplo.com', 1)").run(adminId);
  const e = await inicio(env, "entrar", { get: true });
  const r = await retorno(env, e, { sub: "g-admin", email: "admin.google@exemplo.com" });
  assert.equal(r.cookie, "", "nenhuma sessão para a administração pelo Google");
  assert.notEqual(r.loc, "/#hoje?entrou=1");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM sessions WHERE user_id = ? AND via = 'google'").get(adminId).n, 0);
});

// ---- #232 assinatura do id_token (ASVS V9.1): o Google falso assina com um par RSA fictício e publica o JWKS. ----
/** Conta criada por Google (sub g-ana) para os testes de assinatura. */
async function comAna() {
  const b = await base();
  const c = await inicio(b.env, "criar", { body: b.corpo });
  const r = await retorno(b.env, c, { sub: "g-ana", email: b.corpo.email });
  assert.equal(r.loc, "/#personalizar?entrou=1", "assinatura válida passa");
  return b;
}
const entrarG = async (env: any, c: Record<string, unknown> = {}) => retorno(env, await inicio(env, "entrar", { get: true }), { sub: "g-ana", ...c });

test("#232 assinatura válida passa e o cache (Cache-Control) evita buscar as chaves de novo", async () => {
  const { env } = await comAna();
  assert.equal(g!.certs.length, 1, "busca o JWKS uma vez");
  assert.equal(g!.certs[0].url, "https://www.googleapis.com/oauth2/v3/certs");
  assert.equal(g!.certs[0].redirect, "manual");
  assert.equal((await entrarG(env)).loc, "/#hoje?entrou=1");
  assert.equal(g!.certs.length, 1, "o segundo login usa o cache");
  // outro isolate (memória vazia): caches.default ainda tem as chaves
  zerarChavesGoogle();
  assert.equal((await entrarG(env)).loc, "/#hoje?entrou=1");
  assert.equal(g!.certs.length, 1, "caches.default evita a busca");
  // sem cache permitido pelo Google (no-store): busca a cada login
  zerarChavesGoogle(); g!.cache.clear(); g!.st.cacheControl = "no-store";
  await entrarG(env); await entrarG(env);
  assert.equal(g!.certs.length, 3);
});

test("#232 recusas: 1 byte alterado, alg none/HS256/RS512, kid desconhecido e chave de outro par → token, sem sessão", async () => {
  const { env } = await comAna();
  const casos: [string, () => void][] = [
    ["1 byte no payload", () => { g!.st.mexer = (jwt) => { const [h, p, s] = jwt.split("."); const b = Buffer.from(p, "base64url"); b[b.length - 2] ^= 1; return `${h}.${b.toString("base64url")}.${s}`; }; }],
    ["1 byte na assinatura", () => { g!.st.mexer = (jwt) => { const [h, p, s] = jwt.split("."); const b = Buffer.from(s, "base64url"); b[7] ^= 1; return `${h}.${p}.${b.toString("base64url")}`; }; }],
    ["alg none", () => { g!.st.alg = "none"; }],
    ["alg HS256", () => { g!.st.alg = "HS256"; }],
    ["alg RS512", () => { g!.st.alg = "RS512"; }],
    ["kid desconhecido", () => { g!.st.kid = "kid-que-nao-existe"; g!.st.assinaCom = "intrusa"; }],
    ["chave de outro par com o kid publicado", () => { g!.st.assinaCom = "intrusa"; }],
  ];
  for (const [nome, mexe] of casos) {
    g!.st.alg = "RS256"; g!.st.kid = "kid-ficticio-1"; g!.st.assinaCom = ""; g!.st.mexer = null;
    mexe();
    const r = await entrarG(env);
    assert.equal(r.loc, "/#entrar?google=token", nome);
    assert.equal(r.cookie, "", `${nome}: sem sessão`);
  }
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM sessions WHERE via = 'google'").get().n, 1, "só a sessão do cadastro");
});

test("#232 kid novo: busca de novo UMA vez (rotação do Google passa; kid inventado não vira laço)", async () => {
  const { env } = await comAna();
  assert.equal(g!.certs.length, 1);
  // o Google girou a chave: o token vem com kid-ficticio-2, que o cache ainda não tem
  g!.st.publicadas = ["kid-ficticio-1", "kid-ficticio-2"]; g!.st.kid = "kid-ficticio-2";
  assert.equal((await entrarG(env)).loc, "/#hoje?entrou=1", "rotação: busca 1 vez e passa");
  assert.equal(g!.certs.length, 2);
  assert.equal((await entrarG(env)).loc, "/#hoje?entrou=1");
  assert.equal(g!.certs.length, 2, "a chave nova ficou no cache");
  // kid inventado: no máximo UMA busca a mais por requisição
  g!.st.kid = "kid-atacante"; g!.st.assinaCom = "intrusa";
  for (let i = 1; i <= 3; i++) {
    assert.equal((await entrarG(env)).loc, "/#entrar?google=token");
    assert.equal(g!.certs.length, 2 + i, `requisição ${i}: só 1 busca a mais`);
  }
});

test("#232 chaves fora do ar → falha fechada com mensagem genérica; a passkey continua entrando", async () => {
  const { env, d } = await comAna();
  zerarChavesGoogle(); g!.cache.clear();
  for (const fora of [() => { g!.st.certsFora = true; }, () => { g!.st.certsStatus = 503; }, () => { g!.st.certsStatus = 302; }, () => { g!.st.certsCorpo = "{\"keys\":[]}"; }, () => { g!.st.certsCorpo = "<html>"; }]) {
    g!.st.certsFora = false; g!.st.certsStatus = 0; g!.st.certsCorpo = null;
    fora();
    const r = await entrarG(env);
    assert.equal(r.loc, "/#entrar?google=fora"); assert.equal(r.cookie, "", "sem sessão");
  }
  // kid novo com o JWKS fora do ar na segunda busca: também falha fechado
  g!.st.certsFora = false; g!.st.certsCorpo = null; g!.st.certsStatus = 0;
  assert.equal((await entrarG(env)).loc, "/#hoje?entrou=1");
  g!.st.certsFora = true; g!.st.kid = "kid-ficticio-2"; g!.st.publicadas = ["kid-ficticio-1", "kid-ficticio-2"];
  assert.equal((await entrarG(env)).loc, "/#entrar?google=fora");
  // a passkey não depende do Google
  const p = await entrarPasskey(env, d.auth);
  assert.equal(p.status, 200, p.text);
  assert.equal((await conta(env, p.cookie)).status, 200);
});

test("#232 revisão: no-store apaga o caches.default; Age desconta; s-maxage menor vence; a busca extra por kid novo pula caches (no-store)", async () => {
  const { env } = await comAna();
  const URL_CERTS = "https://www.googleapis.com/oauth2/v3/certs";
  assert.equal(g!.certs[0].cache, undefined, "a busca normal pode usar cache");
  assert.equal(g!.cache.size, 1, "JWKS guardado no caches.default");
  // o Google girou a chave e agora responde no-store: a busca extra vai sem cache e apaga o JWKS antigo do caches.default
  g!.st.publicadas = ["kid-ficticio-1", "kid-ficticio-2"]; g!.st.kid = "kid-ficticio-2"; g!.st.cacheControl = "no-store";
  assert.equal((await entrarG(env)).loc, "/#hoje?entrou=1");
  assert.equal(g!.certs.length, 2); assert.equal(g!.certs[1].cache, "no-store", "busca extra com cache: no-store");
  assert.equal(g!.cache.size, 0, "no-store apagou a entrada velha do caches.default");
  // Age igual ao max-age: já vencido no caminho → não guarda
  g!.st.cacheControl = "public, max-age=300"; g!.st.age = "300";
  await entrarG(env); await entrarG(env);
  assert.equal(g!.certs.length, 4, "sem cache: busca a cada login"); assert.equal(g!.cache.size, 0);
  // Age desconta e s-maxage menor vence: max-age=19800, s-maxage=600, Age=100 → 500 s
  g!.st.cacheControl = "public, max-age=19800, s-maxage=600"; g!.st.age = "100";
  await entrarG(env);
  assert.match(new Headers(g!.cache.get(URL_CERTS)!.headers).get("Cache-Control")!, /max-age=500\b/);
  await entrarG(env);
  assert.equal(g!.certs.length, 5, "dentro dos 500 s usa o cache");
});

test("#232 revisão: JWKS grande demais (Content-Length ou bytes de verdade) → falha fechada sem ler tudo", async () => {
  const { env } = await comAna();
  for (const mexe of [
    () => { g!.st.certsContentLength = String(64 * 1024 + 1); },                                          // declara mais que o teto
    () => { g!.st.certsCorpo = JSON.stringify({ keys: [], x: "é".repeat(40_000) }); },                    // 40 mil caracteres, 80 KB em bytes
  ]) {
    zerarChavesGoogle(); g!.cache.clear();
    g!.st.certsContentLength = null; g!.st.certsCorpo = null;
    mexe();
    if (g!.st.certsCorpo) g!.st.certsCorpo = g!.st.certsCorpo.replace('"keys":[]', `"keys":[${JSON.stringify(g!.jwk("kid-ficticio-1"))}]`);
    const r = await entrarG(env);
    assert.equal(r.loc, "/#entrar?google=fora"); assert.equal(r.cookie, "");
  }
  // o mesmo JWKS dentro do teto passa
  zerarChavesGoogle(); g!.cache.clear(); g!.st.certsContentLength = null;
  g!.st.certsCorpo = JSON.stringify({ keys: [g!.jwk("kid-ficticio-1")], x: "é".repeat(1000) });
  assert.equal((await entrarG(env)).loc, "/#hoje?entrou=1");
});

test("#232 revisão: assinatura recusada conta como falha (IP e global); chaves fora do ar não contam", async () => {
  const { env } = await comAna();
  const global = () => env.DB.raw.prepare("SELECT COALESCE(SUM(count), 0) AS n FROM auth_rate_limit WHERE key = 'g:google'").get().n as number;
  const ip0 = falhasDoIp(env), gl0 = global();
  g!.st.assinaCom = "intrusa";
  assert.equal((await entrarG(env)).loc, "/#entrar?google=token");
  assert.equal(falhasDoIp(env) - ip0, 1, "assinatura recusada anota falha no IP");
  assert.equal(global() - gl0, 1, "e no global do Google");
  g!.st.assinaCom = ""; zerarChavesGoogle(); g!.cache.clear(); g!.st.certsFora = true;
  const ip1 = falhasDoIp(env), gl1 = global();
  assert.equal((await entrarG(env)).loc, "/#entrar?google=fora");
  assert.equal(falhasDoIp(env), ip1, "fora do ar não é culpa de quem entra"); assert.equal(global(), gl1);
});

test("#204 criar com Google: a idade do cadastro guardado no início é conferida de novo na volta (cadastro de antes da regra de 18+)", async () => {
  const { env, inv, corpo } = await base();
  const c1 = await inicio(env, "criar", { body: corpo });
  assert.equal(c1.status, 200, JSON.stringify(c1.data));
  // simula um cadastro começado com a regra antiga (13+): 17 anos já guardados no desafio
  const menor = `${new Date().getUTCFullYear() - 17}-01-01`;
  assert.equal(env.DB.raw.prepare("UPDATE auth_challenge SET data = json_set(data, '$.cadastro.nascimento', ?) WHERE kind = 'google'").run(menor).changes, 1);
  const r1 = await retorno(env, c1, { sub: "g-menor", email: inv.data.email });
  assert.equal(r1.status, 302); assert.match(r1.loc, /erro/); assert.equal(r1.cookie, "", "sem sessão");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM user WHERE email = ?").get(inv.data.email).n, 0, "nenhuma conta criada");
  assert.equal(env.DB.raw.prepare("SELECT used_at FROM invites WHERE id = ?").get(inv.data.id).used_at, null, "convite não gasto");
});

// #565 a marca pode chegar entre o pedido e o retorno do Google (MCP, outro aparelho)
test("vincular: conta que entrou em revisão antes do retorno não vincula", async () => {
  const { env, d } = await base();
  const v = await inicio(env, "vincular", { cookie: d.cookie });
  assert.equal(v.status, 200, JSON.stringify(v.data));
  env.DB.raw.prepare("UPDATE user SET em_revisao = 1 WHERE role = 'user'").run();
  const r = await retorno(env, v, { sub: "g-dona", email: "dona.google@exemplo.com" }, { cookie: d.cookie });
  assert.match(r.loc, /google=sessao/);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM user_google").get().n, 0);
});

test("#741 a sessão acabou no meio: o Google devolve à tela em que a pessoa estava, no acerto e no erro", async () => {
  const { env, corpo, inv } = await base();
  await retorno(env, await inicio(env, "criar", { body: corpo }), { sub: "g-ana", email: inv.data.email });
  const volta = "#evolucao/treino?p=6m", enc = encodeURIComponent(volta);
  const ok = await retorno(env, await inicio(env, "entrar", { body: { volta } }), { sub: "g-ana" });
  assert.equal(ok.loc, `/${volta}&entrou=1`); assert.ok(ok.cookie); // #739 o sinal de sessão nova vai junto da consulta da tela
  assert.equal((await retorno(env, await inicio(env, "entrar", { body: { volta: "#comida/2026-01-02" } }), { sub: "g-ana" })).loc, "/#comida/2026-01-02?entrou=1");
  assert.equal((await retorno(env, await inicio(env, "entrar", { body: { volta } }), {}, { extra: "&error=access_denied" })).loc, `/#entrar?volta=${enc}&google=cancelado`);
  assert.equal((await retorno(env, await inicio(env, "entrar", { body: { volta } }), { sub: "g-ninguem" })).loc, `/#entrar?volta=${enc}&google=desconhecido`);
});

test("#741 volta de fora, script ou cabeçalho injetado: nada disso chega ao Location nem ao banco", async () => {
  const { env, corpo, inv } = await base();
  await retorno(env, await inicio(env, "criar", { body: corpo }), { sub: "g-ana", email: inv.data.email });
  const noBanco = (state: string) => JSON.parse(env.DB.raw.prepare("SELECT data FROM auth_challenge WHERE id = ?").get(state).data).volta;
  for (const volta of ["https://mau.exemplo/", "//mau.exemplo", "#//mau.exemplo", "javascript:alert(1)", "#javascript:alert(1)", "#hoje\r\nSet-Cookie: a=b", "#entrar?volta=%23treino", "#convite/ABCD", "#chat?texto=minha%20dor", "#treino/exercicios?q=dor", "#academias/clinica-dor-joelho/editar", 7, ["#treino"]]) {
    const ini = await inicio(env, "entrar", { body: { volta } });
    assert.equal(noBanco(ini.state), "#hoje", JSON.stringify(volta));
    assert.equal((await retorno(env, ini, { sub: "g-ana" })).loc, "/#hoje?entrou=1");
  }
  // linha gravada por outra versão (ou adulterada): conferida de novo na volta
  const ini = await inicio(env, "entrar", { body: { volta: "#treino" } });
  env.DB.raw.prepare("UPDATE auth_challenge SET data = json_set(data, '$.volta', '//mau.exemplo') WHERE id = ?").run(ini.state);
  assert.equal((await retorno(env, ini, { sub: "g-ana" })).loc, "/#hoje?entrou=1");
});

test("#741 sem o cookie do state, o erro não devolve a tela de quem começou o login", async () => {
  const { env } = await base();
  const pedir = () => inicio(env, "entrar", { body: { volta: "#comida" } });
  for (const o of [{ semCookieG: true }, { semCookieG: true, cookie: `__Host-ciclo-g=${"a".repeat(32)}` }]) for (const extra of ["", "&error=access_denied"])
    assert.equal((await retorno(env, await pedir(), { sub: "g-x" }, { ...o, extra })).loc, "/#entrar?google=state");
  const venceu = await pedir();
  env.DB.raw.prepare("UPDATE auth_challenge SET expires_at = 1 WHERE id = ?").run(venceu.state);
  assert.equal((await retorno(env, venceu, { sub: "g-x" })).loc, "/#entrar?google=state");
});
