// #288 Conta de administração: trocar o e-mail só com passkey + Face ID na hora (sem e-mail enviado), desassociação total do
// antigo e a administração como a conta mais protegida (só passkey, duas passkeys para convidar, sessão de 12 h / 30 min,
// Face ID em toda escrita, log). Worker real sobre D1 em memória; tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { ROTAS_ADMIN, ROTAS_ADMIN_ESCRITA_SEM_FACEID, ROTAS_SO_ADMIN, TROCA_EMAIL_MS } from "@ciclo/core";
import { routeSignatures } from "../src/api.ts";
import { call } from "./fakes.ts";
import { DONO_EMAIL, ORIGEM, cadastro, contaPorConvite, cookieDe, dono, entrar, envConta, ip, registrar, reserva } from "./conta-helpers.ts";
import { assinar } from "../../../packages/core/test/fake-autenticador.ts";
import type { Autenticador } from "../../../packages/core/test/fake-autenticador.ts";

const ANTIGO = "admin@exemplo.com";
const NOVO = "gestao@exemplo.org";
const uidDe = async (env: any, cookie: string) => (await call(env, "GET", "/api/account", { user: cookie })).data.account.id as string;
const linha = (env: any, sql: string, ...a: unknown[]) => env.DB.raw.prepare(sql).get(...a);

/** Conta de administração separada (#234) com o e-mail ANTIGO, as duas passkeys e uma conta de treino (a do dono). */
async function admin(env: any) {
  const d = await dono(env, "Dono Fictício");
  const inv = await call(env, "POST", "/api/account/invites/admin", { user: d.cookie, body: { email: ANTIGO, nome: "Admin" } });
  assert.equal(inv.status, 201, inv.text);
  const a = await registrar(env, cadastro({ ...inv.data, email: ANTIGO }, "Admin Fictício"));
  assert.equal(a.status, 201, JSON.stringify(a.data));
  const reservaAuth = await reserva(env, a.cookie);
  return { ...a, id: await uidDe(env, a.cookie), reservaAuth, treino: d };
}

/** Desafio só da troca → assinatura da passkey → POST /api/account/email. `credencial` troca a assinatura (ataques). */
async function trocar(env: any, cookie: string, auth: Autenticador, email: string, o: { confirmacao?: string; credencial?: (ch: string) => Promise<unknown> } = {}) {
  const op = await call(env, "POST", "/api/account/email/opcoes", { user: cookie, body: {} });
  if (op.status !== 200) return op;
  const credential = o.credencial ? await o.credencial(op.data.options.challenge) : await assinar(auth, { ...ORIGEM, challenge: op.data.options.challenge });
  return call(env, "POST", "/api/account/email", { user: cookie, body: { challengeId: op.data.challengeId, credential, email, confirmacao: o.confirmacao ?? email } });
}

