// #763 Revisão: as mesmas regras de número no app (API) e no Chat (MCP), e nada de erro genérico. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { autorizarEnvios, call, makeEnv, mcp } from "./fakes.ts";
import { interpretarComIA } from "../src/porcao-ia.ts";

const D = new Date(Date.now() - 3 * 3600e3 - 864e5).toISOString().slice(0, 10);

async function conta(env: any) {
  const api = async (m: string, p: string, body?: unknown) => (await call(env, m, p, { user: "ana", body })) as any;
  const t = (await api("POST", "/api/account/tokens", { label: "teste" })).data.token as string;
  const tool = async (name: string, args: Record<string, unknown>) => (await mcp(env, t, name, args)).data.result as { isError?: boolean; content: { text: string }[] };
  const post = (text: string, extra: Record<string, unknown> = {}) => api("POST", "/api/food", { date: D, text, meal: "lanche", ...extra });
  return { api, tool, post, dados: async (name: string, args: Record<string, unknown>) => { const r = await tool(name, args); assert.ok(!r.isError, r.content[0].text); return JSON.parse(r.content[0].text); } };
}

test("'cada' vale no POST, no PUT de texto e no corrigir", async () => {
  const a = await conta(makeEnv());
  const r = await a.post("2 ovos 80 kcal cada");
  assert.equal(r.data.kcal, 160);
  const u = await a.api("PUT", `/api/food/${r.data.id}`, { text: "2 ovos 90 kcal cada" });
  assert.equal(u.status, 200, u.text);
  assert.equal(u.data.dia.find((x: any) => x.id === r.data.id).kcal, 180);
  const p = await a.dados("ciclo_comida_corrigir", { id: r.data.id, texto: "2 ovos 80 kcal cada", simular: true, forcar: true });
  assert.equal(p.mudancas[0].depois.kcal, 160);
});

test("soma acima do teto do banco é 400 com o conserto, nunca 500", async () => {
  const a = await conta(makeEnv());
  const r = await a.post("bolo 19000 kcal, torta 19000 kcal");
  assert.equal(r.status, 400, r.text);
  assert.match(r.text, /20000 kcal/);
  assert.equal((await a.post("bolo 19000 kcal, torta 19000 kcal", { kcal: 500 })).status, 201);
  const t = await a.api("POST", "/api/meal-templates", { name: "Festa", text: "bolo 19000 kcal, torta 19000 kcal" });
  assert.equal(t.status, 400, t.text);
  const s = await a.post("banana");
  assert.equal((await a.api("PUT", `/api/food/${s.data.id}`, { text: "bolo 19000 kcal, torta 19000 kcal" })).status, 400);
});

test("'0 kcal' escrito grava zero; faixa, negativo e absurdo não entram direto", async () => {
  const a = await conta(makeEnv());
  assert.equal((await a.post("bolo 0 kcal")).data.kcal, 0);
  for (const t of ["coxinha 250-300 kcal", "frango -300 kcal", "coxinha 99999 kcal"]) {
    const r = await a.post(t);
    assert.equal(r.status, 400, `${t}: ${r.text}`);
    assert.match(r.text, /faixa|negativo|fora do possível/);
  }
  assert.equal((await a.post("coxinha 250-300 kcal", { kcal: 275, protein: 5 })).data.kcal, 275, "conferido na tela: entra o número confirmado");
  const g = await a.post("gastei 300 kcal na esteira");
  assert.deepEqual([g.status, g.data.kcal, g.data.prot], [201, null, null]);
});

test("com aprovação 'nunca', número duvidoso ainda pede o sim no Chat", async () => {
  const env = makeEnv(), a = await conta(env);
  assert.equal((await a.api("PATCH", "/api/home/preferencias", { comidaAprovacao: "nunca" })).status, 200);
  for (const texto of ["comi 2 ovos, minha meta é 1500 kcal", "almocei coxinha 250-300 kcal", "jantei 2 ovos e 1 banana, 300 kcal"]) {
    const p = await a.dados("ciclo_comida_registrar", { texto, data: D, modo: "complementar" });
    assert.ok(p.previa, texto);
    assert.match(p.duvidas.join(), /conferir/, texto);
  }
  const r = await a.post("banana");
  const c = await a.dados("ciclo_comida_corrigir", { id: r.data.id, texto: "2 ovos, minha meta 1500 kcal" });
  assert.ok(c.previa);
  assert.match(c.duvidas.join(), /1500 kcal/);
  for (const texto of ["coxinha -300 kcal", "coxinha 250-300 kcal", "gastei 300 kcal na esteira"]) {
    const e = await a.tool("ciclo_comida_corrigir", { id: r.data.id, texto });
    assert.ok(e.isError, texto);
  }
});

test("com IA, a refeição com número de fora fica na regra e o aviso continua na prévia", async () => {
  const calls: string[] = [];
  const env = autorizarEnvios(makeEnv({ AI: { run: async (_m: string, i: any) => { calls.push(JSON.stringify(i)); return { response: "{\"itens\":[]}" }; } } }));
  assert.equal((await call(env, "GET", "/api/porcao-pessoal", { user: "ana" })).status, 200);
  const u = (env.DB.raw.prepare("SELECT id FROM user WHERE email LIKE ?1").get("ana@%") as { id: string }).id;
  const r = await interpretarComIA(env, u, { texto: "comi 2 ovos, minha meta é 1500 kcal", hoje: D, hora: 12 });
  assert.equal(calls.length, 0, "nada novo vai para a IA");
  assert.equal(r.total.kcal, 146);
  assert.match(r.duvidas.join(), /1500 kcal/);
});
