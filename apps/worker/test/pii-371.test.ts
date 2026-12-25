// #371 item 5: `ciclo_responder_pedido` filtra a resposta uma vez só (uma leitura da conta no D1), e o que vai para a caixa
// continua filtrado nos três caminhos (pedido comum, revisão aplicada e revisão já feita). Nomes inventados.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv, mcp } from "./fakes.ts";

const QUA = "2026-11-18", SAB = "2026-11-21";
const RESPOSTA = "Revisado. A Sra. zuleica quintanilha e Marcos Quintanilha: pediram menos volume. Supino 3x10.";

/** Conta fictícia com um treino gerado no sábado e o pedido de revisão pendente. */
async function comRevisaoPendente(env: any) {
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user: "ana", body });
  assert.equal((await c("PUT", "/api/profile", { data: { level: 1, priorities: ["ombro"], minutes: 60, daysTarget: 4, daysUsual: ["seg", "ter", "qui", "sex"], prefs: {}, pinned: {}, avoid: [], goal: { statement: "objetivo fictício" } } })).status, 200);
  assert.equal((await c("PUT", "/api/gyms/acad1", { name: "Academia Exemplo", equipment: ["halteres", "banco", "polia", "barra"] })).status, 200);
  const token = (await c("POST", "/api/account/tokens", { label: "teste" })).data.token as string;
  assert.equal((await c("POST", `/api/week/day/${SAB}/gerar-treino`, { today: QUA })).status, 200);
  const id = env.DB.raw.prepare("SELECT id FROM inbox WHERE action = 'revisar_treino' AND status = 'pendente'").get().id;
  return { token, id: id as string };
}

test("ciclo_responder_pedido lê a conta uma vez por resposta e grava filtrado", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${QUA}T15:00:00Z`));
  const env = makeEnv();
  const { token, id } = await comRevisaoPendente(env);

  let leituras = 0;
  const prepare = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql: string) => { if (sql.startsWith("SELECT name, sobrenome, email, nascimento FROM user")) leituras++; return prepare(sql); };
  const responder = async (rotulo: string) => {
    env.DB.raw.prepare("UPDATE inbox SET response = NULL WHERE id = ?1").run(id);
    leituras = 0;
    const r = await mcp(env, token, "ciclo_responder_pedido", { id, resposta: RESPOSTA });
    assert.equal(r.status, 200, r.text); assert.equal(!!r.data.result.isError, false, r.text);
    assert.equal(leituras, 1, `${rotulo}: leituras da conta`);
    const row = env.DB.raw.prepare("SELECT status, response FROM inbox WHERE id = ?1").get(id);
    assert.equal(row.status, "respondido", rotulo);
    for (const w of ["zuleica", "quintanilha", "marcos"]) assert.ok(!String(row.response).toLowerCase().includes(w), `${rotulo}: "${w}" chegou ao D1: ${row.response}`);
    assert.ok(String(row.response).includes("[nome removido]") && String(row.response).includes("Supino 3x10"), `${rotulo}: ${row.response}`);
    return JSON.parse(r.data.result.content[0].text);
  };
  assert.equal((await responder("revisão aplicada")).change.date, SAB);
  assert.equal((await responder("revisão já feita")).change.revisao, "ignorada");
  env.DB.raw.prepare("UPDATE inbox SET action = 'pergunta', text = 'oi' WHERE id = ?1").run(id);
  await responder("pedido comum");
});

test("revisão aplicada grava pelo id do pedido: um já respondido é atualizado e um inexistente não recebe ok", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${QUA}T15:00:00Z`));
  const env = makeEnv();
  const { token, id } = await comRevisaoPendente(env);
  // o mesmo dia tem outro pedido de revisão, já respondido: a resposta vai para o id informado
  env.DB.raw.prepare("INSERT INTO inbox (id, user_id, created_at, action, text, tier, status, response) SELECT 'velho', user_id, created_at, action, text, tier, 'respondido', 'antiga' FROM inbox WHERE id = ?1").run(id);
  const nao = await mcp(env, token, "ciclo_responder_pedido", { id: "nao-existe", resposta: RESPOSTA });
  assert.equal(!!nao.data.result.isError, true, nao.text);
  assert.equal(env.DB.raw.prepare("SELECT status FROM inbox WHERE id = ?1").get(id).status, "pendente");
  const r = await mcp(env, token, "ciclo_responder_pedido", { id: "velho", resposta: RESPOSTA });
  assert.equal(!!r.data.result.isError, false, r.text);
  const { response, change } = env.DB.raw.prepare("SELECT response, change FROM inbox WHERE id = 'velho'").get();
  assert.ok(String(response).includes("Supino 3x10") && !String(response).toLowerCase().includes("quintanilha"), String(response));
  assert.equal(JSON.parse(change).date, SAB);
});
