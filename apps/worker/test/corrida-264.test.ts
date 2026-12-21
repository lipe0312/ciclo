// #264 corridas entre aparelhos na estimativa do recap (#247): a condição "não substituída" mora no próprio UPDATE/INSERT,
// não só no SELECT de antes. A corrida é simulada registrando o jantar real logo antes do lote de escrita. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv, mcp } from "./fakes.ts";
import { devEmail } from "../src/auth.ts";
import { MOTIVO } from "../src/comida-estimativa.ts";

const SP = 3 * 3600e3;
const dia = (n: number) => new Date(Date.now() - SP + n * 864e5).toISOString().slice(0, 10);
const NL = "Não lembro (estimativa)";

async function conta(env: any, user: string) {
  const ok = async (m: string, p: string, body?: unknown) => { const r = await call(env, m, p, { user, body }); assert.ok(r.status < 300, `${m} ${p}: ${r.status} ${r.text}`); return r.data; };
  const t = (await ok("POST", "/api/account/tokens", { label: "teste" })).token as string;
  const bruto = (name: string, args: Record<string, unknown> = {}) => mcp(env, t, name, args);
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await bruto(name, args);
    assert.equal(r.status, 200, r.text);
    assert.ok(!r.data.result.isError, r.data.result.content[0].text);
    return JSON.parse(r.data.result.content[0].text);
  };
  const lista = async (d: string) => (await ok("GET", `/api/food?from=${d}&to=${d}`)).entries as { id: string; meal: string; kcal: number | null; text: string }[];
  const total = async (d: string) => (await lista(d)).reduce((s, e) => s + (e.kcal ?? 0), 0);
  const id = (env.DB.raw.prepare("SELECT id FROM user WHERE email = ?").get(devEmail(user)) as { id: string }).id;
  const linha = (fid: string) => ({ ...(env.DB.raw.prepare("SELECT confidence, kcal, kcal_est, manual FROM food_log WHERE user_id = ? AND id = ?").get(id, fid) as object) }) as { confidence: string | null; kcal: number | null; kcal_est: number | null; manual: number };
  return { ok, tool, bruto, lista, total, id, linha };
}
type Conta = Awaited<ReturnType<typeof conta>>;
const recap = (d: string, meal: string, o: { text?: string; naoLembro?: boolean }) => ({ from: d, to: d, refeicoes: [{ date: d, meal, ...o }] });
async function estimativa(a: Conta, d: string, meal: string) {
  await a.ok("POST", "/api/diario/recap", recap(d, meal, { naoLembro: true }));
  return (await a.lista(d)).find((e) => e.meal === meal && e.text === NL)!;
}
/** Outro aparelho grava antes do lote de escrita que tem `trecho` no SQL (uma vez): é a janela entre o SELECT e o UPDATE. */
function antesDoLote(env: any, trecho: string, outro: () => Promise<unknown>) {
  const orig = env.DB.batch.bind(env.DB);
  let feito = false;
  env.DB.batch = async (st: { sql: string }[]) => {
    if (!feito && st.some((s) => s.sql.includes(trecho))) { feito = true; await outro(); }
    return orig(st);
  };
}
const jantarReal = (a: Conta, d: string) => () => a.ok("POST", "/api/food", { date: d, meal: "jantar", text: "peixe", kcal: 650, protein: 40 });

test("1a: corrigir a refeição em lote não reativa a estimativa que o jantar real trocou no meio", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  const nl = await estimativa(a, d, "jantar");
  const p = await a.tool("ciclo_comida_corrigir", { refeicao: "jantar", data: d, fator: 0.5, simular: true });
  antesDoLote(env, "raw_original = CASE WHEN ?5", jantarReal(a, d));
  const g = await a.tool("ciclo_comida_corrigir", { confirmar: p.token });
  assert.equal(g.corrigido, 0, "nada foi corrigido de fato");
  assert.deepEqual(g.recusados, [{ id: nl.id, motivo: MOTIVO.trocado }]);
  assert.equal(a.linha(nl.id).confidence, "substituida");
  assert.equal(await a.total(d), 650, "só o real conta");
});

test("1b: corrigir v1 (por id) não reativa a estimativa trocada no meio e avisa", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  const nl = await estimativa(a, d, "jantar");
  antesDoLote(env, "confidence = ?5, source = 'claude'", jantarReal(a, d));
  const r = await a.bruto("ciclo_comida_corrigir", { id: nl.id, kcal: 500, proteina: 20, confianca: "media" });
  assert.ok(r.data.result.isError, "não responde ok sem ter corrigido");
  assert.equal(a.linha(nl.id).confidence, "substituida");
  assert.equal(await a.total(d), 650);
});

test("1c: editar por itens não reativa a estimativa trocada no meio", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  const nl = await estimativa(a, d, "jantar");
  const p = await a.tool("ciclo_comida_editar", { edicoes: [{ id: nl.id, itens: [{ nome: "Lasanha", quantidade: "1 prato", kcal: 600, proteina: 30, fonte: "estimativa" }] }], simular: true });
  antesDoLote(env, "SET antes = ?3", jantarReal(a, d));
  const g = await a.tool("ciclo_comida_editar", { confirmar: p.token });
  assert.equal(g.editado, 0);
  assert.deepEqual(g.recusados, [{ id: nl.id, motivo: MOTIVO.trocado }]);
  assert.equal(a.linha(nl.id).confidence, "substituida");
  assert.equal(await a.total(d), 650);
});

