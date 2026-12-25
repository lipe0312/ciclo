// #311 O servidor diz o papel da conta no login, o 403 do /mcp é erro JSON-RPC e a releitura da cota é leve e não conta como
// atividade. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MSG_IA_CONTA_ADMIN } from "@ciclo/core";
import { newMcpToken } from "../src/auth.ts";
import { CATALOGO_ENVIOS, call } from "./fakes.ts";
import { cadastro, dono, entrar, envConta, ip, registrar, treino } from "./conta-helpers.ts";

const MIN = 60_000;

test("login, cadastro e código de recuperação dizem o papel da conta da sessão (o de cada uma, não o da outra)", async () => {
  const env = envConta();
  const t = await treino(env, "Bia Fictícia"); // t = conta de treino; t.admin = administração
  assert.equal(t.data.papel, "user", "cadastro por convite");
  assert.equal(t.admin.data.papel, "owner", "primeiro acesso");
  assert.equal((await entrar(env, t.auth)).data.papel, "user");
  assert.equal((await entrar(env, t.admin.auth)).data.papel, "owner");
  for (const [c, papel] of [[t, "user"], [t.admin, "owner"]] as const) {
    const r = await call(env, "POST", "/auth/recover", { body: { codigo: c.codigos![0] }, headers: ip() });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.data.papel, papel);
  }
});

test("403 da administração no /mcp é resposta JSON-RPC (id do pedido, código e a mensagem clara)", async () => {
  const env = envConta();
  const d = await dono(env, "Dona Fictícia");
  const uid = (await call(env, "GET", "/api/account", { user: d.cookie })).data.account.id as string;
  const tok = await newMcpToken();
  env.DB.raw.prepare("INSERT INTO mcp_token (id, user_id, hash, label, created_at, escopo) VALUES (?, ?, ?, 'x', ?, 'ler escrever')").run(tok.id, uid, tok.hash, Date.now());
  const casos = [
    [{ jsonrpc: "2.0", id: 7, method: "initialize" }, 7],
    [{ jsonrpc: "2.0", id: "abc", method: "tools/list" }, "abc"],
    [[{ jsonrpc: "2.0", id: 1, method: "tools/list" }], null],
    [{ jsonrpc: "2.0", id: { x: 1 }, method: "ping" }, null],
  ] as const;
  for (const [body, id] of casos) {
    const r = await call(env, "POST", "/mcp", { bearer: tok.token, body });
    assert.equal(r.status, 403, r.text);
    assert.deepEqual(r.data, { jsonrpc: "2.0", id, error: { code: -32003, message: MSG_IA_CONTA_ADMIN, data: { code: "conta_admin" } } });
  }
  const lixo = await call(env, "POST", "/mcp", { bearer: tok.token, raw: new TextEncoder().encode("{quebrado"), ct: "application/json" });
  assert.equal(lixo.status, 403, lixo.text);
  assert.equal(lixo.data.id, null);
});

const sessaoEUso = (env: any, uid: string) => ({
  sessao: env.DB.raw.prepare("SELECT MAX(last_seen_at) AS v FROM sessions WHERE user_id = ?").get(uid).v as number,
  conta: env.DB.raw.prepare("SELECT last_seen_at AS v FROM user WHERE id = ?").get(uid).v as number,
});

test("cota: leve (só o percentual), com Face ID, só para a administração, e não conta como atividade", async (t) => {
  const env = envConta();
  const c = await treino(env, "Bia Fictícia");
  const adm = c.admin.cookie;
  const uid = (await call(env, "GET", "/api/account", { user: adm })).data.account.id as string;

  const r = await call(env, "GET", "/api/account/cota", { user: adm });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(Object.keys(r.data), ["alertaEscritasPct"]);
  const outra = await call(env, "GET", "/api/account/cota", { user: c.cookie });
  assert.equal(outra.status, 403, outra.text);
  assert.equal(outra.data.code, "so_admin");

  const agora = Date.now();
  const antes = sessaoEUso(env, uid);
  t.mock.method(Date, "now", () => agora + 6 * MIN);
  const velha = await call(env, "GET", "/api/account/cota", { user: adm });
  assert.equal(velha.status, 403, velha.text);
  assert.equal(velha.data.code, "reauth", "o Face ID de 5 min vale como na lista");
  assert.deepEqual(sessaoEUso(env, uid), antes, "nem a sessão nem a conta andam");
  await call(env, "GET", "/api/account/people", { user: adm });
  assert.ok(sessaoEUso(env, uid).sessao > antes.sessao, "a lista segue contando como uso");
});

