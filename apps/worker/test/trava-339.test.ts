// #339 acompanhamento da #275: a trava otimista (o UPDATE só vale se a linha ainda é a lida) vale também nos UPDATEs do MCP,
// compara items/raw_original/antes, não lê duas vezes no conflito e aceita kcal/teor decimais. Reconciliar repetido é
// idempotente. A corrida é simulada gravando outro aparelho logo antes do lote de escrita. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv, mcp } from "./fakes.ts";
import { devEmail } from "../src/auth.ts";
import { MOTIVO, reconciliar } from "../src/comida-estimativa.ts";

const SP = 3 * 3600e3;
const D = new Date(Date.now() - SP - 864e5).toISOString().slice(0, 10); // ontem (dentro do limite do MCP)
const NL = "Não lembro (estimativa)";
const kcalB = (ml: number, teor: number) => Math.round(ml * teor / 100 * 0.789 * 7);
// trechos do SQL de cada UPDATE (identificam o lote da escrita)
const CORRIGIR = "raw_original = CASE WHEN ?5", LEGADO = "confidence = ?5, source = 'claude'", EDITAR = "SET antes = ?3", BEBIDA = "bebida_estimada=?8", COMIDA = "bebida=0, bebida_ml=NULL";

async function conta(env: any, user: string) {
  const api = async (m: string, p: string, body?: unknown) => (await call(env, m, p, { user, body })) as any;
  const ok = async (m: string, p: string, body?: unknown) => { const r = await api(m, p, body); assert.ok(r.status < 300, `${m} ${p}: ${r.status} ${r.text}`); return r.data; };
  const t = (await ok("POST", "/api/account/tokens", { label: "teste" })).token as string;
  const bruto = async (name: string, args: Record<string, unknown> = {}) => (await mcp(env, t, name, args)).data.result as { isError?: boolean; content: { text: string }[] };
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await bruto(name, args);
    assert.ok(!r.isError, r.content[0].text);
    return JSON.parse(r.content[0].text);
  };
  const uid = (env.DB.raw.prepare("SELECT id FROM user WHERE email = ?").get(devEmail(user)) as { id: string }).id;
  const linha = (fid: string) => ({ ...(env.DB.raw.prepare("SELECT raw_text, kcal, protein, manual, lote, antes, bebida_teor AS teor FROM food_log WHERE user_id = ? AND id = ?").get(uid, fid) as object) }) as
    { raw_text: string; kcal: number | null; protein: number | null; manual: number; lote: string | null; antes: string | null; teor: number | null };
  return { api, ok, tool, bruto, uid, linha };
}
/** Outro aparelho grava antes do lote de escrita que tem `trecho` no SQL (`vezes` vezes): a janela entre o SELECT e o UPDATE. */
function antesDoLote(env: any, trecho: string, outro: () => unknown, vezes = 1) {
  const orig = env.DB.batch.bind(env.DB);
  let n = 0;
  env.DB.batch = async (st: { sql: string }[]) => {
    if (n < vezes && st.some((s) => s.sql.includes(trecho))) { n++; await outro(); }
    return orig(st);
  };
}
const almoco = (a: Awaited<ReturnType<typeof conta>>) => a.ok("POST", "/api/food", { date: D, meal: "almoco", text: "arroz e feijão", kcal: 500, protein: 20 });

// ---- item 3: UPDATEs do MCP com a trava ----
test("MCP corrigir: PUT do app (texto novo) entre a leitura e o UPDATE não é sobrescrito", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const f = await almoco(a);
  const p = await a.tool("ciclo_comida_corrigir", { id: f.id, fator: 0.5, simular: true });
  antesDoLote(env, CORRIGIR, () => a.ok("PUT", "/api/food/" + f.id, { text: "2 maçãs" }));
  const g = await a.tool("ciclo_comida_corrigir", { confirmar: p.token });
  assert.equal(g.corrigido, 0);
  assert.deepEqual(g.recusados, [{ id: f.id, motivo: MOTIVO.mudou }]);
  const l = a.linha(f.id);
  assert.equal(l.raw_text, "2 maçãs");
  assert.notEqual(l.kcal, 250, "o fator não foi aplicado sobre o valor velho");
});

