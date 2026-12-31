// #779 Registro de segurança da conta no Worker real: cada evento vira uma linha só com lista fechada; falha sem conta conhecida só
// soma; força bruta não enche a tabela; gravar nunca derruba nem atrasa o login; a pessoa vê só o dela; 180 dias. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { hojeCadastro, EVENTOS_NA_TELA, GUARDA_EVENTOS_DIAS, OAUTH, TETO_EVENTOS_IGUAIS, TETO_FALHAS_CONTA, TETO_FALHAS_SEM_CONTA, TETO_SOMA_IGUAIS } from "@ciclo/core";
import worker from "../src/index.ts";
import { GOOGLE_CLIENT_FICTICIO, call, executarPedidos, fakeD1, googleFalso } from "./fakes.ts";
import { assinar, criar, novoAutenticador } from "../../../packages/core/test/fake-autenticador.ts";
import { DONO_EMAIL, ORIGEM, contaPorConvite, cookieDe, dono, entrar, envConta, ip, registrar } from "./conta-helpers.ts";
import { purgeEventos, registrarEvento, registrarFalhaEntrada } from "../src/conta-eventos.ts";
import { s256 } from "../src/oauth.ts";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Version/19.0 Safari/604.1 CANARIO-UA";
const DIA = 86_400_000;
const linhas = (env: any, uid: string) => env.DB.raw.prepare("SELECT tipo, meio, resultado, aparelho, vezes FROM conta_evento WHERE user_id = ? ORDER BY id").all(uid).map((l: any) => ({ ...l }));
const resumo = (env: any, uid: string) => linhas(env, uid).map((l: any) => [l.tipo, l.meio, l.resultado].filter(Boolean).join(":"));
const semConta = (env: any) => env.DB.raw.prepare("SELECT COALESCE(SUM(vezes), 0) AS n FROM entrada_falha_dia").get().n as number;
const limpar = (env: any) => env.DB.raw.exec("DELETE FROM conta_evento; DELETE FROM entrada_falha_dia; DELETE FROM rate_limit; DELETE FROM auth_falhas");
const idDe = async (env: any, cookie: string) => (await call(env, "GET", "/api/account", { user: cookie })).data.account.id as string;
async function cenario(extra: Record<string, unknown> = {}) {
  const env = envConta(extra), adm = await dono(env);
  const ana = await contaPorConvite(env, adm.cookie, "Ana Fictícia"), bia = await contaPorConvite(env, adm.cookie, "Bia Fictícia");
  const ids = { ana: await idDe(env, ana.cookie), bia: await idDe(env, bia.cookie), adm: await idDe(env, adm.cookie) };
  return { env, adm, ana, bia, ids };
}
const recuperar = (env: any, codigo: string) => call(env, "POST", "/auth/recover", { body: { codigo }, headers: { ...ip(), "User-Agent": IPHONE } });
async function login(env: any, auth: any, headers: Record<string, string> = {}, ctx?: any) {
  const opt = await call(env, "POST", "/auth/login/options", { body: {}, headers: ip() });
  const credential = await assinar(auth, { ...ORIGEM, challenge: opt.data.options.challenge });
  const req = new Request("http://localhost:8791/auth/login", { method: "POST", headers: { "Content-Type": "application/json", ...ip(), ...headers }, body: JSON.stringify({ challengeId: opt.data.challengeId, credential }) });
  const r = await worker.fetch(req, env, ctx);
  return { status: r.status, headers: r.headers, data: await r.json() as any };
}

test("migration 0779: só acrescenta, roda em banco vazio e em banco com dados, e recusa o que está fora da lista", () => {
  const ALVO = "0779_779_conta_evento.sql", MIG = new URL("../migrations/", import.meta.url), sql = readFileSync(new URL(ALVO, MIG), "utf8");
  assert.doesNotMatch(sql.replace(/--.*$/gm, ""), /\b(DROP|ALTER|INSERT|UPDATE|DELETE FROM)\b/);
  assert.deepEqual(fakeD1().raw.prepare("SELECT COUNT(*) AS n FROM conta_evento").get().n, 0);
  const db = fakeD1(ALVO).raw;
  db.exec(`INSERT INTO user (id, email, name, role, created_at) VALUES ('dona', 'dona@exemplo.test', 'Dona Fictícia', 'owner', 1), ('ana', 'ana@exemplo.test', 'Ana Fictícia', 'user', 2);
    INSERT INTO admin_log (user_id, acao, alvo, created_at) VALUES ('dona', 'login', NULL, 6);`);
  const foto = () => JSON.stringify(["user", "admin_log"].map((t) => db.prepare(`SELECT * FROM ${t}`).all())), antes = foto();
  for (const f of readdirSync(MIG).filter((f) => f.endsWith(".sql") && f >= ALVO).sort()) db.exec(readFileSync(new URL(f, MIG), "utf8"));
  assert.equal(foto(), antes);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  const por = (o: Record<string, unknown>) => {
    const l: Record<string, unknown> = { user_id: "ana", tipo: "entrada", meio: "passkey", resultado: "ok", aparelho: "iPhone", por: null, vezes: 1, created_at: 1, dia: null, ...o };
    db.prepare(`INSERT INTO conta_evento (${Object.keys(l).join(", ")}) VALUES (${Object.keys(l).map(() => "?").join(", ")})`).run(...(Object.values(l) as any[]));
  };
  por({}); por({ resultado: "falha", dia: "2026-12-31", vezes: 3 }); por({ tipo: "exportacao", meio: null }); por({ dia: "2026-12-31", vezes: 2 }); por({ tipo: "acesso_resetado", meio: null, aparelho: null, por: "administracao" });
  assert.throws(() => por({ dia: "2026-12-31" }), /UNIQUE/, "uma linha de soma por conta, tipo, meio, aparelho e dia");
  assert.doesNotMatch(sql.replace(/--.*$/gm, ""), /AUTOINCREMENT/); // com ele, sqlite_sequence é escrita mesmo no teto
  for (const ruim of [{ tipo: "outra" }, { meio: "senha" }, { meio: null }, { aparelho: "Mozilla/5.0" }, { resultado: "x" }, { resultado: "falha" }, { vezes: 2 }, { tipo: "exportacao" },
    { tipo: "exportacao", meio: null, resultado: "falha", dia: "2026-12-31" }, { dia: "ontem", resultado: "falha" }, { por: "Dona Fictícia" }]) assert.throws(() => por(ruim), /CHECK/, JSON.stringify(ruim));
  db.exec("DELETE FROM user WHERE id = 'ana'");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM conta_evento").get().n, 0, "sai com a conta");
});

