// #234 Conta de administração separada da conta de treino do dono. Tudo fictício.
// - A conta de treino (role=user) recebe 403 em toda rota de administração.
// - A conta de administração (role=owner) é recusada no MCP, nas chaves de API e em toda rota de treino.
// - A troca: convite de uso único → a conta nova vira owner, a atual vira user e fica com os dados de treino.
// - Export da conta de treino sem convites nem dados de outras contas; espelho_autorizado só pela admin com Face ID recente.
import { test } from "node:test";
import assert from "node:assert/strict";
import { MSG_IA_CONTA_ADMIN, ROTAS_ADMIN, ROTAS_SO_ADMIN } from "@ciclo/core";
import { routeSignatures } from "../src/api.ts";
import { newMcpToken } from "../src/auth.ts";
import { call, mcp } from "./fakes.ts";
import { DONO_EMAIL, ORIGEM, cadastro, contaPorConvite, convite, cookieDe, dono, envConta, ip, registrar, doDono } from "./conta-helpers.ts";
import { assinar } from "../../../packages/core/test/fake-autenticador.ts";
import { INVITE_ADMIN_MS } from "@ciclo/core";

const O = "http://localhost:8791";
const sample = (p: string, uid = "x1") => p.replace(/:(\w+)/g, (_m, k) => (k === "date" ? "2026-11-05" : k === "setNo" ? "1" : k === "id" ? uid : "x1"));
const uidDe = async (env: any, cookie: string) => (await call(env, "GET", "/api/account", { user: cookie })).data.account.id as string;
const role = (env: any, uid: string) => env.DB.raw.prepare("SELECT role FROM user WHERE id = ?").get(uid).role;
const flag = (env: any, uid: string) => env.DB.raw.prepare("SELECT espelho_autorizado AS f FROM user WHERE id = ?").get(uid).f;

async function conviteAdmin(env: any, cookie: string, email = "admin@exemplo.com") {
  const r = await call(env, "POST", "/api/account/invites/admin", { user: cookie, body: { email, nome: "Admin" } });
  if (r.data && typeof r.data === "object") r.data.email = email;
  return r;
}

/** Instalação antiga com dados: owner com check-in gravado direto no banco (antes da #234 ele podia), um convite pendente e uma convidada. */
async function instalacaoAntiga(env: any) {
  const d = await dono(env, "Dono Fictício");
  const uid = await uidDe(env, d.cookie);
  env.DB.raw.prepare("INSERT INTO checkin (user_id, date, sleep_h, energy, soreness, stress, food, updated_at) VALUES (?, '2026-11-01', 7, 2, 0, 1, 1, 1)").run(uid);
  const bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  const pend = await convite(env, d.cookie, { email: "pendente@exemplo.com", nome: "Pendente" });
  assert.equal(pend.status, 201, pend.text);
  return { d, uid, bia, pendId: pend.data.id as string };
}

