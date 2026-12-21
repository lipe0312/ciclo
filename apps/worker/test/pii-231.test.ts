// #231 S-10f Dado pessoal NÃO reconhecido também não passa. Canário: nomes fictícios plantados em CADA caminho de texto
// livre do Worker (exame, caixa, check-in, check-out, resumo dos dias app/MCP, recap, memória MCP/app criar/editar) →
// nenhum chega ao D1. Padrão suspeito → 422 "dado_pessoal" sem gravar nada. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { afterEach } from "node:test";
import { call, makeEnv, mcp } from "./fakes.ts";
import { EQUIPMENT } from "@ciclo/core";

// #275 dia relativo (2 dias atrás em SP): data fixa saía da janela de 30 dias do MCP com o tempo
const DIA = new Date(Date.now() - 3 * 3600e3 - 2 * 864e5).toISOString().slice(0, 10);
// conta fictícia: nome raro (fora da lista de prenomes) só sai porque é da conta; "Mariana Fictícia" sai pelo prenome
const CONTA = { name: "Zuleica", sobrenome: "Quintanilha", nascimento: "1990-05-01" };
const CANARIOS = ["zuleica", "quintanilha", "mariana", "teixeira", "01/05/1990"];
const dobrar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const plantar = (i: number) => ["ZULEICA quintanilha", "treino com Mariana Teixeira", "zuleica nasceu 01/05/1990"][i % 3];

const ok = async (p: Promise<{ status: number; text: string; data: any }>) => { const r = await p; assert.ok(r.status >= 200 && r.status < 300, `${r.status} ${r.text}`); return r; };
const as = (env: any, user: string) => (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
async function token(env: any, user: string) { return (await ok(call(env, "POST", "/api/account/tokens", { user, body: { label: "t" } }))).data.token as string; }
const tool = async (env: any, tok: string, name: string, args: Record<string, unknown> = {}) => {
  const r = await mcp(env, tok, name, args); assert.equal(r.status, 200);
  return { err: !!r.data.result.isError, out: r.data.result.isError ? r.data.result.content[0].text : JSON.parse(r.data.result.content[0].text) };
};
async function preparar() {
  const env = makeEnv({ KEK_V1: KEK }), c = as(env, "ana"), tok = await token(env, "ana");
  env.DB.raw.prepare("UPDATE user SET name = ?, sobrenome = ?, nascimento = ?").run(CONTA.name, CONTA.sobrenome, CONTA.nascimento);
  return { env, c, tok };
}
/** Todo o D1 (menos a própria conta e os convites) como texto, minúsculo e sem acento. */
function d1Inteiro(env: any): string {
  const tabelas = env.DB.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT IN ('user', 'invites') AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_fts%'").all();
  return dobrar(tabelas.map((t: { name: string }) => JSON.stringify(env.DB.raw.prepare(`SELECT * FROM "${t.name}"`).all())).join("\n"));
}

const KEK = Buffer.alloc(32, 8).toString("base64");
const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });
/** IA falsa (formato OpenAI): sempre repete um nome plantado na resposta. */
function iaFalsa(texto: string) {
  globalThis.fetch = (async (url: string | URL | Request) => {
    const u = String(url);
    if (/\/models(\?|$)/.test(u)) return Response.json({ data: [{ id: "gpt-4.1-mini" }, { id: "gpt-5-mini" }] });
    return Response.json({ choices: [{ message: { content: texto } }], usage: { prompt_tokens: 10, completion_tokens: 10 } });
  }) as typeof fetch;
}
/** #231 revisão: os caminhos de texto livre além de exame, caixa, notas e memória (comida, falta, dor, chat, edição, mídia,
 *  exercício personalizado, resumo do exame e resposta do pedido), cada um com um canário plantado. */
