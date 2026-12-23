// #616 Direitos do titular: pedir, confirmar, expirar, desfazer e status por código (tabela 4.2 de docs/18). Contas fictícias.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CARENCIA_MS, soDia } from "@ciclo/core";
import { deleteAccount } from "../src/db.ts";
import { rodarTitular } from "../src/titular-executor.ts";
import { call, makeEnv } from "./fakes.ts";
import { contaPorConvite, dono, entrar, envConta, ip } from "./conta-helpers.ts";

const P = "/api/titular/pedidos";
const as = (env: any, cookie: string, method: string, path: string, body?: unknown) => call(env, method, path, { user: cookie, body, headers: ip() });
const todos = (env: any, sql: string, ...a: unknown[]) => env.DB.raw.prepare(sql).all(...a).map((r: any) => ({ ...r }));
const um = (env: any, sql: string, ...a: unknown[]) => todos(env, sql, ...a)[0];
const pedido = (env: any, id: string) => um(env, "SELECT * FROM pedido_titular WHERE id = ?", id);
const uidDe = async (env: any, cookie: string) => (await as(env, cookie, "GET", "/api/account")).data.account.id as string;
const sessoes = (env: any, uid: string) => um(env, "SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?", uid).n as number;
const faceIdHa = (env: any, uid: string, ms: number) => env.DB.raw.prepare("UPDATE sessions SET reauth_at = ? WHERE user_id = ?").run(Date.now() - ms, uid);
const status = (env: any, codigo: unknown, o: { headers?: Record<string, string> } = {}) => call(env, "POST", "/api/titular/status", { body: { codigo }, headers: o.headers ?? ip() });
const conta = { tipo: "eliminar_conta" }, treinos = { tipo: "eliminar_categoria", categoria: "treinos" };
/** Roda `fn` uma vez, logo depois da primeira leitura ou escrita avulsa cujo SQL casa (outra requisição entrando no meio). */
function depoisDe(env: any, re: RegExp, fn: () => void) {
  const real = env.DB.prepare;
  let feito = false;
  const espiar = (s: any) => {
    const bind = s.bind.bind(s);
    s.bind = (...a: unknown[]) => espiar(bind(...a));
    for (const m of ["first", "run", "all"]) { const f = s[m].bind(s); s[m] = async (...x: unknown[]) => { const r = await f(...x); if (!feito) { feito = true; fn(); } return r; }; }
    return s;
  };
  env.DB.prepare = (sql: string) => (re.test(sql) ? espiar(real(sql)) : real(sql));
}
const via = (env: any, uid: string, v: string) => env.DB.raw.prepare("UPDATE sessions SET reauth_via = ?, reauth_at = ? WHERE user_id = ?").run(v, Date.now(), uid);

