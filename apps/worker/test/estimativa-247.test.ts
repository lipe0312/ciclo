// #247 Estimativa do app ("Não lembro" do recap) somada com o registro real da mesma refeição: o real troca a estimativa
// (marcada "substituida", reversível) no mesmo lote, em app, MCP e recap; a limpeza dos dados antigos é idempotente; a
// conta B nunca é tocada; nenhum texto de comida vai para log. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registrosQueContam } from "@ciclo/core";
import { CONTA_SQL } from "../src/comida-estimativa.ts";
import { devEmail } from "../src/auth.ts";
import { call, fakeD1, makeEnv, mcp } from "./fakes.ts";

const SP = 3 * 3600e3;
const dia = (n: number) => new Date(Date.now() - SP + n * 864e5).toISOString().slice(0, 10);
const MIG = "0247_247_estimativa_substituida.sql";

async function conta(env: any, user: string) {
  const ok = async (m: string, p: string, body?: unknown) => { const r = await call(env, m, p, { user, body }); assert.ok(r.status < 300, `${m} ${p}: ${r.status} ${r.text}`); return r.data; };
  const t = await ok("POST", "/api/account/tokens", { label: "teste" });
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await mcp(env, t.token, name, args);
    assert.equal(r.status, 200, r.text);
    assert.ok(!r.data.result.isError, r.data.result.content[0].text);
    return JSON.parse(r.data.result.content[0].text);
  };
  const totalApp = async (d: string) => (await ok("GET", `/api/food?from=${d}&to=${d}`)).entries.reduce((s: number, e: { kcal: number | null }) => s + (e.kcal ?? 0), 0);
  return { ok, tool, totalApp };
}
/** id da conta de dev (o id é sorteado na criação). */
const uid = (env: any, slug: string) => (env.DB.raw.prepare("SELECT id FROM user WHERE email = ?").get(devEmail(slug)) as { id: string }).id;
const naoLembro = (d: string, meal: string) => ({ from: d, to: d, refeicoes: [{ date: d, meal, naoLembro: true }] });
const JANTAR = { nome: "Frango grelhado da Zuleica", quantidade: "150 g", kcal: 650, proteina: 45, fonte: "estimativa" };

