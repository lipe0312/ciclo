// #367 acompanhamento da #339: a trava vale também entre a prévia e o "sim" (corrigir, editar e desfazer comida pelo Chat),
// e um PUT do app tira a linha do lote do Chat (o desfazer não descarta a edição da pessoa). Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv, mcp } from "./fakes.ts";
import { devEmail } from "../src/auth.ts";

const SP = 3 * 3600e3;
const D = new Date(Date.now() - SP - 864e5).toISOString().slice(0, 10); // ontem (dentro do limite do MCP)
const ITENS = [{ nome: "Lasanha", quantidade: "1 prato", kcal: 600, proteina: 30, fonte: "estimativa" }];
const DESFAZER_UPDATE = "json_extract(antes, '$.raw_text')", DESFAZER_DELETE = "DELETE FROM food_log WHERE user_id = ?1 AND id = ?2";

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
  const linha = (fid: string) => env.DB.raw.prepare("SELECT raw_text, meal, kcal, manual, lote, antes FROM food_log WHERE user_id = ? AND id = ?").get(uid, fid) as
    { raw_text: string; meal: string; kcal: number | null; manual: number; lote: string | null; antes: string | null } | undefined;
  return { api, ok, tool, bruto, uid, linha };
}
type Conta = Awaited<ReturnType<typeof conta>>;
const almoco = (a: Conta) => a.ok("POST", "/api/food", { date: D, meal: "almoco", text: "arroz e feijão", kcal: 500, protein: 20 });
/** Outro aparelho grava antes do lote de escrita que tem `trecho` no SQL: a janela entre a leitura do confirmar e o UPDATE. */
function antesDoLote(env: any, trecho: string, outro: () => unknown) {
  const orig = env.DB.batch.bind(env.DB);
  let n = 0;
  env.DB.batch = async (st: { sql: string }[]) => {
    if (n < 1 && st.some((s) => s.sql.includes(trecho))) { n++; await outro(); }
    return orig(st);
  };
}
async function recusaPreviaNova(a: Conta, name: string, token: string) {
  const r = await a.bruto(name, { confirmar: token });
  assert.ok(r.isError, r.content[0].text);
  assert.match(r.content[0].text, /desde a prévia/);
  assert.match(r.content[0].text, /prévia nova/);
}

// ---- item 1: corrigir e editar comparam com o que a prévia leu ----
test("corrigir: PUT do app só de texto entre a prévia e o sim = recusa e pede prévia nova (o fator não vai sobre o valor novo)", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const f = await almoco(a);
  const p = await a.tool("ciclo_comida_corrigir", { id: f.id, fator: 0.5, simular: true });
  await a.ok("PUT", "/api/food/" + f.id, { text: "2 maçãs" }); // manual = 0, kcal reestimado pelo app
  const reestimado = a.linha(f.id)!.kcal;
  await recusaPreviaNova(a, "ciclo_comida_corrigir", p.token);
  assert.deepEqual([a.linha(f.id)!.raw_text, a.linha(f.id)!.kcal], ["2 maçãs", reestimado], "nada gravado");
  // prévia nova sobre a linha atual: aí o sim grava
  const p2 = await a.tool("ciclo_comida_corrigir", { id: f.id, fator: 0.5, simular: true });
  assert.equal((await a.tool("ciclo_comida_corrigir", { confirmar: p2.token })).corrigido, 1);
});

test("corrigir: a pessoa ajusta à mão entre a prévia e o sim (com forcar) = recusa, a edição manual fica", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const f = await almoco(a);
  const p = await a.tool("ciclo_comida_corrigir", { id: f.id, fator: 0.5, forcar: true, simular: true });
  await a.ok("PUT", "/api/food/" + f.id, { kcal: 777 });
  await recusaPreviaNova(a, "ciclo_comida_corrigir", p.token);
  assert.deepEqual([a.linha(f.id)!.kcal, a.linha(f.id)!.manual], [777, 1]);
});