test("troca: convite de uso único cria a conta de administração; a atual vira user e fica com os dados de treino", async () => {
  const env = envConta();
  const { d, uid, pendId } = await instalacaoAntiga(env);
  const inv = await conviteAdmin(env, d.cookie);
  assert.equal(inv.status, 201, inv.text);
  const admin = await registrar(env, cadastro(inv.data, "Admin Fictício"));
  assert.equal(admin.status, 201, JSON.stringify(admin.data));
  const adminId = await uidDe(env, admin.cookie);
  assert.equal(role(env, adminId), "owner");
  assert.equal(role(env, uid), "user", "a conta atual vira conta comum");
  // os dados de treino ficam na conta atual; a de administração nasce vazia
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM checkin WHERE user_id = ?").get(uid).n, 1);
  for (const t of ["checkin", "profile", "session", "set_log", "food_log", "mcp_token", "chave_ia"]) assert.equal(env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`).get(adminId).n, 0, t);
  // a conta de treino continua entrando e treinando (a mesma sessão)
  assert.equal((await call(env, "GET", "/api/state?date=2026-11-05", { user: d.cookie })).status, 200);
  // convites e o log passam para a conta de administração
  const ppl = await call(env, "GET", "/api/account/people", { user: admin.cookie });
  assert.equal(ppl.status, 200, ppl.text);
  assert.ok(ppl.data.invites.some((i: any) => i.id === pendId), "o convite pendente agora é da administração");
  assert.deepEqual(ppl.data.log.map((l: any) => l.acao), ["conta_admin_criada", "convite_admin_criado", "convite_criado", "convite_criado", "passkey_adicionada"], "o log de antes da troca também passa (#288: a passkey reserva também)");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM invites WHERE created_by = ?").get(uid).n, 0);
  // uso único: o mesmo convite não vale de novo, e não nasce outro convite de administração
  const de_novo = await registrar(env, cadastro(inv.data, "Outro"));
  assert.notEqual(de_novo.status, 201);
  assert.equal((await conviteAdmin(env, admin.cookie, "outro-admin@exemplo.com")).status, 409);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM user WHERE role = 'owner'").get().n, 1);
});

test("convite de administração: só o owner, com Face ID recente e e-mail novo", async (t) => {
  const env = envConta();
  const { d, bia } = await instalacaoAntiga(env);
  assert.equal((await conviteAdmin(env, bia.cookie)).status, 403, "conta comum não gera");
  assert.equal((await conviteAdmin(env, d.cookie, DONO_EMAIL)).status, 409, "e-mail de conta que já existe");
  assert.equal((await conviteAdmin(env, d.cookie, "sem-arroba")).status, 400);
  const agora = Date.now();
  t.mock.method(Date, "now", () => agora + 6 * 60_000);
  const r = await conviteAdmin(env, d.cookie);
  assert.equal(r.status, 403); assert.equal(r.data.code, "reauth");
});

test("conta de treino (role=user) → 403 em toda rota de administração, antes e depois da troca", async () => {
  const env = envConta();
  const { d, bia } = await instalacaoAntiga(env);
  const inv = await conviteAdmin(env, d.cookie);
  const admin = await registrar(env, cadastro(inv.data, "Admin Fictício"));
  assert.equal(admin.status, 201);
  const adminId = await uidDe(env, admin.cookie);
  for (const cookie of [d.cookie, bia.cookie]) {
    for (const sig of ROTAS_SO_ADMIN) {
      const [m, p] = sig.split(" ");
      const r = await call(env, m, sample(p, adminId), { user: cookie, body: m === "GET" ? undefined : { email: "x@exemplo.com", nome: "X", autorizado: true, teto: 5 } });
      assert.equal(r.status, 403, `${sig}: ${r.status} ${r.text}`);
    }
  }
  assert.equal(role(env, adminId), "owner");
});

test("conta de administração → recusada em toda rota de treino (gerado do roteador), MCP, mídia, OAuth e chaves de API", async () => {
  const env = envConta();
  const d = await dono(env); // instalação nova: o owner do primeiro acesso já é só administração
  const adminId = await uidDe(env, d.cookie);
  const livres = new Set([...ROTAS_ADMIN, ...ROTAS_SO_ADMIN]);
  const treino = routeSignatures().filter((s) => !livres.has(s));
  assert.ok(treino.length > 60);
  for (const sig of treino) {
    const [m, p] = sig.split(" ");
    const r = await call(env, m, sample(p), { user: d.cookie, body: m === "GET" ? undefined : {} });
    assert.equal(r.status, 403, `${sig}: ${r.status} ${r.text}`);
    assert.equal(r.data.code, "conta_admin", sig);
  }
  // nada nasceu na conta de administração
  for (const t of ["checkin", "profile", "session", "set_log", "food_log", "mcp_token", "chave_ia", "gym"]) assert.equal(env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`).get(adminId).n, 0, t);
  // um token que exista mesmo assim (ex.: criado antes da troca e trocado de dono à mão) é recusado no /mcp e no /mcp/media
  const tok = await newMcpToken();
  env.DB.raw.prepare("INSERT INTO mcp_token (id, user_id, hash, label, created_at, escopo) VALUES (?, ?, ?, 'x', ?, 'ler escrever')").run(tok.id, adminId, tok.hash, Date.now());
  const r = await mcp(env, tok.token, "ciclo_estado");
  assert.equal(r.status, 403, r.text); assert.equal(r.data.error.data.code, "conta_admin");
  const up = await call(env, "POST", "/mcp/media", { bearer: tok.token, raw: new Uint8Array([137, 80, 78, 71, 1]), ct: "image/png" });
  assert.equal(up.status, 403);
  // OAuth: a conta de administração não autoriza conexão (antes de consumir o pedido)
  const o = await call(env, "POST", "/oauth/decidir", { body: { req: "a".repeat(32), permitir: true }, headers: { Cookie: d.cookie, Origin: O } });
  assert.equal(o.status, 403, o.text); assert.equal(o.data.code, "conta_admin"); assert.equal(o.data.error, MSG_IA_CONTA_ADMIN, "#309 a mesma mensagem clara do /mcp");
  // as rotas da própria conta continuam (ver a conta, aparelhos, exportar)
  for (const p of ["/api/account", "/api/account/devices", "/api/account/export", "/api/version"]) assert.equal((await call(env, "GET", p, { user: d.cookie })).status, 200, p);
});

