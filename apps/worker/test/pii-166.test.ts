// #166 S-02 Filtro de dado pessoal no Worker (defesa em profundidade): exame, caixa de pedidos, notas do check-in e do
// diário e memória da IA gravam o texto JÁ filtrado e devolvem só { total, tipos }; o MCP avisa a IA; nada disso vai
// para log (console espionado). CPF gerado pelo algoritmo, nomes e contatos fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv, mcp } from "./fakes.ts";
import { filtrarPii } from "@ciclo/core/pii";

function cpfDe(base9: string): string {
  const d = base9.split("").map(Number);
  const dv = (arr: number[]) => { const p0 = arr.length + 1; const s = arr.reduce((a, x, i) => a + x * (p0 - i), 0); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  const d1 = dv(d), d2 = dv([...d, d1]);
  return base9 + d1 + d2;
}
const CPF = cpfDe("390533447"), TEL = "(71) 99999-0001", EMAIL = "fulano.tal@exemplo.com", NOME = "Fulano de Tal Exemplo";
const SEGREDOS = [CPF, TEL, "99999-0001", EMAIL, NOME, "Fulano"];
const DIA = "2026-11-10";

const ok = async (p: Promise<{ status: number; text: string; data: any }>) => { const r = await p; assert.ok(r.status >= 200 && r.status < 300, `${r.status} ${r.text}`); return r; };
const as = (env: any, user: string) => (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
async function token(env: any, user: string) { return (await ok(call(env, "POST", "/api/account/tokens", { user, body: { label: "t" } }))).data.token as string; }
const tool = async (env: any, tok: string, name: string, args: Record<string, unknown> = {}) => {
  const r = await mcp(env, tok, name, args); assert.equal(r.status, 200);
  return { err: !!r.data.result.isError, out: r.data.result.isError ? r.data.result.content[0].text : JSON.parse(r.data.result.content[0].text) };
};
/** Espiona console.* enquanto `f` roda; devolve tudo o que foi escrito. */
async function espiarConsole(f: () => Promise<void>): Promise<string> {
  const c = console as unknown as Record<string, (...a: unknown[]) => void>, nomes = ["log", "info", "warn", "error", "debug"], orig = nomes.map((k) => c[k]);
  const saida: string[] = [];
  nomes.forEach((k) => { c[k] = (...a: unknown[]) => { saida.push(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" ")); }; });
  try { await f(); } finally { nomes.forEach((k, i) => { c[k] = orig[i]; }); }
  return saida.join("\n");
}
const semSegredo = (texto: string, onde: string) => { for (const s of SEGREDOS) assert.ok(!String(texto).includes(s), `${onde} tem "${s}": ${texto}`); };

test("POST /api/exames: grava o texto e o nome filtrados, devolve a contagem (cliente sem a prévia também fica protegido)", async () => {
  const env = makeEnv(), c = as(env, "ana"), tok = await token(env, "ana");
  const laudo = `Paciente: ${NOME}  CPF ${CPF}\nTel: ${TEL}\nHemoglobina 13,5 g/dL 13,5 a 17,5\nPlaquetas 250.000 /mm³\nData da coleta: 20/11/2026`;
  const r = (await ok(c("POST", "/api/exames", { label: `Sangue ${EMAIL}`, text: laudo }))).data;
  assert.equal(r.piiRemovidos, 4);
  assert.deepEqual(r.pii, { total: 4, tipos: ["cpf", "telefone", "email", "nome"] });
  const row = env.DB.raw.prepare("SELECT label, raw_text FROM health_exam WHERE id = ?").get(r.id);
  semSegredo(row.raw_text, "raw_text"); semSegredo(row.label, "label");
  assert.match(row.raw_text, /Hemoglobina 13,5 g\/dL 13,5 a 17,5/); assert.match(row.raw_text, /Plaquetas 250\.000/); assert.match(row.raw_text, /20\/11\/2026/);
  assert.equal(row.label, "Sangue [e-mail removido]");
  const p = (await tool(env, tok, "ciclo_exame_pendente")).out;
  semSegredo(p.exame.texto, "ciclo_exame_pendente"); assert.ok(!p.exame.texto.includes("CPF"), "#231 linha de cadastro nem chega ao D1");
  // texto que já veio filtrado da prévia passa igual e a contagem é zero
  const r2 = (await ok(c("POST", "/api/exames", { label: "Lipidograma", text: row.raw_text }))).data;
  assert.equal(r2.piiRemovidos, 0); assert.equal(r2.pii, undefined);
  assert.equal(env.DB.raw.prepare("SELECT raw_text FROM health_exam WHERE id = ?").get(r2.id).raw_text, row.raw_text);
});

test("caixa de pedidos, notas do check-in e do diário gravam filtrado e avisam { total, tipos }", async () => {
  const env = makeEnv(), c = as(env, "ana");
  const inb = (await ok(c("POST", "/api/inbox", { text: `troca o supino 3x10 com 20 kg; meu zap é ${TEL}`, date: DIA }))).data;
  assert.deepEqual(inb.pii, { total: 1, tipos: ["telefone"] });
  const txt = env.DB.raw.prepare("SELECT text FROM inbox WHERE id = ?").get(inb.id).text;
  semSegredo(txt, "inbox"); assert.match(txt, /supino 3x10 com 20 kg/);
  const limpo = (await ok(c("POST", "/api/inbox", { text: "Pedido: troca o supino por crucifixo", date: DIA }))).data;
  assert.equal(limpo.pii, undefined, "sem nada removido, a resposta não muda");

  const ci = (await ok(c("PUT", `/api/checkin/${DIA}`, { sleepH: 7, energy: 2, soreness: 1, stress: 2, food: 0, note: `médico disse ok, e-mail ${EMAIL}` }))).data;
  assert.deepEqual(ci, { ok: true, pii: { total: 1, tipos: ["email"] } });
  semSegredo(env.DB.raw.prepare("SELECT note FROM checkin WHERE date = ?").get(DIA).note, "checkin");

  const co = (await ok(c("PUT", `/api/checkout/${DIA}`, { mood: 3, note: `CPF ${CPF}, treino de ombro` }))).data;
  assert.deepEqual(co.pii, { total: 1, tipos: ["cpf"] });
  const nota = env.DB.raw.prepare("SELECT note FROM checkout WHERE date = ?").get(DIA).note;
  semSegredo(nota, "checkout"); assert.equal(nota, "CPF [CPF removido], treino de ombro");
  assert.equal((await ok(c("PUT", `/api/checkout/${DIA}`, { mood: 3, note: "3x12 com 8 kg" }))).data.pii, undefined);
});

test("memória da IA: MCP grava filtrado e diz à IA o que saiu; app (criar e editar) também filtra", async () => {
  const env = makeEnv(), c = as(env, "ana"), tok = await token(env, "ana");
  const r = await tool(env, tok, "ciclo_memoria_salvar", { fato: `prefere halteres; contato ${EMAIL}` });
  assert.equal(r.err, false, String(r.out));
  assert.equal(r.out.fato, "prefere halteres; contato [e-mail removido]");
  assert.deepEqual(r.out.pii, { total: 1, tipos: ["email"] });
  assert.match(r.out.piiRemovido, /Removemos 1 dado pessoal: e-mail.*não tente gravar esse dado de novo/);
  semSegredo(JSON.stringify(r.out), "resposta MCP");
  const app = (await ok(c("POST", "/api/claude/memoria", { fato: `Paciente: ${NOME}` }))).data;
  assert.equal(app.fato, "Paciente: [dado pessoal removido]"); assert.deepEqual(app.pii, { total: 1, tipos: ["nome"] });
  const ed = (await ok(c("PUT", `/api/claude/memoria/${app.id}`, { fato: `joelho dói; tel ${TEL}` }))).data;
  assert.equal(ed.fato, "joelho dói; tel [telefone removido]");
  for (const row of env.DB.raw.prepare("SELECT fact FROM claude_memory").all()) semSegredo(row.fact, "claude_memory");
  const sem = await tool(env, tok, "ciclo_memoria_salvar", { fato: "treina às 7h, 3x por semana" });
  assert.equal(sem.out.piiRemovido, undefined); assert.equal(sem.out.pii, undefined);
});

test("nada de dado pessoal em log, nem a contagem junto do id da conta", async () => {
  const env = makeEnv(), c = as(env, "ana"), tok = await token(env, "ana");
  const saida = await espiarConsole(async () => {
    await ok(c("POST", "/api/exames", { label: "Sangue", text: `Paciente: ${NOME}\nCPF ${CPF} Tel: ${TEL} ${EMAIL}\nGlicose 92 mg/dL` }));
    await ok(c("POST", "/api/inbox", { text: `me liga ${TEL}`, date: DIA }));
    await ok(c("PUT", `/api/checkout/${DIA}`, { note: `CPF ${CPF}` }));
    await ok(c("PUT", `/api/checkin/${DIA}`, { sleepH: 7, energy: 2, soreness: 1, stress: 2, food: 0, note: EMAIL }));
    await tool(env, tok, "ciclo_memoria_salvar", { fato: `Nome: ${NOME}` });
  });
  semSegredo(saida, "console");
  assert.ok(!/pii|removid/i.test(saida), `o filtro não loga nada: ${saida}`);
});

test("resumo dos dias (app e MCP) e recap do período gravam a nota filtrada e avisam", async () => {
  const env = makeEnv(), c = as(env, "ana"), tok = await token(env, "ana");
  const nota = (d: string) => env.DB.raw.prepare("SELECT note FROM checkout WHERE date = ?").get(d).note as string;
  const r = (await ok(c("POST", "/api/diario/resumo", { dias: [{ date: "2026-11-09", note: `liguei ${TEL}` }, { date: "2026-11-10", note: "treino de ombro" }] }))).data;
  assert.deepEqual(r.pii, { total: 1, tipos: ["telefone"] });
  semSegredo(nota("2026-11-09"), "resumo"); assert.equal(nota("2026-11-10"), "treino de ombro");
  const m = await tool(env, tok, "ciclo_registrar_resumo_dias", { dias: [{ date: "2026-11-11", note: `CPF ${CPF}` }] });
  assert.equal(m.err, false, String(m.out)); assert.deepEqual(m.out.pii, { total: 1, tipos: ["cpf"] });
  semSegredo(nota("2026-11-11"), "resumo MCP");
  const rc = (await ok(c("POST", "/api/diario/recap", { from: "2026-11-12", to: "2026-11-12", texto: `fim de semana ok, ${EMAIL}` }))).data;
  assert.deepEqual(rc.pii, { total: 1, tipos: ["email"] });
  semSegredo(nota("2026-11-12"), "recap");
});

test("texto filtrado fica dentro do limite do campo (marcador maior que o dado): nunca 500 com entrada válida", async () => {
  const env = makeEnv(), c = as(env, "ana"), tok = await token(env, "ana");
  // #231 só linhas de resultado chegam ao D1: o e-mail vai colado numa linha de resultado para crescer depois do filtro
  const ex = (await ok(c("POST", "/api/exames", { label: "Dr. Ana Dr. Bia Dr. Cid Dr. Dan Dr. Eva Dr. Fei Dr. Gil Dr. Hal Dr. Ivo Dr. Jo", text: ("Glicose 92 mg/dL " + "a@b.co ".repeat(20) + "\n").repeat(370) }))).data;
  const row = env.DB.raw.prepare("SELECT label, raw_text FROM health_exam WHERE id = ?").get(ex.id);
  assert.ok(row.label.length <= 80, row.label); assert.ok(row.raw_text.length <= 60000, String(row.raw_text.length));
  assert.match(row.raw_text, /removido\]$/);
  const co = await c("PUT", `/api/checkout/${DIA}`, { note: "a@b.co ".repeat(142) });
  assert.equal(co.status, 200, co.text);
  assert.ok(env.DB.raw.prepare("SELECT note FROM checkout WHERE date = ?").get(DIA).note.length <= 1000);
  const mem = await tool(env, tok, "ciclo_memoria_salvar", { fato: "a@b.co ".repeat(22) });
  assert.equal(mem.err, false, String(mem.out)); assert.ok(mem.out.fato.length <= 160);
});

test("ponta a ponta: o texto da prévia (filtro no app) é o que fica gravado no D1", async () => {
  const env = makeEnv(), c = as(env, "ana");
  const laudo = "Convênio: Unimed TSH 2,15 µUI/mL\nPlano: Amil Ferritina 120\nConvênio: Bradesco Saúde LDL 100\nPaciente: Fulano Hemoglobina 13,5 g/dL\nNome: Fulano Glicemia: 92\nData de Nascimento: 01/02/1990 Glicose 92 mg/dL\nRG: 12.345.678-9 Ferritina 120 ng/mL";
  const previa = filtrarPii(laudo).texto;
  const r = (await ok(c("POST", "/api/exames", { label: filtrarPii("Exame Convênio: Unimed").texto, text: previa }))).data;
  assert.equal(r.piiRemovidos, 0);
  assert.equal(env.DB.raw.prepare("SELECT raw_text FROM health_exam WHERE id = ?").get(r.id).raw_text, previa);
  for (const v of ["TSH 2,15", "Ferritina 120", "LDL 100", "Hemoglobina 13,5", "Glicemia: 92", "Glicose 92", "Ferritina 120 ng/mL"]) assert.ok(previa.includes(v), v);
});
