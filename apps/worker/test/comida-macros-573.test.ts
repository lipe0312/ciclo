// #573 Carboidrato e gordura visíveis e grátis: o app grava e devolve carb/gordura (registro antigo fica null = "—"); o MCP
// aceita e devolve `carb`/`fat` em registrar, editar e dia. Regra do dono: o kcal não muda (com ou sem carb/fat). Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv, mcp } from "./fakes.ts";

const SP = 3 * 3600e3;
const hoje = () => new Date(Date.now() - SP).toISOString().slice(0, 10);

async function tool(env: unknown, token: string, name: string, args: Record<string, unknown> = {}) {
  const r = await mcp(env, token, name, args);
  assert.equal(r.status, 200, r.text);
  const txt = r.data.result.content[0].text as string;
  assert.ok(!r.data.result.isError, txt);
  return JSON.parse(txt);
}
async function conta(env: any, user: string) {
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
  const t = await c("POST", "/api/account/tokens", { label: "teste" });
  assert.equal(t.status, 201, t.text);
  return { token: t.data.token as string, c };
}

test("app: o registro novo leva carb/gordura da base; o antigo fica null; o kcal é o de sempre", async () => {
  const env: any = makeEnv();
  const a = await conta(env, "ana");
  const d = hoje();
  const r = await a.c("POST", "/api/food", { date: d, text: "150 g de arroz e 120 g de frango", meal: "almoco" });
  assert.equal(r.status, 201, r.text);
  assert.equal(r.data.kcal, 383); // TACO por 100 g, como antes: nada recalculado por 4·P + 4·C + 9·G
  assert.equal(r.data.carb, 42.2);
  assert.equal(r.data.gord, 3.3);
  // registro antigo (antes da migration): sem carb/fat
  const uid = (env.DB.raw.prepare("SELECT user_id FROM food_log LIMIT 1").get() as { user_id: string }).user_id;
  env.DB.raw.prepare("INSERT INTO food_log (user_id, id, date, raw_text, meal, kcal, protein, source, created_at) VALUES (?1, 'antigo', ?2, 'pão', 'cafe', 150, 4, 'local', 1)").run(uid, d);
  const g = await a.c("GET", `/api/food?from=${d}&to=${d}`);
  const antigo = g.data.entries.find((e: any) => e.id === "antigo");
  assert.equal(antigo.carb, null);
  assert.equal(antigo.gord, null);
  // ajuste de kcal à mão não mexe em carb/gordura; o corpo pode mandar os dois
  const id = g.data.entries.find((e: any) => e.id !== "antigo").id;
  const p = await a.c("PUT", `/api/food/${id}`, { kcal: 400 });
  assert.equal(p.status, 200, p.text);
  assert.equal(p.data.carb, 42.2);
  const q = await a.c("PUT", `/api/food/${id}`, { carb: 50, gord: null });
  assert.equal(q.data.carb, 50);
  assert.equal(q.data.gord, null);
  assert.equal((await a.c("PUT", `/api/food/${id}`, { carb: -1 })).status, 400);
});

