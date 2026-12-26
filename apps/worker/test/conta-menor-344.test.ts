// #344 Contas antigas com idade ou nascimento de menor: a migration 0344 marca para revisão com a mesma marca da #565. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { hojeCadastro, idadeDeMenor, nascimentoDeMenor } from "@ciclo/core";
import { call, fakeD1 } from "./fakes.ts";
import { contaPorConvite, dono, envConta } from "./conta-helpers.ts";

const SQL = readFileSync(new URL("../migrations/0344_344_conta_menor_revisao.sql", import.meta.url), "utf8");
const hoje = hojeCadastro(Date.now());
/** Quem faz `anos` hoje + `dias` (positivo = o aniversário ainda não chegou). */
const nasc = (anos: number, dias = 0) => {
  const d = new Date(`${hoje}T00:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() - anos);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

type Conta = { nascimento?: string | null; perfil?: string; role?: "owner" | "user"; apagada?: boolean };
function banco(contas: Record<string, Conta>, comDono = true) {
  const db = fakeD1("0344").raw;
  const todas: Record<string, Conta> = { ...(comDono ? { dona: { role: "owner" as const } } : {}), ...contas };
  for (const [id, c] of Object.entries(todas)) {
    db.prepare("INSERT INTO user (id, email, created_at, role, nascimento, deleted_at, espelho_autorizado) VALUES (?, ?, 1, ?, ?, ?, 1)")
      .run(id, `${id.toLowerCase()}@exemplo.com`, c.role ?? "user", c.nascimento ?? null, c.apagada ? 2 : null);
    if (c.perfil !== undefined) db.prepare("INSERT INTO profile (user_id, data, updated_at) VALUES (?, ?, 1)").run(id, c.perfil);
  }
  return db;
}
const marcadas = (db: ReturnType<typeof banco>) => (db.prepare("SELECT id FROM user WHERE em_revisao = 1 ORDER BY id").all() as { id: string }[]).map((r) => r.id);
const registros = (db: ReturnType<typeof banco>) => db.prepare("SELECT user_id, acao, alvo, created_at FROM admin_log ORDER BY alvo").all().map((r) => ({ ...r })) as
  { user_id: string; acao: string; alvo: string; created_at: number }[];
const tudo = (db: ReturnType<typeof banco>) => JSON.stringify(["user", "profile", "admin_log"].map((t) => db.prepare(`SELECT * FROM ${t}`).all()))
  + JSON.stringify(db.prepare("SELECT name FROM sqlite_master ORDER BY name").all());

test("idade ou nascimento de 12 e 17 anos marca; 18 anos não", () => {
  const db = banco({
    i12: { perfil: '{"age":12}' }, i17: { perfil: '{"age":17}' }, i18: { perfil: '{"age":18}' },
    n12: { nascimento: nasc(12) }, n17: { nascimento: nasc(17) }, n18: { nascimento: nasc(18) },
    vespera: { nascimento: nasc(18, 1) }, semNada: {}, misto: { nascimento: nasc(30), perfil: '{"age":17}' },
  });
  const antes = Date.now();
  db.exec(SQL);
  const esperadas = ["i12", "i17", "misto", "n12", "n17", "vespera"];
  assert.deepEqual(marcadas(db), esperadas);
  for (const id of esperadas) assert.equal((db.prepare("SELECT espelho_autorizado AS e FROM user WHERE id = ?").get(id) as { e: number }).e, 0, `${id}: perde o espelho`);
  assert.equal((db.prepare("SELECT espelho_autorizado AS e FROM user WHERE id = 'i18'").get() as { e: number }).e, 1);
  const log = registros(db);
  assert.deepEqual(log.map((r) => [r.user_id, r.acao, r.alvo]), esperadas.map((id) => ["dona", "revisao_aberta", id]), "abre a revisão (daí sai o prazo), sem idade");
  for (const r of log) assert.ok(r.created_at >= antes - 1000 && r.created_at <= Date.now() + 1000, `created_at em ms: ${r.created_at}`);
});

test("rodar de novo não muda nada; sem menor nenhum, o banco fica igual", () => {
  const db = banco({ i17: { perfil: '{"age":17}' } });
  db.exec(SQL);
  const depois = tudo(db);
  db.exec(SQL);
  assert.equal(tudo(db), depois);

  const limpo = banco({ a: { perfil: '{"age":18}' }, b: { nascimento: nasc(40) }, c: {} });
  const antes = tudo(limpo);
  limpo.exec(SQL);
  assert.equal(tudo(limpo), antes);
});

test("ficam de fora: a administração, conta apagada, já em revisão e já liberada pela administração", () => {
  const db = banco({
    apagada: { perfil: '{"age":12}', apagada: true }, jaMarcada: { perfil: '{"age":12}' }, liberada: { perfil: '{"age":17}' },
    dona: { role: "owner", perfil: '{"age":12}', nascimento: nasc(12) },
  });
  db.prepare("UPDATE user SET em_revisao = 1 WHERE id = 'jaMarcada'").run();
  db.prepare("INSERT INTO admin_log (user_id, acao, alvo, created_at) VALUES ('dona', 'revisao_liberada', 'liberada', 3)").run();
  db.exec(SQL);
  assert.deepEqual(marcadas(db), ["jaMarcada"]);
  assert.equal(registros(db).length, 1);
});

test("sem conta de administração no banco, marca mesmo assim", () => {
  const db = banco({ i12: { perfil: '{"age":12}' } }, false);
  db.exec(SQL);
  assert.deepEqual(marcadas(db), ["i12"]);
  assert.equal(registros(db).length, 0);
});

test("o SQL concorda com a regra do core, inclusive com valor estranho no banco", () => {
  const idades: unknown[] = [-1, 0, 1, 12, 17, 17.5, 18, 90, "0", "5", "17", "18", "017", " 17", "17a", "", null, true, [17], { a: 1 }];
  const datas = [nasc(0), nasc(12), nasc(17), nasc(18, -1), nasc(18), nasc(18, 1), nasc(150), nasc(0, 1), "2015-02-30", "2015-13-01", "2015-00-10"]; // fora do formato o CHECK da coluna já recusa
  const db = banco({
    ...Object.fromEntries(idades.map((v, i) => [`i${i}`, { perfil: JSON.stringify({ age: v }) }])),
    ...Object.fromEntries(datas.map((v, i) => [`n${i}`, { nascimento: v }])),
    quebrado: { perfil: "{não é json" },
  });
  db.exec(SQL);
  const esperadas = [...idades.flatMap((v, i) => (idadeDeMenor(v) ? [`i${i}`] : [])), ...datas.flatMap((v, i) => (nascimentoDeMenor(v, hoje) ? [`n${i}`] : []))];
  assert.deepEqual(marcadas(db), esperadas.sort());
});

test("a marca é a mesma da #565: a conta fica barrada, aparece com prazo para a administração e pode ser liberada", async () => {
  const env = envConta(), adm = await dono(env);
  const ana = await contaPorConvite(env, adm.cookie, "Ana Fictícia");
  const as = (cookie: string, m: string, p: string, body?: unknown) => call(env, m, p, { user: cookie, body });
  const uid = (await as(ana.cookie, "GET", "/api/account/export")).data.user.id as string;
  env.DB.raw.prepare("UPDATE user SET nascimento = ? WHERE id = ?").run(nasc(17), uid);
  env.DB.raw.exec(SQL);
  const r = await as(ana.cookie, "GET", "/api/state");
  assert.equal(r.status, 423, r.text); assert.equal(r.data.code, "conta_revisao");
  const pessoa = (await as(adm.cookie, "GET", "/api/account/people")).data.people.find((p: any) => p.id === uid);
  assert.equal(pessoa.emRevisao, true); assert.ok(pessoa.revisaoAte > Date.now(), "tem prazo");
  assert.equal((await as(adm.cookie, "PUT", `/api/account/people/${uid}/revisao`, { decisao: "liberar" })).status, 200);
  env.DB.raw.exec(SQL);
  assert.equal((await as(ana.cookie, "GET", "/api/account")).data.emRevisao, false, "liberada não volta a ser marcada");
});
