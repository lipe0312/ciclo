// #621 A 0260 roda por cima de um banco que já tem a 0256 (sem as colunas do contato) e com pedidos e registros dentro: nada se perde,
// os pedidos antigos viram "do app" e as regras novas valem. Contas fictícias.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fakeD1 } from "./fakes.ts";

const MIG = new URL("../migrations/", import.meta.url), ALVO = "0260_621_canal.sql";

test("migration 0260: aplicada em sequência, com pedidos e registros existentes", () => {
  const db = fakeD1(ALVO).raw;
  const cols = (t: string) => db.prepare(`PRAGMA table_info(${t})`).all().map((c: any) => c.name as string);
  for (const c of ["origem", "prova", "recebido_em", "respondido_em", "desfazendo"]) assert.ok(!cols("pedido_titular").includes(c), `${c} é da 0260, não da 0256`);
  db.exec(`INSERT INTO user (id, email, name, role, created_at) VALUES ('dona', 'dona@exemplo.test', 'Dona Fictícia', 'owner', 1), ('ana', 'ana@exemplo.test', 'Ana Fictícia', 'user', 2);
    INSERT INTO pedido_titular (id, user_id, codigo, tipo, categoria, estado, criado_em, expira_em, confirmado_em, executar_em) VALUES
      ('p1', 'ana', 'c1', 'eliminar_conta', NULL, 'em_carencia', 10, 20, 11, 99), ('p2', NULL, 'c2', 'eliminar_conta', NULL, 'cancelado', 1, 2, 1, 3),
      ('p3', 'ana', NULL, 'eliminar_categoria', 'comida', 'comprovado', 1, 2, 1, 1);
    INSERT INTO admin_log (id, user_id, acao, alvo, created_at) VALUES (7, 'dona', 'acesso_resetado', 'ana', 5), (9, 'dona', 'login', NULL, 6);`);
  const antes = db.prepare("SELECT * FROM pedido_titular ORDER BY id").all(), registro = db.prepare("SELECT * FROM admin_log ORDER BY id").all();
  for (const f of readdirSync(MIG).filter((f) => f.endsWith(".sql") && f >= ALVO).sort()) db.exec(readFileSync(new URL(f, MIG), "utf8"));

  assert.deepEqual(db.prepare("SELECT * FROM pedido_titular ORDER BY id").all().map((r) => ({ ...r })), antes.map((r) => ({ ...r, origem: "app", prova: null, recebido_em: null, respondido_em: null, desfazendo: null })));
  assert.deepEqual(db.prepare("SELECT * FROM admin_log ORDER BY id").all().map((r) => ({ ...r })), registro.map((r) => ({ ...r, prova: null, pedido: null })));
  assert.deepEqual({ ...db.prepare("SELECT bloqueado_ate, bloqueio_renovado, bloqueio_aviso, exclusao_nao_antes FROM user WHERE id = 'ana'").get() }, { bloqueado_ate: null, bloqueio_renovado: 0, bloqueio_aviso: 0, exclusao_nao_antes: null });
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);

  const pedido = (o: Record<string, unknown>) => {
    const l: Record<string, unknown> = { id: "n" + Math.random(), user_id: "bia", tipo: "eliminar_conta", categoria: null, estado: "em_carencia", criado_em: 1, expira_em: 1, origem: "canal", prova: "representante_legal", recebido_em: 1, ...o };
    db.prepare(`INSERT INTO pedido_titular (${Object.keys(l).join(", ")}) VALUES (${Object.keys(l).map(() => "?").join(", ")})`).run(...(Object.values(l) as any[]));
  };
  pedido({});
  for (const ruim of [{ prova: null }, { recebido_em: null }, { prova: "email" }, { origem: "x" }, { desfazendo: "x" }, { origem: "app", respondido_em: 1 }, { tipo: "eliminar_categoria", categoria: "comida" }]) assert.throws(() => pedido({ user_id: "caio", ...ruim }), /CHECK/, JSON.stringify(ruim));
  const log = (acao: string, p: string | null, prova: string | null = null) => db.prepare("INSERT INTO admin_log (user_id, acao, alvo, created_at, prova, pedido) VALUES ('dona', ?, 'ana', 1, ?, ?)").run(acao, prova, p);
  log("canal_respondido", "bloqueio"); log("canal_encerrado", "exclusao"); log("login", null);
  assert.throws(() => log("canal_exclusao", null, "procuracao"), /CHECK/); assert.throws(() => log("login", "exclusao"), /CHECK/); assert.throws(() => log("canal_bloqueio", "bloqueio", "email"), /CHECK/);
});