test("4: jantar real entre a prévia e o sim do corrigir: a estimativa sai em recusados como trocada, não como edição manual", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  const nl = await estimativa(a, d, "jantar");
  const p = await a.tool("ciclo_comida_corrigir", { refeicao: "jantar", data: d, fator: 0.5, simular: true });
  await jantarReal(a, d)();
  const g = await a.tool("ciclo_comida_corrigir", { confirmar: p.token });
  assert.equal(g.corrigido, 0);
  assert.deepEqual(g.recusados, [{ id: nl.id, motivo: MOTIVO.trocado }]);
  assert.doesNotMatch(g.mensagem, /à mão/);
  assert.equal(await a.total(d), 650);
});

test("2a: salvar a proteína da estimativa aberta em outro aparelho, depois do jantar real, recusa e não perde as kcal", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  const nl = await estimativa(a, d, "jantar");
  const real = await a.ok("POST", "/api/food", { date: d, meal: "jantar", text: "peixe", kcal: 650, protein: 40 });
  const r = await call(env, "PUT", `/api/food/${nl.id}`, { user: "ana", body: { protein: 25 } });
  assert.equal(r.status, 409, r.text);
  const b = await call(env, "PUT", `/api/food/${nl.id}`, { user: "ana", body: { text: "cerveja", bebida: true, ml: 350, teor: 5 } });
  assert.equal(b.status, 409, b.text);
  assert.deepEqual(a.linha(nl.id), { confidence: "substituida", kcal: null, kcal_est: nl.kcal, manual: 0 });
  await a.ok("DELETE", `/api/food/${real.id}`);
  assert.equal(await a.total(d), nl.kcal, "apagar o real devolve as kcal originais");
});

test("2b: o jantar real gravado entre a leitura e o UPDATE do PUT não vira linha manual sem kcal", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  const nl = await estimativa(a, d, "jantar");
  let realId = "";
  antesDoLote(env, "UPDATE food_log SET raw_text = ?3, meal = ?4, kcal = ?5", async () => { realId = (await jantarReal(a, d)()).id; });
  const r = await call(env, "PUT", `/api/food/${nl.id}`, { user: "ana", body: { protein: 25 } });
  assert.equal(r.status, 409, r.text);
  assert.equal(await a.total(d), 650, "estimativa e real não somam");
  await a.ok("DELETE", `/api/food/${realId}`);
  assert.equal(await a.total(d), nl.kcal);
});

test("5: a linha apagada entre a leitura e o UPDATE do PUT responde 404, não 409", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  const nl = await estimativa(a, d, "jantar");
  antesDoLote(env, "UPDATE food_log SET raw_text = ?3, meal = ?4, kcal = ?5", async () => { env.DB.raw.prepare("DELETE FROM food_log WHERE user_id = ? AND id = ?").run(a.id, nl.id); });
  const r = await call(env, "PUT", `/api/food/${nl.id}`, { user: "ana", body: { protein: 25 } });
  assert.equal(r.status, 404, r.text);
});

test("6: converter em bebida a estimativa que o jantar real trocou no meio recusa no próprio UPDATE", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  const nl = await estimativa(a, d, "jantar");
  let realId = "";
  antesDoLote(env, "bebida=1, bebida_ml=?6", async () => { realId = (await jantarReal(a, d)()).id; });
  const r = await call(env, "PUT", `/api/food/${nl.id}`, { user: "ana", body: { text: "cerveja", bebida: true, ml: 350, teor: 5 } });
  assert.equal(r.status, 409, r.text);
  assert.deepEqual(a.linha(nl.id), { confidence: "substituida", kcal: null, kcal_est: nl.kcal, manual: 0 });
  assert.equal(await a.total(d), 650, "a estimativa não virou bebida somando ao real");
  await a.ok("DELETE", `/api/food/${realId}`);
  assert.equal(await a.total(d), nl.kcal);
});

test("6b: conta B no id da estimativa de A: 404 no PUT (comida e bebida) e erro no corrigir; A fica igual", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana"), b = await conta(env, "bia");
  const nl = await estimativa(a, d, "jantar");
  const antes = a.linha(nl.id);
  for (const body of [{ protein: 25 }, { text: "cerveja", bebida: true, ml: 350, teor: 5 }]) {
    const r = await call(env, "PUT", `/api/food/${nl.id}`, { user: "bia", body });
    assert.equal(r.status, 404, r.text);
  }
  const c = await b.bruto("ciclo_comida_corrigir", { id: nl.id, kcal: 500, proteina: 20, confianca: "media" });
  assert.ok(c.data.result.isError);
  assert.deepEqual(a.linha(nl.id), antes);
  assert.equal(await a.total(d), nl.kcal);
  assert.equal(await b.total(d), 0);
});

test("3: bebida no jantar não conta como registro da refeição no recap, em qualquer ordem", async () => {
  const env = makeEnv(), d1 = dia(-1), d2 = dia(-2), a = await conta(env, "ana");
  const cerveja = { meal: "jantar", text: "cerveja", bebida: true, ml: 350, teor: 5 };
  // bebida antes: o "Não lembro" entra mesmo assim
  const b1 = await a.ok("POST", "/api/food", { date: d1, ...cerveja });
  const nl1 = await estimativa(a, d1, "jantar");
  assert.ok(nl1, "a estimativa foi inserida");
  assert.equal(await a.total(d1), b1.kcal + nl1.kcal!);
  // ordem inversa: mesmo resultado
  const nl2 = await estimativa(a, d2, "jantar");
  const b2 = await a.ok("POST", "/api/food", { date: d2, ...cerveja });
  assert.equal(await a.total(d2), b2.kcal + nl2.kcal!);
  assert.equal(await a.total(d1), await a.total(d2));
  // regravar o "Não lembro" segue sem duplicar
  await a.ok("POST", "/api/diario/recap", recap(d1, "jantar", { naoLembro: true }));
  assert.equal((await a.lista(d1)).length, 2);
});