test("entrar por passkey e por código, criar e apagar passkey, sair, encerrar e exportar: uma linha cada, só de lista fechada", async () => {
  const { env, ana, ids } = await cenario();
  assert.deepEqual(resumo(env, ids.ana), ["passkey_criada:ok"], "o cadastro cria a passkey");
  limpar(env);
  const e1 = await login(env, ana.auth, { "User-Agent": IPHONE });
  assert.equal(e1.status, 200);
  const cookie = cookieDe(e1);
  assert.deepEqual(linhas(env, ids.ana), [{ tipo: "entrada", meio: "passkey", resultado: "ok", aparelho: "iPhone", vezes: 1 }]);
  const outra = await registrar(env, {}, { cookie });
  assert.equal(outra.status, 201);
  const pk = env.DB.raw.prepare("SELECT id FROM passkeys WHERE user_id = ? ORDER BY created_at DESC, rowid DESC").get(ids.ana).id;
  assert.equal((await call(env, "DELETE", `/api/account/passkeys/${pk}`, { user: cookie })).status, 200);
  assert.equal((await call(env, "GET", "/api/account/export", { user: cookie })).status, 200);
  const rec = await recuperar(env, ana.codigos![0]);
  assert.equal(rec.status, 200, rec.text);
  const sid = (await call(env, "GET", "/api/account/devices", { user: cookie })).data.sessions.find((s: any) => s.via === "recuperacao").id;
  assert.equal((await call(env, "DELETE", `/api/account/sessions/${sid}`, { user: cookie })).status, 200);
  assert.deepEqual(linhas(env, ids.ana).at(-1), { tipo: "sessao_encerrada", meio: null, resultado: "ok", aparelho: "iPhone", vezes: 1 }, "o aparelho é o que saiu, não o que deu a ordem");
  assert.equal((await call(env, "POST", "/api/account/recovery-codes", { user: cookie, body: {} })).status, 201);
  const e2 = await login(env, ana.auth);
  assert.equal((await call(env, "POST", "/auth/logout", { body: {}, headers: { ...ip(), Cookie: cookieDe(e2) } })).status, 200);
  assert.equal((await call(env, "POST", "/api/account/logout-all", { user: cookie, body: {} })).status, 200);
  assert.deepEqual(resumo(env, ids.ana), ["entrada:passkey:ok", "passkey_criada:ok", "passkey_removida:ok", "exportacao:ok", "entrada:codigo:ok", "sessao_encerrada:ok", "codigos_novos:ok", "entrada:passkey:ok", "sessao_encerrada:ok", "sessoes_encerradas:ok"]);
  assert.deepEqual(linhas(env, ids.bia), [], "nada na conta da Bia");
  const tudo = JSON.stringify(env.DB.raw.prepare("SELECT * FROM conta_evento").all());
  for (const x of ["@", "CANARIO", "Mozilla", "10.0.", "Ana", pk, ana.codigos![0]]) assert.ok(!tudo.includes(x), `vazou ${x}`);
});

test("ação que não aconteceu não vira evento: sessão e passkey inexistentes, última passkey e sair sem sessão", async () => {
  const { env, ana, ids } = await cenario();
  limpar(env);
  const pk = env.DB.raw.prepare("SELECT id FROM passkeys WHERE user_id = ?").get(ids.ana).id;
  assert.equal((await call(env, "DELETE", "/api/account/sessions/naoexiste", { user: ana.cookie })).status, 404);
  assert.equal((await call(env, "DELETE", "/api/account/passkeys/naoexiste", { user: ana.cookie })).status, 404);
  assert.equal((await call(env, "DELETE", `/api/account/passkeys/${pk}`, { user: ana.cookie })).status, 409);
  assert.equal((await call(env, "DELETE", "/api/account/tokens/naoexiste", { user: ana.cookie })).status, 404);
  assert.equal((await call(env, "POST", "/auth/logout", { body: {}, headers: { ...ip(), Cookie: `__Host-ciclo=${"a".repeat(64)}` } })).status, 200);
  assert.deepEqual(env.DB.raw.prepare("SELECT * FROM conta_evento").all(), []);
});