/** Sessão inserida direto no banco (Google ou código de recuperação de antes): devolve o cookie. */
function sessaoDireta(env: any, uid: string, via: "google" | "recuperacao", reauthAt: number | null) {
  const token = randomBytes(32).toString("hex"), agora = Date.now();
  env.DB.raw.prepare(`INSERT INTO sessions (id_hash, id, user_id, created_at, expires_at, last_seen_at, via, reauth_at, reauth_via, aviso_ok)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(createHash("sha256").update(token).digest("hex"), randomBytes(8).toString("hex"), uid, agora, agora + 86_400_000, agora, via, reauthAt, reauthAt ? via : null, agora);
  return `__Host-ciclo=${token}`;
}

/** Varre TODAS as tabelas e colunas do banco atrás de um texto (sem diferenciar maiúsculas). Devolve "tabela.coluna". */
function ondeAparece(env: any, texto: string): string[] {
  const achou: string[] = [];
  const tabelas = env.DB.raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[];
  for (const { name } of tabelas) {
    for (const r of env.DB.raw.prepare(`SELECT * FROM "${name}"`).all() as Record<string, unknown>[]) {
      for (const [col, v] of Object.entries(r)) if (typeof v === "string" && v.toLowerCase().includes(texto)) achou.push(`${name}.${col}`);
    }
  }
  return [...new Set(achou)].sort();
}

test("troca: passkey na hora → e-mail novo, antigo dessassociado de TODA tabela, Google desvinculado, todas as sessões caem, log sem e-mail", async (t) => {
  const env = envConta();
  const a = await admin(env);
  // vínculos do e-mail antigo: Google de antes da #234 (email_no_vinculo), o convite de administração usado e um desafio que o cita
  env.DB.raw.prepare("INSERT INTO user_google (user_id, sub, email_no_vinculo, created_at) VALUES (?, 'sub-admin-ficticio', ?, 1)").run(a.id, ANTIGO);
  env.DB.raw.prepare("INSERT INTO auth_challenge (id, challenge, kind, user_id, data, expires_at) VALUES (?, 'x', 'registro', NULL, ?, ?)").run("c".repeat(32), JSON.stringify({ mode: "convite", email: ANTIGO }), Date.now() + 60_000);
  const segunda = (await entrar(env, a.reservaAuth)).cookie; // outra sessão aberta (outro aparelho)
  assert.deepEqual(ondeAparece(env, ANTIGO), ["auth_challenge.data", "invites.email", "user.email", "user_google.email_no_vinculo"], "a varredura enxerga o antigo antes");
  const logs: string[] = [];
  for (const m of ["log", "info", "warn", "error"] as const) t.mock.method(console, m, (...x: unknown[]) => { logs.push(x.map(String).join(" ")); });

  const r = await trocar(env, a.cookie, a.auth, NOVO.toUpperCase(), { confirmacao: NOVO });
  assert.equal(r.status, 200, r.text);
  assert.match(r.headers.get("set-cookie") ?? "", /Max-Age=0/, "o cookie desta sessão é limpo");
  assert.ok(!r.text.includes("@"), "a resposta não traz e-mail");
  assert.equal(linha(env, "SELECT email FROM user WHERE id = ?", a.id).email, NOVO);
  // desassociação total: o antigo não aparece em nenhuma tabela nem coluna
  assert.deepEqual(ondeAparece(env, ANTIGO), [], "o e-mail antigo ficou no banco");
  assert.equal(linha(env, "SELECT COUNT(*) AS n FROM user_google WHERE user_id = ?", a.id).n, 0, "Google desvinculado");
  // todas as sessões da administração caíram (inclusive a atual); a conta de treino continua
  assert.equal(linha(env, "SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?", a.id).n, 0);
  for (const ck of [a.cookie, segunda]) assert.equal((await call(env, "GET", "/api/account", { user: ck })).status, 401);
  assert.equal((await call(env, "GET", "/api/account", { user: a.treino.cookie })).status, 200);
  // log: email_trocado sem alvo; nenhum e-mail no log nem no console
  const log = env.DB.raw.prepare("SELECT acao, alvo FROM admin_log WHERE user_id = ? ORDER BY id").all(a.id).map((l: any) => ({ ...l }));
  assert.deepEqual(log.filter((l: any) => l.acao === "email_trocado"), [{ acao: "email_trocado", alvo: null }]);
  assert.ok(!JSON.stringify(log).includes("@"));
  assert.ok(!logs.some((l) => l.includes("@")), `e-mail no console: ${logs.join(" | ")}`);
  // entrar de novo só com a passkey; a faixa "trocado em" aparece e a próxima troca espera 7 dias
  const volta = await entrar(env, a.auth);
  assert.equal(volta.status, 200);
  const conta = await call(env, "GET", "/api/account", { user: volta.cookie });
  assert.equal(conta.data.account.email, NOVO);
  assert.ok(Math.abs(conta.data.emailTrocadoEm - Date.now()) < 5000, "faixa da troca");
  const dev = await call(env, "GET", "/api/account/devices", { user: volta.cookie });
  assert.ok(dev.data.admin.proximaTrocaEm > Date.now() + TROCA_EMAIL_MS - 60_000);
  assert.equal(dev.data.google.disponivel, false, "a administração não vê o Google");
});

test("sem passkey na hora → 403: sem credencial, Face ID de 4 min atrás, desafio de Face ID comum, código de recuperação e Google", async () => {
  const env = envConta();
  const a = await admin(env);
  const igual = () => assert.equal(linha(env, "SELECT email FROM user WHERE id = ?", a.id).email, ANTIGO);
  const corpo = { email: NOVO, confirmacao: NOVO };
  // sem credencial, mesmo com o Face ID de 4 min atrás valendo para as outras ações
  env.DB.raw.prepare("UPDATE sessions SET reauth_at = ? WHERE user_id = ?").run(Date.now() - 4 * 60_000, a.id);
  const sem = await call(env, "POST", "/api/account/email", { user: a.cookie, body: corpo });
  assert.equal(sem.status, 403); assert.equal(sem.data.code, "passkey_na_hora");
  // desafio do Face ID comum (/auth/reauth) não vale para a troca
  const ro = await call(env, "POST", "/auth/reauth/options", { user: a.cookie, body: {}, headers: ip() });
  const cred = await assinar(a.auth, { ...ORIGEM, challenge: ro.data.options.challenge });
  const comReauth = await call(env, "POST", "/api/account/email", { user: a.cookie, body: { ...corpo, challengeId: ro.data.challengeId, credential: cred } });
  assert.equal(comReauth.status, 403); assert.equal(comReauth.data.code, "passkey_na_hora");
  // o desafio da troca não vira login
  const op = await call(env, "POST", "/api/account/email/opcoes", { user: a.cookie, body: {} });
  const credLogin = await assinar(a.auth, { ...ORIGEM, challenge: op.data.options.challenge });
  assert.equal((await call(env, "POST", "/auth/login", { body: { challengeId: op.data.challengeId, credential: credLogin }, headers: ip() })).status, 400);
  // assinatura de outra conta (a de treino, com a passkey dela) num desafio da administração
  const outra = await trocar(env, a.cookie, a.auth, NOVO, { credencial: (ch) => assinar(a.treino.auth, { ...ORIGEM, challenge: ch }) });
  assert.equal(outra.status, 403); assert.equal(outra.data.code, "passkey_na_hora");
  // assinatura de outro desafio (não o desta troca)
  const errada = await trocar(env, a.cookie, a.auth, NOVO, { credencial: () => assinar(a.auth, { ...ORIGEM, challenge: "Y2hhbGxlbmdlLWZpY3RpY2lv" }) });
  assert.equal(errada.status, 403);
  // sessão aberta por código de recuperação: nem pede o desafio (a administração entra só com passkey)
  const rec = await call(env, "POST", "/auth/recover", { body: { codigo: a.codigos![0] }, headers: ip() });
  assert.equal(rec.status, 200, rec.text);
  const porCodigo = await trocar(env, cookieDe(rec), a.auth, NOVO);
  assert.equal(porCodigo.status, 403); assert.equal(porCodigo.data.code, "admin_passkey");
  // sessão do Google (de antes da #234) e Face ID pelo Google: idem
  const porGoogle = await trocar(env, sessaoDireta(env, a.id, "google", Date.now()), a.auth, NOVO);
  assert.equal(porGoogle.status, 403); assert.equal(porGoogle.data.code, "admin_passkey");
  igual();
  // a passkey de verdade, na hora, troca
  assert.equal((await trocar(env, a.cookie, a.auth, NOVO)).status, 200);
});

test("e-mail recusado: digitado diferente, igual ao atual, de outra conta ou de convite pendente (sem dizer qual e-mail)", async () => {
  const env = envConta();
  const a = await admin(env);
  // a administração já convida (duas passkeys): um convite pendente e uma conta de treino com e-mail conhecido
  const pend = await call(env, "POST", "/api/account/invites", { user: a.cookie, body: { email: "pendente@exemplo.com", nome: "Pendente" } });
  assert.equal(pend.status, 201, pend.text);
  const casos: [string, string | undefined, number, string][] = [
    [NOVO, "outro@exemplo.com", 400, "email_confirmacao"],
    ["sem-arroba", undefined, 400, "email_invalido"],
    [ANTIGO.toUpperCase(), undefined, 400, "email_igual"],
    [DONO_EMAIL, undefined, 409, "email_em_uso"], // a conta de treino do dono
    ["pendente@exemplo.com", undefined, 409, "email_em_uso"],
  ];
  for (const [email, confirmacao, status, code] of casos) {
    const r = await trocar(env, a.cookie, a.auth, email, { confirmacao });
    assert.equal(r.status, status, `${email}: ${r.text}`); assert.equal(r.data.code, code, email);
    assert.ok(!r.text.includes("@"), `a mensagem repetiu um e-mail: ${r.text}`);
  }
  assert.equal(linha(env, "SELECT email FROM user WHERE id = ?", a.id).email, ANTIGO);
  assert.equal(linha(env, "SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?", a.id).n, 1, "recusa não derruba a sessão");
});

test("uma troca a cada 7 dias → 429 (antes do Face ID); depois de 7 dias, troca de novo", async (t) => {
  const env = envConta();
  const a = await admin(env);
  assert.equal((await trocar(env, a.cookie, a.auth, NOVO)).status, 200);
  const ck = (await entrar(env, a.auth)).cookie;
  const op = await call(env, "POST", "/api/account/email/opcoes", { user: ck, body: {} });
  assert.equal(op.status, 429); assert.equal(op.data.code, "troca_email_espera");
  assert.ok(Number(op.headers.get("retry-after")) > 6 * 86_400);
  const direto = await call(env, "POST", "/api/account/email", { user: ck, body: { challengeId: "0".repeat(32), credential: {}, email: "outro@exemplo.org", confirmacao: "outro@exemplo.org" } });
  assert.equal(direto.status, 429);
  const agora = Date.now();
  t.mock.method(Date, "now", () => agora + TROCA_EMAIL_MS + 60_000);
  const depois = (await entrar(env, a.auth)).cookie;
  assert.equal((await trocar(env, depois, a.auth, "outro@exemplo.org")).status, 200);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM admin_log WHERE user_id = ? AND acao = 'email_trocado'").get(a.id).n, 2);
});

test("conta de treino → 403 nas duas rotas; o e-mail e as sessões dela não mudam", async () => {
  const env = envConta();
  const a = await admin(env);
  const bia = await contaPorConvite(env, a.cookie, "Bia Fictícia");
  const biaId = await uidDe(env, bia.cookie);
  const emailBia = linha(env, "SELECT email FROM user WHERE id = ?", biaId).email;
  for (const ck of [bia.cookie, a.treino.cookie]) {
    const op = await call(env, "POST", "/api/account/email/opcoes", { user: ck, body: {} });
    assert.equal(op.status, 403); assert.equal(op.data.code, "so_admin");
    const r = await call(env, "POST", "/api/account/email", { user: ck, body: { email: NOVO, confirmacao: NOVO, challengeId: "0".repeat(32), credential: {} } });
    assert.equal(r.status, 403); assert.equal(r.data.code, "so_admin");
  }
  assert.equal(linha(env, "SELECT email FROM user WHERE id = ?", biaId).email, emailBia);
  assert.equal((await call(env, "GET", "/api/account", { user: bia.cookie })).status, 200);
});

test("duas passkeys antes de convidar (e de resetar acesso); a reserva libera", async () => {
  const env = envConta();
  const d = await dono(env, "Dona Fictícia", { reserva: false });
  const conv = await call(env, "POST", "/api/account/invites", { user: d.cookie, body: { email: "nova@exemplo.com", nome: "Nova" } });
  assert.equal(conv.status, 409); assert.equal(conv.data.code, "duas_passkeys");
  assert.equal((await call(env, "POST", "/api/account/people/x1/reset", { user: d.cookie, body: {} })).data.code, "duas_passkeys");
  await reserva(env, d.cookie);
  assert.equal((await call(env, "POST", "/api/account/invites", { user: d.cookie, body: { email: "nova@exemplo.com", nome: "Nova" } })).status, 201);
});

test("sessão da administração vence em 12 h e com 30 min parada; a de treino segue como está", async (t) => {
  const env = envConta();
  const a = await admin(env);
  const agora = Date.now();
  t.mock.method(Date, "now", () => agora + 25 * 60_000);
  assert.equal((await call(env, "GET", "/api/account", { user: a.cookie })).status, 200, "25 min: viva (e o uso conta)");
  t.mock.method(Date, "now", () => agora + 50 * 60_000);
  assert.equal((await call(env, "GET", "/api/account", { user: a.cookie })).status, 200, "25 min depois do último uso: viva");
  t.mock.method(Date, "now", () => agora + 81 * 60_000);
  assert.equal((await call(env, "GET", "/api/account", { user: a.cookie })).status, 401, "31 min parada");
  assert.equal((await call(env, "GET", "/api/account", { user: a.treino.cookie })).status, 200, "a de treino não vence em 30 min");
  // 12 h desde o login, mesmo em uso
  t.mock.method(Date, "now", () => agora);
  const ck = (await entrar(env, a.auth)).cookie;
  env.DB.raw.prepare("UPDATE sessions SET created_at = ?, last_seen_at = ? WHERE user_id = ?").run(agora - 12 * 3_600_000 - 60_000, agora, a.id);
  assert.equal((await call(env, "GET", "/api/account", { user: ck })).status, 401, "12 h");
  // o Face ID de novo não ressuscita a sessão vencida
  assert.equal((await call(env, "POST", "/auth/reauth/options", { user: ck, body: {}, headers: ip() })).status, 401);
});

test("administração entra só por passkey: o código só recadastra a passkey (nada de ler a conta, aparelhos ou sair de todos); trava de 24 h", async (t) => {
  const env = envConta();
  const a = await admin(env);
  const rec = cookieDe(await call(env, "POST", "/auth/recover", { body: { codigo: a.codigos![1] }, headers: ip() }));
  const pk0 = linha(env, "SELECT id FROM passkeys WHERE user_id = ? ORDER BY created_at LIMIT 1", a.id).id;
  for (const [m, p] of [["GET", "/api/account"], ["GET", "/api/account/devices"], ["POST", "/api/account/logout-all"], ["DELETE", "/api/account/sessions/x1"], ["GET", "/api/account/people"],
    ["POST", "/api/account/recovery-codes"], ["GET", "/api/account/export"], ["PATCH", "/api/account/perfil"], ["POST", "/api/account/invites"], ["DELETE", `/api/account/passkeys/${pk0}`]] as const) {
    const r = await call(env, m, p, { user: rec, body: m === "GET" ? undefined : { nome: "X", email: "x@exemplo.com" } });
    assert.equal(r.status, 403, `${m} ${p}`); assert.equal(r.data.code, "admin_passkey", `${m} ${p}`);
  }
  assert.equal(linha(env, "SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?", a.id).n, 2, "o código não derrubou a sessão do dono");
  // recadastrar a passkey (aparelho novo) vale com o código; depois o Face ID por passkey libera a administração
  const nova = await registrar(env, {}, { cookie: rec });
  assert.equal(nova.status, 201, JSON.stringify(nova.data));
  const opt = await call(env, "POST", "/auth/reauth/options", { user: rec, body: {}, headers: ip() });
  const credential = await assinar(nova.auth, { ...ORIGEM, challenge: opt.data.options.challenge });
  const liberada = cookieDe(await call(env, "POST", "/auth/reauth", { user: rec, body: { challengeId: opt.data.challengeId, credential }, headers: ip() }));
  assert.equal((await call(env, "GET", "/api/account/people", { user: liberada })).status, 200);
  // a entrada pelo código e a 1ª passkey dessa sessão vão para o log; a passkey nova fica marcada como criada com código
  const log = env.DB.raw.prepare("SELECT acao, alvo FROM admin_log WHERE user_id = ? ORDER BY id").all(a.id).map((l: any) => `${l.acao}:${l.alvo}`);
  assert.deepEqual(log.slice(-3), ["login:recuperacao", "passkey_adicionada:recuperacao", "login:null"]);
  // trava de 24 h: quem usou o código não troca o e-mail, não apaga a passkey do dono nem gera códigos (o dono também espera)
  const trava = async (ck: string) => {
    for (const r of [await call(env, "POST", "/api/account/email/opcoes", { user: ck, body: {} }),
      await call(env, "DELETE", `/api/account/passkeys/${pk0}`, { user: ck }),
      await call(env, "POST", "/api/account/recovery-codes", { user: ck, body: {} })]) { assert.equal(r.status, 423, r.text); assert.equal(r.data.code, "trava_recuperacao"); }
  };
  await trava(liberada);
  assert.equal(linha(env, "SELECT COUNT(*) AS n FROM passkeys WHERE id = ?", pk0).n, 1, "a passkey do dono ficou");
  const agora = Date.now();
  t.mock.method(Date, "now", () => agora + 23 * 3_600_000);
  await trava((await entrar(env, a.auth)).cookie);
  t.mock.method(Date, "now", () => agora + 24 * 3_600_000 + 60_000);
  const depois = (await entrar(env, a.auth)).cookie;
  assert.equal((await call(env, "POST", "/api/account/email/opcoes", { user: depois, body: {} })).status, 200, "depois de 24 h, volta");
});

test("passkey nova na administração: o Google nunca vale (nem com confirmação recente)", async () => {
  const env = envConta();
  const a = await admin(env);
  const g = sessaoDireta(env, a.id, "google", Date.now());
  const r = await registrar(env, {}, { cookie: g });
  assert.equal(r.status, 403, JSON.stringify(r.data)); assert.equal(r.data.code, "reauth");
  // sessão de passkey com a última confirmação pelo Google também não
  env.DB.raw.prepare("UPDATE sessions SET reauth_at = ?, reauth_via = 'google' WHERE user_id = ? AND via = 'passkey'").run(Date.now(), a.id);
  assert.equal((await registrar(env, {}, { cookie: a.cookie })).status, 403);
  assert.equal(linha(env, "SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?", a.id).n, 2);
});

for (const [caso, preparar] of [
  ["Face ID de 6 min atrás", (env: any, uid: string) => env.DB.raw.prepare("UPDATE sessions SET reauth_at = ? WHERE user_id = ?").run(Date.now() - 6 * 60_000, uid)],
  ["confirmação recente por código de recuperação (reauth_via='recuperacao')", (env: any, uid: string) => env.DB.raw.prepare("UPDATE sessions SET reauth_at = ?, reauth_via = 'recuperacao' WHERE user_id = ?").run(Date.now(), uid)],
] as const) test(`Face ID em toda rota da administração que muda algo (varre o roteador; só as exceções conhecidas escapam): ${caso}`, async () => {
  const env = envConta();
  const a = await admin(env);
  preparar(env, a.id);
  const todas = new Set(routeSignatures());
  const escrita = [...ROTAS_ADMIN, ...ROTAS_SO_ADMIN].filter((s) => !s.startsWith("GET ") && !ROTAS_ADMIN_ESCRITA_SEM_FACEID.includes(s));
  assert.ok(escrita.length >= 15);
  const corpo = { confirm: "APAGAR", email: "x@exemplo.com", confirmacao: "x@exemplo.com", nome: "X", autorizado: true, teto: 5, termos: "x" };
  for (const sig of [...escrita, ...ROTAS_SO_ADMIN.filter((s) => s.startsWith("GET "))]) {
    assert.ok(todas.has(sig), `${sig} não existe no roteador`);
    const [m, p] = sig.split(" ");
    const r = await call(env, m, p.replace(/:id/, a.id), { user: a.cookie, body: m === "GET" ? undefined : corpo });
    assert.equal(r.status, 403, `${sig}: ${r.status} ${r.text}`);
    assert.ok(["reauth", "passkey_na_hora"].includes(r.data.code), `${sig}: ${r.data.code}`);
  }
  assert.equal(linha(env, "SELECT email FROM user WHERE id = ?", a.id).email, ANTIGO);
});

test("log da administração: entrada, passkey nova e passkey removida (sem e-mail); a conta de treino não registra", async () => {
  const env = envConta();
  const a = await admin(env);
  const ck = (await entrar(env, a.auth)).cookie;
  await entrar(env, a.treino.auth); // entrada da conta de treino: não vai para log nenhum
  const pk = (await call(env, "GET", "/api/account/devices", { user: ck })).data.passkeys.at(-1);
  assert.equal((await call(env, "DELETE", `/api/account/passkeys/${pk.id}`, { user: ck })).status, 200);
  const acoes = env.DB.raw.prepare("SELECT acao, alvo FROM admin_log WHERE user_id = ? ORDER BY id").all(a.id).map((l: any) => l.acao);
  assert.deepEqual(acoes.slice(-3), ["passkey_adicionada", "login", "passkey_removida"]);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM admin_log WHERE acao = 'login'").get().n, 1, "só a entrada da administração");
  assert.ok(!JSON.stringify(env.DB.raw.prepare("SELECT * FROM admin_log").all()).includes("@"));
});

test("a conta da passkey é conferida ANTES do contador: a assinatura da conta de treino não mexe na passkey dela", async () => {
  const env = envConta();
  const a = await admin(env);
  const pkT = () => linha(env, "SELECT counter, last_used_at FROM passkeys WHERE user_id = (SELECT id FROM user WHERE role = 'user') ORDER BY created_at LIMIT 1");
  env.DB.raw.prepare("UPDATE passkeys SET last_used_at = 1 WHERE user_id = (SELECT id FROM user WHERE role = 'user')").run();
  const antes = { ...pkT() };
  const r = await trocar(env, a.cookie, a.auth, NOVO, { credencial: (ch) => assinar(a.treino.auth, { ...ORIGEM, challenge: ch }) });
  assert.equal(r.status, 403);
  // Face ID de novo (#62) com a passkey de outra conta: idem
  const ro = await call(env, "POST", "/auth/reauth/options", { user: a.cookie, body: {}, headers: ip() });
  const cred = await assinar(a.treino.auth, { ...ORIGEM, challenge: ro.data.options.challenge });
  assert.equal((await call(env, "POST", "/auth/reauth", { user: a.cookie, body: { challengeId: ro.data.challengeId, credential: cred }, headers: ip() })).status, 401);
  assert.deepEqual({ ...pkT() }, antes);
});

test("desafio que cita o e-mail antigo sai pelo campo email do JSON (não por pedaço de texto)", async () => {
  const env = envConta();
  const a = await admin(env);
  const ins = (id: string, data: unknown) => env.DB.raw.prepare("INSERT INTO auth_challenge (id, challenge, kind, user_id, data, expires_at) VALUES (?, 'x', 'registro', NULL, ?, ?)").run(id, JSON.stringify(data), Date.now() + 60_000);
  ins("a".repeat(32), { mode: "convite", email: ANTIGO });
  ins("b".repeat(32), { mode: "convite", email: "x" + ANTIGO, nome: ANTIGO.slice(0, 5) }); // outro e-mail que contém o antigo: fica
  assert.equal((await trocar(env, a.cookie, a.auth, NOVO)).status, 200);
  assert.deepEqual(env.DB.raw.prepare("SELECT id FROM auth_challenge WHERE user_id IS NULL").all().map((r: any) => r.id), ["b".repeat(32)]);
});

test("corridas na troca: sessão encerrada no meio → nada muda (401); outra troca ganhou → 429; o sucesso vem das linhas alteradas", async () => {
  const env = envConta();
  const a = await admin(env);
  const antesDoBatch = (f: () => void) => { const orig = env.DB.batch; env.DB.batch = async (st: any) => { env.DB.batch = orig; f(); return orig(st); }; };
  // "Sair de todos" noutro aparelho entre a passkey e a gravação: o UPDATE reconfirma a sessão
  const segunda = (await entrar(env, a.reservaAuth)).cookie;
  antesDoBatch(() => env.DB.raw.prepare("DELETE FROM sessions WHERE user_id = ? AND id_hash != ?").run(a.id, "x"));
  const r1 = await trocar(env, segunda, a.reservaAuth, NOVO);
  assert.equal(r1.status, 401, r1.text);
  assert.equal(linha(env, "SELECT email FROM user WHERE id = ?", a.id).email, ANTIGO);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM admin_log WHERE acao = 'email_trocado'").get().n, 0);
  // outra troca terminou primeiro (log de 7 dias gravado): quem perdeu recebe 429, e nada mais muda
  const ck = (await entrar(env, a.auth)).cookie;
  antesDoBatch(() => env.DB.raw.prepare("INSERT INTO admin_log (user_id, acao, alvo, created_at) VALUES (?, 'email_trocado', NULL, ?)").run(a.id, Date.now()));
  const r2 = await trocar(env, ck, a.auth, NOVO);
  assert.equal(r2.status, 429, r2.text); assert.equal(r2.data.code, "troca_email_espera");
  assert.equal(linha(env, "SELECT email FROM user WHERE id = ?", a.id).email, ANTIGO);
  assert.equal((await call(env, "GET", "/api/account", { user: ck })).status, 200, "a sessão do perdedor não caiu");
});

test("duas passkeys conferidas no MESMO batch do convite: passkey apagada no meio não deixa o convite nascer (comum, admin e reset)", async () => {
  const env = envConta();
  const a = await admin(env);
  const bia = await contaPorConvite(env, a.cookie, "Bia Fictícia");
  const biaId = await uidDe(env, bia.cookie);
  const convites = () => env.DB.raw.prepare("SELECT COUNT(*) AS n FROM invites WHERE created_by = ?").get(a.id).n;
  for (const [m, p, body] of [["POST", "/api/account/invites", { email: "nova@exemplo.com", nome: "Nova" }], ["POST", `/api/account/people/${biaId}/reset`, {}]] as const) {
    const antes = convites();
    const orig = env.DB.batch;
    const pk = linha(env, "SELECT id FROM passkeys WHERE user_id = ? ORDER BY rowid DESC LIMIT 1", a.id).id;
    env.DB.batch = async (st: any) => { env.DB.batch = orig; env.DB.raw.prepare("DELETE FROM passkeys WHERE id = ?").run(pk); return orig(st); };
    const r = await call(env, m, p, { user: a.cookie, body });
    assert.equal(r.status, 409, `${p}: ${r.text}`); assert.equal(r.data.code, "duas_passkeys", p);
    assert.equal(convites(), antes, `${p}: o convite nasceu`);
    await reserva(env, a.cookie); // devolve a 2ª passkey para o próximo caso
  }
  // convite da administração (antes de separar): idem no batch, e sem a 2ª passkey recusa já antes
  const env2 = envConta();
  const d = await dono(env2);
  const dId = await uidDe(env2, d.cookie);
  const orig = env2.DB.batch;
  env2.DB.batch = async (st: any) => { env2.DB.batch = orig; env2.DB.raw.prepare("DELETE FROM passkeys WHERE id = (SELECT id FROM passkeys WHERE user_id = ? ORDER BY created_at DESC LIMIT 1)").run(dId); return orig(st); };
  const r = await call(env2, "POST", "/api/account/invites/admin", { user: d.cookie, body: { email: "adm2@exemplo.com", nome: "Adm" } });
  assert.equal(r.status, 409, r.text); assert.equal(r.data.code, "duas_passkeys");
  assert.equal(env2.DB.raw.prepare("SELECT COUNT(*) AS n FROM invites WHERE papel = 'owner'").get().n, 0);
  assert.equal((await call(env2, "POST", "/api/account/invites/admin", { user: d.cookie, body: { email: "adm3@exemplo.com", nome: "Adm" } })).data.code, "duas_passkeys");
});

test("sessão: pedido automático (versão a cada 30 s) não segura a administração; sessão vencida some de Segurança", async (t) => {
  const env = envConta();
  const a = await admin(env);
  const outra = (await entrar(env, a.reservaAuth)).cookie;
  const agora = Date.now();
  for (let m = 5; m <= 40; m += 5) { t.mock.method(Date, "now", () => agora + m * 60_000); await call(env, "GET", "/api/version", { user: a.cookie }); }
  assert.equal((await call(env, "GET", "/api/account", { user: a.cookie })).status, 401, "a versão automática não conta como uso");
  // a outra sessão foi usada há pouco: Segurança mostra só ela (a parada há 40 min não aparece como ativa)
  t.mock.method(Date, "now", () => agora + 41 * 60_000);
  env.DB.raw.prepare("UPDATE sessions SET last_seen_at = ? WHERE user_id = ? AND id_hash != (SELECT id_hash FROM sessions WHERE user_id = ? ORDER BY created_at LIMIT 1)").run(agora + 40 * 60_000, a.id, a.id);
  const dev = await call(env, "GET", "/api/account/devices", { user: outra });
  assert.equal(dev.status, 200, dev.text);
  assert.equal(dev.data.sessions.length, 1); assert.equal(dev.data.sessions[0].atual, true);
});