test("recap grava a estimativa; o MCP registra a mesma refeição → o total do dia é só o real; repetir não duplica", async () => {
  const env = makeEnv(), d = dia(-1);
  const logs: string[] = [];
  const orig = { log: console.log, warn: console.warn, error: console.error, info: console.info };
  for (const k of ["log", "warn", "error", "info"] as const) console[k] = (...a: unknown[]) => { logs.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x, Object.getOwnPropertyNames(x ?? {})) ?? String(x))).join(" ")); };
  try {
    const a = await conta(env, "ana"), b = await conta(env, "bia");
    await a.ok("POST", "/api/food", { date: d, meal: "almoco", text: "arroz e feijão", kcal: 600, protein: 20 });
    await a.ok("POST", "/api/diario/recap", naoLembro(d, "jantar"));
    const est = env.DB.raw.prepare("SELECT kcal FROM food_log WHERE user_id = ? AND confidence = 'estimativa'").get(uid(env, "ana")) as { kcal: number };
    assert.ok(est.kcal > 0, "o recap pôs a estimativa do jantar");
    assert.equal(await a.totalApp(d), 600 + est.kcal, "estimativa sozinha conta");
    // a conta B tem a própria estimativa no mesmo dia e refeição: nunca muda
    await b.ok("POST", "/api/diario/recap", naoLembro(d, "jantar"));
    const totalB = await b.totalApp(d);

    // prévia do MCP: o jantar entra como novo (sem perguntar complementar/substituir) e avisa a troca
    const args = { texto: "jantar: frango grelhado", data: d, refeicao: "jantar", itens: [JANTAR] };
    const p = await a.tool("ciclo_comida_registrar", { ...args, simular: true });
    assert.equal(p.refeicoes[0].acao, "novo");
    assert.equal(p.refeicoes[0].substituiEstimativa, `substitui a estimativa de ${Math.round(est.kcal)} kcal`);
    const real = 600 + p.refeicoes[0].kcal;
    assert.ok(p.refeicoes[0].kcal >= 650);
    assert.equal(p.totalDoDiaDepois.kcal, real, "a prévia já soma só o real");
    const g = await a.tool("ciclo_comida_registrar", { confirmar: p.token });
    assert.equal(g.totalDoDia.kcal, real);

    // mesmo total em Comida (app) e MCP; a estimativa ficou marcada (reversível), não apagada
    assert.equal(await a.totalApp(d), real);
    assert.equal((await a.tool("ciclo_comida_dia", { date: d })).total.kcal, real);
    const m = d.slice(0, 7), evo = (await a.ok("GET", `/api/evolucao?de=${m}&ate=${m}`)).evolucao;
    assert.equal(evo.refeicoes.filter((x: { date: string }) => x.date === d).reduce((s: number, x: { kcal: number }) => s + x.kcal, 0), real, "Evolução");
    const sub = env.DB.raw.prepare("SELECT kcal, kcal_est, confidence FROM food_log WHERE user_id = ? AND meal = 'jantar' AND raw_text LIKE 'Não lembro%'").get(uid(env, "ana")) as Record<string, unknown>;
    assert.deepEqual({ ...sub }, { kcal: null, kcal_est: est.kcal, confidence: "substituida" });

    // repetir: recap de novo não põe outra estimativa; o mesmo registro do MCP não duplica
    await a.ok("POST", "/api/diario/recap", naoLembro(d, "jantar"));
    const p2 = await a.tool("ciclo_comida_registrar", { ...args, simular: true });
    assert.equal(p2.refeicoes[0].acao, "duplicado");
    assert.equal(p2.refeicoes[0].substituiEstimativa, undefined);
    const g2 = await a.tool("ciclo_comida_registrar", { confirmar: p2.token }); // confirma de verdade: nada novo
    assert.equal(g2.gravado, false);
    assert.equal(g2.totalDoDia.kcal, real);
    assert.equal(await a.totalApp(d), real);
    assert.equal((env.DB.raw.prepare("SELECT COUNT(*) AS n FROM food_log WHERE user_id = ? AND date = ?").get(uid(env, "ana"), d) as { n: number }).n, 3);

    // a conta B não foi tocada
    assert.equal(await b.totalApp(d), totalB);
    assert.equal((env.DB.raw.prepare("SELECT confidence FROM food_log WHERE user_id = ?").get(uid(env, "bia")) as { confidence: string }).confidence, "estimativa");
  } finally { Object.assign(console, orig); }
  // canário: nada do texto da comida em log
  assert.ok(!logs.some((l) => /zuleica|frango|feij/i.test(l)), "texto de comida em log");
});

test("app: registrar ou editar na refeição com estimativa troca a estimativa; edição manual fica", async () => {
  const env = makeEnv(), d = dia(-2);
  const a = await conta(env, "ana");
  await a.ok("POST", "/api/diario/recap", { from: d, to: d, refeicoes: [{ date: d, meal: "cafe", naoLembro: true }, { date: d, meal: "lanche", naoLembro: true }] });
  const [cafe, lanche] = (await a.ok("GET", `/api/food?from=${d}&to=${d}`)).entries;
  await a.ok("POST", "/api/food", { date: d, meal: "cafe", text: "pão com ovo", kcal: 300, protein: 15 });
  const lista = (await a.ok("GET", `/api/food?from=${d}&to=${d}`)).entries;
  assert.ok(!lista.some((e: { id: string }) => e.id === cafe.id), "a estimativa do café saiu da lista");
  assert.equal(await a.totalApp(d), 300 + lanche.kcal);
  // a pessoa edita a estimativa do lanche à mão: é dela, conta (e não é trocada por outro registro)
  await a.ok("PUT", `/api/food/${lanche.id}`, { kcal: 200, protein: 5 });
  await a.ok("POST", "/api/food", { date: d, meal: "lanche", text: "banana", kcal: 90, protein: 1 });
  assert.equal(await a.totalApp(d), 300 + 200 + 90);
});

