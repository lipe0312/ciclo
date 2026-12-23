// #247 revisão de risco: recap descrito é registro real; recap real troca o "Não lembro"; apagar/mover/desfazer devolvem a
// estimativa; token pendente não reativa substituída; corrigir v1, item de 0 kcal e bebida no "substituir". Tudo fictício.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { autorizarEnvios, call, makeEnv, mcp } from "./fakes.ts";
import { devEmail } from "../src/auth.ts";

const SP = 3 * 3600e3;
const dia = (n: number) => new Date(Date.now() - SP + n * 864e5).toISOString().slice(0, 10);
const NL = "Não lembro (estimativa)";
// #275 sem rede: item fora da TACO ("omelete") ia ao OpenFoodFacts de verdade e o teste dependia da internet e da carga.
// Offline o Worker segue sem candidato externo, que é o mesmo resultado (a IA falsa do makeEnv não devolve porção válida).
const fetchReal = globalThis.fetch;
let externos = 0;
before(() => { globalThis.fetch = (async () => { externos++; throw new Error("rede desligada no teste"); }) as typeof fetch; });
after(() => { globalThis.fetch = fetchReal; });

async function conta(env: any, user: string) {
  const ok = async (m: string, p: string, body?: unknown) => { const r = await call(env, m, p, { user, body }); assert.ok(r.status < 300, `${m} ${p}: ${r.status} ${r.text}`); return r.data; };
  const t = await ok("POST", "/api/account/tokens", { label: "teste" });
  const tool = async (name: string, args: Record<string, unknown> = {}) => {
    const r = await mcp(env, t.token, name, args);
    assert.equal(r.status, 200, r.text);
    assert.ok(!r.data.result.isError, r.data.result.content[0].text);
    return JSON.parse(r.data.result.content[0].text);
  };
  const lista = async (d: string) => (await ok("GET", `/api/food?from=${d}&to=${d}`)).entries as { id: string; meal: string; kcal: number | null; text: string }[];
  const total = async (d: string) => (await lista(d)).reduce((s, e) => s + (e.kcal ?? 0), 0);
  const id = (env.DB.raw.prepare("SELECT id FROM user WHERE email = ?").get(devEmail(user)) as { id: string }).id;
  const linha = (fid: string) => ({ ...(env.DB.raw.prepare("SELECT confidence, kcal FROM food_log WHERE user_id = ? AND id = ?").get(id, fid) as object) });
  return { ok, tool, lista, total, id, linha };
}
const recap = (d: string, meal: string, o: { text?: string; naoLembro?: boolean }) => ({ from: d, to: d, refeicoes: [{ date: d, meal, ...o }] });
async function estimativa(a: Awaited<ReturnType<typeof conta>>, d: string, meal: string) {
  await a.ok("POST", "/api/diario/recap", recap(d, meal, { naoLembro: true }));
  return (await a.lista(d)).find((e) => e.meal === meal && e.text === NL)!;
}

test("A: recap descrito (\"arroz e feijão\") é registro da pessoa: a fruta do app soma, não apaga", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  await a.ok("POST", "/api/diario/recap", recap(d, "almoco", { text: "arroz e feijão" }));
  const descrito = (await a.lista(d))[0];
  assert.ok(descrito.kcal! > 0);
  await a.ok("POST", "/api/food", { date: d, meal: "almoco", text: "banana", kcal: 90, protein: 1 });
  assert.equal(await a.total(d), descrito.kcal! + 90);
  assert.equal(a.linha(descrito.id).confidence, "estimativa", "não foi marcado");
});

test("B: o relato do jantar pelo recap troca o \"Não lembro\" do jantar (não é descartado); repetir não duplica", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  const nl = await estimativa(a, d, "jantar");
  await a.ok("POST", "/api/diario/recap", recap(d, "jantar", { text: "2 ovos e pão" }));
  const l = await a.lista(d);
  assert.deepEqual(l.map((e) => e.text), ["2 ovos e pão"]);
  assert.equal(a.linha(nl.id).confidence, "substituida");
  await a.ok("POST", "/api/diario/recap", recap(d, "jantar", { text: "2 ovos e pão" }));
  await a.ok("POST", "/api/diario/recap", recap(d, "jantar", { naoLembro: true }));
  assert.equal((await a.lista(d)).length, 1);
});