test("falha de passkey conhecida e de código já usado ficam na conta; passkey e código desconhecidos só somam, com a mesma resposta", async () => {
  const { env, ana, ids } = await cenario();
  await recuperar(env, ana.codigos![0]);
  limpar(env);
  const ruim = await entrar(env, ana.auth, { origin: "https://outro.exemplo" });
  assert.equal(ruim.status, 401);
  assert.deepEqual(linhas(env, ids.ana), [{ tipo: "entrada", meio: "passkey", resultado: "falha", aparelho: null, vezes: 1 }]);
  assert.equal(semConta(env), 0);
  const estranha = await entrar(env, await novoAutenticador());
  assert.equal(estranha.status, 401);
  assert.equal(semConta(env), 1);
  const usado = await recuperar(env, ana.codigos![0]), inexistente = await recuperar(env, "ABCD-EFGH-JK");
  assert.deepEqual([usado.status, usado.text], [inexistente.status, inexistente.text], "a resposta não diz se a conta existe");
  assert.equal(usado.status, 401);
  assert.deepEqual(resumo(env, ids.ana), ["entrada:passkey:falha", "entrada:codigo:falha"]);
  assert.equal(semConta(env), 2);
  assert.deepEqual(env.DB.raw.prepare("SELECT * FROM entrada_falha_dia").all().map((l: any) => Object.keys(l)), [["dia", "vezes"]], "a contagem não diz mais nada");
});

test("força bruta: uma linha por conta, meio e dia; passado o teto nenhuma escrita; o dia seguinte abre outra", async () => {
  const { env, ids } = await cenario();
  limpar(env);
  const req = new Request("http://localhost:8791/auth/login"), T = Date.UTC(2026, 11, 31, 15), mudancas = () => env.DB.raw.prepare("SELECT total_changes() AS n").get().n as number;
  for (let i = 0; i < TETO_FALHAS_CONTA; i++) await registrarFalhaEntrada(req, env, ids.ana, "passkey", T + i);
  const antes = mudancas();
  for (let i = 0; i < 300; i++) await registrarFalhaEntrada(req, env, ids.ana, "passkey", T + 1000 + i);
  assert.equal(mudancas(), antes, "no teto, nenhuma escrita");
  assert.deepEqual(env.DB.raw.prepare("SELECT vezes, created_at, dia FROM conta_evento").all().map((l: any) => ({ ...l })), [{ vezes: TETO_FALHAS_CONTA, created_at: T, dia: "2026-12-31" }]);
  await registrarFalhaEntrada(req, env, ids.ana, "codigo", T);
  await registrarFalhaEntrada(req, env, ids.bia, "passkey", T);
  await registrarFalhaEntrada(req, env, ids.ana, "passkey", T + DIA);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM conta_evento").get().n, 4);
  for (let i = 0; i < TETO_FALHAS_SEM_CONTA + 50; i++) await registrarFalhaEntrada(req, env, null, "passkey", T);
  assert.equal(semConta(env), TETO_FALHAS_SEM_CONTA);
});

test("iguais demais: passou do teto, a entrada soma numa linha do dia em vez de sumir; cada meio tem o seu teto; no teto da soma, nenhuma escrita", async () => {
  const { env, ids } = await cenario();
  limpar(env);
  const req = new Request("http://localhost:8791/", { headers: { "User-Agent": IPHONE } }), T = Date.UTC(2026, 11, 31, 15), mudancas = () => env.DB.raw.prepare("SELECT total_changes() AS n").get().n as number;
  const entra = (meio: "passkey" | "codigo", em: number) => registrarEvento(req, env, ids.ana, { tipo: "entrada", meio }, em);
  const soma = () => env.DB.raw.prepare("SELECT tipo, meio, aparelho, vezes, created_at AS em, dia FROM conta_evento WHERE dia IS NOT NULL ORDER BY id").all().map((l: any) => ({ ...l }));
  for (let i = 0; i < TETO_EVENTOS_IGUAIS; i++) await entra("passkey", T + i);
  assert.deepEqual(soma(), []);
  await entra("passkey", T + 100); await entra("passkey", T + 200);
  assert.deepEqual(soma(), [{ tipo: "entrada", meio: "passkey", aparelho: "iPhone", vezes: 2, em: T + 100, dia: "2026-12-31" }]);
  await registrarEvento(new Request("http://localhost:8791/", { headers: { "User-Agent": "Windows" } }), env, ids.ana, { tipo: "entrada", meio: "passkey" }, T + 300);
  assert.deepEqual(soma().map((l: any) => [l.aparelho, l.vezes]), [["iPhone", 2], ["Windows", 1]], "aparelho novo aparece mesmo com o teto cheio");
  await entra("codigo", T + 400);
  assert.equal(linhas(env, ids.ana).filter((l: any) => l.meio === "codigo" && l.vezes === 1).length, 1, "outro meio não divide o teto");
  assert.equal(soma().length, 2);
  for (let i = 0; i < TETO_SOMA_IGUAIS; i++) await entra("passkey", T + 1000 + i);
  const antes = mudancas();
  for (let i = 0; i < 50; i++) await entra("passkey", T + 5000 + i);
  assert.equal(mudancas(), antes);
  assert.equal(soma()[0].vezes, TETO_SOMA_IGUAIS);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM sqlite_sequence WHERE name = 'conta_evento'").get().n, 0, "nem a sequência é escrita");
  await entra("passkey", T + DIA + 6000);
  assert.equal(linhas(env, ids.ana).filter((l: any) => l.meio === "passkey" && l.vezes === 1 && l.aparelho === "iPhone").length, TETO_EVENTOS_IGUAIS + 1, "24 h depois volta a uma linha por evento");
});

