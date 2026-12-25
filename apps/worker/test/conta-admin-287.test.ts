// #287 O cliente MCP/conector da conta de administração recebe uma mensagem clara (texto fixo, sem dado), não um erro genérico.
// A conta de treino segue igual: o mesmo pedido ao /mcp responde normalmente. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MSG_IA_CONTA_ADMIN } from "@ciclo/core";
import { newMcpToken } from "../src/auth.ts";
import { call, mcp } from "./fakes.ts";
import { DONO_EMAIL, contaPorConvite, dono, envConta } from "./conta-helpers.ts";

const uidDe = async (env: any, cookie: string) => (await call(env, "GET", "/api/account", { user: cookie })).data.account.id as string;
async function tokenDe(env: any, uid: string) {
  const tok = await newMcpToken();
  env.DB.raw.prepare("INSERT INTO mcp_token (id, user_id, hash, label, created_at, escopo) VALUES (?, ?, ?, 'x', ?, 'ler escrever')").run(tok.id, uid, tok.hash, Date.now());
  return tok.token;
}

test("MCP da conta de administração: 403 conta_admin com a mensagem clara (initialize, ferramenta e mídia), sem dado da conta", async () => {
  const env = envConta();
  const d = await dono(env, "Dona Fictícia");
  const tok = await tokenDe(env, await uidDe(env, d.cookie));
  const init = await call(env, "POST", "/mcp", { bearer: tok, body: { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "teste", version: "1" } } } });
  const ferramenta = await mcp(env, tok, "ciclo_estado");
  const midia = await call(env, "POST", "/mcp/media", { bearer: tok, raw: new Uint8Array([137, 80, 78, 71, 1]), ct: "image/png" });
  for (const [nome, r] of [["initialize", init], ["ferramenta", ferramenta], ["mídia", midia]] as const) {
    assert.equal(r.status, 403, `${nome}: ${r.text}`);
    // #311 no /mcp é erro JSON-RPC; o upload de mídia não é MCP e segue em JSON simples
    const erro = nome === "mídia" ? { code: r.data.code, message: r.data.error } : { code: r.data.error.data.code, message: r.data.error.message };
    assert.equal(erro.code, "conta_admin", nome);
    assert.equal(erro.message, MSG_IA_CONTA_ADMIN, `${nome}: mensagem clara, não genérica`);
    assert.ok(!r.text.includes(DONO_EMAIL) && !r.text.includes("Fictícia"), `${nome}: sem dado da conta`);
  }
});

test("isolamento: a conta de treino continua usando o MCP como antes", async () => {
  const env = envConta();
  const d = await dono(env, "Dona Fictícia");
  const bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  const tok = await tokenDe(env, await uidDe(env, bia.cookie));
  const r = await mcp(env, tok, "ciclo_estado");
  assert.equal(r.status, 200, r.text);
  assert.ok(!r.text.includes(MSG_IA_CONTA_ADMIN));
  const lista = await call(env, "POST", "/mcp", { bearer: tok, body: { jsonrpc: "2.0", id: 2, method: "tools/list" } });
  assert.equal(lista.status, 200, lista.text);
  assert.ok(lista.data.result.tools.length > 0);
});