test("isolamento: o registro real da A não marca nem esconde a estimativa da B (falha sem o filtro por user_id)", async () => {
  const env = makeEnv(), d = dia(-1), db = env.DB.raw;
  const a = await conta(env, "ana"), b = await conta(env, "bia");
  // B: estimativa + real no mesmo jantar, ainda sem marcar (dado antigo) e uma estimativa sozinha no almoço
  const ins = db.prepare("INSERT INTO food_log (user_id, id, date, raw_text, meal, kcal, protein, kcal_est, protein_est, confidence, source, created_at) VALUES (?, ?, ?, ?, ?, ?, 10, ?, 10, ?, 'local', 1)");
  const B = uid(env, "bia");
  ins.run(B, "b-est", d, "Não lembro (estimativa)", "jantar", 900, 900, "estimativa");
  ins.run(B, "b-real", d, "sopa", "jantar", 400, 400, null);
  ins.run(B, "b-almoco", d, "Não lembro (estimativa)", "almoco", 700, 700, "estimativa");
  await a.ok("POST", "/api/food", { date: d, meal: "jantar", text: "omelete", kcal: 350, protein: 20 });
  await a.ok("POST", "/api/food", { date: d, meal: "almoco", text: "salada", kcal: 200, protein: 5 });
  const conf = (id: string) => (db.prepare("SELECT confidence FROM food_log WHERE id = ?").get(id) as { confidence: string }).confidence;
  assert.equal(conf("b-est"), "estimativa", "a gravação da A não escreve em linha da B");
  assert.equal(conf("b-almoco"), "estimativa");
  assert.equal(await b.totalApp(d), 400 + 700, "a leitura da B só olha o real da B");
  assert.equal(await a.totalApp(d), 550);
});

test("migration: marca só estimativa com registro real na refeição; não toca real, manual nem bebida; rodar 2× = mesmo resultado", () => {
  const DB = fakeD1(MIG), db = DB.raw;
  for (const u of ["ana", "bia"]) db.prepare("INSERT INTO user (id,email,created_at) VALUES (?,?,1)").run(u, u + "@example.invalid");
  const d = "2026-11-10";
  const ins0 = db.prepare("INSERT INTO food_log (user_id, id, date, raw_text, meal, kcal, protein, kcal_est, protein_est, confidence, manual, bebida, source, created_at) VALUES (?, ?, ?, ?, ?, ?, 10, ?, 10, ?, ?, ?, 'local', 1)");
  const ins = { run: (u: string, id: string, dt: string, meal: string, k: number, ke: number, c: string | null, man: number, beb: number, texto = c === "estimativa" ? "Não lembro (estimativa)" : "fictício") => ins0.run(u, id, dt, texto, meal, k, ke, c, man, beb) };
  ins.run("ana", "est-com-real", d, "jantar", 900, 900, "estimativa", 0, 0); // sai
  ins.run("ana", "real", d, "jantar", 650, 650, "media", 0, 0);
  ins.run("ana", "est-sozinha", d, "almoco", 700, 700, "estimativa", 0, 0); // fica
  ins.run("ana", "est-com-manual", d, "cafe", 300, 300, "estimativa", 0, 0); // sai: a edição manual é registro real
  ins.run("ana", "manual", d, "cafe", 250, 300, "estimativa", 1, 0); // fica como está
  ins.run("ana", "est-com-bebida", d, "lanche", 200, 200, "estimativa", 0, 0); // fica: bebida não é a refeição
  ins.run("ana", "bebida", d, "lanche", 120, 120, null, 0, 1);
  ins.run("bia", "b-est", d, "jantar", 800, 800, "estimativa", 0, 0); // fica: o real do jantar é da outra conta
  ins.run("bia", "b-descrito", d, "almoco", 340, 340, "estimativa", 0, 0, "arroz e feijão"); // recap descrito: registro real, fica
  ins.run("bia", "b-fruta", d, "almoco", 90, 90, "media", 0, 0);
  const foto = () => db.prepare("SELECT * FROM food_log ORDER BY user_id, id").all().map((r) => ({ ...r }));
  const antes = foto();
  const sql = readFileSync(new URL("../migrations/" + MIG, import.meta.url), "utf8");
  db.exec(sql);
  const depois = foto();
  const mudou = depois.filter((r, i) => JSON.stringify(r) !== JSON.stringify(antes[i])).map((r) => r.id);
  assert.deepEqual(mudou.sort(), ["est-com-manual", "est-com-real"]);
  const sub = depois.find((r) => r.id === "est-com-real")!;
  assert.deepEqual([sub.kcal, sub.protein, sub.kcal_est, sub.protein_est, sub.confidence], [null, null, 900, 10, "substituida"]);
  db.exec(sql);
  assert.deepEqual(foto(), depois, "idempotente");
  // reversível: a volta documentada na migration recompõe as linhas
  db.exec("UPDATE food_log SET kcal = kcal_est, protein = protein_est, confidence = 'estimativa' WHERE confidence = 'substituida'");
  assert.deepEqual(foto(), antes);
});

