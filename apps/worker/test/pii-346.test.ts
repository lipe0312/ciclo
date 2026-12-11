// #346 O caminho da IA (limpador.ia: resposta do pedido, chat, cérebro) passa pela mesma regra da suspeita: nome de terceiro
// que a IA devolve vira "[nome removido]" e não chega ao D1, sem 422. A mensagem 422 cobre os formatos da suspeita. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv, mcp } from "./fakes.ts";
import { MSG_SUSPEITO, limpadorDe } from "../src/texto-livre.ts";
import { HttpError } from "../src/http.ts";

const ok = async (p: Promise<{ status: number; text: string; data: any }>) => { const r = await p; assert.ok(r.status >= 200 && r.status < 300, `${r.status} ${r.text}`); return r; };
const tabelas = (env: any) => env.DB.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_fts%'").all()
  .map((t: { name: string }) => JSON.stringify(env.DB.raw.prepare(`SELECT * FROM "${t.name}"`).all())).join("\n").toLowerCase();

test("limpador.ia: nome minúsculo depois de Sra. e sobrenome solto saem, sem lançar", () => {
  const lp = limpadorDe({ nome: "Fulana" });
  const t = lp.ia("Ok, Fulana. Combine com a Sra. zuleica quintanilha e com Dr Odalina Vasconcelos.");
  assert.equal(t, "Ok, [nome removido]. Combine com a Sra. [nome removido] e com Dr [nome removido].");
  assert.equal(lp.ia("Supino 3x10 com 20 kg; a senhora disse que estava bem."), "Supino 3x10 com 20 kg; a senhora disse que estava bem.");
  assert.throws(() => lp.texto("Sra. zuleica pediu ajuste"), (e: unknown) => e instanceof HttpError && e.status === 422 && e.message === MSG_SUSPEITO);
});

test("mensagem 422: não fica só em 'Dr., Sra. ou paciente' e diz o que fazer", () => {
  assert.notEqual(MSG_SUSPEITO, "Parece haver o nome de uma pessoa no texto (depois de Dr., Sra. ou paciente). Tire o nome e tente de novo.");
  assert.match(MSG_SUSPEITO, /nome de uma pessoa/); assert.match(MSG_SUSPEITO, /Tire o nome e tente de novo\.$/);
  assert.match(MSG_SUSPEITO, /senhora/); assert.match(MSG_SUSPEITO, /sobrenome/);
  assert.ok(MSG_SUSPEITO.length <= 160, `${MSG_SUSPEITO.length} caracteres`);
});

test("MCP ciclo_responder_pedido: nome de terceiro na resposta da IA não chega ao D1", async () => {
  const env = makeEnv(), u = "ana";
  const tok = (await ok(call(env, "POST", "/api/account/tokens", { user: u, body: { label: "t" } }))).data.token as string;
  const inb = (await ok(call(env, "POST", "/api/inbox", { user: u, body: { text: "troca o supino", date: "2026-11-10" } }))).data;
  const r = await mcp(env, tok, "ciclo_responder_pedido", { id: inb.id, resposta: "Troquei. Fale com a Sra. zuleica quintanilha; SILVA, MARIA também ajuda." });
  assert.equal(r.status, 200); assert.equal(!!r.data.result.isError, false, JSON.stringify(r.data));
  const d1 = tabelas(env);
  for (const w of ["zuleica", "quintanilha", "silva", "maria"]) assert.ok(!d1.includes(w), `"${w}" chegou ao D1`);
  assert.ok(d1.includes("[nome removido]"), "a resposta foi gravada, com o marcador");
});
