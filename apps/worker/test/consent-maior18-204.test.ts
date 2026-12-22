// #204 A confirmação "Tenho 18 anos ou mais" do cadastro fica registrada (consent, doc maior18, versão e data) e sai no export,
// só da própria conta; quem informa o nascimento precisa ter 18+ no cadastro e no Conta → Perfil; a migration 0252 refaz a
// consent sem perder linha, PK ou FK. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { MAIOR18_VERSAO } from "@ciclo/core";
import { call, fakeD1 } from "./fakes.ts";
import { ORIGEM, cadastro, contaPorConvite, convite, dono, envConta, ip, registrar } from "./conta-helpers.ts";
import { faseDoConvite, hashDoConvite } from "../src/auth-conta.ts";
import { criar, novoAutenticador } from "../../../packages/core/test/fake-autenticador.ts";
import { CATALOGO } from "@ciclo/core/consentimento";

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
  assert.deepEqual(exp.consent.map((c: any) => c.item).sort(), ["maior18", "privacidade", "termos"]);
  assert.ok(exp.consent.every((c: any) => !("ip_hash" in c)), "o HMAC do IP não sai no export");
  // o dono (primeiro acesso) também tem o registro
  const donoUid = env.DB.raw.prepare("SELECT id FROM user WHERE role = 'owner'").get().id;
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM consent WHERE user_id = ?1 AND doc = 'maior18'").get(donoUid).n, 1);
});

test("o export leva só os aceites da própria conta (isolamento por user_id): cada uma vê só a versão marcada nela", async () => {
  const env = envConta();
  const d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia");
  const bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  const contas = [["ana", ana.cookie], ["bia", bia.cookie]] as const;
  // cada conta com versões só dela, nos três documentos: o export de uma não pode trazer nada da outra nem do dono
  // #375 histórico só de inserção: a marca de cada conta entra como linha NOVA (vale o último evento)
  for (const [nome, cookie] of contas) for (const doc of ["maior18", "privacidade", "termos"]) env.DB.raw.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em) VALUES (?1, ?2, ?3, ?4)").run(await uidDe(env, cookie), doc, `${nome}-${doc.slice(0, 4)}`, Date.now());
  for (const [nome, cookie] of contas) {
    const exp = (await as(env, cookie, "GET", "/api/account/export")).data.consent;
    assert.deepEqual(exp.filter((c: any) => c.versao.startsWith(`${nome}-`)).map((c: any) => [c.item, c.versao]).sort(), [["maior18", `${nome}-maio`], ["privacidade", `${nome}-priv`], ["termos", `${nome}-term`]], `${nome}: ${JSON.stringify(exp)}`);
  }
  // apagar a conta leva o registro junto (FK com ON DELETE CASCADE preservada pela migration)
  const b = await uidDe(env, bia.cookie);
  env.DB.raw.prepare("DELETE FROM user WHERE id = ?1").run(b);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM consent WHERE user_id = ?1").get(b).n, 0);
});

test("conta antiga com nascimento de 17 anos (regra de antes) ainda troca só o nome no Conta → Perfil; trocar a data por outra de menor, não (a conta vai para revisão)", async () => {
  const env = envConta();
  const d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia");
  const uid = await uidDe(env, ana.cookie);
  env.DB.raw.prepare("UPDATE user SET nascimento = ?2 WHERE id = ?1").run(uid, nasc17());
  const p = await as(env, ana.cookie, "PATCH", "/api/account/perfil", { nome: "Ana Maria" });
  assert.equal(p.status, 200, p.text); assert.equal(p.data.perfil.nome, "Ana Maria"); assert.equal(p.data.perfil.nascimento, nasc17(), "o salvo fica");
  assert.equal((await as(env, ana.cookie, "PATCH", "/api/account/perfil", { nascimento: `${new Date().getUTCFullYear() - 16}-01-01` })).status, 423); // #565 data nova de menor marca a conta
});

