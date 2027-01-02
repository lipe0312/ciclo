// #617 Conta em carência (docs/18 §4.3): só ver o aviso, exportar, desfazer e sair; MCP, OAuth, rotinas, push e espelho parados,
// sem revogar nada. Toda rota tem de estar classificada: rota nova sem classificação falha aqui (e nasce barrada). Contas fictícias.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CODIGO_CARENCIA, ROTAS_LIVRES_CARENCIA, livreEmCarencia } from "@ciclo/core";
import { routeSignatures } from "../src/api.ts";
import { rodarRotinas } from "../src/cerebro-chat.ts";
import { closeStaleSessions } from "../src/db.ts";
import { s256 } from "../src/oauth.ts";
import { sendDueRests } from "../src/push.ts";
import { call, makeEnv, mcp } from "./fakes.ts";
import { contaPorConvite, dono, entrar, envConta, ip, registrar, doDono } from "./conta-helpers.ts";

/** As rotas que a conta em carência NÃO usa. Rota nova entra aqui ou em ROTAS_LIVRES_CARENCIA (core), de propósito. */
const BARRADAS = `
GET /api/version; GET /api/terceiros; GET /api/state; PATCH /api/account; DELETE /api/account; GET /api/account/tokens; POST /api/account/tokens;
DELETE /api/account/tokens/:id; PUT /api/measurements/:date; PUT /api/profile; PATCH /api/profile; GET /api/gyms; PUT /api/gyms/:id;
DELETE /api/gyms/:id; GET /api/geocode; PUT /api/checkin/:date; PUT /api/attendance/:date; GET /api/diario; PUT /api/checkout/:date;
POST /api/checkout/:date/agua; POST /api/diario/abrir; PUT /api/diario/lembrete; POST /api/diario/resumo; POST /api/diario/recap;
POST /api/exames; DELETE /api/exames/:id; POST /api/plan-day; PUT /api/day-plan/:date; POST /api/plan-edits; GET /api/week;
POST /api/week/regenerate; POST /api/week/empurrar; POST /api/week/day/:date; POST /api/week/day/:date/gerar-treino; POST /api/sessions;
PUT /api/sessions/:id/plan; POST /api/sessions/:id/sets; POST /api/sessions/:id/skip; DELETE /api/sessions/:id/skip/:exerciseId;
POST /api/sessions/:id/finish; GET /api/sessions/:id; GET /api/sessions; DELETE /api/sessions/:id/sets/:exerciseId/:setNo;
DELETE /api/sessions/:id/exercises/:exerciseId; DELETE /api/sessions/:id; PUT /api/sessions/:id/rest; DELETE /api/sessions/:id/rest;
GET /api/exercises/:id/history; GET /api/history/last; GET /api/push/key; POST /api/push/subscribe; DELETE /api/push/subscribe;
POST /api/cardio; GET /api/cardio; DELETE /api/cardio/:id; POST /api/pains; POST /api/pains/:id/resolve; POST /api/inbox; POST /api/inbox/:id/status;
GET /api/food; PUT /api/food-nao-comi; DELETE /api/food-nao-comi/:date/:meal; GET /api/food-metricas; PUT /api/food-metricas;
POST /api/food; PUT /api/food/:id; DELETE /api/food/:id; GET /api/food-items; PUT /api/food-items/:key; DELETE /api/food-items/:key;
GET /api/porcao-pessoal; PUT /api/porcao-pessoal; DELETE /api/porcao-pessoal/:alimento/:medida; POST /api/meal-templates; DELETE /api/meal-templates/:id;
GET /api/diet; POST /api/diet/adapt; POST /api/transcribe; GET /api/exercicios-personalizados; PATCH /api/exercicios-personalizados/:id;
DELETE /api/exercicios-personalizados/:id; GET /api/home; PATCH /api/home/preferencias; GET /api/evolucao; GET /api/preferencias;
PUT /api/preferencias; POST /api/uso; GET /api/admin/uso; POST /api/chat/responder; GET /api/chat/propostas; POST /api/chat/propostas/:id/aprovar;
POST /api/chat/propostas/:id/descartar; POST /api/chat/propostas/:id/alterar; GET /api/chat/rotinas; PUT /api/chat/rotinas/:rotina;
GET /api/claude; POST /api/claude/memoria; PUT /api/claude/memoria/:id; DELETE /api/claude/memoria/:id; GET /api/account/devices; GET /api/account/eventos;
DELETE /api/account/google; DELETE /api/account/sessions/:id; POST /api/account/sessions/:id/ok; DELETE /api/account/passkeys/:id;
POST /api/account/recovery-codes; GET /api/account/people; POST /api/account/invites; POST /api/account/invites/admin; DELETE /api/account/invites/:id;
GET /api/account/fases; POST /api/account/fases; PATCH /api/account/fases/:id; POST /api/account/people/:id/reset; PUT /api/account/people/:id/espelho;
PUT /api/account/people/:id/revisao; DELETE /api/account/people/:id/revisao; POST /api/account/people/:id/pedido/conferir; POST /api/account/people/:id/pedido;
POST /api/account/people/:id/pedido/respondido;
POST /api/account/people/:id/pedido/desfazer; POST /api/titular/bloqueio/liberar;
POST /api/account/email/opcoes; POST /api/account/email; PATCH /api/account/perfil; POST /api/account/consent;
POST /api/titular/pedidos; POST /api/titular/pedidos/:id/confirmar; GET /api/titular/dados; GET /api/account/chaves;
GET /api/account/cota; GET /api/catalogo/midia; GET /api/catalogo/midia/:exercicio/:arquivo; GET /api/food-codigo/:codigo; POST /api/account/chaves/:id/modelos;
GET /api/account/ia; POST /api/account/chaves; PUT /api/account/chaves/:id/segredo; PATCH /api/account/chaves/:id; DELETE /api/account/chaves/:id/subida;
DELETE /api/account/chaves/:id; GET /api/conversas; GET /api/conversas/:id; POST /api/conversas/mensagens; DELETE /api/conversas/:id;
GET /api/account/espelho-token; POST /api/account/espelho-token; DELETE /api/account/espelho-token/:id; GET /api/espelho/status;
POST /api/push/aviso; POST /api/media; GET /api/media; GET /api/media/:id;
`.split(";").map((r) => r.trim()).filter(Boolean);

