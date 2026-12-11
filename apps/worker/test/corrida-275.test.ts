// #275 acompanhamento da #222: o PUT parcial da Comida mescla com a linha lida; outro PUT entre a leitura e o UPDATE
// não pode ser desfeito (lost update). A corrida é simulada gravando o outro PUT logo antes do lote de escrita. Tudo fictício.
import assert from "node:assert/strict";
import { test } from "node:test";
import { call, makeEnv, mcp } from "./fakes.ts";
import { devEmail } from "../src/auth.ts";

const D = "2026-11-10";
const kcal = (ml: number, teor: number) => Math.round(ml * teor / 100 * 0.789 * 7);
const BEBIDA = "bebida_estimada=?8", COMIDA = "bebida=0, bebida_ml=NULL"; // trechos do UPDATE de cada caminho do PUT

function conta(env: any, user: string) {
  const api = async (method: string, path: string, body?: unknown) => (await call(env, method, path, { user, body })) as any;
  const linha = (fid: string) => ({ ...(env.DB.raw.prepare("SELECT bebida_ml AS ml, bebida_teor AS teor, kcal, protein, bebida_estimada AS est FROM food_log WHERE id = ?").get(fid) as object) }) as { ml: number | null; teor: number | null; kcal: number | null; protein: number | null; est: number };
  return { api, linha };
}
/** Outro aparelho grava antes do lote de escrita que tem `trecho` no SQL (`vezes` vezes): a janela entre o SELECT e o UPDATE. */
function antesDoLote(env: any, trecho: string, outro: () => Promise<unknown>, vezes = 1) {
  const orig = env.DB.batch.bind(env.DB);
  let n = 0;
  env.DB.batch = async (st: { sql: string }[]) => {
    if (n < vezes && st.some((s) => s.sql.includes(trecho))) { n++; await outro(); }
    return orig(st);
  };
}

test("bebida: {ml:300} entre a leitura e o UPDATE de {teor:12} não volta o volume antigo nem calcula kcal sobre ele", async () => {
  const env = makeEnv(), a = conta(env, "ana");
  const b = (await a.api("POST", "/api/food", { date: D, bebida: true, ml: 500, teor: 5 })).data;
  antesDoLote(env, BEBIDA, () => a.api("PUT", "/api/food/" + b.id, { ml: 300 }));
  const r = await a.api("PUT", "/api/food/" + b.id, { teor: 12 });
  assert.equal(r.status, 200, r.text);
  assert.deepEqual([r.data.ml, r.data.teor, r.data.kcal], [300, 12, kcal(300, 12)]);
  assert.deepEqual(a.linha(b.id), { ml: 300, teor: 12, kcal: kcal(300, 12), protein: 0, est: 0 });
});

test("bebida: a ordem inversa ({teor:12} no meio de {ml:300}) também guarda as duas medidas", async () => {
  const env = makeEnv(), a = conta(env, "ana");
  const b = (await a.api("POST", "/api/food", { date: D, bebida: true, ml: 500, teor: 5 })).data;
  antesDoLote(env, BEBIDA, () => a.api("PUT", "/api/food/" + b.id, { teor: 12 }));
  const r = await a.api("PUT", "/api/food/" + b.id, { ml: 300 });
  assert.deepEqual([r.data.ml, r.data.teor, r.data.kcal], [300, 12, kcal(300, 12)]);
  assert.deepEqual(a.linha(b.id), { ml: 300, teor: 12, kcal: kcal(300, 12), protein: 0, est: 0 });
});

test("bebida: os dois PUTs disparados juntos terminam com as duas medidas", async () => {
  const env = makeEnv(), a = conta(env, "ana");
  const b = (await a.api("POST", "/api/food", { date: D, bebida: true, ml: 500, teor: 5 })).data;
  const rs = await Promise.all([a.api("PUT", "/api/food/" + b.id, { ml: 300 }), a.api("PUT", "/api/food/" + b.id, { teor: 12 })]);
  assert.deepEqual(rs.map((r) => r.status), [200, 200]);
  assert.deepEqual(a.linha(b.id), { ml: 300, teor: 12, kcal: kcal(300, 12), protein: 0, est: 0 });
});

test("comida: {protein:40} no meio de {kcal:700} não volta a proteína antiga", async () => {
  const env = makeEnv(), a = conta(env, "ana");
  const c = (await a.api("POST", "/api/food", { date: D, meal: "almoco", text: "arroz e feijão", kcal: 500, protein: 20 })).data;
  antesDoLote(env, COMIDA, () => a.api("PUT", "/api/food/" + c.id, { protein: 40 }));
  const r = await a.api("PUT", "/api/food/" + c.id, { kcal: 700 });
  assert.deepEqual([r.data.kcal, r.data.prot], [700, 40]);
  const l = a.linha(c.id);
  assert.deepEqual([l.kcal, l.protein], [700, 40]);
});

test("corrida sem fim: desiste em poucas tentativas com 409; apagada no meio = 404", async () => {
  const env = makeEnv(), a = conta(env, "ana");
  const b = (await a.api("POST", "/api/food", { date: D, bebida: true, ml: 500, teor: 5 })).data;
  let ml = 100;
  const sql = env.DB.raw.prepare("UPDATE food_log SET bebida_ml = ? WHERE id = ?");
  antesDoLote(env, BEBIDA, async () => sql.run(ml++, b.id), 50);
  const r = await a.api("PUT", "/api/food/" + b.id, { teor: 12 });
  assert.equal(r.status, 409);
  assert.ok(ml - 100 <= 5, "tentativas limitadas");
  assert.equal(a.linha(b.id).teor, 5, "nada gravado sobre a linha que mudou");

  const env2 = makeEnv(), a2 = conta(env2, "ana");
  const b2 = (await a2.api("POST", "/api/food", { date: D, bebida: true, ml: 500, teor: 5 })).data;
  antesDoLote(env2, BEBIDA, () => a2.api("DELETE", "/api/food/" + b2.id));
  assert.equal((await a2.api("PUT", "/api/food/" + b2.id, { teor: 12 })).status, 404);
});