async function cenario() {
  const env = envConta(), d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia"), bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  return { env, d, ana, bia, uid: await uidDe(env, ana.cookie), uidBia: await uidDe(env, bia.cookie) };
}
/** Pede e confirma a eliminação da conta da Ana (Face ID de agora, do cadastro). */
async function emCarencia() {
  const c = await cenario();
  const id = (await as(c.env, c.ana.cookie, "POST", P, conta)).data.pedido.id as string;
  const r = await as(c.env, c.ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" });
  assert.equal(r.status, 200, r.text);
  return { ...c, id, r, codigo: r.data.pedido.codigo as string };
}

test("pedir: cria um, o segundo devolve o primeiro, outra conta não vê, nada da conta muda", async () => {
  const { env, ana, bia, uid } = await cenario();
  const antes = sessoes(env, uid);
  const a = await as(env, ana.cookie, "POST", P, conta);
  assert.equal(a.status, 201, a.text);
  assert.equal(a.data.pedido.estado, "aguardando_confirmacao");
  assert.equal(a.data.pedido.expiraEm - a.data.pedido.criadoEm, 10 * 60_000);
  assert.equal(a.data.pedido.codigo, null, "código só depois de confirmar");
  const b = await as(env, ana.cookie, "POST", P, conta);
  assert.equal(b.status, 200);
  assert.equal(b.data.pedido.id, a.data.pedido.id);
  assert.equal(um(env, "SELECT COUNT(*) AS n FROM pedido_titular").n, 1);
  assert.deepEqual((await as(env, bia.cookie, "GET", P)).data.pedidos, []);
  assert.deepEqual((await as(env, ana.cookie, "GET", P)).data.pedidos.map((p: any) => p.id), [a.data.pedido.id]);
  assert.equal(sessoes(env, uid), antes);
});

test("pedir: tipo e categoria validados; categoria não repete o pedido ativo dela", async () => {
  const { env, ana } = await cenario();
  for (const body of [{}, { tipo: "x" }, { tipo: "eliminar_categoria" }, { tipo: "eliminar_categoria", categoria: "conta" }]) {
    assert.equal((await as(env, ana.cookie, "POST", P, body)).status, 400, JSON.stringify(body));
  }
  const a = (await as(env, ana.cookie, "POST", P, treinos)).data.pedido;
  assert.equal((await as(env, ana.cookie, "POST", P, treinos)).data.pedido.id, a.id);
  const c = (await as(env, ana.cookie, "POST", P, { tipo: "eliminar_categoria", categoria: "comida" })).data.pedido;
  assert.notEqual(c.id, a.id);
  assert.equal((await as(env, ana.cookie, "POST", P, conta)).data.pedido.categoria, null);
});

test("a dona com outras contas recebe 409 ao pedir e ao confirmar (conta que nasce no meio)", async () => {
  const { env, d } = await cenario();
  const r = await as(env, d.cookie, "POST", P, conta);
  assert.equal(r.status, 409);
  assert.equal(r.data.code, "dona_com_contas");
  const e = makeEnv(); // usuário de dev, promovido a dona depois de ter o pedido criado sozinha no app
  const p = (await call(e, "POST", P, { user: "dona", body: conta })).data.pedido;
  e.DB.raw.exec("UPDATE user SET role = 'owner'");
  await call(e, "GET", "/api/account", { user: "outra" });
  const c = await call(e, "POST", `${P}/${p.id}/confirmar`, { user: "dona", body: { palavra: "apagar" } });
  assert.equal(c.status, 409, c.text);
  assert.equal(c.data.code, "dona_com_contas");
  assert.equal(pedido(e, p.id).estado, "aguardando_confirmacao");
});

test("expira em 10 min: confirmar depois → 410, nada mudou na conta", async () => {
  const { env, ana, uid } = await cenario();
  const id = (await as(env, ana.cookie, "POST", P, conta)).data.pedido.id;
  env.DB.raw.prepare("UPDATE pedido_titular SET expira_em = ? WHERE id = ?").run(Date.now(), id);
  assert.equal((await as(env, ana.cookie, "GET", P)).data.pedidos[0].estado, "expirado");
  const r = await as(env, ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" });
  assert.equal(r.status, 410, r.text);
  assert.equal(pedido(env, id).estado, "expirado");
  assert.ok(sessoes(env, uid) > 0);
  assert.equal((await as(env, ana.cookie, "POST", P, conta)).status, 201, "reabrir é criar outro");
});

test("confirmar: Face ID de mais de 60 s → 403; palavra errada → 400; continua aguardando", async () => {
  const { env, ana, uid } = await cenario();
  const id = (await as(env, ana.cookie, "POST", P, conta)).data.pedido.id;
  faceIdHa(env, uid, 61_000);
  const r = await as(env, ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" });
  assert.equal(r.status, 403);
  assert.equal(r.data.code, "reauth");
  faceIdHa(env, uid, 0);
  assert.equal((await as(env, ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "sim" })).status, 400);
  assert.equal(pedido(env, id).estado, "aguardando_confirmacao");
});

test("confirmar a conta: carência de 7 dias, código de 128 bits, todas as sessões dela saem e nada é apagado", async () => {
  const c = await cenario();
  const outra = await entrar(c.env, c.ana.auth);
  assert.equal(sessoes(c.env, c.uid), 2);
  const id = (await as(c.env, c.ana.cookie, "POST", P, conta)).data.pedido.id;
  const r = await as(c.env, c.ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "APAGAR" });
  assert.equal(r.status, 200, r.text);
  const p = pedido(c.env, id);
  assert.equal(p.estado, "em_carencia");
  assert.equal(p.executar_em - p.confirmado_em, CARENCIA_MS);
  assert.match(p.codigo, /^[0-9a-f]{32}$/);
  assert.equal(r.data.pedido.codigo, p.codigo);
  assert.equal(r.data.pedido.executarEm, p.executar_em);
  assert.match(r.headers.get("set-cookie") ?? "", /__Host-ciclo=;.*Max-Age=0/);
  assert.equal(sessoes(c.env, c.uid), 0);
  assert.equal((await as(c.env, outra.cookie, "GET", "/api/account")).status, 401);
  assert.ok(sessoes(c.env, c.uidBia) > 0, "a sessão da outra conta fica");
  assert.deepEqual(um(c.env, "SELECT deleted_at FROM user WHERE id = ?", c.uid), { deleted_at: null }, "não reutiliza deleted_at");
  assert.equal((await entrar(c.env, c.ana.auth)).status, 200, "entrar continua permitido");
});

test("duplo toque: só uma transição", async () => {
  const env = makeEnv();
  const id = (await call(env, "POST", P, { user: "ana", body: conta })).data.pedido.id;
  const ok = () => call(env, "POST", `${P}/${id}/confirmar`, { user: "ana", body: { palavra: "apagar" } });
  const rs = await Promise.all([ok(), ok()]);
  assert.deepEqual(rs.map((r) => r.status).sort(), [200, 409]);
  assert.equal((await ok()).status, 423, "#617 já em carência: nem repetir a confirmação");
});

test("confirmar categoria: apaga na hora, sem carência, sem código e sem derrubar a sessão", async () => {
  const { env, ana, uid } = await cenario();
  env.TITULAR_EXECUTOR = "1"; // #618 sem executor ligado, a categoria é recusada (503)
  const id = (await as(env, ana.cookie, "POST", P, treinos)).data.pedido.id;
  const r = await as(env, ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" });
  assert.equal(r.status, 200, r.text);
  const p = pedido(env, id);
  assert.deepEqual([p.estado, p.codigo], ["comprovado", null]);
  assert.ok(sessoes(env, uid) > 0);
  assert.equal(r.headers.get("set-cookie"), null);
  assert.equal((await as(env, ana.cookie, "POST", `${P}/${id}/desfazer`, {})).status, 409);
});

test("isolamento: a conta B não confirma nem desfaz o pedido da A (404)", async () => {
  const c = await cenario();
  const id = (await as(c.env, c.ana.cookie, "POST", P, conta)).data.pedido.id;
  assert.equal((await as(c.env, c.bia.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" })).status, 404);
  assert.equal(pedido(c.env, id).estado, "aguardando_confirmacao");
  await as(c.env, c.ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" });
  assert.equal((await as(c.env, c.bia.cookie, "POST", `${P}/${id}/desfazer`, {})).status, 404);
  assert.equal(pedido(c.env, id).estado, "em_carencia");
  assert.ok(sessoes(c.env, c.uidBia) > 0);
});

test("desfazer: passkey recente; fica cancelado, sem user_id e com as datas só no dia", async () => {
  const c = await emCarencia();
  const ck = (await entrar(c.env, c.ana.auth)).cookie;
  faceIdHa(c.env, c.uid, 6 * 60_000);
  const velho = await as(c.env, ck, "POST", `${P}/${c.id}/desfazer`, {});
  assert.deepEqual([velho.status, velho.data.code], [403, "reauth"]);
  faceIdHa(c.env, c.uid, 0);
  const r = await as(c.env, ck, "POST", `${P}/${c.id}/desfazer`, {});
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.data.pedido.estado, r.data.pedido.codigo], ["cancelado", c.codigo], "a tela mostra o código na hora (o registro já saiu da pessoa)");
  const p = pedido(c.env, c.id);
  assert.equal(p.user_id, null);
  for (const k of ["criado_em", "expira_em", "confirmado_em", "executar_em", "encerrado_em"]) assert.equal((p[k] - 3 * 3600e3) % 86_400_000, 0, k);
  const de_novo = await as(c.env, ck, "POST", `${P}/${c.id}/desfazer`, {});
  assert.deepEqual([de_novo.status, de_novo.data.pedido?.estado], [200, "cancelado"], "toque repetido");
  c.env.DB.raw.prepare("UPDATE auth_challenge SET expires_at = 1 WHERE id = ?").run(`titular:${c.id}`);
  assert.equal((await as(c.env, ck, "POST", `${P}/${c.id}/desfazer`, {})).status, 404, "passada a janela, já não é de ninguém");
  assert.equal((await as(c.env, ck, "POST", P, conta)).status, 201, "pode pedir de novo");
});

test("desfazer: sessão do Google → 403; sessão aberta por código de recuperação → 200", async () => {
  const c = await emCarencia();
  const ck = (await entrar(c.env, c.ana.auth)).cookie;
  c.env.DB.raw.prepare("UPDATE sessions SET via = 'google', reauth_via = 'google' WHERE user_id = ?").run(c.uid);
  assert.equal((await as(c.env, ck, "POST", `${P}/${c.id}/desfazer`, {})).status, 403);
  const rec = await call(c.env, "POST", "/auth/recover", { body: { codigo: c.ana.codigos![0] }, headers: ip() });
  assert.equal(rec.status, 200, rec.text);
  const cookie = (rec.headers.get("set-cookie") ?? "").split(";")[0];
  assert.equal((await as(c.env, cookie, "POST", `${P}/${c.id}/desfazer`, {})).status, 200);
});

test("desfazer vale com o prazo vencido enquanto ninguém reivindicou; depois de o executor começar → 409", async () => {
  for (const [mexer, status] of [["executar_em = 1", 200], ["estado = 'executando'", 409]] as const) {
    const c = await emCarencia();
    const ck = (await entrar(c.env, c.ana.auth)).cookie;
    c.env.DB.raw.prepare(`UPDATE pedido_titular SET ${mexer} WHERE id = ?`).run(c.id);
    const r = await as(c.env, ck, "POST", `${P}/${c.id}/desfazer`, {});
    assert.deepEqual([r.status, r.data.code], [status, status === 409 ? "sem_volta" : undefined], mexer);
    assert.equal(pedido(c.env, c.id).estado, status === 200 ? "cancelado" : "executando");
  }
});

test("status por código: sem login, só estado e dia; inexistente, inválido e vencido respondem igual", async () => {
  const c = await emCarencia();
  const nada = { estado: null, dia: null };
  const r = await status(c.env, c.codigo.toUpperCase());
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.estado, "em_carencia");
  assert.match(r.data.dia, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(Object.keys(r.data).sort(), ["dia", "estado"]);
  for (const x of ["0".repeat(32), "abc", "", null, 7]) assert.deepEqual((await status(c.env, x)).data, nada, String(x));
  assert.equal((await status(c.env, c.codigo, { headers: { ...ip(), Origin: "https://outra.exemplo.com" } })).status, 403);
  const ck = (await entrar(c.env, c.ana.auth)).cookie;
  await as(c.env, ck, "POST", `${P}/${c.id}/desfazer`, {});
  assert.equal((await status(c.env, c.codigo)).data.estado, "cancelado");
  c.env.DB.raw.prepare("UPDATE pedido_titular SET encerrado_em = 1 WHERE id = ?").run(c.id);
  assert.deepEqual((await status(c.env, c.codigo)).data, nada, "passados 90 dias");
});

test("status por código: limite de tentativas por origem", async () => {
  const env = makeEnv(), h = ip();
  let r = await status(env, "0".repeat(32), { headers: h });
  for (let i = 0; i < 40 && r.status === 200; i++) r = await status(env, "0".repeat(32), { headers: h });
  assert.equal(r.status, 429);
  assert.ok(r.headers.get("Retry-After"));
  assert.ok(!JSON.stringify(todos(env, "SELECT key FROM auth_rate_limit")).includes(h["CF-Connecting-IP"]), "só o HMAC do IP");
});

test("prova sem dado pessoal: só as colunas da §4.4 e nenhum valor da pessoa", async () => {
  const c = await emCarencia();
  assert.deepEqual(todos(c.env, "SELECT name FROM pragma_table_info('pedido_titular')").map((x: any) => x.name).sort(),
    ["categoria", "codigo", "confirmado_em", "contagens", "criado_em", "desfazendo", "encerrado_em", "estado", "executar_em", "expira_em", "id", "origem", "prova", "recebido_em", "reservado_ate", "respondido_em", "tentativas", "tipo", "user_id", "verificacao"]);
  assert.deepEqual(todos(c.env, "SELECT * FROM pragma_foreign_key_list('pedido_titular')"), [], "sem FK para user");
  const linha = JSON.stringify(pedido(c.env, c.id));
  for (const x of ["@", "Fict", "10.0."]) assert.ok(!linha.includes(x), x);
});

test("apagar a conta desliga o registro do pedido (e não mexe no que o executor ainda vai verificar)", async () => {
  const c = await cenario();
  const cat = (await as(c.env, c.ana.cookie, "POST", P, treinos)).data.pedido.id;
  const daBia = (await as(c.env, c.bia.cookie, "POST", P, treinos)).data.pedido.id;
  const exec = (await as(c.env, c.ana.cookie, "POST", P, conta)).data.pedido.id;
  c.env.DB.raw.prepare("UPDATE pedido_titular SET estado = 'executando' WHERE id = ?").run(exec);
  assert.equal(await deleteAccount(c.env, c.uid), true);
  assert.equal(pedido(c.env, cat).user_id, null);
  assert.deepEqual([pedido(c.env, exec).estado, pedido(c.env, exec).user_id], ["executado", c.uid], "o executor zera em comprovado");
  assert.equal(pedido(c.env, daBia).user_id, c.uidBia);
});

test("DELETE /api/account (rota antiga) não apaga na hora: pede e confirma a eliminação, com Face ID de 60 s", async () => {
  const { env, ana, uid } = await cenario();
  faceIdHa(env, uid, 61_000);
  assert.equal((await as(env, ana.cookie, "DELETE", "/api/account", { confirm: "APAGAR" })).data.code, "reauth");
  assert.equal(um(env, "SELECT COUNT(*) AS n FROM pedido_titular").n, 0);
  faceIdHa(env, uid, 0);
  const r = await as(env, ana.cookie, "DELETE", "/api/account", { confirm: "APAGAR" });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.pedido.estado, "em_carencia");
  assert.equal(um(env, "SELECT COUNT(*) AS n FROM user WHERE id = ?", uid).n, 1);
  assert.equal(sessoes(env, uid), 0);
});

test("confirmar funciona sem aceitar os termos novos (LGPD: apagar não depende de aceite)", async () => {
  const { env, ana, uid } = await cenario();
  env.DB.raw.prepare("DELETE FROM consent WHERE user_id = ?").run(uid);
  assert.equal((await as(env, ana.cookie, "GET", "/api/state?date=2026-12-22")).data.code, "aceite");
  const id = (await as(env, ana.cookie, "POST", P, conta)).data.pedido.id;
  assert.equal((await as(env, ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" })).status, 200);
});

// ---- revisão (segurança, LGPD e Codex) ----
test("confirmar sem passkey (Google ou código de recuperação) → 403 com o que fazer, na conta e na categoria", async () => {
  const { env, ana, uid } = await cenario();
  for (const body of [conta, treinos]) {
    const id = (await as(env, ana.cookie, "POST", P, body)).data.pedido.id;
    for (const v of ["google", "recuperacao"]) {
      via(env, uid, v);
      const r = await as(env, ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" });
      assert.deepEqual([r.status, r.data.code], [403, "reauth"], `${v} ${body.tipo}`);
      assert.equal((await as(env, ana.cookie, "DELETE", "/api/account", { confirm: "APAGAR" })).status, 403);
    }
    assert.equal(pedido(env, id).estado, "aguardando_confirmacao");
  }
  env.DB.raw.prepare("DELETE FROM passkeys WHERE user_id = ?").run(uid);
  via(env, uid, "google");
  const sem = await as(env, ana.cookie, "DELETE", "/api/account", { confirm: "APAGAR" });
  assert.deepEqual([sem.status, sem.data.code], [403, "sem_passkey"]);
  assert.match(sem.data.error, /passkey.*Segurança.*Privacidade/);
});

test("desfazer que leu 'aguardando' não cancela o pedido confirmado no meio", async () => {
  const { env, ana } = await cenario();
  const id = (await as(env, ana.cookie, "POST", P, conta)).data.pedido.id;
  depoisDe(env, /FROM pedido_titular WHERE id = \?1 AND user_id = \?2/, () =>
    env.DB.raw.prepare("UPDATE pedido_titular SET estado = 'em_carencia', confirmado_em = ?, executar_em = ? WHERE id = ?").run(Date.now(), Date.now() + CARENCIA_MS, id));
  const r = await as(env, ana.cookie, "POST", `${P}/${id}/desfazer`, {});
  assert.deepEqual([r.status, r.data.code], [409, "nada_a_desfazer"]);
  assert.equal(pedido(env, id).estado, "em_carencia");
});

test("dois desfazer ao mesmo tempo: os dois têm sucesso, uma só transição; a outra conta segue no 404", async () => {
  const c = await emCarencia();
  const ck = (await entrar(c.env, c.ana.auth)).cookie;
  const um_ = () => as(c.env, ck, "POST", `${P}/${c.id}/desfazer`, {});
  const rs = await Promise.all([um_(), um_()]);
  assert.deepEqual(rs.map((r) => r.status), [200, 200], rs.map((r) => r.text).join());
  assert.deepEqual(rs.map((r) => r.data.pedido.codigo), [c.codigo, c.codigo]);
  const bia = await as(c.env, c.bia.cookie, "POST", `${P}/${c.id}/desfazer`, {});
  assert.equal(bia.status, 404);
  assert.ok(!bia.text.includes(c.codigo));
});

test("a administração que entrou por código de recuperação vê e desfaz o próprio pedido (e mais nada)", async () => {
  const env = envConta(), d = await dono(env), uid = await uidDe(env, d.cookie);
  const id = (await as(env, d.cookie, "POST", P, conta)).data.pedido.id;
  assert.equal((await as(env, d.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" })).status, 200);
  env.DB.raw.prepare("DELETE FROM passkeys WHERE user_id = ?").run(uid); // perdeu a passkey
  const rec = await call(env, "POST", "/auth/recover", { body: { codigo: d.codigos![0] }, headers: ip() });
  assert.equal(rec.status, 200, rec.text);
  const ck = (rec.headers.get("set-cookie") ?? "").split(";")[0];
  assert.equal((await as(env, ck, "GET", "/api/account")).data.code, "admin_passkey", "o resto continua só com passkey");
  assert.equal((await as(env, ck, "POST", P, conta)).data.code, "conta_em_carencia"); // #617
  assert.deepEqual((await as(env, ck, "GET", P)).data.pedidos.map((p: any) => p.id), [id]);
  env.DB.raw.prepare("UPDATE sessions SET via = 'google', reauth_via = 'google' WHERE user_id = ?").run(uid);
  assert.equal((await as(env, ck, "POST", `${P}/${id}/desfazer`, {})).status, 403, "Google não");
  env.DB.raw.prepare("UPDATE sessions SET via = 'recuperacao', reauth_via = 'recuperacao' WHERE user_id = ?").run(uid);
  const r = await as(env, ck, "POST", `${P}/${id}/desfazer`, {});
  assert.equal(r.status, 200, r.text);
  assert.equal(pedido(env, id).estado, "cancelado");
});

test("pedir: o pedido ativo some entre o INSERT e o SELECT → cria outro, sem 500", async () => {
  const { env, ana } = await cenario();
  depoisDe(env, /INSERT INTO pedido_titular/, () => env.DB.raw.exec("DELETE FROM pedido_titular"));
  const r = await as(env, ana.cookie, "POST", P, treinos);
  assert.ok(r.status === 200 || r.status === 201, r.text);
  assert.equal(pedido(env, r.data.pedido.id).estado, "aguardando_confirmacao");
});

test("corpo null ou que não é objeto → 400 (pedir, confirmar, desfazer, status e a rota antiga)", async () => {
  const c = await cenario();
  const id = (await as(c.env, c.ana.cookie, "POST", P, conta)).data.pedido.id as string;
  const tentar = async (rotas: readonly (readonly [string, string])[], cookie: string) => {
    for (const body of [null, [], "x", 7]) {
      for (const [m, path] of rotas) {
        const r = await as(c.env, cookie, m, path, body);
        assert.equal(r.status, 400, `${m} ${path} ${JSON.stringify(body)}: ${r.status}`);
      }
      assert.equal((await call(c.env, "POST", "/api/titular/status", { body, headers: ip() })).status, 400, JSON.stringify(body));
    }
  };
  await tentar([["POST", P], ["POST", `${P}/${id}/confirmar`], ["DELETE", "/api/account"]], c.ana.cookie);
  assert.equal((await as(c.env, c.ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" })).status, 200);
  // #617 na carência, só o desfazer segue aceitando corpo
  await tentar([["POST", `${P}/${id}/desfazer`]], (await entrar(c.env, c.ana.auth)).cookie);
  assert.equal(pedido(c.env, id).estado, "em_carencia");
});

test("conta expirada: sai da pessoa, datas só no dia e encerrado_em no dia do vencimento (não no da volta)", async () => {
  const { env, ana, uid } = await cenario();
  const id = (await as(env, ana.cookie, "POST", P, conta)).data.pedido.id;
  const cat = (await as(env, ana.cookie, "POST", P, treinos)).data.pedido.id;
  const venceu = Date.now() - 3 * 86_400_000;
  env.DB.raw.prepare("UPDATE pedido_titular SET criado_em = ?, expira_em = ?").run(venceu - 600_000, venceu);
  assert.equal((await as(env, ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" })).status, 410);
  const p = pedido(env, id);
  assert.deepEqual([p.estado, p.user_id], ["expirado", null]);
  assert.deepEqual([p.criado_em, p.expira_em, p.encerrado_em], [soDia(venceu - 600_000), soDia(venceu), soDia(venceu)]);
  const q = pedido(env, cat);
  assert.deepEqual([q.estado, q.user_id, q.encerrado_em, q.expira_em], ["expirado", uid, soDia(venceu), soDia(venceu)], "categoria fica em Meus pedidos");
});

test("apagar a conta encerra os pedidos de categoria em aberto: nenhuma linha órfã sem fim", async () => {
  const c = await cenario();
  const aberto = (await as(c.env, c.ana.cookie, "POST", P, treinos)).data.pedido.id;
  const rodando = (await as(c.env, c.ana.cookie, "POST", P, { tipo: "eliminar_categoria", categoria: "comida" })).data.pedido.id;
  c.env.DB.raw.prepare("UPDATE pedido_titular SET estado = 'executando', confirmado_em = ?, executar_em = ? WHERE id = ?").run(Date.now(), Date.now(), rodando); // na fila
  const daConta = (await as(c.env, c.ana.cookie, "POST", P, conta)).data.pedido.id;
  assert.equal((await as(c.env, c.ana.cookie, "POST", `${P}/${daConta}/confirmar`, { palavra: "apagar" })).status, 200);
  assert.equal(await deleteAccount(c.env, c.uid), true);
  const hoje = soDia(Date.now());
  const a = pedido(c.env, aberto);
  assert.deepEqual([a.estado, a.user_id, a.encerrado_em], ["expirado", null, hoje]);
  for (const id of [rodando, daConta]) assert.deepEqual([pedido(c.env, id).estado, pedido(c.env, id).user_id], ["executado", c.uid], "#618 sem verificação ninguém é comprovado");
  assert.equal(await rodarTitular({ ...c.env, TITULAR_EXECUTOR: "1" }, Date.now()), 2);
  for (const id of [rodando, daConta]) {
    const p = pedido(c.env, id);
    assert.deepEqual([p.estado, p.user_id, p.encerrado_em, p.verificacao], ["comprovado", null, hoje, "ok"]);
    for (const k of ["criado_em", "expira_em", "confirmado_em", "executar_em"]) if (p[k] != null) assert.equal(p[k], soDia(p[k]), k);
  }
});

test("canário: nome, e-mail, IP e a palavra digitada não vão para nenhum log das rotas", async (t) => {
  const logs: string[] = [];
  for (const m of ["log", "warn", "error", "info", "debug"] as const) t.mock.method(console, m, (...a: unknown[]) => { logs.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : JSON.stringify(x))).join(" ")); });
  const env = envConta(), d = await dono(env), ana = await contaPorConvite(env, d.cookie, "Canaria Ficticia");
  const uid = await uidDe(env, ana.cookie);
  const email = um(env, "SELECT email FROM user WHERE id = ?", uid).email as string;
  const h = { "CF-Connecting-IP": "203.0.113.77" }, PALAVRA = "palavra-canario";
  const ped = (body?: unknown, path = P, cookie = ana.cookie) => call(env, "POST", path, { user: cookie, body, headers: h });
  const id = (await ped(conta)).data.pedido.id;
  await ped({ palavra: PALAVRA }, `${P}/${id}/confirmar`);
  await ped(null, `${P}/${id}/confirmar`);
  await ped({ tipo: PALAVRA });
  await ped({ codigo: PALAVRA }, "/api/titular/status", "");
  const real = env.DB.prepare;
  env.DB.prepare = (sql: string) => { if (/pedido_titular/.test(sql)) throw new Error("falha fictícia do banco"); return real(sql); };
  assert.equal((await ped(conta)).status, 500, "o caminho que loga");
  assert.equal((await ped({ codigo: "0".repeat(32) }, "/api/titular/status", "")).status, 500);
  env.DB.prepare = real;
  assert.ok(logs.length > 0);
  for (const x of ["Canaria", email, "203.0.113.77", PALAVRA, uid]) assert.ok(!logs.join("\n").includes(x), `vazou ${x}`);
});