test("export da conta de treino: sem convites, log de administração nem dado de outra conta", async () => {
  const env = envConta();
  const { d, uid, bia } = await instalacaoAntiga(env);
  const inv = await conviteAdmin(env, d.cookie);
  const admin = await registrar(env, cadastro(inv.data, "Admin Fictício"));
  const adminId = await uidDe(env, admin.cookie);
  const biaId = await uidDe(env, bia.cookie);
  doDono(env, uid);
  assert.equal((await call(env, "PUT", `/api/account/people/${uid}/espelho`, { user: admin.cookie, body: { autorizado: true } })).status, 200);
  const exp = await call(env, "GET", "/api/account/export", { user: d.cookie });
  assert.equal(exp.status, 200);
  assert.deepEqual(exp.data.invites, []);
  assert.deepEqual(exp.data.admin_log, []);
  assert.equal(exp.data.checkin.length, 1, "os dados de treino estão no export");
  assert.ok(!/pessoa\d+@/.test(exp.text), "export vazou o e-mail da convidada");
  for (const s of ["pendente@exemplo.com", "admin@exemplo.com", adminId, biaId, "Bia Fictícia", "Admin Fictício"]) assert.ok(!exp.text.includes(s), `export vazou ${s}`);
  // o export da administração tem os próprios convites (sem o e-mail dos outros) e o log
  const ea = await call(env, "GET", "/api/account/export", { user: admin.cookie });
  assert.ok(ea.data.invites.length >= 1);
  assert.ok(!ea.text.includes("pendente@exemplo.com"));
  assert.deepEqual(ea.data.admin_log.map((l: any) => l.acao), ["passkey_adicionada", "convite_criado", "convite_criado", "convite_admin_criado", "conta_admin_criada", "espelho_ligado"]);
});

test("espelho_autorizado: só a conta de administração liga e desliga, com Face ID recente", async (t) => {
  const env = envConta();
  const { d, uid, bia } = await instalacaoAntiga(env);
  const inv = await conviteAdmin(env, d.cookie);
  const admin = await registrar(env, cadastro(inv.data, "Admin Fictício"));
  const adminId = await uidDe(env, admin.cookie);
  const put = (cookie: string, alvo: string, body: unknown) => call(env, "PUT", `/api/account/people/${alvo}/espelho`, { user: cookie, body });
  // a conta de treino não liga a própria marca (nem a de outra)
  assert.equal((await put(d.cookie, uid, { autorizado: true })).status, 403);
  assert.equal((await put(bia.cookie, uid, { autorizado: true })).status, 403);
  assert.equal(flag(env, uid), 0);
  // entrada inválida, conta inexistente e a própria conta de administração
  assert.equal((await put(admin.cookie, uid, { autorizado: "sim" })).status, 400);
  assert.equal((await put(admin.cookie, "nao-existe", { autorizado: true })).status, 404);
  assert.equal((await put(admin.cookie, adminId, { autorizado: true })).status, 404, "a administração não recebe espelho");
  // com Face ID recente liga; a lista mostra; desliga
  doDono(env, uid);
  const on = await put(admin.cookie, uid, { autorizado: true });
  assert.equal(on.status, 200, on.text); assert.equal(on.data.espelhoAutorizado, true);
  assert.equal(flag(env, uid), 1);
  assert.equal(flag(env, await uidDe(env, bia.cookie)), 0, "só a conta escolhida");
  const ppl = await call(env, "GET", "/api/account/people", { user: admin.cookie });
  assert.equal(ppl.data.people.find((p: any) => p.id === uid).espelhoAutorizado, true);
  // Face ID de 6 min atrás → recusa (reauth) e nada muda
  const agora = Date.now();
  t.mock.method(Date, "now", () => agora + 6 * 60_000);
  const velho = await put(admin.cookie, uid, { autorizado: false });
  assert.equal(velho.status, 403); assert.equal(velho.data.code, "reauth");
  assert.equal(flag(env, uid), 1);
  t.mock.restoreAll();
  assert.equal((await put(admin.cookie, uid, { autorizado: false })).status, 200);
  assert.equal(flag(env, uid), 0);
});