test("MCP corrigir v1 (legado): PUT do app no meio = 409, nada gravado sobre a linha que mudou", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const f = await almoco(a);
  antesDoLote(env, LEGADO, () => a.ok("PUT", "/api/food/" + f.id, { text: "2 maçãs" }));
  const r = await a.bruto("ciclo_comida_corrigir", { id: f.id, kcal: 480, proteina: 18, confianca: "alta" });
  assert.ok(r.isError, r.content[0].text);
  assert.match(r.content[0].text, /mudou/);
  const l = a.linha(f.id);
  assert.equal(l.raw_text, "2 maçãs");
  assert.notEqual(l.kcal, 480);
  // sem corrida, o legado segue gravando
  assert.deepEqual(await a.tool("ciclo_comida_corrigir", { id: f.id, kcal: 480, proteina: 18, confianca: "alta" }), { ok: true });
  assert.equal(a.linha(f.id).kcal, 480);
});

test("MCP editar: PUT do app no meio não é sobrescrito e o desfazer não volta a foto velha", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const f = await almoco(a);
  const itens = [{ nome: "Lasanha", quantidade: "1 prato", kcal: 600, proteina: 30, fonte: "estimativa" }];
  const p = await a.tool("ciclo_comida_editar", { edicoes: [{ id: f.id, itens }], simular: true });
  antesDoLote(env, EDITAR, () => a.ok("PUT", "/api/food/" + f.id, { text: "2 maçãs" }));
  const g = await a.tool("ciclo_comida_editar", { confirmar: p.token });
  assert.equal(g.editado, 0);
  assert.deepEqual(g.recusados, [{ id: f.id, motivo: MOTIVO.mudou }]);
  const l = a.linha(f.id);
  assert.deepEqual([l.raw_text, l.antes, l.lote], ["2 maçãs", null, null], "nem foto velha nem lote do Chat na linha");
  await a.tool("ciclo_comida_desfazer", {}); // nada do Chat para desfazer nesta linha
  assert.equal(a.linha(f.id).raw_text, "2 maçãs");

  // sem corrida: edita, guarda a foto da linha lida e o desfazer volta a ela
  const p2 = await a.tool("ciclo_comida_editar", { edicoes: [{ id: f.id, itens }], simular: true });
  assert.equal((await a.tool("ciclo_comida_editar", { confirmar: p2.token })).editado, 1);
  assert.equal(a.linha(f.id).raw_text, "Lasanha (1 prato)");
  const d = await a.tool("ciclo_comida_desfazer", {});
  await a.tool("ciclo_comida_desfazer", { confirmar: d.token });
  assert.equal(a.linha(f.id).raw_text, "2 maçãs", "volta à linha que o editar leu (com o PUT do app)");
});

test("MCP: a trava filtra por user_id (id de outra conta = não encontrado, nada muda)", async () => {
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  const f = await almoco(a);
  const r = await b.bruto("ciclo_comida_corrigir", { id: f.id, kcal: 1, proteina: 1, confianca: "alta" });
  assert.ok(r.isError);
  assert.equal(a.linha(f.id).kcal, 500);
});

// ---- item 2: items, raw_original e antes entram na trava do PUT do app ----
const VALOR: Record<string, (n: number) => string> = { items: (n) => `[${n}]`, raw_original: (n) => `texto ${n}`, antes: (n) => JSON.stringify({ raw_text: `x${n}` }) };
for (const col of Object.keys(VALOR)) {
  test(`PUT do app: mudança só em ${col} no meio também conta como corrida (409 sem fim, nada gravado)`, async () => {
    const env = makeEnv(), a = await conta(env, "ana");
    const f = await almoco(a);
    let n = 0;
    const sql = env.DB.raw.prepare(`UPDATE food_log SET ${col} = ? WHERE id = ?`); // col é constante do teste
    antesDoLote(env, COMIDA, () => sql.run(VALOR[col](n++), f.id), 50);
    const r = await a.api("PUT", "/api/food/" + f.id, { kcal: 700 });
    assert.equal(r.status, 409, r.text);
    assert.equal(a.linha(f.id).kcal, 500, "nada gravado sobre a linha que mudou");
  });
}

// ---- item 5: conflito recuperável lê a linha uma vez só ----
test("PUT do app: conflito recuperável não relê a mesma linha duas vezes", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const b = await a.ok("POST", "/api/food", { date: D, bebida: true, ml: 500, teor: 5 });
  const proto = Object.getPrototypeOf(env.DB.prepare("SELECT 1"));
  let leituras = 0;
  const origs = { first: proto.first, all: proto.all };
  for (const m of ["first", "all"] as const) {
    const orig = origs[m];
    proto[m] = function (this: { sql: string }, ...x: unknown[]) { if (/FROM food_log/.test(this.sql)) leituras++; return orig.apply(this, x); };
  }
  try {
    antesDoLote(env, BEBIDA, () => a.ok("PUT", "/api/food/" + b.id, { ml: 300 }));
    leituras = 0;
    const r = await a.api("PUT", "/api/food/" + b.id, { teor: 12 });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual([r.data.ml, r.data.teor, r.data.kcal], [300, 12, kcalB(300, 12)]);
    // o PUT do outro aparelho (1 leitura) + este (1 leitura no começo; o conflito reaproveita a linha lida no próprio lote)
    assert.equal(leituras, 2, `leituras de food_log fora do lote: ${leituras}`);
  } finally { Object.assign(proto, origs); }
});