async function caminhosDaRevisao(env: any, c: ReturnType<typeof as>, tok: string) {
  const t = async (name: string, args: Record<string, unknown>) => { const r = await tool(env, tok, name, args); assert.equal(r.err, false, `${name}: ${r.out}`); return r.out; };
  // comida: app (criar, editar, refeição salva) e MCP (registrar com prévia, legado, corrigir, editar)
  const f = (await ok(c("POST", "/api/food", { text: `arroz e feijão com ${plantar(0)}`, date: DIA, meal: "almoco" }))).data;
  await ok(c("PUT", `/api/food/${f.id}`, { text: `arroz, feijão; ${plantar(1)}` }));
  await ok(c("POST", "/api/meal-templates", { name: "Zuleica almoço", text: `frango ${plantar(2)}` }));
  const pv = await t("ciclo_comida_registrar", { texto: `jantei pizza com ${plantar(1)}`, data: DIA, refeicao: "jantar", simular: true,
    itens: [{ nome: "Pizza da Zuleica", quantidade: "2 fatias", kcal: 560, proteina: 24, fonte: "estimativa" }] });
  await t("ciclo_comida_registrar", { confirmar: pv.token });
  await t("ciclo_registrar_comida", { texto: `lanche ${plantar(2)}`, date: DIA, refeicao: "lanche" });
  const cr = await t("ciclo_comida_corrigir", { id: f.id, forcar: true, texto: `arroz ${plantar(0)}`, simular: true });
  if (cr.token) await t("ciclo_comida_corrigir", { confirmar: cr.token });
  const ed = await t("ciclo_comida_editar", { edicoes: [{ id: f.id, descricao: `arroz da ${plantar(0)}`, itens: [{ nome: "Arroz da Zuleica", quantidade: "1 prato", kcal: 300, proteina: 6, fonte: "estimativa" }] }], forcar: true });
  if (ed.token) await t("ciclo_comida_editar", { confirmar: ed.token });
  // falta (app e MCP), dor (app e MCP)
  await ok(c("PUT", "/api/checkout/2026-11-05", { trained: false, motivoFalta: `levei a ${plantar(1)}` }));
  await t("ciclo_marcar_presenca", { date: "2026-11-06", status: "nao_fui", motivo: plantar(0) });
  await ok(c("POST", "/api/pains", { region: "ombro_e", intensity: 1, context: `depois do treino com ${plantar(1)}` }));
  await t("ciclo_registrar_dor", { region: "cervical", intensity: 1, context: plantar(2) });
  // revisão de edição manual, mídia e exercício personalizado (app e MCP)
  // edição manual pendente (fixture direto no D1: a rota exige um treino salvo no dia); a IA conclui com nota
  const uid = env.DB.raw.prepare("SELECT id FROM user LIMIT 1").get().id;
  env.DB.raw.prepare("INSERT INTO plan_edit (user_id, id, date, edit, issues, created_at) VALUES (?, 'ed1', ?, '{}', '[]', 1)").run(uid, DIA);
  await t("ciclo_concluir_revisao", { id: "ed1", review: "ok", nota: `conferido; ${plantar(0)}` });
  await ok(call(env, "POST", `/api/media?note=${encodeURIComponent(plantar(1))}`, { user: "ana", raw: new Uint8Array([137, 80, 78, 71, 1, 2]), ct: "image/png" }));
  const cus = await t("ciclo_exercicio_criar", { jaBusqueiNoCatalogo: true, nome: "Y-T-W fictício", musculo: "post", descricao: `como a ${plantar(1)} ensinou` });
  await ok(c("PATCH", `/api/exercicios-personalizados/${cus.exercicio.id}`, { descricao: `ajuste da ${plantar(0)}` }));
  // resumo do exame (IA) e resposta do pedido da caixa (IA)
  const ex = (await ok(c("POST", "/api/exames", { label: "Sangue", text: "Glicose 92 mg/dL 70 a 99" }))).data;
  await t("ciclo_exame_concluir", { id: ex.id, resumo: { marcadores: [{ nome: "Glicose", valor: 92, unidade: "mg/dL", status: "dentro" }], mudancas: [`falar com ${plantar(1)}`] } });
  const inb = (await ok(c("POST", "/api/inbox", { text: "troca o supino", date: DIA }))).data;
  await t("ciclo_responder_pedido", { id: inb.id, resposta: `Troquei, ${plantar(0)}.` });
  // Chat: mensagem (título), resposta da IA e pedido de alteração
  assert.equal((await c("PUT", "/api/profile", { data: { level: 1, priorities: ["ombro"], minutes: 60, daysTarget: 4, goal: { statement: "objetivo fictício" } } })).status, 200);
  iaFalsa(`Ótimo treino, ${plantar(1)}!`);
  assert.equal((await c("PUT", "/api/gyms/acad1", { name: "Academia fictícia", equipment: EQUIPMENT.map((e) => e.id) })).status, 200);
  const k = await c("POST", "/api/account/chaves", { provedor: "openai", apelido: "Chave fictícia", chave: "sk-" + "proj-" + "CANARIO" + "b".repeat(30), tetoDia: 5, tetoMes: 10, aceiteAvisoGratis: true });
  assert.equal(k.status, 201, k.text);
  const m = (await ok(c("POST", "/api/conversas/mensagens", { conversaId: "nova", texto: `${plantar(0)} treinou hoje` }))).data;
  await ok(c("POST", "/api/chat/responder", { conversaId: m.conversa.id, provedor: "openai" }));
}