test("o predicado SQL do total (CONTA_SQL) é o mesmo que a regra do core", () => {
  const DB = fakeD1(), db = DB.raw;
  db.prepare("INSERT INTO user (id,email,created_at) VALUES ('ana','ana@example.invalid',1)").run();
  // sem sorteio: todo par de tipos de linha na mesma refeição de um dia próprio (e cada tipo sozinho), mais uma linha
  // sem refeição. Cobre "Não lembro" não manual com e sem real na mesma refeição, manual, descrito, bebida e substituída.
  type Tipo = [texto: string, conf: string | null, manual: number, bebida: number];
  const NL = "Não lembro (estimativa)";
  const tipos: Tipo[] = [[NL, "estimativa", 0, 0], [NL, "estimativa", 1, 0], [NL, "estimativa", 0, 1], ["arroz e feijão", "estimativa", 0, 0],
    ["sopa", "media", 0, 0], ["sopa", null, 0, 0], ["sopa", null, 0, 1], [NL, "substituida", 0, 0]];
  const ins = db.prepare("INSERT INTO food_log (user_id, id, date, raw_text, meal, kcal, confidence, manual, bebida, source, created_at) VALUES ('ana', ?, ?, ?, ?, 100, ?, ?, ?, 'local', 1)");
  let n = 0, k = 0;
  const grupo = (ts: Tipo[], meal: string | null = "jantar") => { const d = `d${k++}`; for (const [t, c, m, b] of ts) ins.run(`r${n++}`, d, t, meal, c, m, b); };
  for (const a of tipos) { grupo([a]); grupo([a], null); for (const b of tipos) grupo([a, b]); }
  grupo([tipos[0]]); // ainda: "Não lembro" no jantar + real no almoço do mesmo dia → conta
  ins.run(`r${n++}`, `d${k - 1}`, "sopa", "almoco", "media", 0, 0);
  type R = { id: string; date: string; meal: null; confidence: string | null; manual: number; bebida: number; raw_text: string };
  const todas = db.prepare("SELECT id, date, meal, confidence, manual, bebida, raw_text FROM food_log ORDER BY id").all() as R[];
  const core = registrosQueContam(todas.map((r) => ({ ...r, text: r.raw_text, manual: !!r.manual, bebida: !!r.bebida }))).map((r) => r.id).sort();
  const sql = (db.prepare(`SELECT id FROM food_log WHERE user_id = 'ana' AND ${CONTA_SQL} ORDER BY id`).all() as { id: string }[]).map((r) => r.id).sort();
  assert.deepEqual(sql, core);
  // o caso que importa existe dos dois jeitos: "Não lembro" não manual que conta (sem real) e que não conta (com real)
  const nl = todas.filter((r) => r.raw_text === NL && r.confidence === "estimativa" && !r.manual && !r.bebida && r.meal);
  assert.ok(nl.some((r) => core.includes(r.id)) && nl.some((r) => !core.includes(r.id)));
});