// ---- item 1: IS com kcal/teor decimais não vira 409 ----
test("decimais: PUT parcial em linha com kcal, proteína e teor decimais grava (o IS compara o mesmo número)", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const c = await a.ok("POST", "/api/food", { date: D, meal: "almoco", text: "arroz", kcal: 512.5, protein: 23.7 });
  const r1 = await a.api("PUT", "/api/food/" + c.id, { meal: "jantar" });
  assert.equal(r1.status, 200, r1.text);
  assert.deepEqual([r1.data.kcal, r1.data.prot], [512.5, 23.7]);
  const b = await a.ok("POST", "/api/food", { date: D, bebida: true, ml: 355, teor: 4.7 });
  const r2 = await a.api("PUT", "/api/food/" + b.id, { ml: 350.5 });
  assert.equal(r2.status, 200, r2.text);
  assert.deepEqual([r2.data.ml, r2.data.teor], [350.5, 4.7]);
  const r3 = await a.api("PUT", "/api/food/" + b.id, { text: "Cerveja" });
  assert.equal(r3.status, 200, r3.text);
  assert.equal(a.linha(b.id).teor, 4.7);
  // e o MCP sobre a linha decimal
  assert.deepEqual(await a.tool("ciclo_comida_corrigir", { id: c.id, kcal: 400.4, proteina: 20.2, confianca: "media", forcar: true }), { ok: true });
  const p = await a.tool("ciclo_comida_corrigir", { id: c.id, fator: 0.3, simular: true });
  assert.equal((await a.tool("ciclo_comida_corrigir", { confirmar: p.token })).corrigido, 1);
});

// ---- item 4: reconciliar repetido no lote (até 3× no PUT que perde a corrida) é idempotente ----
test("reconciliar: aplicar 1× ou 3× dá o mesmo dia; PUT que desiste após 3 tentativas não muda as estimativas", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const ins = env.DB.raw.prepare(`INSERT INTO food_log (user_id,id,date,raw_text,meal,kcal,protein,kcal_est,protein_est,source,confidence,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,'local',?,?)`);
  // estimativa do jantar com jantar real (deve virar substituída) e substituída do café sem real (deve voltar)
  ins.run(a.uid, "nl-jantar", D, NL, "jantar", 700, 30, 700, 30, "estimativa", 1);
  ins.run(a.uid, "real-jantar", D, "peixe", "jantar", 650, 40, 650, 40, null, 2);
  ins.run(a.uid, "nl-cafe", D, NL, "cafe", null, null, 400, 15, "substituida", 3);
  const dia = () => env.DB.raw.prepare("SELECT id, kcal, protein, kcal_est, protein_est, confidence FROM food_log WHERE user_id = ? AND date = ? ORDER BY id").all(a.uid, D).map((r: object) => ({ ...r }));
  await env.DB.batch(reconciliar(env, a.uid, { date: D }));
  const uma = dia();
  assert.deepEqual(uma.map((r: any) => [r.id, r.confidence, r.kcal, r.kcal_est]), [
    ["nl-cafe", "estimativa", 400, 400], ["nl-jantar", "substituida", null, 700], ["real-jantar", null, 650, 650],
  ]);
  await env.DB.batch([...reconciliar(env, a.uid, { date: D }), ...reconciliar(env, a.uid, { date: D })]);
  assert.deepEqual(dia(), uma, "repetir não muda nada");

  let ml = 1;
  const sql = env.DB.raw.prepare("UPDATE food_log SET raw_text = ? WHERE id = ?");
  antesDoLote(env, COMIDA, () => sql.run(`peixe ${ml++}`, "real-jantar"), 50);
  assert.equal((await a.api("PUT", "/api/food/real-jantar", { kcal: 900 })).status, 409);
  assert.equal(ml - 1, 3, "3 tentativas, cada uma com o reconciliar no lote");
  assert.deepEqual(dia(), uma, "nem kcal nem estimativas mudaram");
});