test("C: apagar, mover de refeição ou desfazer o real devolve a estimativa; o recap não regrava por cima", async () => {
  const env = autorizarEnvios(makeEnv()), d = dia(-1), a = await conta(env, "ana");
  const nl = await estimativa(a, d, "jantar");
  // apagar
  const r1 = await a.ok("POST", "/api/food", { date: d, meal: "jantar", text: "sopa", kcal: 300, protein: 10 });
  assert.equal(await a.total(d), 300);
  await a.ok("DELETE", `/api/food/${r1.id}`);
  assert.equal(await a.total(d), nl.kcal, "a estimativa voltou");
  assert.deepEqual(a.linha(nl.id), { confidence: "estimativa", kcal: nl.kcal });
  await a.ok("POST", "/api/diario/recap", recap(d, "jantar", { naoLembro: true }));
  assert.equal((await a.lista(d)).length, 1, "sem estimativa duplicada");
  // mover o real para outra refeição
  const r2 = await a.ok("POST", "/api/food", { date: d, meal: "jantar", text: "sopa", kcal: 300, protein: 10 });
  assert.equal(await a.total(d), 300);
  await a.ok("PUT", `/api/food/${r2.id}`, { meal: "almoco" });
  assert.equal(await a.total(d), 300 + nl.kcal!);
  await a.ok("DELETE", `/api/food/${r2.id}`);
  // desfazer o lote do MCP
  const antesDaBusca = externos;
  const p = await a.tool("ciclo_comida_registrar", { texto: "jantar: omelete", data: d, refeicao: "jantar", itens: [{ nome: "Omelete", kcal: 400, proteina: 20, fonte: "estimativa" }], simular: true });
  assert.ok(externos > antesDaBusca, "\"omelete\" fora da TACO passa pela busca externa (offline aqui)");
  await a.tool("ciclo_comida_registrar", { confirmar: p.token });
  assert.equal(a.linha(nl.id).confidence, "substituida");
  const dz = await a.tool("ciclo_comida_desfazer");
  await a.tool("ciclo_comida_desfazer", { confirmar: dz.token });
  assert.equal(await a.total(d), nl.kcal);
  assert.equal((await a.tool("ciclo_comida_dia", { date: d })).total.kcal, nl.kcal);
});

test("D: token de edição pendente não reativa uma estimativa que o real já trocou", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  const nl = await estimativa(a, d, "jantar");
  const p = await a.tool("ciclo_comida_editar", { edicoes: [{ id: nl.id, itens: [{ nome: "Lasanha", quantidade: "1 prato", kcal: 600, proteina: 30, fonte: "estimativa" }] }], simular: true });
  await a.ok("POST", "/api/food", { date: d, meal: "jantar", text: "peixe", kcal: 650, protein: 40 });
  const g = await a.tool("ciclo_comida_editar", { confirmar: p.token });
  assert.equal(g.editado, 0);
  assert.equal(await a.total(d), 650);
  assert.equal(a.linha(nl.id).confidence, "substituida");
  // corrigir por id também não acha a substituída
  const r = await mcp(env, (await a.ok("POST", "/api/account/tokens", { label: "x" })).token, "ciclo_comida_corrigir", { id: nl.id, kcal: 500, proteina: 20, confianca: "media" });
  assert.ok(r.data.result.isError);
  assert.equal(await a.total(d), 650);
});

test("E: corrigir v1 transforma a linha em real e troca as outras estimativas da refeição no mesmo lote", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  const ins = env.DB.raw.prepare(`INSERT INTO food_log (user_id, id, date, raw_text, meal, kcal, protein, kcal_est, protein_est, confidence, source, created_at) VALUES (?, ?, ?, '${NL}', 'jantar', 700, 10, 700, 10, 'estimativa', 'local', 1)`);
  ins.run(a.id, "x", d); ins.run(a.id, "y", d);
  assert.deepEqual(await a.tool("ciclo_comida_corrigir", { id: "x", kcal: 500, proteina: 20, confianca: "media" }), { ok: true });
  assert.equal(a.linha("y").confidence, "substituida");
  assert.equal(await a.total(d), 500);
});

test("F: registro real de 0 kcal e 0 g também troca a estimativa (conta pela existência)", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  const nl = await estimativa(a, d, "jantar");
  const p = await a.tool("ciclo_comida_registrar", { texto: "jantar: chá", data: d, refeicao: "jantar", itens: [{ nome: "Chá sem açúcar", kcal: 0, proteina: 0, fonte: "estimativa" }], simular: true });
  assert.equal(p.totalDoDiaDepois.kcal, p.refeicoes[0].kcal);
  const g = await a.tool("ciclo_comida_registrar", { confirmar: p.token });
  assert.equal(a.linha(nl.id).confidence, "substituida");
  assert.equal(await a.total(d), g.totalDoDia.kcal);
  assert.equal(g.totalDoDia.kcal, p.totalDoDiaDepois.kcal);
});

