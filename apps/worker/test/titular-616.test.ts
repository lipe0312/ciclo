// #616 Direitos do titular: pedir, confirmar, expirar, desfazer e status por código (tabela 4.2 de docs/18). Contas fictícias.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CARENCIA_MS } from "@ciclo/core";
import { deleteAccount } from "../src/db.ts";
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
  assert.equal((await ok()).status, 409);
});

test("confirmar categoria: vai a executando, sem carência, sem código e sem derrubar a sessão", async () => {
  const { env, ana, uid } = await cenario();
  const id = (await as(env, ana.cookie, "POST", P, treinos)).data.pedido.id;
  const r = await as(env, ana.cookie, "POST", `${P}/${id}/confirmar`, { palavra: "apagar" });
  assert.equal(r.status, 200, r.text);
  const p = pedido(env, id);
  assert.deepEqual([p.estado, p.codigo, p.executar_em === p.confirmado_em], ["executando", null, true]);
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
  assert.equal(r.data.pedido.estado, "cancelado");
  const p = pedido(c.env, c.id);
  assert.equal(p.user_id, null);
  for (const k of ["criado_em", "expira_em", "confirmado_em", "executar_em", "encerrado_em"]) assert.equal((p[k] - 3 * 3600e3) % 86_400_000, 0, k);
  assert.equal((await as(c.env, ck, "POST", `${P}/${c.id}/desfazer`, {})).status, 404, "já não é de ninguém");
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

test("desfazer depois do prazo, ou depois de o executor reivindicar → 409", async () => {
  for (const mexer of ["executar_em = 1", "estado = 'executando'"]) {
    const c = await emCarencia();
    const ck = (await entrar(c.env, c.ana.auth)).cookie;
    c.env.DB.raw.prepare(`UPDATE pedido_titular SET ${mexer} WHERE id = ?`).run(c.id);
    const r = await as(c.env, ck, "POST", `${P}/${c.id}/desfazer`, {});
    assert.deepEqual([r.status, r.data.code], [409, "sem_volta"], mexer);
    assert.notEqual(pedido(c.env, c.id).estado, "cancelado");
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
    ["categoria", "codigo", "confirmado_em", "contagens", "criado_em", "encerrado_em", "estado", "executar_em", "expira_em", "id", "tentativas", "tipo", "user_id", "verificacao"]);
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
  assert.equal(pedido(c.env, exec).user_id, c.uid, "a #618 zera em comprovado");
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