const P = "/api/titular/pedidos", CB = "https://claude.ai/api/mcp/auth_callback", O = "http://localhost:8791", VERIFIER = "verificador-ficticio-".padEnd(64, "x");
const as = (env: any, cookie: string, method: string, path: string, body?: unknown) => call(env, method, path, { user: cookie, body, headers: ip() });
const um = (env: any, sql: string, ...a: unknown[]) => ({ ...env.DB.raw.prepare(sql).get(...a) }) as any;
const uidDe = async (env: any, cookie: string) => (await as(env, cookie, "GET", "/api/account")).data.account.id as string;
const amostra = (p: string) => p.replace(/:date/g, "2026-12-01").replace(/:setNo/g, "1").replace(/:\w+/g, "x-ficticio");
const form = (env: any, path: string, body: Record<string, string>) => call(env, "POST", path, { raw: new TextEncoder().encode(new URLSearchParams(body).toString()), ct: "application/x-www-form-urlencoded", headers: ip() });
const bloqueada = (r: { status: number; data: any; text: string }, onde: string) => assert.deepEqual([r.status, r.data?.code], [423, CODIGO_CARENCIA], `${onde}: ${r.status} ${r.text}`);

async function cenario(extra: Record<string, unknown> = {}) {
  const env = envConta(extra), d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia"), bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  return { env, d, ana, bia, uid: await uidDe(env, ana.cookie), uidBia: await uidDe(env, bia.cookie) };
}
/** Confirma a eliminação da conta da Ana e devolve a sessão nova dela (a confirmação derruba as anteriores). */
async function apagarAna(c: Awaited<ReturnType<typeof cenario>>) {
  const id = (await as(c.env, c.ana.cookie, "POST", P, { tipo: "eliminar_conta" })).data.pedido.id as string;
  assert.equal((await as(c.env, c.ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" })).status, 200);
  return { id, cookie: (await entrar(c.env, c.ana.auth)).cookie };
}
const desfazer = async (c: Awaited<ReturnType<typeof cenario>>, p: { id: string; cookie: string }) => assert.equal((await as(c.env, p.cookie, "POST", `${P}/${p.id}/desfazer`, {})).status, 200);
/** Conecta a IA como o claude.ai: registro, autorização com a sessão e troca do código por tokens. */
async function conectar(env: any, cookie: string) {
  const cli = (await call(env, "POST", "/oauth/register", { body: { client_name: "Claude", redirect_uris: [CB] }, headers: ip() })).data;
  const q = new URLSearchParams({ response_type: "code", client_id: cli.client_id, redirect_uri: CB, code_challenge: await s256(VERIFIER), code_challenge_method: "S256", state: "e", scope: "ciclo", resource: `${O}/mcp` });
  const req = new URL((await call(env, "GET", `/oauth/authorize?${q}`, { headers: ip() })).headers.get("location")!, O).searchParams.get("req")!;
  const decidir = () => call(env, "POST", "/oauth/decidir", { user: cookie, body: { req, permitir: true }, headers: { ...ip(), Origin: O } });
  const trocar = async (r: { data: any }) => form(env, "/oauth/token", { grant_type: "authorization_code", code: new URL(r.data.redirect).searchParams.get("code")!, redirect_uri: CB, client_id: cli.client_id, code_verifier: VERIFIER });
  const renovar = (refresh: string) => form(env, "/oauth/token", { grant_type: "refresh_token", refresh_token: refresh, client_id: cli.client_id });
  return { decidir, trocar, renovar };
}

test("toda rota está classificada: livre (core) ou barrada (aqui); o que não está em nenhuma nasce barrado e falha o teste", () => {
  const rotas = routeSignatures().sort();
  assert.deepEqual([...ROTAS_LIVRES_CARENCIA, ...BARRADAS].sort(), rotas, "rota nova sem classificação (ou entrada que já não existe)");
  for (const r of BARRADAS) { const [m, p] = r.split(" "); assert.equal(livreEmCarencia(m!, amostra(p!)), false, r); }
  for (const r of ROTAS_LIVRES_CARENCIA) { const [m, p] = r.split(" "); assert.equal(livreEmCarencia(m!, amostra(p!)), true, r); }
});

test("na carência: 423 com a data em TODAS as rotas barradas; ver o aviso, exportar, ver o pedido e sair passam; desfazer devolve tudo", async () => {
  const c = await cenario();
  const estado = await as(c.env, c.ana.cookie, "GET", "/api/state?date=2026-12-22");
  assert.equal(estado.status, 200);
  const vagas = (await call(c.env, "GET", "/auth/status")).data.vagas.usadas;
  const p = await apagarAna(c);
  const executarEm = um(c.env, "SELECT executar_em AS t FROM pedido_titular WHERE id = ?", p.id).t;
  for (const r of BARRADAS) {
    const [m, path] = r.split(" ");
    const res = await as(c.env, p.cookie, m!, amostra(path!), m === "GET" ? undefined : {});
    bloqueada(res, r);
    assert.equal(res.data.executarEm, executarEm, r);
  }
  const conta = await as(c.env, p.cookie, "GET", "/api/account");
  assert.deepEqual([conta.status, conta.data.carenciaAte], [200, executarEm]);
  assert.equal((await as(c.env, p.cookie, "GET", "/api/account/export")).status, 200);
  assert.deepEqual((await as(c.env, p.cookie, "GET", P)).data.pedidos.map((x: any) => x.id), [p.id]);
  assert.equal((await call(c.env, "GET", "/auth/status")).data.vagas.usadas, vagas, "a vaga do convite não é liberada");
  assert.equal((await as(c.env, c.bia.cookie, "GET", "/api/state?date=2026-12-22")).status, 200, "a outra conta segue normal");
  assert.equal((await as(c.env, c.bia.cookie, "GET", "/api/account")).data.carenciaAte, undefined);
  await desfazer(c, p);
  assert.equal((await as(c.env, p.cookie, "GET", "/api/state?date=2026-12-22")).status, 200);
  assert.equal((await as(c.env, p.cookie, "GET", "/api/account")).data.carenciaAte, undefined);
  assert.equal((await as(c.env, p.cookie, "POST", "/api/account/logout-all", {})).status, 200);
});

test("sair de todos funciona na carência", async () => {
  const c = await cenario(), p = await apagarAna(c);
  assert.equal((await as(c.env, p.cookie, "POST", "/api/account/logout-all", {})).status, 200);
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?", c.uid).n, 0);
});

test("MCP e OAuth: chave válida recebe 423, nada é revogado nem girado, e o desfazer devolve a mesma conexão", async () => {
  const c = await cenario();
  const chave = (await as(c.env, c.ana.cookie, "POST", "/api/account/tokens", {})).data.token as string;
  const deBia = (await as(c.env, c.bia.cookie, "POST", "/api/account/tokens", {})).data.token as string;
  const antes = await conectar(c.env, c.ana.cookie);
  const tokens = (await antes.trocar(await antes.decidir())).data;
  assert.ok(tokens.refresh_token);
  const pendente = await conectar(c.env, c.ana.cookie);
  const comCodigo = await pendente.decidir();
  const p = await apagarAna(c);
  const vivos = () => um(c.env, "SELECT COUNT(*) AS n FROM mcp_token WHERE user_id = ? AND revoked_at IS NULL", c.uid).n;
  const n = vivos();
  for (const t of [chave, tokens.access_token]) { const r = await mcp(c.env, t, "ciclo_estado"); assert.deepEqual([r.status, r.data?.error?.data?.code], [423, CODIGO_CARENCIA], r.text); }
  bloqueada(await call(c.env, "POST", "/mcp/media", { bearer: chave, raw: new Uint8Array([137, 80, 78, 71]), ct: "image/png" }), "/mcp/media");
  for (const r of [await antes.renovar(tokens.refresh_token), await pendente.trocar(comCodigo)]) assert.deepEqual([r.status, r.data.error, r.data.code], [423, "temporarily_unavailable", CODIGO_CARENCIA], r.text);
  bloqueada(await (await conectar(c.env, p.cookie)).decidir(), "/oauth/decidir");
  assert.equal(vivos(), n, "nenhuma chave revogada");
  assert.equal((await mcp(c.env, deBia, "ciclo_estado")).status, 200);
  await desfazer(c, p);
  assert.equal((await mcp(c.env, chave, "ciclo_estado")).status, 200);
  const novo = await antes.renovar(tokens.refresh_token);
  assert.equal(novo.status, 200, novo.text);
});

test("entrar continua permitido; passkey nova e Google não entram na carência (nem com sessão do Google, nem com a passkey)", async () => {
  const c = await cenario({ GOOGLE_CLIENT_ID: "123-ficticio.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "segredo-ficticio" });
  const p = await apagarAna(c);
  for (const via of ["passkey", "google"]) {
    c.env.DB.raw.prepare("UPDATE sessions SET via = ?, reauth_via = ?, reauth_at = ? WHERE user_id = ?").run(via, via, Date.now(), c.uid);
    const h = { ...ip(), Cookie: p.cookie };
    bloqueada(await call(c.env, "POST", "/auth/register/options", { body: {}, headers: h }), `passkey nova (${via})`);
    bloqueada(await call(c.env, "POST", "/auth/google/inicio", { body: { intencao: "vincular" }, headers: h }), `Google (${via})`);
  }
  assert.equal(um(c.env, "SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?", c.uid).n, 1);
  assert.equal((await as(c.env, p.cookie, "POST", `${P}/${p.id}/desfazer`, {})).status, 403, "Google sozinho não desfaz");
  assert.equal((await call(c.env, "POST", "/auth/recover", { body: { codigo: c.ana.codigos![0] }, headers: ip() })).status, 200);
  const ck = (await entrar(c.env, c.ana.auth)).cookie;
  assert.equal((await call(c.env, "POST", "/auth/reauth/options", { body: {}, headers: { ...ip(), Cookie: ck } })).status, 200);
  assert.equal((await call(c.env, "POST", "/auth/logout", { body: {}, headers: { ...ip(), Cookie: ck } })).status, 200);
  await desfazer(c, { id: p.id, cookie: (await entrar(c.env, c.ana.auth)).cookie });
  assert.equal((await registrar(c.env, {}, { cookie: (await entrar(c.env, c.ana.auth)).cookie })).status, 201, "desfeito, volta a cadastrar");
});

test("confirmar categoria com a conta marcada no meio: 423 e o pedido não anda", async () => {
  const c = await cenario({ TITULAR_EXECUTOR: "1" });
  const cat = (await as(c.env, c.ana.cookie, "POST", P, { tipo: "eliminar_categoria", categoria: "comida" })).data.pedido.id as string;
  const real = c.env.DB.prepare.bind(c.env.DB);
  let feito = false;
  c.env.DB.prepare = (sql: string) => {
    if (!feito && sql.startsWith("UPDATE pedido_titular SET estado = ?3, codigo = ?4")) {
      feito = true;
      c.env.DB.raw.prepare("INSERT INTO pedido_titular (id, user_id, tipo, estado, criado_em, expira_em, confirmado_em, executar_em) VALUES ('outra-aba', ?, 'eliminar_conta', 'em_carencia', 1, 2, 3, ?)").run(c.uid, Date.now() + 86_400_000);
    }
    return real(sql);
  };
  bloqueada(await as(c.env, c.ana.cookie, "POST", `${P}/${cat}/confirmar`, { palavra: "apagar" }), "confirmar categoria");
  assert.equal(um(c.env, "SELECT estado FROM pedido_titular WHERE id = ?", cat).estado, "aguardando_confirmacao");
});

test("rotinas do Chat, treino esquecido e push pulam a conta bloqueada; a outra segue", async (t) => {
  const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const b64 = (b: ArrayBuffer) => Buffer.from(b).toString("base64url");
  const vapid = { VAPID_PUBLIC_KEY: b64(await crypto.subtle.exportKey("raw", par.publicKey)), VAPID_PRIVATE_KEY: (await crypto.subtle.exportKey("jwk", par.privateKey)).d! };
  const c = await cenario(vapid);
  const enviados: string[] = [];
  t.mock.method(globalThis, "fetch", async (u: string) => { enviados.push(String(u)); return new Response(null, { status: 201 }); });
  const agora = Date.now(), hora = new Date(agora - 3 * 3600e3).getUTCHours();
  const run = (sql: string, ...a: unknown[]) => c.env.DB.raw.prepare(sql).run(...a);
  await apagarAna(c);
  for (const [uid, tag] of [[c.uid, "ana"], [c.uidBia, "bia"]] as const) {
    run("INSERT INTO rotina_chat (user_id, rotina, ligada, hora, provedor, atualizado_em) VALUES (?, 'pedidos', 1, ?, 'anthropic', 1)", uid, hora);
    run("INSERT INTO session (user_id, id, date, plan, started_at) VALUES (?, ?, '2026-12-01', '{}', 1)", uid, `sessao-${tag}-ficticia`);
    run("INSERT INTO rest_timer (user_id, session_id, fire_at) VALUES (?, ?, ?)", uid, `sessao-${tag}-ficticia`, agora - 1000);
    run("INSERT INTO push_subscription (user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, 'x', 'y', 1)", uid, `https://web.push.apple.com/${tag}`);
  }
  assert.equal(await sendDueRests(c.env, agora), 1);
  assert.deepEqual(enviados, ["https://web.push.apple.com/bia"]);
  await rodarRotinas(c.env, agora);
  const rodou = (uid: string) => um(c.env, "SELECT ultima_dia AS d FROM rotina_chat WHERE user_id = ?", uid).d;
  assert.equal(rodou(c.uid), null);
  assert.ok(rodou(c.uidBia));
  await closeStaleSessions(c.env);
  const fechada = (uid: string) => um(c.env, "SELECT finished_at AS f FROM session WHERE user_id = ?", uid).f;
  assert.equal(fechada(c.uid), null);
  assert.ok(fechada(c.uidBia));
});

test("export do espelho: o token da conta bloqueada recebe 423 e nada sai", async () => {
  const c = await cenario();
  c.env.DB.raw.prepare("UPDATE user SET espelho_autorizado = 1 WHERE id = ?").run(c.uid);
  doDono(c.env, c.uid);
  const token = (await as(c.env, c.ana.cookie, "POST", "/api/account/espelho-token", {})).data.token as string;
  const puxar = () => call(c.env, "GET", "/api/espelho/export?lote=1", { bearer: token, headers: ip() });
  assert.equal((await puxar()).status, 200);
  const p = await apagarAna(c);
  bloqueada(await puxar(), "export do espelho");
  await desfazer(c, p);
  assert.equal((await puxar()).status, 200);
});

test("usuário de dev (local) segue a mesma trava", async () => {
  const env = makeEnv();
  const id = (await call(env, "POST", P, { user: "ana", body: { tipo: "eliminar_conta" } })).data.pedido.id;
  assert.equal((await call(env, "POST", `${P}/${id}/confirmar`, { user: "ana", body: { palavra: "apagar" } })).status, 200);
  bloqueada(await call(env, "GET", "/api/state?date=2026-12-22", { user: "ana" }), "dev");
});