test("gravar nunca derruba nem atrasa a entrada: banco do registro quebrado, ou lento, e a pessoa entra igual", async () => {
  const { env, ana, ids } = await cenario();
  const prepare = env.DB.prepare.bind(env.DB), doLog = (sql: string) => /conta_evento|entrada_falha_dia/.test(sql);
  const erros: string[] = [], orig = console.error;
  console.error = (...a: unknown[]) => { erros.push(a.join(" ")); };
  try {
    env.DB.prepare = (sql: string) => { if (doLog(sql)) throw new Error(`D1_ERROR ${ids.ana}`); return prepare(sql); };
    assert.equal((await login(env, ana.auth)).status, 200);
    assert.equal((await entrar(env, await novoAutenticador())).status, 401);
    const c = cookieDe(await login(env, ana.auth));
    assert.equal((await call(env, "GET", "/api/account/export", { user: c })).status, 500, "o export lê a tabela: aqui o banco está fora de verdade");
    assert.equal((await call(env, "POST", "/auth/logout", { body: {}, headers: { ...ip(), Cookie: c } })).status, 200);
  } finally { console.error = orig; }
  assert.ok(erros.length >= 3 && erros.every((l) => !l.includes(ids.ana)), "o log do Worker só diz a classe do erro");
  // lento: com ctx, a resposta sai antes de o registro terminar
  let soltar = () => {};
  const trava = new Promise<void>((r) => { soltar = r; }), pendentes: Promise<unknown>[] = [];
  env.DB.prepare = (sql: string) => {
    const s = prepare(sql);
    if (!doLog(sql)) return s;
    return { bind: (...a: unknown[]) => ({ run: async () => { await trava; return s.bind(...a).run(); } }) };
  };
  limpar(env);
  const ctx = { waitUntil: (p: Promise<unknown>) => { pendentes.push(p); }, passThroughOnException() {} };
  assert.equal((await login(env, ana.auth, {}, ctx)).status, 200);
  assert.equal((await login(env, await novoAutenticador(), {}, ctx)).status, 401);
  assert.equal(pendentes.length, 2, "um registro só em cada caso: com e sem conta fazem o mesmo trabalho");
  assert.deepEqual([linhas(env, ids.ana).length, semConta(env)], [0, 0]);
  soltar(); await Promise.all(pendentes);
  assert.deepEqual([resumo(env, ids.ana), semConta(env)], [["entrada:passkey:ok"], 1]);
});

test("o registro é a última coisa: nenhuma consulta da resposta fica na fila atrás dele (o D1 atende uma por vez)", async () => {
  const { env, ana, ids } = await cenario();
  limpar(env);
  const prepare = env.DB.prepare.bind(env.DB), depois: string[] = [];
  let gravou = false, soltar = () => {};
  let trava = new Promise<void>((r) => { soltar = r; });
  const pendentes: Promise<unknown>[] = [], ctx = { waitUntil: (p: Promise<unknown>) => { pendentes.push(p); }, passThroughOnException() {} };
  env.DB.prepare = (sql: string) => {
    if (/conta_evento|entrada_falha_dia/.test(sql)) { gravou = true; const s = prepare(sql); return { bind: (...a: unknown[]) => ({ run: async () => { await trava; return s.bind(...a).run(); } }) }; }
    if (gravou) depois.push(sql);
    return prepare(sql);
  };
  const manda = async (path: string, body: unknown, cookie = "") => (await worker.fetch(new Request(`http://localhost:8791${path}`, { method: "POST", headers: { "Content-Type": "application/json", ...ip(), ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) }), env, ctx as any)).status;
  const caso = async (nome: string, status: number, f: () => Promise<number>) => {
    gravou = false; depois.length = 0; trava = new Promise<void>((r) => { soltar = r; });
    assert.equal(await f(), status, nome);
    assert.ok(gravou, `${nome}: registrou`);
    assert.deepEqual(depois, [], `${nome}: nada depois do registro`);
    soltar(); await Promise.all(pendentes);
  };
  const estranho = await novoAutenticador();
  await caso("login", 200, async () => (await login(env, ana.auth, {}, ctx)).status);
  await caso("login recusado", 401, async () => (await login(env, estranho, {}, ctx)).status);
  await caso("código", 200, () => manda("/auth/recover", { codigo: ana.codigos![1] }));
  await caso("código usado", 401, () => manda("/auth/recover", { codigo: ana.codigos![1] }));
  const opt = await call(env, "POST", "/auth/register/options", { body: {}, headers: { ...ip(), Cookie: ana.cookie } });
  const credential = await criar(await novoAutenticador(), { ...ORIGEM, challenge: opt.data.options.challenge });
  await caso("passkey nova", 201, () => manda("/auth/register", { challengeId: opt.data.challengeId, credential }, ana.cookie));
  assert.ok(resumo(env, ids.ana).length >= 4);
});