test("G: bebida no jantar não entra no \"substituir\": a prévia bate com o gravado", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  await a.ok("POST", "/api/food", { date: d, meal: "jantar", bebida: true, ml: 350, teor: 5 });
  await a.ok("POST", "/api/food", { date: d, meal: "jantar", text: "pizza", kcal: 800, protein: 30 });
  await estimativa(a, d, "lanche");
  const antes = await a.total(d);
  const args = { texto: "jantar: frango", data: d, refeicao: "jantar", modo: "substituir", itens: [{ nome: "Frango", kcal: 650, proteina: 45, fonte: "estimativa" }] };
  const p = await a.tool("ciclo_comida_registrar", { ...args, simular: true });
  const g = await a.tool("ciclo_comida_registrar", { confirmar: p.token, modo: "substituir" });
  assert.equal(g.totalDoDia.kcal, p.totalDoDiaDepois.kcal, "prévia = gravado");
  assert.equal(await a.total(d), p.totalDoDiaDepois.kcal);
  assert.equal(await a.total(d), antes - 800 + p.refeicoes[0].kcal, "a bebida ficou");
});

test("bughunter 1: apagar ou mover o real devolve, na própria resposta, o dia com a estimativa de volta", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  const nl = await estimativa(a, d, "jantar");
  const r1 = await a.ok("POST", "/api/food", { date: d, meal: "jantar", text: "sopa", kcal: 300, protein: 10 });
  const del = await a.ok("DELETE", `/api/food/${r1.id}`);
  assert.deepEqual(del.dia.map((e: { id: string; kcal: number }) => [e.id, e.kcal]), [[nl.id, nl.kcal]]);
  const r2 = await a.ok("POST", "/api/food", { date: d, meal: "jantar", text: "sopa", kcal: 300, protein: 10 });
  const put = await a.ok("PUT", `/api/food/${r2.id}`, { meal: "almoco" });
  assert.deepEqual(put.dia.map((e: { id: string }) => e.id).sort(), [nl.id, r2.id].sort());
});

test("bughunter 2: recap com o texto exato do \"Não lembro\" (sem naoLembro) 2× não duplica a estimativa", async () => {
  const env = makeEnv(), d = dia(-1), a = await conta(env, "ana");
  for (let i = 0; i < 2; i++) await a.ok("POST", "/api/diario/recap", recap(d, "jantar", { text: NL }));
  const l = await a.lista(d);
  assert.equal(l.length, 1);
  assert.equal(a.linha(l[0].id).confidence, "estimativa");
});

test("bughunter 3: item de 0 kcal e 0 g que troca a estimativa responde gravado (um dia e vários dias)", async () => {
  const env = makeEnv(), d = dia(-1), d2 = dia(-2), a = await conta(env, "ana");
  await estimativa(a, d, "jantar");
  const cha = { nome: "Chá sem açúcar", kcal: 0, proteina: 0, fonte: "estimativa" };
  const p = await a.tool("ciclo_comida_registrar", { texto: "jantar: chá", data: d, refeicao: "jantar", itens: [cha], simular: true });
  const g = await a.tool("ciclo_comida_registrar", { confirmar: p.token });
  assert.equal(g.gravado, true);
  assert.match(g.mensagem, /^Subi jantar \(troquei a estimativa de [\d.]+ kcal\)/);
  assert.match(g.refeicoes[0].substituiuEstimativa, /^troquei a estimativa de/);
  // lote de vários dias só de zerados
  await estimativa(a, d2, "jantar");
  const pd = await a.tool("ciclo_comida_registrar", { dias: [{ data: d2, texto: "jantar: chá" }, { data: d, texto: "ceia: chá" }],
    itens: [{ ...cha, data: d2, refeicao: "jantar" }, { ...cha, data: d, refeicao: "ceia" }], simular: true });
  const gd = await a.tool("ciclo_comida_registrar", { confirmar: pd.token });
  assert.equal(gd.gravado, true, JSON.stringify(gd).slice(0, 300));
  assert.equal(await a.total(d2), 0);
});
