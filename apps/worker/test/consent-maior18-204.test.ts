// #204 A confirmação "Tenho 18 anos ou mais" do cadastro fica registrada (consent, doc maior18, versão e data) e sai no export,
// só da própria conta; quem informa o nascimento precisa ter 18+ no cadastro e no Conta → Perfil; a migration 0252 refaz a
// consent sem perder linha, PK ou FK. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CONSENT_VERSAO, MAIOR18_VERSAO } from "@ciclo/core";
import { call, fakeD1 } from "./fakes.ts";
import { cadastro, contaPorConvite, convite, dono, envConta, ip, registrar } from "./conta-helpers.ts";

const as = (env: any, cookie: string, m: string, p: string, body?: unknown) => call(env, m, p, { user: cookie, body });
const uidDe = async (env: any, cookie: string) => (await as(env, cookie, "GET", "/api/account/export")).data.user.id as string;
/** Hoje − 17 anos (AAAA-MM-DD): faz 18 só no ano que vem. */
const nasc17 = () => { const d = new Date(); return `${d.getUTCFullYear() - 17}-01-01`; };

test("cadastro por convite e do dono gravam o 18+ na consent (versão, data e IP só em hash), e ele sai no export", async () => {
  const env = envConta();
  const d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia");
  const uid = await uidDe(env, ana.cookie);
  const linha = env.DB.raw.prepare("SELECT versao, aceito_em, ip_hash FROM consent WHERE user_id = ?1 AND doc = 'maior18'").get(uid);
  assert.equal(linha.versao, MAIOR18_VERSAO); assert.ok(linha.aceito_em > 0); assert.ok(linha.ip_hash && !String(linha.ip_hash).includes("10.0."), "IP nunca puro");
  const exp = (await as(env, ana.cookie, "GET", "/api/account/export")).data;
  assert.deepEqual(exp.consent.map((c: any) => c.doc).sort(), ["maior18", "privacidade", "termos"]);
  assert.ok(exp.consent.every((c: any) => !("ip_hash" in c)), "o HMAC do IP não sai no export");
  // o dono (primeiro acesso) também tem o registro
  const donoUid = env.DB.raw.prepare("SELECT id FROM user WHERE role = 'owner'").get().id;
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM consent WHERE user_id = ?1 AND doc = 'maior18'").get(donoUid).n, 1);
});

test("o export leva só o 18+ da própria conta (isolamento por user_id)", async () => {
  const env = envConta();
  const d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia");
  const bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  const [a, b] = [await uidDe(env, ana.cookie), await uidDe(env, bia.cookie)];
  // a linha da Bia fica com uma versão só dela: se o export não filtrar por user_id, ela aparece no da Ana
  env.DB.raw.prepare("UPDATE consent SET versao = 'so-da-bia' WHERE user_id = ?1 AND doc = 'maior18'").run(b);
  const expA = (await as(env, ana.cookie, "GET", "/api/account/export")).data.consent;
  assert.equal(expA.length, 3, JSON.stringify(expA));
  assert.ok(!JSON.stringify(expA).includes("so-da-bia"), "aceite de outra conta no export");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM consent WHERE user_id = ?1").get(a).n, 3);
  // apagar a conta leva o registro junto (FK com ON DELETE CASCADE preservada pela migration)
  env.DB.raw.prepare("DELETE FROM user WHERE id = ?1").run(b);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM consent WHERE user_id = ?1").get(b).n, 0);
});

test("o aceite de versão nova (POST /api/account/consent) não cria nem muda o 18+: ele é só do cadastro", async () => {
  const env = envConta();
  const d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia");
  const uid = await uidDe(env, ana.cookie);
  env.DB.raw.prepare("DELETE FROM consent WHERE user_id = ?1 AND doc = 'maior18'").run(uid); // conta de antes da #204
  assert.equal((await as(env, ana.cookie, "GET", "/api/state?date=2026-11-14")).status, 200, "conta antiga sem o 18+ não é barrada");
  assert.equal((await as(env, ana.cookie, "POST", "/api/account/consent", { ...CONSENT_VERSAO })).status, 200);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM consent WHERE user_id = ?1 AND doc = 'maior18'").get(uid).n, 0);
});

test("nascimento de 17 anos com maior18: true é recusado no cadastro e no Conta → Perfil (nada gravado)", async () => {
  const env = envConta();
  const d = await dono(env);
  const inv = (await convite(env, d.cookie)).data;
  const r = await registrar(env, cadastro(inv, "Menor Fictícia", { nascimento: nasc17(), maior18: true }));
  assert.equal(r.status, 400); assert.equal(r.data.code, "cadastro"); assert.match(r.data.error, /18 a 110/);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM user WHERE name = 'Menor Fictícia'").get().n, 0);
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia");
  const p = await as(env, ana.cookie, "PATCH", "/api/account/perfil", { nascimento: nasc17() });
  assert.equal(p.status, 400, p.text);
  assert.equal(env.DB.raw.prepare("SELECT nascimento FROM user WHERE id = ?1").get(await uidDe(env, ana.cookie)).nascimento, null, "o nascimento de menor não ficou salvo");
});