test("reset pela administração: a pessoa vê o reset, os conectores, o Google e as passkeys que saíram, sem saber qual administrador", async () => {
  const { env, adm, ana, bia, ids } = await cenario();
  assert.equal((await call(env, "POST", "/api/account/tokens", { user: ana.cookie, body: { label: "x" } })).status, 201);
  env.DB.raw.prepare("INSERT INTO user_google (user_id, sub, email_no_vinculo, created_at) VALUES (?, 'g-ana', 'ana@exemplo.test', 1)").run(ids.ana);
  limpar(env);
  const deQuem = (uid: string) => env.DB.raw.prepare("SELECT tipo, por, aparelho FROM conta_evento WHERE user_id = ? ORDER BY id").all(uid).map((l: any) => [l.tipo, l.por, l.aparelho]);
  const r = await call(env, "POST", `/api/account/people/${ids.ana}/reset`, { user: adm.cookie, body: {}, headers: { "User-Agent": IPHONE } });
  assert.equal(r.status, 201, r.text);
  const doReset = [["acesso_resetado", "administracao", null], ["conector_desligado", "administracao", null], ["google_desligado", "administracao", null]];
  assert.deepEqual(deQuem(ids.ana), doReset);
  assert.deepEqual(deQuem(ids.adm), [], "nada na conta da administração");
  const nova = await registrar(env, { convite: r.data.codigo });
  assert.equal(nova.status, 201, JSON.stringify(nova.data));
  assert.deepEqual(deQuem(ids.ana).slice(3).map((l: any) => l.slice(0, 2)), [["passkey_removida", "administracao"], ["passkey_criada", null]]);
  const vista = await call(env, "GET", "/api/account/eventos", { user: nova.cookie });
  assert.ok(vista.data.eventos.some((e: any) => e.tipo === "acesso_resetado" && e.por === "administracao"));
  for (const x of [ids.adm, DONO_EMAIL, "iPhone"]) assert.ok(!vista.text.includes(x), `não diz ${x}`);
  // sem conector nem Google, só o reset
  assert.equal((await call(env, "POST", `/api/account/people/${ids.bia}/reset`, { user: adm.cookie, body: {} })).status, 201);
  assert.deepEqual(deQuem(ids.bia), [["acesso_resetado", "administracao", null]]);
  // recusado (conta em revisão): nada
  limpar(env); env.DB.raw.prepare("UPDATE user SET em_revisao = 1 WHERE id = ?").run(ids.bia);
  assert.equal((await call(env, "POST", `/api/account/people/${ids.bia}/reset`, { user: adm.cookie, body: {} })).status, 409);
  assert.deepEqual(deQuem(ids.bia), []);
  void bia;
});

test("exclusão no app, exclusão e bloqueio pelo contato e troca do e-mail da administração ficam na conta certa, sem e-mail", async () => {
  const { env, adm, ana, ids } = await cenario();
  const cleo = await contaPorConvite(env, adm.cookie, "Cleo Fictícia"), idCleo = await idDe(env, cleo.cookie);
  limpar(env);
  const de = (uid: string) => env.DB.raw.prepare("SELECT tipo, por, aparelho FROM conta_evento WHERE user_id = ? ORDER BY id").all(uid).map((l: any) => [l.tipo, l.por, l.aparelho]);
  const a = await call(env, "DELETE", "/api/account", { user: ana.cookie, body: { confirm: "APAGAR" }, headers: { "User-Agent": IPHONE } });
  assert.ok(a.status < 300, a.text);
  assert.deepEqual(de(ids.ana), [["exclusao_pedida", null, "iPhone"]]);
  const email = (uid: string) => env.DB.raw.prepare("SELECT email FROM user WHERE id = ?").get(uid).email as string;
  const pedir = (uid: string, b: Record<string, unknown>) => call(env, "POST", `/api/account/people/${uid}/pedido`, { user: adm.cookie, body: { email: email(uid), prova: "segundo_canal", ...b } });
  const x = await pedir(ids.bia, { tipo: "eliminar_conta", recebidoEm: hojeCadastro(Date.now()) });
  assert.equal(x.status, 201, x.text);
  assert.deepEqual(de(ids.bia), [["exclusao_pedida", "administracao", null]]);
  const b = await pedir(idCleo, { tipo: "bloquear_conta" });
  assert.equal(b.status, 201, b.text);
  assert.deepEqual(de(idCleo), [["bloqueio_pedido", "administracao", null]]);
  assert.notEqual((await pedir(idCleo, { tipo: "bloquear_conta" })).status, 201);
  assert.equal(de(idCleo).length, 1, "recusado não vira evento");
  // e-mail da administração (#288): Face ID na hora
  env.DB.raw.exec("DELETE FROM rate_limit; DELETE FROM auth_falhas");
  const op = await call(env, "POST", "/api/account/email/opcoes", { user: adm.cookie, body: {} });
  assert.equal(op.status, 200, op.text);
  const credential = await assinar(adm.auth, { ...ORIGEM, challenge: op.data.options.challenge });
  const t = await call(env, "POST", "/api/account/email", { user: adm.cookie, body: { challengeId: op.data.challengeId, credential, email: "nova-adm@exemplo.test", confirmacao: "nova-adm@exemplo.test" } });
  assert.equal(t.status, 200, t.text);
  assert.deepEqual(de(ids.adm).map((l: any) => l.slice(0, 2)), [["email_trocado", null]]);
  assert.ok(!JSON.stringify(env.DB.raw.prepare("SELECT * FROM conta_evento").all()).includes("@"));
});