test("cada ação de administração pede Face ID recente (ver pessoas e revogar convite também)", async (t) => {
  const env = envConta();
  const d = await dono(env);
  const inv = await convite(env, d.cookie);
  assert.equal(inv.status, 201);
  const agora = Date.now();
  t.mock.method(Date, "now", () => agora + 6 * 60_000);
  for (const [m, p] of [["GET", "/api/account/people"], ["DELETE", `/api/account/invites/${inv.data.id}`], ["GET", "/api/account/fases"]] as const) {
    const r = await call(env, m, p, { user: d.cookie });
    assert.equal(r.status, 403, `${m} ${p}`); assert.equal(r.data.code, "reauth", `${m} ${p}`);
  }
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM invites WHERE id = ?").get(inv.data.id).n, 1, "o convite continua");
});


// ---- revisão da #234 ----
/** Face ID de novo na mesma sessão (passkey): devolve o cookie girado. */
async function reauth(env: any, cookie: string, auth: any) {
  const opt = await call(env, "POST", "/auth/reauth/options", { user: cookie, body: {}, headers: ip() });
  assert.equal(opt.status, 200, opt.text);
  const credential = await assinar(auth, { ...ORIGEM, challenge: opt.data.options.challenge });
  const r = await call(env, "POST", "/auth/reauth", { user: cookie, body: { challengeId: opt.data.challengeId, credential }, headers: ip() });
  assert.equal(r.status, 200, r.text);
  return cookieDe(r);
}

test("revisão: sessão aberta por código de recuperação não vale como Face ID da administração; a passkey vale", async () => {
  const env = envConta();
  const d = await dono(env);
  const r = await call(env, "POST", "/auth/recover", { body: { codigo: d.codigos![0] }, headers: ip() });
  assert.equal(r.status, 200, r.text);
  const rec = cookieDe(r);
  for (const [m, p, b] of [["GET", "/api/account/people"], ["POST", "/api/account/invites", { email: "x@exemplo.com", nome: "X" }], ["GET", "/api/account/export"]] as const) {
    const x = await call(env, m, p, { user: rec, body: b });
    // #288 a sessão aberta por código de recuperação nem chega às rotas de administração: só recadastra a passkey
    assert.equal(x.status, 403, `${m} ${p}: ${x.text}`); assert.equal(x.data.code, "admin_passkey");
  }
  const novo = await reauth(env, rec, d.auth);
  assert.equal((await call(env, "GET", "/api/account/people", { user: novo })).status, 200, "depois da passkey, administra");
});

