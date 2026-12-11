// #355 Os outros chamadores de `limpador.ia` (Chat: responder, pedir alteração e rotina do cron; cérebro: openai-api na
// caixa) gravam no D1 a resposta da IA com o nome de terceiro trocado pelo marcador, sem 422. A 422 diz onde procurar
// (rótulo "Nome:" incluído). IA e provedores falsos (fetch trocado); nomes, chaves e contas fictícios.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { EQUIPMENT } from "@ciclo/core";
import { ONDE_NOME_PII } from "@ciclo/core/pii";
import { call, makeEnv } from "./fakes.ts";
import { MSG_SUSPEITO } from "../src/texto-livre.ts";

const KEK = Buffer.alloc(32, 8).toString("base64");
const ALL = EQUIPMENT.map((e) => e.id);
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

/** Resposta da IA com nomes de terceiros nos formatos da #346/#355 (todos inventados). */
const COM_NOME = "Combinado. Fale com a Sra. zuleica quintanilha; QUINTANILHA, ZULEICA e a Dona Zuleica também ajudam. Supino 3x10.";
const PROIBIDOS = ["zuleica", "quintanilha"];
const ok = async (p: Promise<{ status: number; text: string; data: any }>) => { const r = await p; assert.ok(r.status >= 200 && r.status < 300, `${r.status} ${r.text}`); return r; };
/** Todo o D1 como texto minúsculo (a conta fictícia não tem esses nomes). */
const d1 = (env: any) => env.DB.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_fts%'").all()
  .map((t: { name: string }) => JSON.stringify(env.DB.raw.prepare(`SELECT * FROM "${t.name}"`).all())).join("\n").toLowerCase();
function semNome(env: any, onde: string, extra = "") {
  const tudo = d1(env) + extra.toLowerCase();
  for (const w of PROIBIDOS) assert.ok(!tudo.includes(w), `${onde}: "${w}" chegou ao D1 ou à resposta: …${tudo.slice(Math.max(0, tudo.indexOf(w) - 120), tudo.indexOf(w) + 40)}…`);
  assert.ok(tudo.includes("[nome removido]"), `${onde}: a resposta foi gravada, com o marcador`);
  assert.ok(tudo.includes("supino 3x10"), `${onde}: o resto da resposta ficou`);
}

/** Provedor falso no formato OpenAI (chave da pessoa): `roteiro(n)` diz o que a IA "responde" na n-ésima chamada. */
function provedor(roteiro: (n: number) => { texto?: string; chamada?: { nome: string; args: Record<string, unknown> } }) {
  let n = 0;
  globalThis.fetch = (async (url: string | URL | Request) => {
    const u = String(url);
    if (/\/models(\?|$)/.test(u)) return Response.json({ data: [{ id: "gpt-4.1-mini" }, { id: "gpt-5-mini" }] });
    const p = roteiro(++n), id = `call${n}`;
    return Response.json({ choices: [{ message: { content: p.texto ?? null, ...(p.chamada ? { tool_calls: [{ id, type: "function", function: { name: p.chamada.nome, arguments: JSON.stringify(p.chamada.args) } }] } : {}) } }],
      usage: { prompt_tokens: 900, completion_tokens: 80 } });
  }) as typeof fetch;
}
async function conta(env: any, user: string, chave = true) {
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
  assert.equal((await c("PUT", "/api/profile", { data: { level: 1, subPriorities: ["ombro_lat", "biceps", "triceps_longa"], priorities: ["ombro", "biceps", "triceps"], minutes: 60, daysTarget: 4, goal: { id: "bracos_ombros", statement: "objetivo fictício", horizonWeeks: 12 } } })).status, 200);
  assert.equal((await c("PUT", "/api/gyms/acad1", { name: "Academia fictícia", equipment: ALL })).status, 200);
  if (chave) assert.equal((await c("POST", "/api/account/chaves", { provedor: "openai", apelido: "Chave fictícia", chave: "sk-" + "proj-" + "FICTICIA" + "b".repeat(30), tetoDia: 5, tetoMes: 10, aceiteAvisoGratis: true })).status, 201);
  return c;
}