test("os outros recusados do /mcp (sem autorização, aceite e revisão) também voltam como JSON-RPC, com o status de antes", async () => {
  const env = envConta();
  const c = await treino(env, "Bia Fictícia");
  const uid = (await call(env, "GET", "/api/account", { user: c.cookie })).data.account.id as string;
  const tok = (await call(env, "POST", "/api/account/tokens", { user: c.cookie, body: { label: "Chat" } })).data.token as string;
  const rpc = () => call(env, "POST", "/mcp", { bearer: tok, body: { jsonrpc: "2.0", id: 9, method: "tools/list" } });
  const recusa = async (status: number, code: string) => {
    const r = await rpc();
    assert.equal(r.status, status, r.text);
    assert.deepEqual(Object.keys(r.data).sort(), ["error", "id", "jsonrpc"], code);
    assert.equal(r.data.jsonrpc, "2.0"); assert.equal(r.data.id, 9);
    assert.equal(r.data.error.code, -32003);
    assert.ok(typeof r.data.error.message === "string" && r.data.error.message.length > 10, "mensagem para a pessoa");
    assert.deepEqual(r.data.error.data, { code });
  };
  assert.equal((await rpc()).status, 200);
  (env as any).catalogoConsent = CATALOGO_ENVIOS; // textos publicados e ninguém aceitou o envio à própria IA
  await recusa(403, "sem_autorizacao");
  env.DB.raw.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES (?, 'privacidade', 'velha', ?)").run(uid, Date.now());
  await recusa(403, "aceite");
  env.DB.raw.prepare("UPDATE user SET em_revisao = 1 WHERE id = ?").run(uid);
  await recusa(423, "conta_revisao");
});

test("/api/account diz à administração se a conta já foi separada (só a dela); a conta de treino não recebe o campo", async () => {
  const env = envConta();
  const d = await dono(env, "Dona Fictícia");
  const conta = async (cookie: string) => (await call(env, "GET", "/api/account", { user: cookie })).data;
  assert.equal((await conta(d.cookie)).separada, false);
  const inv = await call(env, "POST", "/api/account/invites/admin", { user: d.cookie, body: { email: "adm.ficticia@exemplo.com", nome: "Administração" } });
  assert.equal(inv.status, 201, inv.text);
  const admin = await registrar(env, cadastro({ ...inv.data, email: "adm.ficticia@exemplo.com" }, "Admin Fictício"));
  assert.equal(admin.status, 201, JSON.stringify(admin.data));
  assert.equal((await conta(admin.cookie)).separada, true);
  assert.equal("separada" in (await conta(d.cookie)), false, "a conta que virou de treino");
});

test("recusado no /mcp: só lê o começo do corpo (8 KB); pedido maior sai com id null e o mesmo status", async () => {
  const env = envConta();
  const d = await dono(env, "Dona Fictícia");
  const uid = (await call(env, "GET", "/api/account", { user: d.cookie })).data.account.id as string;
  const tok = await newMcpToken();
  env.DB.raw.prepare("INSERT INTO mcp_token (id, user_id, hash, label, created_at, escopo) VALUES (?, ?, ?, 'x', ?, 'ler escrever')").run(tok.id, uid, tok.hash, Date.now());
  const pedido = (n: number) => call(env, "POST", "/mcp", { bearer: tok.token, body: { jsonrpc: "2.0", id: 5, method: "tools/call", params: { texto: "a".repeat(n) } } });
  assert.equal((await pedido(4 * 1024)).data.id, 5);
  const grande = await pedido(16 * 1024);
  assert.equal(grande.status, 403, grande.text);
  assert.equal(grande.data.id, null);
  assert.equal(grande.data.error.data.code, "conta_admin");
});
