// #615 §5: cada cópia e cada campo do mapa, contra o banco de verdade (migrations). É o SQL que o executor (#618) usa:
// `DELETE FROM <tabela> WHERE user_id = ?1 AND (<onde>)` e `UPDATE <tabela> SET … WHERE <user_id|id> = ?1 [AND (<onde>)]`. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CAMPOS_DA_CATEGORIA, CATEGORIAS, COPIAS_DA_CATEGORIA } from "@ciclo/core";
import { fakeD1 } from "./fakes.ts";

type Db = ReturnType<typeof fakeD1>["raw"];
function banco() {
  const db = fakeD1().raw;
  for (const u of ["a", "b"]) db.prepare("INSERT INTO user (id, email, created_at, last_seen_at, altura_cm, peso_kg) VALUES (?, ?, 1, 1, 170, 70)").run(u, `${u}@exemplo.com`);
  return db;
}
const inbox = (db: Db, u: string, id: string, action: string) =>
  db.prepare("INSERT INTO inbox (user_id, id, created_at, text, action, tier) VALUES (?, ?, 1, 'texto fictício', ?, 'haiku')").run(u, `${u}-${id}`, action);
const SEMEAR: Record<string, (db: Db, u: string, ref: string, valor: string) => void> = {
  inbox: (db, u, ref, v) => inbox(db, u, ref, v),
  busca: (db, u, ref, v) => db.prepare("INSERT INTO busca (texto, user_id, fonte, ref, date) VALUES ('texto', ?, ?, ?, '2026-12-01')").run(u, v, `${u}-${ref}`),
  mcp_previa: (db, u, ref, v) => db.prepare("INSERT INTO mcp_previa (user_id, token_hash, kind, payload, created_at, expires_at) VALUES (?, ?, ?, '{}', 1, 2)").run(u, ref.repeat(64).slice(0, 64), v),
  chat_proposta: (db, u, ref, v) => db.prepare("INSERT INTO chat_proposta (user_id, id, ferramenta, args, previa, status, criado_em) VALUES (?, ?, ?, '{}', '{}', 'pendente', 1)").run(u, `proposta-${u}-${ref}`, v),
  conversa_msg: (db, u, ref, v) => {
    db.prepare("INSERT OR IGNORE INTO conversa (user_id, id, titulo, created_at, updated_at) VALUES (?, 'conversa-1', 'Fictícia', 1, 1)").run(u);
    inbox(db, u, `pedido-${ref}`, v);
    db.prepare("INSERT INTO conversa_msg (user_id, conversa_id, id, papel, texto, pedido_id, created_at) VALUES (?, 'conversa-1', ?, 'usuario', 'texto', ?, 1)").run(u, `mensagem-${ref}`, `${u}-pedido-${ref}`);
  },
};
const um = (re: RegExp, onde: string) => onde.match(re)?.[1];
/** Valor que a cópia deve pegar (o primeiro da lista do critério) e um de outra categoria, que fica. */
function amostra(tabela: string, onde: string): [string, string] {
  if (tabela === "busca") return [um(/fonte (?:=|IN \()\s*'([a-z_]+)'/, onde)!, "outra_fonte"];
  if (tabela === "conversa_msg") return [um(/action IN \('([a-z_]+)'/, onde)!, "livre"];
  if (tabela === "inbox") return [um(/'([a-z_]+)'/, onde)!, "livre"];
  const comida = onde.includes("comida"); // as duas tabelas têm CHECK: a amostra que fica é da outra categoria
  return [um(/'([a-z_]+)'/, onde)!, tabela === "mcp_previa" ? (comida ? "semana_gerar" : "comida_desfazer") : (comida ? "ciclo_salvar_treino_do_dia" : "ciclo_comida_registrar")];
}
const contar = (db: Db, t: string, u: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`).get(u) as { n: number }).n;
const apagar = (db: Db, c: { tabela: string; onde: string }) => db.prepare(`DELETE FROM ${c.tabela} WHERE user_id = ?1 AND (${c.onde})`).run("a");

for (const categoria of CATEGORIAS) for (const c of COPIAS_DA_CATEGORIA[categoria] ?? []) {
  test(`cópia ${categoria} em ${c.tabela}: sai a desta categoria, ficam as outras e a da outra conta (${c.onde.slice(0, 40)})`, () => {
    const db = banco();
    // busca ligada a um pedido da caixa (fonte 'pedido'): o gatilho do inbox cria a linha
    if (c.tabela === "busca" && c.onde.includes("FROM inbox")) {
      const acao = um(/action IN \('([a-z_]+)'/, c.onde)!;
      for (const u of ["a", "b"]) { inbox(db, u, "alvo", acao); inbox(db, u, "fica", "livre"); }
      apagar(db, c);
      assert.deepEqual([contar(db, "busca", "a"), contar(db, "busca", "b")], [1, 2]);
      return;
    }
    const semear = SEMEAR[c.tabela];
    assert.ok(semear, `sem amostra para ${c.tabela}: cópia nova pede teste novo`);
    const [alvo, outro] = amostra(c.tabela, c.onde);
    for (const u of ["a", "b"]) { semear(db, u, "1", alvo); semear(db, u, "2", outro); }
    const antes = contar(db, c.tabela, "a");
    apagar(db, c);
    assert.deepEqual([contar(db, c.tabela, "a"), contar(db, c.tabela, "b")], [antes - 1, antes]);
  });
}

test("na ordem do mapa, a mensagem ligada ao pedido sai antes de o pedido sumir", () => {
  const db = banco();
  SEMEAR.conversa_msg!(db, "a", "1", "registrar_comida");
  for (const c of COPIAS_DA_CATEGORIA.comida!) apagar(db, c);
  assert.deepEqual(["conversa_msg", "inbox", "busca"].map((t) => contar(db, t, "a")), [0, 0, 0]);
});

test("campos: as colunas existem e o valor neutro passa nas restrições do banco, só na própria conta", () => {
  const db = banco();
  for (const u of ["a", "b"]) {
    db.prepare("INSERT INTO checkin (user_id, date, sleep_h, energy, soreness, stress, food, weight_kg, updated_at) VALUES (?, '2026-12-01', 7, 2, 1, 2, 0, 70, 1)").run(u);
    db.prepare("INSERT INTO diet_target_history (user_id, id, date, kcal_before, kcal_after, adjust, tdee, trend_kg_week, code, reason, created_at) VALUES (?, 'd1', '2026-12-01', 2000, 2100, 100, 2400, 0.5, 'ok', 'peso fictício', 1)").run(u);
    db.prepare("INSERT INTO session (user_id, id, date, plan, started_at) VALUES (?, 's1', '2026-12-01', '{}', 1)").run(u);
    db.prepare("INSERT INTO exercise_skip (user_id, session_id, exercise_id, reason, created_at) VALUES (?, 's1', 'x', 'dor', 1)").run(u);
    db.prepare("INSERT INTO day_plan (user_id, date, input, plan, source, created_at) VALUES (?, '2026-12-01', '{\"pains\":[]}', '{}', 'core', 1)").run(u);
  }
  for (const categoria of CATEGORIAS) for (const c of CAMPOS_DA_CATEGORIA[categoria] ?? []) {
    const cols = Object.keys(c.vazio), dono = c.dono ?? "user_id";
    db.prepare(`UPDATE ${c.tabela} SET ${cols.map((k, i) => `${k} = ?${i + 2}`).join(", ")} WHERE ${dono} = ?1${c.onde ? ` AND (${c.onde})` : ""}`).run("a", ...cols.map((k) => c.vazio[k]!));
    const linha = db.prepare(`SELECT ${cols.join(", ")} FROM ${c.tabela} WHERE ${dono} = ?`).get("a") as Record<string, unknown>;
    assert.deepEqual({ ...linha }, c.vazio, `${categoria} ${c.tabela}`);
    const daB = db.prepare(`SELECT ${cols.join(", ")} FROM ${c.tabela} WHERE ${dono} = ?`).get("b") as Record<string, unknown>;
    assert.notDeepEqual({ ...daB }, c.vazio, `${c.tabela}: a conta B fica`);
  }
});
