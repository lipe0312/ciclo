// #388 Sua IA: plano mínimo de cada IA (vem da tabela), a mensagem "Mande para a sua IA" (a URL vem da origem configurada) e
// qual IA recebe a mensagem.
import { test } from "node:test";
import assert from "node:assert/strict";
import { IA_IDS, PROVEDORES_IA_APP, iaParaMandar, mcpUrl, mensagemMandarIa, planoMinimoIa } from "../src/index.ts";
import type { PerfilIa } from "../src/index.ts";

test("toda IA da tabela tem plano mínimo escrito, e ele bate com as células", () => {
  for (const id of IA_IDS) assert.ok(planoMinimoIa(id).trim().length > 10, id);
  // o Claude grátis aceita conector; o ChatGPT grátis não (a célula manda para a alternativa)
  assert.match(planoMinimoIa("claude"), /^Grátis/);
  assert.equal(PROVEDORES_IA_APP.claude.celulas.gratis.caminho, "conector");
  assert.match(planoMinimoIa("chatgpt"), /^Pago \(Plus\)/);
  assert.equal(PROVEDORES_IA_APP.chatgpt.celulas.gratis.caminho, "sugerir_alternativa");
  assert.match(planoMinimoIa("gemini"), /^Grátis/);
  assert.equal(PROVEDORES_IA_APP.gemini.celulas.gratis.caminho, "chave");
});

test("a mensagem usa a URL da origem configurada (duas origens, duas URLs)", () => {
  const a = mensagemMandarIa(mcpUrl("https://a.exemplo.workers.dev"));
  const b = mensagemMandarIa(mcpUrl("https://b.exemplo.workers.dev/"));
  assert.ok(a.includes("https://a.exemplo.workers.dev/mcp") && !a.includes("b.exemplo"));
  assert.ok(b.includes("https://b.exemplo.workers.dev/mcp") && !b.includes("a.exemplo"));
  assert.ok(a.includes("Ciclo"), "nomeia o conector");
  assert.match(a, /me avise/i, "a IA avisa se não conseguir conectar");
  assert.ok(a.length < 1500, "cabe na URL de abrir a IA");
});

test("quem recebe a mensagem: a principal que aceita conector; senão o Claude", () => {
  const ia = (principal: string, ...usa: [string, string[]][]) => ({ usa: usa.map(([provedor, acesso]) => ({ provedor, acesso })), principal }) as PerfilIa;
  assert.equal(iaParaMandar(undefined), "claude");
  assert.equal(iaParaMandar({ usa: [] }), "claude");
  assert.equal(iaParaMandar(ia("chatgpt", ["chatgpt", ["assinatura"]])), "chatgpt");
  assert.equal(iaParaMandar(ia("chatgpt", ["chatgpt", ["gratis"]])), "claude");
  assert.equal(iaParaMandar(ia("gemini", ["gemini", ["gratis"]])), "claude");
  assert.equal(iaParaMandar(ia("gemini", ["gemini", ["gratis"]], ["chatgpt", ["assinatura"]])), "chatgpt");
});