test("cadastro por passkey: a idade guardada no início da cerimônia é conferida de novo no fim (cadastro de antes da regra de 18+)", async () => {
  const env = envConta();
  const d = await dono(env);
  const inv = (await convite(env, d.cookie)).data;
  const opt = await call(env, "POST", "/auth/register/options", { body: cadastro(inv, "Menor Fictícia"), headers: ip() });
  assert.equal(opt.status, 200, opt.text);
  // simula um cadastro começado com a regra antiga (13+): 17 anos já guardados no desafio
  assert.equal(env.DB.raw.prepare("UPDATE auth_challenge SET data = json_set(data, '$.cadastro.nascimento', ?2) WHERE id = ?1").run(opt.data.challengeId, nasc17()).changes, 1);
  const auth = await novoAutenticador("ES256");
  const credential = await criar(auth, { ...ORIGEM, challenge: opt.data.options.challenge });
  const r = await call(env, "POST", "/auth/register", { body: { challengeId: opt.data.challengeId, credential }, headers: ip() });
  assert.equal(r.status, 400, r.text); assert.equal(r.data.code, "cadastro");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM user WHERE name = 'Menor Fictícia'").get().n, 0, "nenhuma conta");
  assert.equal(env.DB.raw.prepare("SELECT used_at FROM invites WHERE id = ?").get(inv.id).used_at, null, "convite não gasto");
});

test("o aceite de versão nova (POST /api/account/consent) não cria nem muda o 18+: ele é só do cadastro", async () => {
  const env = envConta();
  const d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia");
  const uid = await uidDe(env, ana.cookie);
  env.DB.raw.prepare("DELETE FROM consent WHERE user_id = ?1 AND doc = 'maior18'").run(uid); // conta de antes da #204
  assert.equal((await as(env, ana.cookie, "GET", "/api/state?date=2026-11-14")).status, 200, "conta antiga sem o 18+ não é barrada");
  assert.equal((await as(env, ana.cookie, "POST", "/api/account/consent", { termos: CATALOGO.termos.versao, privacidade: CATALOGO.privacidade.versao })).status, 200);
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
  assert.equal(p.status, 423, p.text); // #565 marca a conta para revisão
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

test("prévia do convite: a data é a da fase que faseDoConvite escolhe (sem fase = a vigente; empate = a inserida por último)", async () => {
  const env = envConta();
  const d = await dono(env);
  const inv = (await convite(env, d.cookie)).data;
  const { ih } = await hashDoConvite(inv.codigo);
  const confere = async (esperado: string, msg: string) => {
    const previa = (await call(env, "POST", "/auth/convite", { body: { convite: inv.codigo }, headers: ip() })).data.fimTestes;
    assert.equal(previa, (await faseDoConvite(env as any, ih))?.fim_testes ?? null, `${msg}: prévia ≠ faseDoConvite`);
    assert.equal(previa, esperado, msg);
  };
  env.DB.raw.prepare("UPDATE invites SET fase_id = NULL WHERE id = ?").run(inv.id); // convite de antes das fases
  env.DB.raw.prepare("UPDATE fase SET fim_testes = '2099-06-30' WHERE id = 'piloto-2027'").run();
  await confere("2099-06-30", "só uma fase");
  const criada = env.DB.raw.prepare("SELECT created_at FROM fase WHERE id = 'piloto-2027'").get().created_at;
  const nova = (id: string, fim: string, em: number) => env.DB.raw.prepare("INSERT INTO fase (id, nome, teto, inicio, fim_testes, aberta, cota_escritas_dia, cota_r2_mb, created_at) VALUES (?, 'Fase fictícia', 50, '2099-01-01', ?, 1, 2000, 500, ?)").run(id, fim, em);
  nova("fase-ficticia-antiga", "2098-01-31", criada - 1000);
  await confere("2099-06-30", "fase mais antiga não ganha");
  nova("fase-ficticia-empate", "2100-03-31", criada);
  await confere("2100-03-31", "mesmo created_at: vale a inserida por último (rowid)");
  env.DB.raw.prepare("UPDATE invites SET fase_id = 'piloto-2027' WHERE id = ?").run(inv.id);
  await confere("2099-06-30", "com fase no convite, vale a dele");
});