test("revisão: export da administração pede Face ID recente; o da conta de treino não traz convite nenhum (nem reset)", async (t) => {
  const env = envConta();
  const d = await dono(env);
  const cris = await contaPorConvite(env, d.cookie, "Cris Fictícia");
  const crisId = (await call(env, "GET", "/api/account", { user: cris.cookie })).data.account.id;
  const donoId = (await call(env, "GET", "/api/account", { user: d.cookie })).data.account.id;
  // um reset de acesso pendente é um convite cujo alvo (user_id) é a conta de treino: não sai no export dela
  env.DB.raw.prepare("INSERT INTO invites (code_hash, id, created_by, user_id, created_at, expires_at) VALUES (?, 'resetcris', ?, ?, 1, 9999999999999)").run("c".repeat(64), donoId, crisId);
  const exp = await call(env, "GET", "/api/account/export", { user: cris.cookie });
  assert.equal(exp.status, 200);
  assert.deepEqual(exp.data.invites, []);
  assert.ok(!exp.text.includes("resetcris"));
  assert.equal((await call(env, "GET", "/api/account/export", { user: d.cookie })).status, 200, "administração com Face ID recente exporta");
  const agora = Date.now();
  t.mock.method(Date, "now", () => agora + 6 * 60_000);
  const velho = await call(env, "GET", "/api/account/export", { user: d.cookie });
  assert.equal(velho.status, 403); assert.equal(velho.data.code, "reauth");
  assert.equal((await call(env, "GET", "/api/account/export", { user: cris.cookie })).status, 200, "a conta de treino exporta sem Face ID");
});

test("revisão: cadastro da administração guarda só nome e sobrenome; o convite vale 1 hora", async (t) => {
  const env = envConta();
  const { d, uid } = await instalacaoAntiga(env);
  const inv = await conviteAdmin(env, d.cookie);
  assert.equal(inv.status, 201);
  assert.ok(Math.abs(inv.data.expiresAt - Date.now() - INVITE_ADMIN_MS) < 5_000, "1 hora");
  const admin = await registrar(env, cadastro(inv.data, "Admin Fictício", { sexo: "feminino", nascimento: "1990-01-02" }));
  assert.equal(admin.status, 201, JSON.stringify(admin.data));
  const row = env.DB.raw.prepare("SELECT name, sobrenome, sexo, nascimento FROM user WHERE role = 'owner'").get();
  assert.deepEqual({ ...row }, { name: "Admin Fictício", sobrenome: "Fictícia", sexo: null, nascimento: null });
  assert.equal(role(env, uid), "user");
  // convite de administração vencido (1 h) não vale
  const env2 = envConta();
  const x = await instalacaoAntiga(env2);
  const inv2 = await conviteAdmin(env2, x.d.cookie);
  const agora = Date.now();
  t.mock.method(Date, "now", () => agora + INVITE_ADMIN_MS + 1_000);
  assert.notEqual((await registrar(env2, cadastro(inv2.data, "Tarde"))).status, 201);
  assert.equal(env2.DB.raw.prepare("SELECT COUNT(*) AS n FROM user WHERE role = 'owner'").get().n, 1);
  assert.equal(role(env2, x.uid), "owner", "nada trocou");
});

test("revisão: só um convite de administração pendente (índice único); gerar de novo invalida o anterior", async () => {
  const env = envConta();
  const { d } = await instalacaoAntiga(env);
  const a = await conviteAdmin(env, d.cookie, "adm1@exemplo.com");
  const b = await conviteAdmin(env, d.cookie, "adm2@exemplo.com");
  assert.equal(a.status, 201); assert.equal(b.status, 201);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM invites WHERE papel = 'owner' AND used_at IS NULL").get().n, 1);
  assert.notEqual((await registrar(env, cadastro(a.data, "Admin A"))).status, 201, "o primeiro link morreu");
  assert.throws(() => env.DB.raw.prepare("INSERT INTO invites (code_hash, id, created_by, email, created_at, expires_at, papel) SELECT ?, 'dup', id, 'z@exemplo.com', 1, 9999999999999, 'owner' FROM user WHERE role = 'owner'").run("d".repeat(64)), /UNIQUE/);
});