test("Face ID de novo que falha conta na conta da sessão; sessão vencida não é tentativa de entrada", async () => {
  const { env, ana, bia, ids } = await cenario();
  limpar(env);
  const reauth = async (cookie: string, auth: any, extra: Record<string, unknown> = {}) => {
    const opt = await call(env, "POST", "/auth/reauth/options", { body: {}, headers: { ...ip(), Cookie: cookie } });
    const credential = await assinar(auth, { ...ORIGEM, challenge: opt.data.options.challenge, ...extra });
    return call(env, "POST", "/auth/reauth", { body: { challengeId: opt.data.challengeId, credential }, headers: { ...ip(), Cookie: cookie } });
  };
  assert.equal((await reauth(ana.cookie, ana.auth, { origin: "https://outro.exemplo" })).status, 401);
  assert.equal((await reauth(ana.cookie, bia.auth)).status, 401, "passkey de outra conta");
  assert.deepEqual(linhas(env, ids.ana), [{ tipo: "entrada", meio: "passkey", resultado: "falha", aparelho: null, vezes: 2 }]);
  assert.deepEqual(linhas(env, ids.bia), [], "a Bia não tentou nada");
  assert.equal((await call(env, "POST", "/auth/reauth", { body: {}, headers: { ...ip(), Cookie: `__Host-ciclo=${"a".repeat(64)}` } })).status, 401);
  assert.equal(semConta(env), 0);
  assert.equal((await reauth(ana.cookie, ana.auth)).status, 200);
  assert.equal(linhas(env, ids.ana).length, 1, "confirmar com sucesso não é entrada nova");
});

test("Google: entrada certa fica na conta; sem conta ou recusada só soma; conectar e desconectar aparecem; cancelar não é tentativa", async () => {
  const g = googleFalso(), S = Math.floor(Date.now() / 1000);
  try {
    const { env, bia, ids } = await cenario({ GOOGLE_CLIENT_ID: GOOGLE_CLIENT_FICTICIO, GOOGLE_CLIENT_SECRET: "segredo-ficticio" });
    env.DB.raw.prepare("INSERT INTO user_google (user_id, sub, email_no_vinculo, created_at) VALUES (?, 'g-ana', 'ana@exemplo.test', 1)").run(ids.ana);
    limpar(env);
    const voltar = async (sub: string) => {
      const i = await call(env, "GET", "/auth/google/inicio?intencao=entrar", { headers: ip() });
      const q = new URL(i.headers.get("location")!).searchParams, code = g.codigo({ iss: "https://accounts.google.com", aud: GOOGLE_CLIENT_FICTICIO, azp: GOOGLE_CLIENT_FICTICIO, sub, email: "ninguem@exemplo.com", email_verified: true, iat: S, exp: S + 3600, auth_time: S - 5, nonce: q.get("nonce") }, q.get("code_challenge")!);
      return call(env, "GET", `/auth/google/callback?code=${encodeURIComponent(code)}&state=${q.get("state")}`, { headers: { ...ip(), Cookie: cookieDe(i) } });
    };
    assert.match((await voltar("g-ana")).headers.get("location")!, /entrou=1/);
    assert.doesNotMatch((await voltar("g-ninguem")).headers.get("location")!, /entrou=1/);
    assert.deepEqual(resumo(env, ids.ana), ["entrada:google:ok"]);
    assert.equal(semConta(env), 1);
    const comecar = async () => { const i = await call(env, "GET", "/auth/google/inicio?intencao=entrar", { headers: ip() }); return { state: new URL(i.headers.get("location")!).searchParams.get("state")!, cookie: cookieDe(i) }; };
    const c1 = await comecar(), c2 = await comecar();
    await call(env, "GET", `/auth/google/callback?error=access_denied&state=${c1.state}`, { headers: { ...ip(), Cookie: c1.cookie } });
    assert.equal(semConta(env), 1, "a pessoa desistiu no Google");
    await call(env, "GET", `/auth/google/callback?code=forjado&state=${c2.state}`, { headers: { ...ip(), Cookie: c2.cookie } });
    await call(env, "GET", `/auth/google/callback?code=x&state=${"0".repeat(32)}`, { headers: ip() });
    assert.equal(semConta(env), 3, "código recusado e state inválido");
    limpar(env);
    const v = await call(env, "POST", "/auth/google/inicio", { body: { intencao: "vincular" }, headers: { ...ip(), Cookie: bia.cookie } });
    assert.equal(v.status, 200, v.text);
    const q = new URL(v.data.url).searchParams, code = g.codigo({ iss: "https://accounts.google.com", aud: GOOGLE_CLIENT_FICTICIO, azp: GOOGLE_CLIENT_FICTICIO, sub: "g-bia", email: "bia@exemplo.test", email_verified: true, iat: S, exp: S + 3600, auth_time: S - 5, nonce: q.get("nonce") }, q.get("code_challenge")!);
    const volta = await call(env, "GET", `/auth/google/callback?code=${encodeURIComponent(code)}&state=${q.get("state")}`, { headers: { ...ip(), Cookie: `${bia.cookie}; ${cookieDe(v)}` } });
    assert.match(volta.headers.get("location")!, /google=conectado/);
    assert.equal((await call(env, "DELETE", "/api/account/google", { user: bia.cookie })).status, 200);
    assert.equal((await call(env, "DELETE", "/api/account/google", { user: bia.cookie })).status, 404);
    assert.deepEqual(resumo(env, ids.bia), ["google_ligado:ok", "google_desligado:ok"]);
    assert.equal(semConta(env), 0, "conectar não é entrar");
  } finally { g.restaurar(); }
});

