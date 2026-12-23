// #635 Conta em revisão: a administração não tem caminho para apagar antes do prazo (reset de acesso barrado) e a regra da vaga é
// uma só (core e SQL concordam). Worker real sobre D1 em memória. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { contaOcupaVaga, conviteReservaVaga } from "@ciclo/core";
import { call } from "./fakes.ts";
import { criar, novoAutenticador } from "../../../packages/core/test/fake-autenticador.ts";
import { contaPorConvite, dono, envConta, ip, ORIGEM } from "./conta-helpers.ts";
import { CONTAS_VAGA, PENDENTES_VAGA } from "../src/auth-conta.ts";

const as = (env: any, cookie: string, m: string, p: string, body?: unknown) => call(env, m, p, { user: cookie, body });
const uidDe = (env: any, nome: string) => env.DB.raw.prepare("SELECT id FROM user WHERE name = ?1").get(nome).id as string;
const marcar = (env: any, cookie: string) => as(env, cookie, "PATCH", "/api/profile", { data: { age: 15 }, confirmado: true });
const conta = (env: any, sql: string, uid: string) => env.DB.raw.prepare(sql).get(uid).n as number;

async function cenario() {
  const env = envConta();
  const d = await dono(env);
  const a = await contaPorConvite(env, d.cookie, "Ana");
  return { env, d, a, uid: uidDe(env, "Ana") };
}
const resetar = (env: any, d: { cookie: string }, uid: string) => as(env, d.cookie, "POST", `/api/account/people/${uid}/reset`, {});
const convitesDe = (env: any, uid: string) => conta(env, "SELECT COUNT(*) AS n FROM invites WHERE user_id = ?1", uid);
const opcoes = (env: any, link: string) => call(env, "POST", "/auth/register/options", { headers: ip(), body: { convite: link.split("#convite/")[1] } });

test("resetar acesso em conta em revisão: recusado com a saída, sem convite e sem derrubar os acessos dela", async () => {
  const { env, d, a, uid } = await cenario();
  assert.equal((await marcar(env, a.cookie)).status, 423);
  const sessoes = conta(env, "SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?1", uid);
  const r = await resetar(env, d, uid);
  assert.equal(r.status, 409, r.text);
  assert.equal(r.data.code, "em_revisao");
  assert.match(r.data.error, /em revisão.*libere/i);
  assert.ok(r.data.error.length <= 200, "o app mostra a frase inteira");
  assert.deepEqual([convitesDe(env, uid), conta(env, "SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?1", uid)], [0, sessoes]);
  assert.equal((await as(env, a.cookie, "GET", "/api/account/export")).status, 200, "a pessoa segue exportando");
  // liberada, o reset volta a valer
  assert.equal((await as(env, d.cookie, "PUT", `/api/account/people/${uid}/revisao`, { decisao: "liberar" })).status, 200);
  assert.equal((await resetar(env, d, uid)).status, 201);
});

test("link de reset criado antes da marca não serve para entrar (nem com o registro já começado)", async () => {
  const { env, d, a, uid } = await cenario();
  const reset = await resetar(env, d, uid);
  assert.equal(reset.status, 201, reset.text);
  // registro começado antes da marca: as opções saem, a conclusão vem depois
  const opt = await opcoes(env, reset.data.link);
  assert.equal(opt.status, 200, opt.text);
  env.DB.raw.prepare("UPDATE user SET em_revisao = 1 WHERE id = ?").run(uid);
  const auth = await novoAutenticador("ES256");
  const fim = await call(env, "POST", "/auth/register", { headers: ip(), body: { challengeId: opt.data.challengeId, credential: await criar(auth, { ...ORIGEM, challenge: opt.data.options.challenge }) } });
  assert.equal(fim.status, 410, fim.text);
  assert.equal((await opcoes(env, reset.data.link)).status, 410);
  assert.equal(conta(env, "SELECT COUNT(*) AS n FROM invites WHERE user_id = ?1 AND used_at IS NOT NULL", uid), 0);
  assert.equal((await as(env, a.cookie, "GET", "/api/account")).status, 401, "o reset derrubou as sessões antes da marca");
});

test("vaga: o SQL do Worker e a regra do core contam as mesmas contas e os mesmos convites", () => {
  const env = envConta(), db = env.DB.raw, agora = 1_000_000;
  let n = 0;
  for (const role of ["user", "owner"] as const) for (const deletedAt of [null, 5]) for (const emRevisao of [0, 1]) {
    if (role === "owner" && n > 4) continue; // um dono só (índice único)
    const id = `conta-${++n}`;
    db.prepare("INSERT INTO user (id, email, created_at, role, deleted_at, em_revisao) VALUES (?, ?, 1, ?, ?, ?)").run(id, `${id}@exemplo.test`, role, deletedAt, emRevisao);
    const sql = db.prepare(`SELECT ${CONTAS_VAGA} AS n`).get()!.n as number;
    assert.equal(sql, contaOcupaVaga({ role, deletedAt, emRevisao: !!emRevisao }) ? 1 : 0, `${role} apagada=${deletedAt} revisão=${emRevisao}`);
    db.prepare("DELETE FROM user WHERE id = ?").run(id);
  }
  db.prepare("INSERT INTO user (id, email, created_at, role) VALUES ('adm', 'adm@exemplo.test', 1, 'owner')").run();
  db.prepare("INSERT INTO user (id, email, created_at, role) VALUES ('alvo', 'alvo@exemplo.test', 1, 'user')").run();
  for (const userId of [null, "alvo"]) for (const papel of [null, "owner"] as const) for (const usedAt of [null, 3]) for (const expiresAt of [agora, agora + 1]) {
    const id = `i${++n}`;
    db.prepare("INSERT INTO invites (code_hash, id, created_by, user_id, created_at, expires_at, used_at, papel) VALUES (?, ?, 'adm', ?, 1, ?, ?, ?)")
      .run(n.toString(16).padStart(64, "0"), id, userId, expiresAt, usedAt, papel);
    const sql = db.prepare(`SELECT ${PENDENTES_VAGA("?1")} AS n`).get(agora)!.n as number;
    assert.equal(sql, conviteReservaVaga({ userId, papel, usedAt, expiresAt }, agora) ? 1 : 0, `${userId} ${papel} ${usedAt} ${expiresAt - agora}`);
    db.prepare("DELETE FROM invites WHERE id = ?").run(id);
  }
});