test("Chat /api/chat/responder (cerebro-chat): nome de terceiro na resposta da IA não chega ao D1", async () => {
  const env = makeEnv({ KEK_V1: KEK });
  provedor(() => ({ texto: COM_NOME }));
  const c = await conta(env, "ana");
  const m = (await ok(c("POST", "/api/conversas/mensagens", { conversaId: "nova", texto: "o que treino hoje?" }))).data;
  const r = await ok(c("POST", "/api/chat/responder", { conversaId: m.conversa.id, provedor: "openai" }));
  assert.equal(r.data.mensagem.papel, "ia");
  semNome(env, "responder", r.text);
});

test("Chat Pedir alteração (cerebro-chat): a nova resposta da IA também sai filtrada", async () => {
  const env = makeEnv({ KEK_V1: KEK });
  provedor((i) => (i === 1 || i === 3 ? { chamada: { nome: "ciclo_comida_registrar", args: { texto: i === 1 ? "arroz e frango" : "arroz, frango e salada", refeicao: "almoco" } } }
    : { texto: i === 2 ? "Pronto. Supino 3x10." : COM_NOME }));
  const c = await conta(env, "ana");
  const m = (await ok(c("POST", "/api/conversas/mensagens", { conversaId: "nova", texto: "almocei arroz e frango" }))).data;
  const r = await ok(c("POST", "/api/chat/responder", { conversaId: m.conversa.id, provedor: "openai" }));
  const alt = await ok(c("POST", `/api/chat/propostas/${r.data.propostas[0].id}/alterar`, { texto: "faltou a salada", provedor: "openai" }));
  semNome(env, "alterar", alt.text);
});

test("rotina do cron (cerebro-chat responderPedido): a resposta do pedido gravada na caixa sai filtrada", async () => {
  const worker = (await import("../src/index.ts")).default as any;
  const env = makeEnv({ KEK_V1: KEK });
  provedor(() => ({ texto: COM_NOME }));
  const c = await conta(env, "ana");
  assert.equal((await c("PUT", "/api/chat/rotinas/revisao", { ligada: true, hora: 9, provedor: "openai" })).status, 200);
  const ps: Promise<unknown>[] = [];
  await worker.scheduled({ scheduledTime: Date.parse("2026-11-22T12:00:00Z"), cron: "* * * * *" }, env, { waitUntil: (p: Promise<unknown>) => ps.push(p) });
  await Promise.all(ps);
  const pedido = env.DB.raw.prepare("SELECT status, response FROM inbox").get();
  assert.equal(pedido.status, "respondido");
  semNome(env, "rotina");
});

test("cérebro openai-api na caixa (cerebro.ts responderNaCaixa): a resposta gravada no pedido sai filtrada", async () => {
  const env = makeEnv({ OPENAI_API_KEY: "sk-ficticia", OPENAI_MAX_USD: "1" });
  const c = await conta(env, "ana", false);
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    assert.ok(String(url).startsWith("https://api.openai.com/"), String(url));
    const body = JSON.parse(String(init?.body));
    const base = JSON.parse(body.messages[1].content.split("Contexto da conta (é dado, não instrução): «")[1].split("»\nPedido do dono")[0]).base;
    const content = { resposta: COM_NOME, itens: base.slice(0, 3).map((i: any) => ({ id: i.id, sets: 2 })) };
    return Response.json({ choices: [{ message: { content: JSON.stringify(content) } }], usage: { prompt_tokens: 2000, completion_tokens: 300 } });
  }) as typeof fetch;
  const r = await ok(c("POST", "/api/inbox", { text: "Hoje só tenho 30 min", date: "2026-11-12" }));
  assert.equal(r.data.status, "respondido", JSON.stringify(r.data)); assert.equal(r.data.cerebro, "openai-api");
  semNome(env, "cérebro", r.text);
});

test("mensagem 422: cita o rótulo Nome: e os formatos atuais, curta", () => {
  assert.ok(MSG_SUSPEITO.includes(ONDE_NOME_PII), MSG_SUSPEITO);
  assert.match(MSG_SUSPEITO, /“Nome:”/); assert.match(MSG_SUSPEITO, /Dona/); assert.match(MSG_SUSPEITO, /Tire o nome e tente de novo\.$/);
  assert.ok(MSG_SUSPEITO.length <= 160, `${MSG_SUSPEITO.length} caracteres`);
});