test("estimado: medida preservada da bebida estimada segue estimada; reenviar as duas a confirma", async () => {
  const env = makeEnv(), a = conta(env, "ana"), outra = conta(env, "bia");
  await a.api("GET", `/api/food?from=${D}&to=${D}`); await outra.api("GET", `/api/food?from=${D}&to=${D}`); // cria as contas
  const uid = (u: string) => (env.DB.raw.prepare("SELECT id FROM user WHERE email = ?").get(devEmail(u)) as { id: string }).id;
  // fixture direto no D1: só a migração e o relato de doses do MCP criam bebida estimada
  const ins = env.DB.raw.prepare(`INSERT INTO food_log (user_id,id,date,raw_text,kcal,protein,kcal_est,protein_est,source,created_at,bebida,bebida_ml,bebida_teor,bebida_estimada,bebida_diario)
    VALUES (?,?,?,'Bebida',?,0,?,0,'local',1,1,100,40,1,1)`);
  ins.run(uid("ana"), "est-ana", D, kcal(100, 40), kcal(100, 40));
  ins.run(uid("bia"), "est-bia", D, kcal(100, 40), kcal(100, 40));
  const est = async () => (await a.api("GET", `/api/food?from=${D}&to=${D}`)).data.entries.find((e: any) => e.id === "est-ana");
  assert.equal((await est()).estimado, true);

  const soMl = await a.api("PUT", "/api/food/est-ana", { ml: 150 });
  assert.deepEqual([soMl.data.ml, soMl.data.teor, soMl.data.kcal, soMl.data.estimado], [150, 40, kcal(150, 40), true]);
  assert.equal((await est()).estimado, true);
  const soTeor = await a.api("PUT", "/api/food/est-ana", { teor: 12 });
  assert.equal(soTeor.data.estimado, true);
  assert.equal((await a.api("PUT", "/api/food/est-ana", { text: "Cerveja" })).data.estimado, true);
  const confirma = await a.api("PUT", "/api/food/est-ana", { ml: 200, teor: 12 });
  assert.equal(confirma.data.estimado, false);
  assert.equal((await est()).estimado, false);
  assert.equal((await a.api("PUT", "/api/food/est-ana", { ml: 250 })).data.estimado, false, "confirmada não volta a ser estimada");
  assert.equal((await outra.api("PUT", "/api/food/est-ana", { ml: 1 })).status, 404);
  const daAna = await est(); // relida pela conta da Ana: a tentativa da Bia não mexeu
  assert.deepEqual([daAna.ml, daAna.teor, daAna.kcal, daAna.estimado], [250, 12, kcal(250, 12), false]);
  assert.equal(conta(env, "bia").linha("est-bia").est, 1, "a da outra conta fica estimada");
});

test("POST: ausente e null valem igual (não há linha para preservar); null nunca vira zero", async () => {
  const env = makeEnv(), a = conta(env, "ana");
  const semTeor = (await a.api("POST", "/api/food", { date: D, bebida: true, ml: 300 })).data;
  const teorNull = (await a.api("POST", "/api/food", { date: D, bebida: true, ml: 300, teor: null })).data;
  assert.deepEqual([semTeor.ml, semTeor.teor, semTeor.kcal], [300, null, null]);
  assert.deepEqual([teorNull.ml, teorNull.teor, teorNull.kcal], [300, null, null]);
  assert.equal((await a.api("POST", "/api/food", { date: D, bebida: true, ml: null, teor: 5 })).status, 400, "teor sem volume");
  assert.equal((await a.api("POST", "/api/food", { date: D, text: "pão", ml: 300 })).status, 400, "medida sem bebida");
  const nulo = await a.api("POST", "/api/food", { date: D, text: "maçã", kcal: null, protein: null });
  const aus = await a.api("POST", "/api/food", { date: D, text: "maçã" });
  for (const r of [nulo, aus]) {
    assert.equal(r.status, 201, r.text);
    assert.deepEqual([r.data.kcal, r.data.prot], [73, 0.4], "null e ausente = estimativa da base (1 maçã), não zero");
  }
});

test("MCP editar: edição é total; descricao ausente e null dão o mesmo depois (sai dos itens), sem herdar o texto antigo", async () => {
  const env = makeEnv(), a = conta(env, "ana");
  const tok = (await a.api("POST", "/api/account/tokens", { label: "t" })).data.token as string;
  const f = (await a.api("POST", "/api/food", { date: D, meal: "almoco", text: "coisa", kcal: 100, protein: 5 })).data;
  const itens = [{ nome: "Lasanha", quantidade: "1 prato", kcal: 600, proteina: 30, fonte: "estimativa" }];
  const depois = async (e: Record<string, unknown>) => {
    const r = await mcp(env, tok, "ciclo_comida_editar", { edicoes: [{ id: f.id, itens, ...e }], simular: true, forcar: true });
    assert.ok(!r.data.result.isError, r.data.result.content[0].text);
    return JSON.parse(r.data.result.content[0].text).mudancas[0].depois;
  };
  const aus = await depois({}), nul = await depois({ descricao: null });
  assert.deepEqual(nul, aus);
  assert.deepEqual([aus.texto, aus.kcal, aus.proteina], ["Lasanha (1 prato)", 600, 30], "a descrição sai dos itens, não herda \"coisa\"");
});