test("corrigir sem mudança desde a prévia segue gravando; refeição apagada entre prévia e sim segue como recusada (#264)", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const f = await almoco(a), g = await a.ok("POST", "/api/food", { date: D, meal: "almoco", text: "salada", kcal: 100, protein: 2 });
  const p = await a.tool("ciclo_comida_corrigir", { refeicao: "almoco", data: D, fator: 0.5, simular: true });
  await a.ok("DELETE", "/api/food/" + g.id);
  const r = await a.tool("ciclo_comida_corrigir", { confirmar: p.token });
  assert.equal(r.corrigido, 1);
  assert.deepEqual(r.recusados.map((x: { id: string }) => x.id), [g.id]);
  assert.equal(a.linha(f.id)!.kcal, 250);
});

test("editar: PUT do app (texto ou refeição) entre a prévia e o sim = recusa e pede prévia nova", async () => {
  for (const body of [{ text: "2 maçãs" }, { meal: "jantar" }]) {
    const env = makeEnv(), a = await conta(env, "ana");
    const f = await almoco(a);
    const p = await a.tool("ciclo_comida_editar", { edicoes: [{ id: f.id, itens: ITENS }], simular: true });
    await a.ok("PUT", "/api/food/" + f.id, body);
    await recusaPreviaNova(a, "ciclo_comida_editar", p.token);
    const l = a.linha(f.id)!;
    assert.notEqual(l.raw_text, "Lasanha (1 prato)");
    assert.deepEqual([l.antes, l.lote], [null, null]);
  }
});

test("a trava da prévia filtra por user_id: o token de outra conta não confirma", async () => {
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  const f = await almoco(a);
  const p = await a.tool("ciclo_comida_corrigir", { id: f.id, fator: 0.5, simular: true });
  const r = await b.bruto("ciclo_comida_corrigir", { confirmar: p.token });
  assert.ok(r.isError);
  assert.equal(a.linha(f.id)!.kcal, 500);
});

// ---- item 2: PUT do app tira a linha do lote do Chat ----
test("PUT do app (texto ou refeição) depois do editar: o desfazer não volta a foto velha", async () => {
  for (const body of [{ text: "2 maçãs" }, { meal: "jantar" }]) {
    const env = makeEnv(), a = await conta(env, "ana");
    const f = await almoco(a);
    const p = await a.tool("ciclo_comida_editar", { edicoes: [{ id: f.id, itens: ITENS }], simular: true });
    assert.equal((await a.tool("ciclo_comida_editar", { confirmar: p.token })).editado, 1);
    await a.ok("PUT", "/api/food/" + f.id, body);
    const depois = a.linha(f.id)!;
    assert.match(depois.lote!, /^fora_lt_/, "saiu do lote do Chat (#730 só fica a marca de qual foi o último envio)");
    assert.equal(depois.antes, null);
    assert.equal((await a.tool("ciclo_comida_desfazer")).nadaParaDesfazer, true);
    assert.deepEqual(a.linha(f.id), depois, "a edição da pessoa fica");
  }
});

test("PUT do app só de texto num registro subido pelo Chat: o desfazer tira o resto do envio e deixa o editado", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const p = await a.tool("ciclo_comida_registrar", { texto: "de manhã comi 2 ovos, almocei arroz e feijão", simular: true });
  await a.tool("ciclo_comida_registrar", { confirmar: p.token });
  const rows = env.DB.raw.prepare("SELECT id, meal FROM food_log WHERE user_id = ? ORDER BY created_at").all(a.uid) as { id: string; meal: string }[];
  assert.ok(rows.length >= 2, "dois registros no envio");
  await a.ok("PUT", "/api/food/" + rows[0].id, { text: "3 ovos" });
  const d = await a.tool("ciclo_comida_desfazer");
  assert.equal(d.vaiSair.length, rows.length - 1);
  assert.equal((await a.tool("ciclo_comida_desfazer", { confirmar: d.token })).desfeito, rows.length - 1);
  assert.equal(a.linha(rows[0].id)!.raw_text, "3 ovos");
  for (const r of rows.slice(1)) assert.equal(a.linha(r.id), undefined);
});