test("conector de IA: chave manual e OAuth ligam; revogar, desligar pelo conector e reuso do refresh desligam", async () => {
  const { env, ana, bia, ids } = await cenario();
  limpar(env);
  const t = await call(env, "POST", "/api/account/tokens", { user: ana.cookie, body: { label: "CANARIO-rotulo" } });
  assert.equal(t.status, 201, t.text);
  assert.equal((await call(env, "DELETE", `/api/account/tokens/${t.data.id}`, { user: bia.cookie })).status, 404);
  assert.equal((await call(env, "DELETE", `/api/account/tokens/${t.data.id}`, { user: ana.cookie })).status, 200);
  const O = "http://localhost:8791", CB = "https://claude.ai/api/mcp/auth_callback", V = "verificador-ficticio-".padEnd(64, "x");
  const post = (path: string, b: Record<string, string>) => call(env, "POST", path, { raw: new TextEncoder().encode(new URLSearchParams(b).toString()), ct: "application/x-www-form-urlencoded", headers: ip() });
  const cli = (await call(env, "POST", "/oauth/register", { body: { client_name: "CANARIO-cliente", redirect_uris: [CB], grant_types: ["authorization_code", "refresh_token"] }, headers: ip() })).data.client_id;
  const conectar = async () => {
    const q = new URLSearchParams({ response_type: "code", client_id: cli, redirect_uri: CB, code_challenge: await s256(V), code_challenge_method: "S256", state: "e", scope: "ciclo", resource: `${O}/mcp` });
    const req = (await call(env, "GET", `/oauth/authorize?${q}`, { headers: ip() })).headers.get("location")!.split("=")[1];
    const d = await call(env, "POST", "/oauth/decidir", { body: { req, permitir: true }, headers: { Cookie: ana.cookie, Origin: O } });
    const code = new URL(d.data.redirect).searchParams.get("code")!, troca = { grant_type: "authorization_code", code, redirect_uri: CB, client_id: cli, code_verifier: V, resource: `${O}/mcp` };
    const r = await post("/oauth/token", troca);
    assert.equal(r.status, 200, r.text);
    return { ...r.data, troca } as { access_token: string; refresh_token: string; troca: Record<string, string> };
  };
  const a = await conectar();
  assert.equal((await post("/oauth/revoke", { token: a.access_token })).status, 200);
  assert.equal((await post("/oauth/revoke", { token: a.access_token })).status, 200, "de novo: já estava desligado");
  const b = await conectar(), giro = { grant_type: "refresh_token", refresh_token: b.refresh_token, client_id: cli };
  assert.equal((await post("/oauth/token", giro)).status, 200);
  assert.equal((await post("/oauth/token", giro)).status, 400, "refresh reusado derruba a conexão");
  const c = await conectar();
  assert.equal((await post("/oauth/token", c.troca)).status, 400, "código reusado derruba a conexão");
  assert.deepEqual(resumo(env, ids.ana), Array.from({ length: 4 }, () => ["conector_ligado:ok", "conector_desligado:ok"]).flat());
  assert.ok(!JSON.stringify(env.DB.raw.prepare("SELECT * FROM conta_evento").all()).includes("CANARIO"));
  // a conexão que passa do teto derruba a mais antiga: também aparece
  limpar(env);
  for (let i = 0; i <= OAUTH.maxGrants; i++) { await conectar(); env.DB.raw.exec("DELETE FROM rate_limit; DELETE FROM auth_falhas"); }
  assert.equal(resumo(env, ids.ana).filter((x: string) => x.startsWith("conector_desligado")).length, 1);
});

test("GET /api/account/eventos: cada um vê só os seus, os mais novos primeiro; nem a administração vê os de outra pessoa", async () => {
  const { env, adm, ana, bia, ids } = await cenario();
  limpar(env);
  const por = env.DB.raw.prepare("INSERT INTO conta_evento (user_id, tipo, resultado, aparelho, created_at) VALUES (?, 'exportacao', 'ok', ?, ?)"), T = Date.now();
  for (let i = 0; i < EVENTOS_NA_TELA + 5; i++) por.run(ids.ana, "iPad", T - i * 1000);
  por.run(ids.bia, "Linux", T);
  const ver = async (cookie: string, q = "") => { const r = await call(env, "GET", `/api/account/eventos${q}`, { user: cookie }); assert.equal(r.status, 200, r.text); return r.data; };
  const daAna = await ver(ana.cookie, `?user=${ids.bia}&user_id=${ids.bia}`);
  assert.equal(daAna.eventos.length, EVENTOS_NA_TELA);
  assert.deepEqual(daAna.eventos[0], { tipo: "exportacao", meio: null, resultado: "ok", aparelho: "iPad", por: null, vezes: 1, em: T });
  assert.ok(daAna.eventos.every((e: any, i: number, l: any[]) => e.aparelho === "iPad" && (!i || l[i - 1].em >= e.em)));
  assert.deepEqual((await ver(bia.cookie)).eventos.map((e: any) => e.aparelho), ["Linux"]);
  assert.deepEqual((await ver(adm.cookie)).eventos, [], "a administração só vê os dela");
  const pessoas = await call(env, "GET", "/api/account/people", { user: adm.cookie });
  assert.equal(pessoas.status, 200); assert.ok(!/exportacao|iPad|Linux/.test(pessoas.text));
  const exp = await call(env, "GET", "/api/account/export", { user: adm.cookie });
  assert.deepEqual(exp.data.conta_evento, []);
  assert.equal((await call(env, "GET", "/api/account/eventos")).status, 401);
});