test("MCP: registrar com carb/fat devolve e grava; dia soma e marca incompleto; o kcal é idêntico com e sem", async () => {
  const env: any = makeEnv();
  const a = await conta(env, "bia");
  const sem = [{ nome: "Granola", quantidade: "40 g", g: 40, kcal: 168, proteina: 3.6, fonte: "rotulo", refeicao: "cafe" }];
  const com = [{ ...sem[0], carb: 25.6, fat: 5.6 }];
  const p1 = await tool(env, a.token, "ciclo_comida_registrar", { texto: "café: granola", itens: com, valores: "informados", simular: true });
  assert.equal(p1.refeicoes[0].carb, 25.6);
  assert.equal(p1.refeicoes[0].itens[0].fat, 5.6);
  assert.equal(p1.totalDaPrevia.carb, 25.6);
  const p0 = await tool(env, a.token, "ciclo_comida_registrar", { texto: "café: granola", itens: sem, valores: "informados", simular: true });
  assert.equal(p0.refeicoes[0].kcal, p1.refeicoes[0].kcal);
  assert.equal(p0.refeicoes[0].carb, null);
  const c = await tool(env, a.token, "ciclo_comida_registrar", { confirmar: p1.token });
  assert.equal(c.gravado, true);
  assert.equal(c.gravadoIgualAPrevia, true);
  assert.equal(c.refeicoes[0].carb, 25.6);
  assert.equal(c.totalDoDia.fat, 5.6);
  // um registro sem o dado no mesmo dia: o kcal soma igual; carb/fat somam só o que tem e avisam
  const r2 = await tool(env, a.token, "ciclo_comida_registrar", { texto: "almoço: bolo", itens: [{ nome: "Bolo", kcal: 300, proteina: 4, fonte: "estimativa", refeicao: "almoco" }], valores: "informados", simular: true });
  await tool(env, a.token, "ciclo_comida_registrar", { confirmar: r2.token });
  const dia = await tool(env, a.token, "ciclo_comida_dia", {});
  assert.equal(dia.total.kcal, 468);
  assert.equal(dia.total.carb, 25.6);
  assert.equal(dia.total.macrosIncompletos, true);
  assert.equal(dia.metas.carb, null); // meta personalizada desligada por padrão
  const bolo = dia.registros.find((x: any) => x.refeicao === "almoco");
  assert.equal(bolo.carb, null);
  // editar com carb/fat
  const e = await tool(env, a.token, "ciclo_comida_editar", { edicoes: [{ id: bolo.id, itens: [{ nome: "Bolo de cenoura", kcal: 300, proteina: 4, carb: 45, fat: 12, fonte: "estimativa" }] }], simular: true });
  assert.equal(e.mudancas[0].depois.carb, 45);
  assert.equal(e.mudancas[0].depois.kcal, 300);
  await tool(env, a.token, "ciclo_comida_editar", { confirmar: e.token });
  const dia2 = await tool(env, a.token, "ciclo_comida_dia", {});
  assert.equal(dia2.total.kcal, 468);
  assert.equal(dia2.total.carb, 70.6);
  assert.equal(dia2.total.macrosIncompletos, undefined);
  // desfazer volta carb/fat ao que eram
  const u = await tool(env, a.token, "ciclo_comida_desfazer", {});
  await tool(env, a.token, "ciclo_comida_desfazer", { confirmar: u.token });
  const dia3 = await tool(env, a.token, "ciclo_comida_dia", {});
  assert.equal(dia3.registros.find((x: any) => x.refeicao === "almoco").carb, null);
  assert.equal(dia3.total.kcal, 468);
});

test("MCP: carb/fat fora do limite são recusados pelo schema", async () => {
  const env: any = makeEnv();
  const a = await conta(env, "caio");
  const r = await mcp(env, a.token, "ciclo_comida_registrar", { texto: "café: pão", itens: [{ nome: "Pão", kcal: 150, proteina: 4, carb: -3, fonte: "estimativa" }], simular: true });
  assert.ok(r.data.result?.isError || r.data.error, r.text);
});

test("revisão: PUT só com carb/gord vira edição da pessoa (manual) e o MCP não sobrescreve", async () => {
  const env: any = makeEnv();
  const a = await conta(env, "duda");
  const d = hoje();
  const r = await a.c("POST", "/api/food", { date: d, text: "150 g de arroz", meal: "almoco" });
  const id = r.data.id as string;
  const q = await a.c("PUT", `/api/food/${id}`, { carb: 60 });
  assert.equal(q.status, 200, q.text);
  const linha = env.DB.raw.prepare("SELECT manual, carb FROM food_log WHERE id = ?1").get(id) as { manual: number; carb: number };
  assert.equal(linha.manual, 1);
  assert.equal(linha.carb, 60);
  // o MCP recusa mexer no que a pessoa editou à mão
  const c = await tool(env, a.token, "ciclo_comida_corrigir", { id, fator: 0.5, simular: true });
  assert.ok(c.mudancas[0].recusado, JSON.stringify(c));
});