// ---- item 3: desfazer com trava própria ----
test("desfazer: a linha mudou entre a prévia e o sim (PUT do app ou corrigir) = recusa e pede prévia nova", async () => {
  const env = makeEnv(), a = await conta(env, "ana");
  const f = await almoco(a);
  const p = await a.tool("ciclo_comida_editar", { edicoes: [{ id: f.id, itens: ITENS }], simular: true });
  await a.tool("ciclo_comida_editar", { confirmar: p.token });
  // corrigir feito depois da prévia do desfazer
  const d = await a.tool("ciclo_comida_desfazer");
  const c = await a.tool("ciclo_comida_corrigir", { id: f.id, fator: 0.5, simular: true });
  await a.tool("ciclo_comida_corrigir", { confirmar: c.token });
  await recusaPreviaNova(a, "ciclo_comida_desfazer", d.token);
  assert.equal(a.linha(f.id)!.kcal, 300, "a correção fica");
  // #730 corrigir também tira a linha do lote: não há mais o que desfazer
  assert.equal((await a.tool("ciclo_comida_desfazer")).nadaParaDesfazer, true);
  // PUT do app depois da prévia do desfazer: a linha saiu do lote, o desfazer também recusa
  const p2 = await a.tool("ciclo_comida_editar", { edicoes: [{ id: f.id, itens: ITENS }], simular: true });
  await a.tool("ciclo_comida_editar", { confirmar: p2.token });
  const d2 = await a.tool("ciclo_comida_desfazer");
  await a.ok("PUT", "/api/food/" + f.id, { meal: "jantar" });
  await recusaPreviaNova(a, "ciclo_comida_desfazer", d2.token);
  assert.equal(a.linha(f.id)!.meal, "jantar");
});

test("desfazer: PUT do app entre a leitura do confirmar e o lote não é desfeito (volta e remoção)", async () => {
  { // registro corrigido pelo Chat (volta à foto)
    const env = makeEnv(), a = await conta(env, "ana");
    const f = await almoco(a);
    const p = await a.tool("ciclo_comida_editar", { edicoes: [{ id: f.id, itens: ITENS }], simular: true });
    await a.tool("ciclo_comida_editar", { confirmar: p.token });
    const d = await a.tool("ciclo_comida_desfazer");
    antesDoLote(env, DESFAZER_UPDATE, () => a.ok("PUT", "/api/food/" + f.id, { text: "2 maçãs" }));
    assert.equal((await a.tool("ciclo_comida_desfazer", { confirmar: d.token })).desfeito, 0);
    assert.equal(a.linha(f.id)!.raw_text, "2 maçãs");
  }
  { // registro novo do Chat (sairia)
    const env = makeEnv(), a = await conta(env, "ana");
    const p = await a.tool("ciclo_comida_registrar", { texto: `${D}: almocei arroz e feijão`, simular: true });
    await a.tool("ciclo_comida_registrar", { confirmar: p.token });
    const [r] = env.DB.raw.prepare("SELECT id FROM food_log WHERE user_id = ?").all(a.uid) as { id: string }[];
    const d = await a.tool("ciclo_comida_desfazer");
    antesDoLote(env, DESFAZER_DELETE, () => a.ok("PUT", "/api/food/" + r.id, { text: "arroz, feijão e ovo" }));
    assert.equal((await a.tool("ciclo_comida_desfazer", { confirmar: d.token })).desfeito, 0);
    assert.equal(a.linha(r.id)!.raw_text, "arroz, feijão e ovo");
  }
});

test("desfazer sem mudança desde a prévia segue igual; o token de outra conta não desfaz", async () => {
  const env = makeEnv(), a = await conta(env, "ana"), b = await conta(env, "bia");
  const f = await almoco(a);
  const p = await a.tool("ciclo_comida_editar", { edicoes: [{ id: f.id, itens: ITENS }], simular: true });
  await a.tool("ciclo_comida_editar", { confirmar: p.token });
  const d = await a.tool("ciclo_comida_desfazer");
  assert.ok((await b.bruto("ciclo_comida_desfazer", { confirmar: d.token })).isError);
  assert.equal(a.linha(f.id)!.raw_text, "Lasanha (1 prato)");
  assert.equal((await a.tool("ciclo_comida_desfazer", { confirmar: d.token })).voltaram, 1);
  assert.equal(a.linha(f.id)!.raw_text, "arroz e feijão");
});
