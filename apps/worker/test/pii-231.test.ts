// #231 S-10f Dado pessoal NÃO reconhecido também não passa. Canário: nomes fictícios plantados em CADA caminho de texto
// livre do Worker (exame, caixa, check-in, check-out, resumo dos dias app/MCP, recap, memória MCP/app criar/editar) →
// nenhum chega ao D1. Padrão suspeito → 422 "dado_pessoal" sem gravar nada. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv, mcp } from "./fakes.ts";

const DIA = "2026-11-10";
// conta fictícia: nome raro (fora da lista de prenomes) só sai porque é da conta; "Mariana Fictícia" sai pelo prenome
const CONTA = { name: "Zuleica", sobrenome: "Quintanilha", nascimento: "1990-05-01" };
const CANARIOS = ["zuleica", "quintanilha", "mariana", "ficticia", "01/05/1990"];
const dobrar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const plantar = (i: number) => ["ZULEICA quintanilha", "treino com Mariana Fictícia", "zuleica nasceu 01/05/1990"][i % 3];

const ok = async (p: Promise<{ status: number; text: string; data: any }>) => { const r = await p; assert.ok(r.status >= 200 && r.status < 300, `${r.status} ${r.text}`); return r; };
const as = (env: any, user: string) => (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
async function token(env: any, user: string) { return (await ok(call(env, "POST", "/api/account/tokens", { user, body: { label: "t" } }))).data.token as string; }
const tool = async (env: any, tok: string, name: string, args: Record<string, unknown> = {}) => {
  const r = await mcp(env, tok, name, args); assert.equal(r.status, 200);
  return { err: !!r.data.result.isError, out: r.data.result.isError ? r.data.result.content[0].text : JSON.parse(r.data.result.content[0].text) };
};
async function preparar() {
  const env = makeEnv(), c = as(env, "ana"), tok = await token(env, "ana");
  env.DB.raw.prepare("UPDATE user SET name = ?, sobrenome = ?, nascimento = ?").run(CONTA.name, CONTA.sobrenome, CONTA.nascimento);
  return { env, c, tok };
}
/** Todo o D1 (menos a própria conta e os convites) como texto, minúsculo e sem acento. */
function d1Inteiro(env: any): string {
  const tabelas = env.DB.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT IN ('user', 'invites') AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%_fts%'").all();
  return dobrar(tabelas.map((t: { name: string }) => JSON.stringify(env.DB.raw.prepare(`SELECT * FROM "${t.name}"`).all())).join("\n"));
}

test("canário: nome da conta, prenome comum e nascimento plantados em cada caminho de texto livre não chegam ao D1", async () => {
  const { env, c, tok } = await preparar();
  const ex = (await ok(c("POST", "/api/exames", { label: `Sangue ${plantar(0)}`, text: `${plantar(1)}\nPaciente Mariana Fictícia Glicose 92 mg/dL 70 a 99\n${plantar(2)}\nData da coleta: 20/11/2026` }))).data;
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

  const d1 = d1Inteiro(env);
  for (const k of CANARIOS) assert.ok(!d1.includes(k), `"${k}" chegou ao D1`);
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
  const reduzido = "Glicose 92 mg/dL 70 a 99\nData da coleta: 20/11/2026";
  const e = (await ok(c("POST", "/api/exames", { label: "Sangue", text: reduzido }))).data;
  assert.equal(e.linhasDescartadas, 0); assert.equal(e.piiRemovidos, 0);
  assert.equal(env.DB.raw.prepare("SELECT raw_text FROM health_exam WHERE id = ?").get(e.id).raw_text, reduzido);
});