test("encher de eventos não empurra a entrada, a passkey, o conector nem o reset para fora da tela", async () => {
  const { env, ana, ids } = await cenario();
  limpar(env);
  const T = Date.now(), por = (tipo: string, em: number, meio: string | null = null, aparelho: string | null = "iPhone") =>
    env.DB.raw.prepare("INSERT INTO conta_evento (user_id, tipo, meio, resultado, aparelho, created_at) VALUES (?, ?, ?, 'ok', ?, ?)").run(ids.ana, tipo, meio, aparelho, em);
  for (let i = 0; i < 60; i++) por("entrada", T - 9 * DIA - i, "passkey");
  por("entrada", T - 8 * DIA, "passkey", "Windows"); por("passkey_criada", T - 8 * DIA + 1); por("conector_ligado", T - 8 * DIA + 2); por("acesso_resetado", T - 10 * DIA, null, null);
  for (let i = 0; i < 200; i++) { por("exportacao", T - i); por("sessao_encerrada", T - i); por("codigos_novos", T - i); por("entrada", T - i, "passkey"); }
  const l = (await call(env, "GET", "/api/account/eventos", { user: ana.cookie })).data.eventos as any[];
  assert.equal(l.length, EVENTOS_NA_TELA);
  for (const t of ["passkey_criada", "conector_ligado", "acesso_resetado"]) assert.ok(l.some((e) => e.tipo === t), t);
  assert.ok(l.some((e) => e.tipo === "entrada" && e.aparelho === "Windows"), "o aparelho estranho segue na lista");
  assert.ok(l.every((e, i) => !i || l[i - 1].em >= e.em), "na ordem do tempo");
});

test("a exportação leva todos os eventos da pessoa, e apagar a conta os elimina (os da outra ficam)", async () => {
  const { env, ana, bia, ids } = await cenario();
  await entrar(env, ana.auth, { origin: "https://outro.exemplo" });
  await call(env, "GET", "/api/account/export", { user: bia.cookie });
  const e = (await call(env, "GET", "/api/account/export", { user: ana.cookie })).data.conta_evento;
  assert.deepEqual(e.map((x: any) => [x.tipo, x.resultado]), [["passkey_criada", "ok"], ["entrada", "falha"]]);
  assert.ok(e.every((x: any) => !("id" in x) && x.created_at > 0));
  const daBia = linhas(env, ids.bia);
  const p = await call(env, "DELETE", "/api/account", { user: ana.cookie, body: { confirm: "APAGAR" } });
  assert.ok(p.status < 300, p.text);
  env.DB.raw.prepare("UPDATE pedido_titular SET executar_em = 1, confirmado_em = 1 WHERE user_id = ?").run(ids.ana);
  await executarPedidos(env);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM user WHERE id = ?").get(ids.ana).n, 0, "a conta saiu");
  assert.deepEqual(linhas(env, ids.ana), []);
  assert.deepEqual(linhas(env, ids.bia), daBia);
  // registro que chega depois (estava em segundo plano) não recria nada nem dá erro
  await registrarEvento(new Request("http://localhost:8791/"), env, ids.ana, { tipo: "exportacao" }, Date.now());
  await registrarFalhaEntrada(new Request("http://localhost:8791/"), env, ids.ana, "passkey", Date.now());
  assert.deepEqual(linhas(env, ids.ana), []);
});

test("guarda de 180 dias no cron de hora em hora: o vencido sai; o resto e o registro da administração ficam", async () => {
  const { env, ids } = await cenario();
  limpar(env);
  env.DB.raw.exec("DELETE FROM admin_log");
  const agora = Date.UTC(2026, 11, 31, 15), guarda = GUARDA_EVENTOS_DIAS * DIA, velho = agora - guarda, novo = velho + 1;
  for (const em of [velho, novo]) {
    env.DB.raw.prepare("INSERT INTO conta_evento (user_id, tipo, resultado, created_at) VALUES (?, 'exportacao', 'ok', ?)").run(ids.ana, em);
    env.DB.raw.prepare("INSERT INTO admin_log (user_id, acao, created_at) VALUES (?, 'login', ?)").run(ids.adm, em);
  }
  env.DB.raw.exec("INSERT INTO entrada_falha_dia (dia, vezes) VALUES ('2026-07-03', 4), ('2026-07-04', 5), ('2026-12-31', 6)");
  const espera: Promise<unknown>[] = [], ctx = { waitUntil: (p: Promise<unknown>) => { espera.push(p); }, passThroughOnException() {} };
  await worker.scheduled({ cron: "* * * * *", scheduledTime: agora } as any, env, ctx as any);
  await Promise.all(espera);
  assert.deepEqual(env.DB.raw.prepare("SELECT created_at FROM conta_evento").all().map((l: any) => l.created_at), [novo]);
  assert.deepEqual(env.DB.raw.prepare("SELECT dia FROM entrada_falha_dia ORDER BY dia").all().map((l: any) => l.dia), ["2026-07-04", "2026-12-31"]);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM admin_log").get().n, 2, "a limpeza não toca no registro da administração");
  await purgeEventos(env, agora); // repetir não muda nada
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM conta_evento").get().n, 1);
});