test("revisão: carb/fat entram na trava: a edição do app entre a leitura e o lote do MCP não é sobrescrita", async () => {
  const { TRAVA } = await import("../src/comida-estimativa.ts");
  assert.ok((TRAVA as readonly string[]).includes("carb"));
  assert.ok((TRAVA as readonly string[]).includes("fat"));
});

test("revisão: refeição com soma de carboidrato acima de 2500 g (ou gordura acima de 1000 g) é recusada na prévia, com mensagem clara", async () => {
  const env: any = makeEnv();
  const a = await conta(env, "eva");
  const itens = Array.from({ length: 3 }, (_, i) => ({ nome: `Doce ${i + 1}`, kcal: 4000, proteina: 1, carb: 900, fonte: "estimativa", refeicao: "lanche" }));
  const r = await mcp(env, a.token, "ciclo_comida_registrar", { texto: "lanche: doces", itens, valores: "informados", simular: true });
  const txt = r.data.result?.content?.[0]?.text ?? r.text;
  assert.ok(r.data.result?.isError, txt);
  assert.match(txt, /carboidrato.*2500|2\.500/i);
  const g = Array.from({ length: 3 }, (_, i) => ({ nome: `Óleo ${i + 1}`, kcal: 4000, proteina: 0, fat: 400, fonte: "estimativa", refeicao: "jantar" }));
  const r2 = await mcp(env, a.token, "ciclo_comida_registrar", { texto: "jantar: óleo", itens: g, valores: "informados", simular: true });
  const t2 = r2.data.result?.content?.[0]?.text ?? r2.text;
  assert.ok(r2.data.result?.isError, t2);
  assert.match(t2, /gordura.*1000|1\.000/i);
  // nada gravado
  assert.equal((env.DB.raw.prepare("SELECT COUNT(*) n FROM food_log").get() as { n: number }).n, 0);
});

test("revisão: editar um registro com a soma acima do teto é recusado na prévia (nada muda)", async () => {
  const env: any = makeEnv();
  const a = await conta(env, "fabi");
  const r = await a.c("POST", "/api/food", { date: hoje(), text: "150 g de arroz", meal: "almoco" });
  const itens = Array.from({ length: 3 }, (_, i) => ({ nome: `Doce ${i + 1}`, kcal: 4000, proteina: 1, carb: 900, fonte: "estimativa" }));
  const e = await mcp(env, a.token, "ciclo_comida_editar", { edicoes: [{ id: r.data.id, descricao: "doces", itens }], simular: true });
  const txt = e.data.result?.content?.[0]?.text ?? e.text;
  assert.ok(e.data.result?.isError, txt);
  assert.match(txt, /2\.700 g de carboidrato/);
  assert.equal((env.DB.raw.prepare("SELECT carb FROM food_log WHERE id = ?1").get(r.data.id) as { carb: number }).carb, 42.2);
});

test("revisão: texto do app com estimativa acima do teto do banco grava sem o dado (nunca derruba o registro)", async () => {
  const env: any = makeEnv();
  const a = await conta(env, "gabi");
  const r = await a.c("POST", "/api/food", { date: hoje(), text: Array(5).fill("2000 g de arroz").join(", "), meal: "almoco" });
  assert.equal(r.status, 201, r.text);
  assert.equal(r.data.carb, null);
  assert.ok(r.data.kcal > 0);
  const p = await a.c("PUT", `/api/food/${r.data.id}`, { text: Array(6).fill("2000 g de arroz").join(", ") });
  assert.equal(p.status, 200, p.text);
  assert.equal(p.data.carb, null);
});

test("revisão: corrigir pelo texto com a soma acima do teto é recusado com mensagem clara", async () => {
  const env: any = makeEnv();
  const a = await conta(env, "hana");
  const r = await a.c("POST", "/api/food", { date: hoje(), text: "150 g de arroz", meal: "almoco" });
  const c = await mcp(env, a.token, "ciclo_comida_corrigir", { id: r.data.id, texto: Array(5).fill("2000 g de arroz").join(", "), simular: true });
  const txt = c.data.result?.content?.[0]?.text ?? c.text;
  assert.ok(c.data.result?.isError, txt);
  assert.match(txt, /de carboidrato, acima do teto de 2\.500 g/);
});