test("migration 0252: as linhas antigas da consent ficam iguais; o doc maior18 passa a valer; o resto do CHECK, a PK e a FK continuam", () => {
  const db = fakeD1("0252").raw;
  db.prepare("INSERT INTO user (id, email, name, role, created_at) VALUES ('u-ficticio-1', 'u1@exemplo.com', 'Ana', 'user', 1)").run();
  db.prepare("INSERT INTO user (id, email, name, role, created_at) VALUES ('u-ficticio-2', 'u2@exemplo.com', 'Bia', 'user', 1)").run();
  const antes = [["u-ficticio-1", "termos", "2026-11-14", 10, "hash-1"], ["u-ficticio-1", "privacidade", "2026-11-14", 11, null], ["u-ficticio-2", "termos", "velha", 12, "hash-2"]];
  for (const l of antes) db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, ip_hash) VALUES (?, ?, ?, ?, ?)").run(...l);
  assert.throws(() => db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES ('u-ficticio-1', 'maior18', 'v', 1)").run(), /CHECK/, "antes da 0252 o doc não existia");

  db.exec(readFileSync(new URL("../migrations/0252_204_consent_maior18.sql", import.meta.url), "utf8"));
  const depois = db.prepare("SELECT user_id, doc, versao, aceito_em, ip_hash FROM consent ORDER BY aceito_em").all().map((r: any) => [r.user_id, r.doc, r.versao, r.aceito_em, r.ip_hash]);
  assert.deepEqual(depois, antes, "nenhuma linha perdida ou mudada");
  db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES ('u-ficticio-1', 'maior18', ?, 13)").run(MAIOR18_VERSAO);
  assert.throws(() => db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES ('u-ficticio-1', 'outro', 'v', 1)").run(), /CHECK/, "doc fora da lista");
  assert.throws(() => db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES ('u-ficticio-1', 'maior18', ?, 14)").run(MAIOR18_VERSAO), /UNIQUE|PRIMARY/, "PK (user_id, doc, versao)");
  assert.throws(() => db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES ('u-ficticio-1', 'termos', ?, 1)").run("x".repeat(21)), /CHECK/, "versao até 20");
  assert.throws(() => db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES ('ninguem', 'termos', 'v', 1)").run(), /FOREIGN KEY/, "FK para user");
  db.prepare("DELETE FROM user WHERE id = 'u-ficticio-1'").run();
  assert.equal(db.prepare("SELECT COUNT(*) n FROM consent WHERE user_id = 'u-ficticio-1'").get().n, 0, "ON DELETE CASCADE");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM consent WHERE user_id = 'u-ficticio-2'").get().n, 1, "a outra conta fica");
});

test("prévia do convite sem fase: a data é a da fase vigente pela MESMA regra de faseDoConvite (mais nova; empate = a inserida por último)", async () => {
  const env = envConta();
  const d = await dono(env);
  const inv = (await convite(env, d.cookie)).data;
  const previa = async () => (await call(env, "POST", "/auth/convite", { body: { convite: inv.codigo }, headers: ip() })).data.fimTestes;
  env.DB.raw.prepare("UPDATE invites SET fase_id = NULL WHERE id = ?").run(inv.id); // convite de antes das fases
  env.DB.raw.prepare("UPDATE fase SET fim_testes = '2099-06-30' WHERE id = 'piloto-2027'").run();
  assert.equal(await previa(), "2099-06-30", "só uma fase: ela");
  const criada = env.DB.raw.prepare("SELECT created_at FROM fase WHERE id = 'piloto-2027'").get().created_at;
  const nova = (id: string, fim: string, em: number) => env.DB.raw.prepare("INSERT INTO fase (id, nome, teto, inicio, fim_testes, aberta, cota_escritas_dia, cota_r2_mb, created_at) VALUES (?, 'Fase fictícia', 50, '2099-01-01', ?, 1, 2000, 500, ?)").run(id, fim, em);
  nova("fase-ficticia-antiga", "2098-01-31", criada - 1000);
  assert.equal(await previa(), "2099-06-30", "fase mais antiga não ganha");
  nova("fase-ficticia-empate", "2100-03-31", criada);
  assert.equal(await previa(), "2100-03-31", "mesmo created_at: vale a inserida por último (rowid)");
  // e com fase no convite, vale a dele, não a vigente
  env.DB.raw.prepare("UPDATE invites SET fase_id = 'piloto-2027' WHERE id = ?").run(inv.id);
  assert.equal(await previa(), "2099-06-30");
});