test("canário: nome da conta, prenome comum e nascimento plantados em cada caminho de texto livre não chegam ao D1", async () => {
  const { env, c, tok } = await preparar();
  const ex = (await ok(c("POST", "/api/exames", { label: `Sangue ${plantar(0)}`, text: `${plantar(1)}\nPaciente Mariana Teixeira Glicose 92 mg/dL 70 a 99\n${plantar(2)}\nData da coleta: 20/11/2026` }))).data;
  assert.ok(ex.linhasDescartadas >= 2, JSON.stringify(ex));
  await ok(c("POST", "/api/inbox", { text: `troca o supino; ${plantar(0)}`, date: DIA }));
  await ok(c("PUT", `/api/checkin/${DIA}`, { sleepH: 7, energy: 2, soreness: 1, stress: 2, food: 0, note: plantar(1) }));
  await ok(c("PUT", `/api/checkout/${DIA}`, { mood: 3, note: plantar(2) }));
  await ok(c("POST", "/api/diario/resumo", { dias: [{ date: "2026-11-08", note: plantar(0) }, { date: "2026-11-09", note: plantar(1) }] }));
  const m = await tool(env, tok, "ciclo_registrar_resumo_dias", { dias: [{ date: "2026-11-11", note: plantar(2) }] });
  assert.equal(m.err, false, String(m.out));
  await ok(c("POST", "/api/diario/recap", { from: "2026-11-12", to: "2026-11-12", texto: plantar(0) }));
  const mem = await tool(env, tok, "ciclo_memoria_salvar", { fato: `prefere halteres; ${plantar(1)}` });
  assert.equal(mem.err, false, String(mem.out));
  const app = (await ok(c("POST", "/api/claude/memoria", { fato: plantar(2) }))).data;
  await ok(c("PUT", `/api/claude/memoria/${app.id}`, { fato: `joelho dói; ${plantar(0)}` }));

  await caminhosDaRevisao(env, c, tok);

  const d1 = d1Inteiro(env);
  for (const k of CANARIOS) assert.ok(!d1.includes(k), `"${k}" chegou ao D1: ${d1.slice(Math.max(0, d1.indexOf(k) - 300), d1.indexOf(k) + 80)}`);
  // o que não é dado pessoal continua lá
  for (const v of ["glicose 92 mg/dl 70 a 99", "troca o supino", "prefere halteres", "joelho doi", "[nome removido]", "[nascimento removido]"]) assert.ok(d1.includes(v), `sumiu "${v}"`);
  const raw = env.DB.raw.prepare("SELECT raw_text FROM health_exam WHERE id = ?").get(ex.id).raw_text as string;
  assert.equal(raw, "Paciente [nome removido] Glicose 92 mg/dL 70 a 99\nData da coleta: 20/11/2026", "só linhas de resultado + data da coleta");
});

test("422 dado_pessoal com padrão suspeito: nada salvo pela metade, em nenhum caminho", async () => {
  const { env, c, tok } = await preparar();
  const SUS = "consulta com Dr Odete amanhã";
  const conta = () => Object.fromEntries(["health_exam", "inbox", "checkin", "checkout", "claude_memory"].map((t) => [t, env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n]));
  const antes = conta();
  const r1 = await c("POST", "/api/exames", { label: "Sangue", text: `Glicose 92 mg/dL paciente Odete\nData da coleta: 20/11/2026` });
  assert.equal(r1.status, 422, r1.text); assert.equal(r1.data.code, "dado_pessoal"); assert.match(r1.data.error, /Tire o nome/);
  assert.equal((await c("POST", "/api/exames", { label: SUS, text: "Glicose 92 mg/dL" })).status, 422, "o nome do exame também");
  for (const [m, p, b] of [
    ["POST", "/api/inbox", { text: SUS, date: DIA }],
    ["PUT", `/api/checkin/${DIA}`, { sleepH: 7, energy: 2, soreness: 1, stress: 2, food: 0, note: SUS }],
    ["PUT", `/api/checkout/${DIA}`, { mood: 3, note: SUS }],
    ["POST", "/api/diario/resumo", { dias: [{ date: "2026-11-08", note: "ok" }, { date: "2026-11-09", note: SUS }] }],
    ["POST", "/api/diario/recap", { from: "2026-11-12", to: "2026-11-12", texto: SUS }],
    ["POST", "/api/claude/memoria", { fato: SUS }],
  ] as const) {
    const r = await c(m, p, b);
    assert.equal(r.status, 422, `${p}: ${r.text}`); assert.equal(r.data.code, "dado_pessoal", p);
  }
  const mm = await tool(env, tok, "ciclo_memoria_salvar", { fato: SUS });
  assert.equal(mm.err, true, "MCP também recusa");
  assert.deepEqual(conta(), antes, "nada gravado");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM checkout WHERE date = '2026-11-08'").get().n, 0, "resumo: nem o dia bom é gravado");
});

test("laudo sem linha de resultado → 400 sem_resultado; prévia já reduzida passa igual e descarta zero", async () => {
  const { env, c } = await preparar();
  const r = await c("POST", "/api/exames", { label: "Sangue", text: "Laboratório Modelo\nObservação: jejum de 8 horas" });
  assert.equal(r.status, 400); assert.equal(r.data.code, "sem_resultado");
  const so = await c("POST", "/api/exames", { label: "Sangue", text: "Paciente\nColeta em jejum\nData da coleta: 12/10/2026" });
  assert.equal(so.status, 400, "só a data da coleta não é resultado"); assert.equal(so.data.code, "sem_resultado");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM health_exam").get().n, 0);
  const reduzido = "Glicose 92 mg/dL 70 a 99\nData da coleta: 20/11/2026";
  const e = (await ok(c("POST", "/api/exames", { label: "Sangue", text: reduzido }))).data;
  assert.equal(e.linhasDescartadas, 0); assert.equal(e.piiRemovidos, 0);
  assert.equal(env.DB.raw.prepare("SELECT raw_text FROM health_exam WHERE id = ?").get(e.id).raw_text, reduzido);
});