test("revisão: o novo owner só nasce se a conta antiga foi rebaixada na mesma troca", async () => {
  const env = envConta();
  const { d, uid } = await instalacaoAntiga(env);
  const inv = await conviteAdmin(env, d.cookie);
  // simula a conta antiga já não ser owner quando a cerimônia termina (ex.: rollback no meio): nada nasce como owner
  const opt = await call(env, "POST", "/auth/register/options", { body: cadastro(inv.data, "Admin Fictício"), headers: ip() });
  assert.equal(opt.status, 200, opt.text);
  env.DB.raw.prepare("UPDATE user SET role = 'user' WHERE id = ?").run(uid);
  const { criar, novoAutenticador } = await import("../../../packages/core/test/fake-autenticador.ts");
  const auth = await novoAutenticador("ES256");
  const credential = await criar(auth, { ...ORIGEM, challenge: opt.data.options.challenge });
  const r = await call(env, "POST", "/auth/register", { body: { challengeId: opt.data.challengeId, credential }, headers: ip() });
  assert.notEqual(r.status, 201, r.text);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM user WHERE role = 'owner'").get().n, 0);
});

test("revisão: ação de administração e o log vão juntos; se a conta deixou de ser owner no meio, nem a ação nem o log", async () => {
  const env = envConta();
  const { d, uid } = await instalacaoAntiga(env);
  const logs = () => env.DB.raw.prepare("SELECT COUNT(*) AS n FROM admin_log").get().n;
  const antes = logs(), convites = env.DB.raw.prepare("SELECT COUNT(*) AS n FROM invites").get().n;
  // a sessão ainda diz owner (lida antes), mas o banco já rebaixou: a escrita condicionada não acontece
  const { registerConta } = await import("../src/auth-conta.ts");
  const rotas: Record<string, any> = {};
  registerConta((m: string, p: string, h: any) => { rotas[`${m} ${p}`] = h; });
  env.DB.raw.prepare("UPDATE user SET role = 'user' WHERE id = ?").run(uid);
  const u = { id: uid, email: DONO_EMAIL, name: "Dono", role: "owner", createdAt: 1, onboardingDoneAt: null, via: "dev" };
  const req = new Request("http://localhost:8791/api/account/invites", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: "corrida@exemplo.com", nome: "Corrida" }) });
  await rotas["POST /api/account/invites"](req, env, {}, u).catch(() => null);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM invites").get().n, convites, "nenhum convite");
  assert.equal(logs(), antes, "nenhum log");
});

// #311 `separada` vem do servidor (não do log de 50 linhas) e só olha o log da própria conta.
test("people.separada: false antes da troca; true depois, mesmo com a linha conta_admin_criada fora das 50 mais recentes", async () => {
  const env = envConta();
  const d = await dono(env, "Dono Fictício");
  assert.equal((await call(env, "GET", "/api/account/people", { user: d.cookie })).data.separada, false);
  const inv = await conviteAdmin(env, d.cookie);
  const admin = await registrar(env, cadastro(inv.data, "Admin Fictício"));
  assert.equal(admin.status, 201, JSON.stringify(admin.data));
  const adminId = await uidDe(env, admin.cookie);
  // 60 ações depois: a linha conta_admin_criada sai do LIMIT 50 do log
  const ins = env.DB.raw.prepare("INSERT INTO admin_log (user_id, acao, alvo, created_at) VALUES (?, 'convite_criado', NULL, ?)");
  for (let i = 0; i < 60; i++) ins.run(adminId, Date.now() + 1000 + i);
  const r = await call(env, "GET", "/api/account/people", { user: admin.cookie });
  assert.equal(r.data.log.length, 50);
  assert.ok(!r.data.log.some((l: any) => l.acao === "conta_admin_criada"), "a linha saiu do log");
  assert.equal(r.data.separada, true);
});

test("people.separada é por conta: conta_admin_criada de OUTRA conta não conta para quem chama (falha sem WHERE user_id)", async () => {
  const env = envConta();
  const d = await dono(env, "Dono Fictício");
  const bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  const biaId = await uidDe(env, bia.cookie);
  env.DB.raw.prepare("INSERT INTO admin_log (user_id, acao, alvo, created_at) VALUES (?, 'conta_admin_criada', NULL, ?)").run(biaId, Date.now());
  const r = await call(env, "GET", "/api/account/people", { user: d.cookie });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.separada, false, "a linha da conta B não vale para a conta A");
});
