// #216 Cópia semanal da conta de treino do dono para o staging. Produção: token "espelho:ler" (só conta com espelho_autorizado,
// só GET /api/espelho/export, hash, 90 dias, revogável, uso registrado sem dado) e o export da própria conta (espelho 2 em lotes).
// Staging: cron de domingo (só no env staging) que puxa, revalida e troca a conta-espelho num batch só; falha → rodada com
// código, faixa e push no 2º erro seguido; o espelho manual continua. Duas contas fictícias em cada lado; nada real.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import { ESPELHO_CRON, ESPELHO_TABELAS, EXERCISES } from "@ciclo/core";
import { call, makeEnv, relogioParado } from "./fakes.ts";
import { b64u } from "../src/push.ts";
import { contaPorConvite, convite, envConta, treino, doDono } from "./conta-helpers.ts";
import { readWrangler, stagingProblems } from "../../../scripts/predeploy.mjs";

// #307 Relógio fixo no arquivo todo. O Worker lê `Date.now()` em tudo que é janela: o Face ID recente de 5 min (autorizar, gerar token),
// a janela fixa do limite por origem (61 pedidos têm de cair na mesma) e a validade do token. Com o relógio real, um arquivo lento (370 s
// sob carga) fazia o Face ID de `producao()`/`staging()` vencer no meio do teste (403 de reauth) e os 61 pedidos cruzarem a virada da
// janela (401 em vez de 429). A janela de produção não muda; o teste só para de depender de quanto tempo ele leva.
const AGORA = Date.now();
let adiantado = 0; // um teste adianta o relógio para vencer a carga
mock.method(Date, "now", () => AGORA + adiantado);

const W = (await import("../src/index.ts")).default as any;
const ORIGEM = "https://ciclo.exemplo-ficticio.workers.dev";
const EXP = "/api/espelho/export";
const TOK = "/api/account/espelho-token";
const T0 = Date.parse("2026-09-01T12:00:00Z");
const DOMINGO = Date.parse("2026-12-06T06:00:00Z");
const EX = EXERCISES.find((e) => e.m === "peito")!;
const CANARIO_NOTA = "CANARIO_nota_216", CANARIO_COMIDA = "CANARIO_pao_216", EMAIL_CONVIDADA = "convidada.canario216@exemplo.com";
const TABS = ESPELHO_TABELAS.filter((t) => t !== "profile");

const uidDe = async (env: any, cookie: string) => (await call(env, "GET", "/api/account", { user: cookie })).data.account.id as string;
const autorizar = async (env: any, admin: string, uid: string, autorizado = true) => {
  if (autorizado) doDono(env, uid);
  assert.equal((await call(env, "PUT", `/api/account/people/${uid}/espelho`, { user: admin, body: { autorizado } })).status, 200);
};
const contar = (env: any, uid: string) => Object.fromEntries(TABS.map((t) => [t, env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?`).get(uid).n as number]));
/** Tudo da conta nas tabelas do espelho, sem o rowid técnico (id INTEGER autoincrement), em ordem estável. */
function dump(env: any, uid: string) {
  const db = env.DB.raw;
  return JSON.stringify(ESPELHO_TABELAS.map((t) => {
    const cols = db.prepare(`SELECT name, type, pk FROM pragma_table_info(?)`).all(t).filter((c: any) => !(c.pk && c.type === "INTEGER")).map((c: any) => c.name);
    return db.prepare(`SELECT ${cols.join(", ")} FROM ${t} WHERE user_id = ?`).all(uid).map((r: any) => JSON.stringify(r)).sort();
  }));
}

/** Dados fictícios de uma conta (sufixo s): academia, sessão, séries, diário com nota, comida com texto, medida e dor. */
function semear(env: any, uid: string, s: "a" | "b" | "c", agua: number) {
  const db = env.DB.raw, dia = { a: "2026-09-01", b: "2026-09-02", c: "2026-09-03" }[s]; // datas diferentes: a allowlist não junta linhas de contas diferentes por acaso
  const gid = `${s}g000000-0000-4000-8000-000000000001`, sid = `${s}5000000-0000-4000-8000-000000000001`;
  db.prepare("INSERT INTO gym (id, user_id, name, kind, created_at) VALUES (?, ?, 'Academia do Canário', 'academia', ?)").run(gid, uid, T0);
  db.prepare("INSERT INTO session (id, user_id, date, gym_id, plan, started_at, finished_at, feedback) VALUES (?, ?, ?, ?, '{\"items\":[]}', ?, ?, ?)").run(sid, uid, dia, gid, T0, T0 + 3_600_000, CANARIO_NOTA);
  for (let n = 1; n <= 3; n++) db.prepare("INSERT INTO set_log (user_id, session_id, exercise_id, muscle, set_no, kg, reps, created_at) VALUES (?, ?, ?, ?, ?, 40, 10, ?)").run(uid, sid, EX.id, EX.m, n, T0 + n);
  db.prepare("INSERT INTO checkin (user_id, date, sleep_h, energy, soreness, stress, food, note, updated_at) VALUES (?, ?, 7, 2, 1, 2, 0, ?, ?)").run(uid, dia, CANARIO_NOTA, T0);
  db.prepare("INSERT INTO checkout (user_id, date, water_ml, note, source, updated_at) VALUES (?, ?, ?, ?, 'app', ?)").run(uid, dia, agua, CANARIO_NOTA, T0);
  db.prepare("INSERT INTO food_log (user_id, id, date, raw_text, kcal, created_at) VALUES (?, ?, ?, ?, 300, ?)").run(uid, `${s}f000000-0000-4000-8000-000000000001`, dia, CANARIO_COMIDA, T0);
  db.prepare("INSERT INTO measurement (user_id, date, arm_cm, waist_cm, updated_at) VALUES (?, ?, 35, 85, ?)").run(uid, dia, T0);
  db.prepare("INSERT INTO pain (user_id, id, region, intensity, context, created_at) VALUES (?, ?, 'lombar', 1, ?, ?)").run(uid, `${s}d000000-0000-4000-8000-000000000001`, CANARIO_NOTA, T0);
}

/** Produção: conta de treino A (autorizada, com token), conta B com dados e um convite pendente com e-mail fictício. */
async function producao() {
  const env = envConta({ AUTH_PEPPER: "p".repeat(32) });
  const a = await treino(env);
  const uidA = await uidDe(env, a.cookie);
  await autorizar(env, a.admin.cookie, uidA);
  const b = await contaPorConvite(env, a.admin.cookie, "Bia Fictícia");
  const uidB = await uidDe(env, b.cookie);
  assert.equal((await convite(env, a.admin.cookie, { email: EMAIL_CONVIDADA })).status, 201);
  semear(env, uidA, "a", 1500); semear(env, uidB, "b", 7777);
  const t = await call(env, "POST", TOK, { user: a.cookie, body: {} });
  assert.equal(t.status, 201, t.text);
  return { env, a, b, uidA, uidB, token: t.data.token as string, tokenId: t.data.id as string };
}

/** Staging: a conta-espelho (treino autorizado) com dados antigos e uma conta C que nunca muda. */
async function staging(token: string, extra: Record<string, unknown> = {}) {
  const env = envConta({ ENVIRONMENT: "staging", AUTH_PEPPER: "s".repeat(32), ESPELHO_TOKEN: token, ESPELHO_ORIGEM: ORIGEM, ...extra });
  const d = await treino(env);
  const uidD = await uidDe(env, d.cookie);
  await autorizar(env, d.admin.cookie, uidD);
  const c = await contaPorConvite(env, d.admin.cookie, "Caio Fictício");
  const uidC = await uidDe(env, c.cookie);
  semear(env, uidD, "a", 100); semear(env, uidC, "c", 200);
  return { env, d, c, uidD, uidC };
}

/** fetch do staging: a origem cai no Worker de produção (env dado); o push é anotado; o resto falha (sem rede no teste). */
function rede(prod: any, o: { falhar?: (u: URL) => Response | null } = {}) {
  const real = globalThis.fetch;
  const pedidos: string[] = [], push: string[] = [];
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(url instanceof Request ? url.url : String(url));
    if (u.origin === ORIGEM) {
      pedidos.push(u.pathname + u.search);
      const f = o.falhar?.(u);
      if (f) return f;
      return W.fetch(new Request(u, init), prod);
    }
    if (u.hostname === "fcm.googleapis.com") { push.push(u.pathname); return new Response(null, { status: 201 }); }
    throw new TypeError("sem rede no teste");
  }) as typeof fetch;
  return { pedidos, push, restaurar: () => { globalThis.fetch = real; } };
}
async function cron(env: any, cronStr = ESPELHO_CRON, when = DOMINGO) {
  const ps: Promise<unknown>[] = [];
  await W.scheduled({ cron: cronStr, scheduledTime: when }, env, { waitUntil: (p: Promise<unknown>) => ps.push(p) });
  await Promise.all(ps);
}
const rodadas = (env: any) => env.DB.raw.prepare("SELECT status, codigo, contagens, gerado_em, avisado_at FROM espelho_rodada ORDER BY id").all();
const comCarga = (carga?: string): Record<string, string> => (carga ? { "X-Espelho-Carga": carga } : {});
const lotes = async (env: any, token: string) => {
  const out: Awaited<ReturnType<typeof call>>[] = [];
  for (let n = 1; ; n++) {
    const r = await call(env, "GET", `${EXP}?lote=${n}`, { bearer: token, headers: comCarga(out[0]?.data.carga) }); // #272 a carga do lote 1
    assert.equal(r.status, 200, r.text);
    out.push(r);
    if (n >= r.data.de) return out;
  }
};

// ---------------- token ----------------

test("token: só a conta de treino com espelho_autorizado gera; administração e conta sem autorização recebem 403", async () => {
  const env = envConta({ AUTH_PEPPER: "p".repeat(32) });
  const a = await treino(env);
  const uidA = await uidDe(env, a.cookie);
  const sem = await call(env, "POST", TOK, { user: a.cookie, body: {} });
  assert.equal(sem.status, 403); assert.equal(sem.data.code, "espelho_nao_autorizado");
  await autorizar(env, a.admin.cookie, uidA);
  assert.equal((await call(env, "POST", TOK, { user: a.admin.cookie, body: {} })).status, 403, "a administração não tem token de espelho");
  const r = await call(env, "POST", TOK, { user: a.cookie, body: {} });
  assert.equal(r.status, 201, r.text);
  assert.match(r.data.token, /^cesp_[0-9a-f]{16}_[0-9a-f]{64}$/);
  const row = env.DB.raw.prepare("SELECT hash, created_at, expires_at FROM espelho_token WHERE user_id = ?").get(uidA);
  assert.notEqual(row.hash, r.data.token); assert.equal(row.hash.length, 64);
  assert.equal(row.expires_at - row.created_at, 90 * 86_400_000, "vence em 90 dias");
  const lista = await call(env, "GET", TOK, { user: a.cookie });
  assert.equal(lista.status, 200);
  assert.equal(lista.data.autorizado, true);
  assert.equal(lista.data.tokens[0].estado, "ativo");
  assert.ok(!lista.text.includes(r.data.token) && !lista.text.includes(row.hash), "lista sem token nem hash");
  const outro = await call(env, "POST", TOK, { user: a.cookie, body: {} });
  assert.equal(outro.status, 201);
  assert.equal((await call(env, "GET", EXP, { bearer: r.data.token })).status, 401, "gerar outro revoga o anterior");
  assert.equal((await call(env, "GET", EXP, { bearer: outro.data.token })).status, 200);
  const ex = (await call(env, "GET", "/api/account/export", { user: a.cookie })).data;
  assert.ok(Array.isArray(ex.espelho_token) && ex.espelho_token.length === 2, "LGPD: metadados do token no export da conta");
  assert.ok(!JSON.stringify(ex).includes(row.hash) && !JSON.stringify(ex).includes(outro.data.token), "export LGPD sem hash nem token");
});

test("escopo único: o token só abre GET /api/espelho/export; 403 em qualquer outra rota (API, MCP, mídia, staging) e em outro método", async () => {
  const { env, a, token } = await producao();
  for (const [m, p] of [["GET", "/api/state"], ["GET", "/api/account"], ["GET", "/api/account/export"], ["GET", TOK], ["POST", TOK], ["POST", "/mcp"], ["POST", "/mcp/media"],
    ["POST", "/api/dev/espelho"], ["GET", "/api/media/u-ficticio/chave.jpg"], ["GET", "/api/media/x1"], ["POST", EXP], ["DELETE", EXP], ["GET", `${EXP}/x`], ["GET", "/api/health"]] as const) {
    const r = await call(env, m, p, { bearer: token, body: m === "GET" ? undefined : {} });
    assert.equal(r.status, 403, `${m} ${p}: ${r.status}`);
    assert.equal(r.data?.code, "escopo_espelho", `${m} ${p}`);
  }
  // e mesmo com a sessão junto, o token não vira outra coisa
  assert.equal((await call(env, "GET", "/api/state", { bearer: token, user: a.cookie })).status, 403);
  assert.equal((await call(env, "GET", EXP, { bearer: token })).status, 200);
  assert.equal((await call(env, "GET", EXP, { user: a.cookie })).status, 401, "a sessão do app não abre o export do espelho");
  const mcp = await call(env, "POST", "/api/account/tokens", { user: a.cookie, body: { label: "t" } });
  assert.equal((await call(env, "GET", EXP, { bearer: mcp.data.token })).status, 401, "token do MCP não abre o export");
});

test("vence, revoga e autorização desligada: o token para de valer", async () => {
  const { env, a, uidA, token, tokenId } = await producao();
  env.DB.raw.prepare("UPDATE espelho_token SET created_at = ?, expires_at = ? WHERE id = ?").run(Date.now() - 91 * 86_400_000, Date.now() - 86_400_000, tokenId);
  assert.equal((await call(env, "GET", EXP, { bearer: token })).status, 401, "vencido");
  env.DB.raw.prepare("UPDATE espelho_token SET expires_at = ? WHERE id = ?").run(Date.now() + 86_400_000, tokenId);
  assert.equal((await call(env, "GET", EXP, { bearer: token })).status, 200);
  await autorizar(env, a.admin.cookie, uidA, false);
  assert.equal((await call(env, "GET", EXP, { bearer: token })).status, 403, "autorização desligada pela administração");
  await autorizar(env, a.admin.cookie, uidA, true);
  assert.equal((await call(env, "GET", EXP, { bearer: token })).status, 200);
  assert.equal((await call(env, "DELETE", `${TOK}/${tokenId}`, { user: a.cookie })).status, 200, "revogar em Conta");
  assert.equal((await call(env, "GET", EXP, { bearer: token })).status, 401, "revogado");
  assert.equal((await call(env, "GET", TOK, { user: a.cookie })).data.tokens[0].estado, "revogado");
  assert.equal((await call(env, "GET", EXP, { bearer: `${token.slice(0, -1)}${token.endsWith("0") ? "1" : "0"}` })).status, 401, "segredo errado");
});

// ---------------- export ----------------

test("export: só a própria conta (B tem dados e nada dela vem) e nenhum canário (token, passkey, e-mail de convidado, nota, comida)", async () => {
  const { env, uidA, uidB, token, tokenId } = await producao();
  const ls = await lotes(env, token);
  const r = ls[0];
  assert.equal(r.data.formato, "ciclo-espelho-lote-1");
  assert.equal(r.data.de, 1);
  assert.equal(r.headers.get("cache-control"), "no-store");
  const e = r.data.espelho;
  assert.equal(e.formato, "ciclo-espelho-2");
  assert.deepEqual(e.user, { name: "Dono", sobrenome: "Espelho", email: "espelho@exemplo.invalid" });
  // B tem exatamente as mesmas linhas que A: sem o filtro por user_id, as contagens dobrariam
  for (const t of TABS) assert.equal(e[t].length, contar(env, uidA)[t], t);
  assert.deepEqual(e.checkout.map((c: any) => c.water_ml), [1500], "a água de B (7777) não vem");
  const passkey = env.DB.raw.prepare("SELECT id FROM passkeys WHERE user_id = ?").get(uidA).id as string;
  const emailA = env.DB.raw.prepare("SELECT email FROM user WHERE id = ?").get(uidA).email as string;
  for (const c of [token, token.slice(5, 21), passkey, EMAIL_CONVIDADA, emailA, CANARIO_NOTA, CANARIO_COMIDA, "Canário", "Bia", uidA, uidB])
    assert.ok(!r.text.includes(c), `"${c.slice(0, 12)}" vazou no export`);
  for (const k of ["passkeys", "sessions", "mcp_token", "invites", "admin_log", "health_exam", "media", "claude_memory", "conversa", "conversa_msg", "chave_ia", "push_subscription", "espelho_token"])
    assert.ok(!(k in e), `tabela ${k} não vai`);
  // cada uso fica registrado: quando, lote e contagens (só números), e o last_used_at
  const uso = env.DB.raw.prepare("SELECT user_id, token_id, lote, de, contagens FROM espelho_uso").all();
  assert.equal(uso.length, 1);
  assert.equal(uso[0].user_id, uidA); assert.equal(uso[0].token_id, tokenId);
  const cont = JSON.parse(uso[0].contagens);
  assert.ok(Object.values(cont).every((v) => Number.isInteger(v)), "só números");
  assert.equal(cont.set_log, 3);
  assert.ok(env.DB.raw.prepare("SELECT last_used_at FROM espelho_token WHERE id = ?").get(tokenId).last_used_at > 0);
});

/** Conta grande (semanas com o plano completo) para o export passar do limite do corpo e ir em vários lotes. */
function encher(env: any, uid: string) {
  const dias = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];
  const plano = JSON.stringify({ plan: { weekStart: "2026-08-31", targets: {}, days: dias.map((dow, i) => ({ date: `2026-09-0${i + 1}`, dow, kind: "treino", plan: { items: Array.from({ length: 12 }, () => ({ exerciseId: EX.id })) } })) }, progression: { targets: {} } });
  const st = env.DB.raw.prepare("INSERT INTO week_plan (user_id, week_start, version, plan_json, source, created_at) VALUES (?, '2026-08-31', ?, ?, 'auto', ?)");
  for (let k = 0; k < 400; k++) st.run(uid, k + 1, plano, T0 + k);
}

test("export paginado por tabela quando passa do limite do corpo: lotes com a mesma versão; lote inexistente → 400", async () => {
  const { env, uidA, token } = await producao();
  encher(env, uidA);
  const ls = await lotes(env, token);
  assert.ok(ls.length >= 2, `vários lotes (${ls.length})`);
  assert.ok(ls.every((l) => l.data.de === ls.length && l.data.versao === ls[0].data.versao));
  assert.ok(ls.every((l) => l.text.length < 2 * 1024 * 1024), "cada lote cabe no limite");
  assert.equal(ls.slice(1).filter((l) => l.data.espelho.profile != null).length, 0);
  assert.equal(ls.reduce((n, l) => n + l.data.espelho.week_plan.length, 0), 400);
  assert.equal((await call(env, "GET", `${EXP}?lote=${ls.length + 1}`, { bearer: token, headers: comCarga(ls[0].data.carga) })).status, 400);
  assert.equal((await call(env, "GET", `${EXP}?lote=abc`, { bearer: token })).status, 400);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM espelho_uso").get().n, ls.length, "um registro por lote");
});

// ---------------- cron do staging ----------------

test("cron só no env staging: config do wrangler, produção ignora o cron do espelho e o de hora em hora não copia", async () => {
  const cfg = readWrangler();
  assert.ok(!(cfg.triggers?.crons ?? []).includes(ESPELHO_CRON), "produção não tem o cron do espelho");
  assert.ok(cfg.env.staging.triggers.crons.includes(ESPELHO_CRON), "staging tem");
  assert.deepEqual(stagingProblems(cfg), [], "o predeploy aceita (no máximo 1 vez por hora)");
  const { env: prod, token } = await producao();
  const net = rede(prod);
  try {
    const p = envConta({ ESPELHO_TOKEN: token, ESPELHO_ORIGEM: ORIGEM, AUTH_PEPPER: "p".repeat(32) }); // produção (sem ENVIRONMENT) com as vars por engano
    await cron(p);
    assert.deepEqual(net.pedidos, [], "produção não puxa nada");
    assert.equal(rodadas(p).length, 0);
    const { env: st } = await staging(token);
    await cron(st, "0 * * * *");
    assert.deepEqual(net.pedidos, [], "o cron de hora em hora não copia");
  } finally { net.restaurar(); }
});

test("cron no staging: troca a conta-espelho pelos dados da produção (só ela), registra contagens sem dado; repetir dá o mesmo", async () => {
  const { env: prod, uidA, token } = await producao();
  const { env: st, uidD, uidC } = await staging(token);
  const antesC = dump(st, uidC);
  const net = rede(prod);
  try {
    await cron(st);
    const [r] = rodadas(st);
    assert.equal(r.status, "ok", JSON.stringify(r));
    assert.deepEqual(contar(st, uidD), contar(prod, uidA), "a conta-espelho ficou igual à conta de treino da produção");
    assert.equal(dump(st, uidC), antesC, "a outra conta do staging não mudou");
    assert.equal(st.DB.raw.prepare("SELECT water_ml FROM checkout WHERE user_id = ?").get(uidD).water_ml, 1500);
    const tudo = dump(st, uidD) + JSON.stringify(rodadas(st));
    for (const c of [CANARIO_NOTA, CANARIO_COMIDA, "Canário", token]) assert.ok(!tudo.includes(c), `"${c}" no staging`);
    assert.ok(Object.values(JSON.parse(r.contagens)).every((v) => Number.isInteger(v)));
    const uma = dump(st, uidD);
    await cron(st, ESPELHO_CRON, DOMINGO + 7 * 86_400_000);
    assert.equal(dump(st, uidD), uma, "a mesma semana de novo dá o mesmo resultado");
    assert.deepEqual(rodadas(st).map((x: any) => x.status), ["ok", "ok"]);
    assert.ok(net.pedidos.every((p) => p.startsWith(`${EXP}?lote=`)), "só a rota do export");
    // a faixa: "Espelho de <data>" para a conta-espelho; produção não tem a rota
    const s = await call(st, "GET", "/api/espelho/status");
    assert.equal(s.status, 401);
  } finally { net.restaurar(); }
});

test("troca atômica: falha no meio do batch ou num lote deixa o staging como estava; a rodada fica com o código", async () => {
  const { env: prod, uidA, token } = await producao();
  const { env: st, uidD, uidC } = await staging(token);
  const antes = dump(st, uidD), antesC = dump(st, uidC);
  const net = rede(prod);
  try {
    const orig = st.DB.prepare;
    st.DB.prepare = (sql: string) => {
      const s = orig(sql);
      if (!sql.startsWith("INSERT INTO set_log")) return s;
      return { bind: (...a: unknown[]) => { const b = s.bind(...a); return { allSync() { throw new Error("falha fictícia no meio"); }, run: () => b.run(), all: () => b.all(), first: () => b.first() }; } };
    };
    await cron(st);
    st.DB.prepare = orig;
    assert.equal(dump(st, uidD), antes, "nada mudou na conta-espelho");
    assert.equal(dump(st, uidC), antesC);
    assert.deepEqual(rodadas(st).map((r: any) => [r.status, r.codigo]), [["erro", "banco"]]);
  } finally { net.restaurar(); }
  // 502 no 1º lote: nada muda
  const net2 = rede(prod, { falhar: () => new Response("<html>erro</html>", { status: 502 }) });
  try { await cron(st); } finally { net2.restaurar(); }
  assert.equal(dump(st, uidD), antes);
  assert.deepEqual(rodadas(st).at(-1).codigo, "http_5xx");
  // export em vários lotes e o 2º falha: nada muda (a troca só acontece com todos os lotes)
  encher(prod, uidA);
  const net3 = rede(prod, { falhar: (u) => (u.searchParams.get("lote") === "2" ? new Response("{}", { status: 503 }) : null) });
  try { await cron(st); } finally { net3.restaurar(); }
  assert.ok(net3.pedidos.length >= 2);
  assert.equal(dump(st, uidD), antes);
  assert.equal(rodadas(st).at(-1).codigo, "http_5xx");
  // tudo certo: entra inteiro, com os lotes juntos
  const net4 = rede(prod);
  try { await cron(st); } finally { net4.restaurar(); }
  assert.equal(rodadas(st).at(-1).status, "ok");
  assert.deepEqual(contar(st, uidD), contar(prod, uidA));
  assert.equal(st.DB.raw.prepare("SELECT COUNT(*) AS n FROM week_plan WHERE user_id = ?").get(uidD).n, 400);
});

test("falha: token errado → erro com código; 2ª falha seguida manda push à conta-espelho; a faixa mostra o atraso; o manual continua", async () => {
  const { env: prod, token } = await producao();
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)), jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
  const { env: st, d, uidD, c } = await staging(`${token.slice(0, -4)}0000`, { VAPID_PUBLIC_KEY: b64u(pub), VAPID_PRIVATE_KEY: jwk.d! });
  st.DB.raw.prepare("INSERT INTO push_subscription (user_id, endpoint, p256dh, auth, created_at) VALUES (?, 'https://fcm.googleapis.com/fcm/send/ficticio', 'k', 'a', 1)").run(uidD);
  const antes = dump(st, uidD);
  const net = rede(prod);
  try {
    await cron(st);
    assert.deepEqual(rodadas(st).map((r: any) => r.codigo), ["http_401"]);
    assert.equal(net.push.length, 0, "1 falha: sem push");
    await cron(st, ESPELHO_CRON, DOMINGO + 7 * 86_400_000);
    assert.equal(net.push.length, 1, "2 falhas seguidas: push");
    assert.ok(rodadas(st).at(-1).avisado_at > 0);
    assert.equal(dump(st, uidD), antes);
    assert.equal((await call(st, "POST", "/api/push/aviso", { user: c.cookie, body: {} })).data.tipo, "descanso", "o aviso é da conta-espelho, não do ambiente");
    const av = await call(st, "POST", "/api/push/aviso", { user: d.cookie, body: {} });
    assert.equal(av.status, 200); assert.equal(av.data.tipo, "espelho", "o service worker mostra o aviso do espelho, não o do descanso");
    assert.equal((await call(st, "POST", "/api/push/aviso", { user: d.cookie, body: {} })).data.tipo, "descanso", "consumido na 1ª leitura: o próximo push é o descanso");
    const s = await call(st, "GET", "/api/espelho/status", { user: d.cookie });
    assert.equal(s.status, 200, s.text);
    assert.equal(s.data.atrasado, true); assert.equal(s.data.falhas, 2);
    assert.match(s.data.texto, /nenhuma cópia/);
    assert.equal((await call(st, "GET", "/api/espelho/status", { user: c.cookie })).data.espelho, null, "outra conta não vê o estado do espelho");
    assert.equal((await call(prod, "GET", "/api/espelho/status", { user: d.cookie })).status, 401);
  } finally { net.restaurar(); }
  // o espelho manual (#186) continua: a rota do staging aceita o arquivo
  const { exportCanario } = await import("../../../packages/core/test/espelho-fixture.ts");
  const man = await call(st, "POST", "/api/dev/espelho", { user: d.cookie, body: exportCanario() });
  assert.equal(man.status, 200, man.text);
});

test("faixa: depois de uma cópia boa, 'Espelho de <data>' sem atraso; produção responde 404 no status", async () => {
  const { env: prod, token, a } = await producao();
  const { env: st, d } = await staging(token);
  const net = rede(prod);
  try { await cron(st, ESPELHO_CRON, Date.now()); } finally { net.restaurar(); }
  const s = await call(st, "GET", "/api/espelho/status", { user: d.cookie });
  assert.equal(s.status, 200);
  assert.equal(s.data.atrasado, false);
  assert.match(s.data.texto, /^Espelho de \d{1,2} [a-z]{3}\. \d{4}$/);
  assert.equal((await call(st, "POST", "/api/push/aviso", { user: d.cookie, body: {} })).data.tipo, "descanso");
  assert.equal((await call(prod, "GET", "/api/espelho/status", { user: a.cookie })).status, 404);
  assert.equal((await call(prod, "POST", "/api/push/aviso", { user: a.cookie, body: {} })).data.tipo, "descanso");
});

// ---------------- revisão da #216 ----------------

test("revisão: reset de acesso pela administração revoga o token do espelho", async () => {
  const { env, a, uidA, token } = await producao();
  assert.equal((await call(env, "POST", `/api/account/people/${uidA}/reset`, { user: a.admin.cookie, body: {} })).status, 201);
  assert.equal((await call(env, "GET", EXP, { bearer: token })).status, 401);
});

test("revisão: token e export só na produção (404 no staging e no local)", async () => {
  const st = envConta({ ENVIRONMENT: "staging", AUTH_PEPPER: "s".repeat(32) });
  const d = await treino(st);
  await autorizar(st, d.admin.cookie, await uidDe(st, d.cookie));
  assert.equal((await call(st, "POST", TOK, { user: d.cookie, body: {} })).status, 404);
  assert.equal((await call(st, "GET", EXP, { bearer: `cesp_${"0".repeat(16)}_${"1".repeat(64)}` })).status, 404);
  const dev = makeEnv();
  assert.equal((await call(dev, "POST", TOK, { user: "ana", body: {} })).status, 404);
  assert.equal((await call(dev, "GET", EXP, { bearer: `cesp_${"0".repeat(16)}_${"1".repeat(64)}` })).status, 404);
});

test("revisão: limite por origem vale antes do 401 (token inválido repetido → 429)", async (t) => {
  relogioParado(t);
  const { env } = await producao();
  let ultimo = 0;
  for (let i = 0; i < 61; i++) ultimo = (await call(env, "GET", EXP, { bearer: `cesp_${"0".repeat(16)}_${String(i).padStart(64, "1")}` })).status;
  assert.equal(ultimo, 429);
});

test("revisão: espelho_uso guarda só 90 dias (o próprio uso apaga o antigo)", async () => {
  const { env, uidA, token, tokenId } = await producao();
  env.DB.raw.prepare("INSERT INTO espelho_uso (user_id, token_id, at, lote, de, contagens) VALUES (?, ?, ?, 1, 1, '{}')").run(uidA, tokenId, Date.now() - 91 * 86_400_000);
  assert.equal((await call(env, "GET", EXP, { bearer: token })).status, 200);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM espelho_uso WHERE at < ?").get(Date.now() - 90 * 86_400_000).n, 0);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM espelho_uso").get().n, 1);
});

test("revisão: espelho desligado no staging durante o download → nada gravado (conferido dentro do batch)", async () => {
  const { env: prod, token } = await producao();
  const { env: st, uidD } = await staging(token);
  const antes = dump(st, uidD);
  const net = rede(prod, { falhar: () => { st.DB.raw.prepare("UPDATE user SET espelho_autorizado = 0 WHERE id = ?").run(uidD); return null; } });
  try { await cron(st); } finally { net.restaurar(); }
  assert.equal(dump(st, uidD), antes);
  assert.deepEqual(rodadas(st).map((r: any) => [r.status, r.codigo]), [["erro", "destino"]]);
});

test("revisão: a conta muda entre páginas (impressão diferente) → staging recusa a cópia", async () => {
  const { env: prod, uidA, token } = await producao();
  encher(prod, uidA);
  const { env: st, uidD } = await staging(token);
  const antes = dump(st, uidD);
  // apagar uma semana direto no banco (sem subir a versão da conta) entre o 1º e o 2º lote
  const net = rede(prod, { falhar: (u) => { if (u.searchParams.get("lote") === "2") prod.DB.raw.prepare("DELETE FROM week_plan WHERE user_id = ? AND version = 1").run(uidA); return null; } });
  try { await cron(st); } finally { net.restaurar(); }
  assert.equal(dump(st, uidD), antes);
  assert.equal(rodadas(st).at(-1).codigo, "lotes");
});

test("revisão: corpo acima do teto é recusado pelo Content-Length e pela leitura em stream", async () => {
  const { env: prod, token } = await producao();
  const { env: st, uidD } = await staging(token);
  const antes = dump(st, uidD);
  const grande = "x".repeat(3 * 1024 * 1024);
  for (const r of [() => new Response(grande, { status: 200, headers: { "Content-Type": "application/json" } }),
    () => new Response(new ReadableStream({ start(c) { for (let i = 0; i < 40; i++) c.enqueue(new TextEncoder().encode("y".repeat(100_000))); c.close(); } }), { status: 200 })]) {
    const net = rede(prod, { falhar: r });
    try { await cron(st); } finally { net.restaurar(); }
    assert.equal(rodadas(st).at(-1).codigo, "formato");
  }
  assert.equal(dump(st, uidD), antes);
});

test("revisão: marca antiga em outra conta do staging não conta: a cópia vai só para a do dono", async () => {
  const { env: prod, token } = await producao();
  const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey)), jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);
  const { env: st, d, uidD, uidC } = await staging(token, { VAPID_PUBLIC_KEY: b64u(pub), VAPID_PRIVATE_KEY: jwk.d! });
  await autorizar(st, d.admin.cookie, uidC);
  doDono(st, uidD); // as duas seguem marcadas; só a do dono vale
  const antesC = dump(st, uidC);
  for (const u of [uidD, uidC]) st.DB.raw.prepare("INSERT INTO push_subscription (user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, 'k', 'a', 1)").run(u, `https://fcm.googleapis.com/fcm/send/${u.slice(0, 8)}`);
  const net = rede(prod);
  try { await cron(st); await cron(st); } finally { net.restaurar(); }
  assert.deepEqual(rodadas(st).map((r: any) => r.codigo), [null, null]);
  assert.equal(dump(st, uidC), antesC, "a outra não recebe nada");
  assert.equal(net.push.length, 0);
});

test("revisão: a faixa usa a última cópia da conta logada (não a do ambiente)", async () => {
  const { env: prod, token } = await producao();
  const { env: st, d, uidD } = await staging(token);
  const net = rede(prod);
  try { await cron(st, ESPELHO_CRON, Date.now()); } finally { net.restaurar(); }
  // a conta-espelho muda: a nova conta autorizada ainda não recebeu cópia nenhuma
  const n = await contaPorConvite(st, d.admin.cookie, "Nina Fictícia");
  await autorizar(st, d.admin.cookie, uidD, false);
  await autorizar(st, d.admin.cookie, await uidDe(st, n.cookie));
  const s = await call(st, "GET", "/api/espelho/status", { user: n.cookie });
  assert.equal(s.data.atrasado, true);
  assert.match(s.data.texto, /nenhuma cópia/);
});

test("#565 cron no staging: conta-espelho em revisão não é sobrescrita", async () => {
  const { env: prod, token } = await producao();
  const { env: st, uidD } = await staging(token);
  st.DB.raw.prepare("UPDATE user SET em_revisao = 1 WHERE id = ?").run(uidD);
  const antes = dump(st, uidD);
  const net = rede(prod);
  try {
    await cron(st);
    assert.deepEqual(rodadas(st).map((x: any) => [x.status, x.codigo]), [["erro", "destino"]]);
    assert.equal(dump(st, uidD), antes);
    assert.deepEqual(net.pedidos, [], "nem baixa os dados");
  } finally { net.restaurar(); }
});

test("#565 cron no staging: marcada durante o download → nada gravado (conferido dentro do lote)", async () => {
  const { env: prod, token } = await producao();
  const { env: st, uidD } = await staging(token);
  const antes = dump(st, uidD);
  const net = rede(prod, { falhar: () => { st.DB.raw.prepare("UPDATE user SET em_revisao = 1 WHERE id = ?").run(uidD); return null; } });
  try {
    await cron(st);
    assert.equal(rodadas(st)[0].status, "erro");
    assert.equal(dump(st, uidD), antes);
  } finally { net.restaurar(); }
});

// ---------------- #272 custo do export: cada lote lê só o que leva ----------------

/** Linhas lidas do banco por tabela do espelho (o que os SELECT do batch devolveram). */
function contarLeituras(env: any) {
  const orig = env.DB.batch, lidas: Record<string, number> = {};
  env.DB.batch = async (st: any[]) => {
    const r = await orig(st);
    st.forEach((s, i) => {
      const t = /^SELECT [\s\S]*? FROM (\w+) WHERE user_id = \?1/.exec(s.sql)?.[1];
      if (t && (ESPELHO_TABELAS as readonly string[]).includes(t)) lidas[t] = (lidas[t] ?? 0) + r[i].results.length;
    });
    return r;
  };
  return { zerar: () => { const x = { ...lidas }; for (const k of Object.keys(lidas)) delete lidas[k]; return x; }, parar: () => { env.DB.batch = orig; } };
}
const soma = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
const pedir = (env: any, token: string, n: number, carga?: string) => call(env, "GET", `${EXP}?lote=${n}`, { bearer: token, headers: comCarga(carga) });

test("#272 o lote 1 lê a conta uma vez; do 2 em diante só as tabelas do lote, na faixa do lote", async () => {
  const { env, uidA, token } = await producao();
  encher(env, uidA);
  const total = soma(contar(env, uidA)) + 1; // + perfil
  const leituras = contarLeituras(env);
  const um = await pedir(env, token, 1);
  const lido1 = leituras.zerar();
  assert.ok(um.data.de >= 3, `vários lotes (${um.data.de})`);
  assert.ok(soma(lido1) >= total - 1, `o lote 1 lê tudo (${soma(lido1)} de ${total})`);
  for (let n = 2; n <= um.data.de; n++) {
    const r = await pedir(env, token, n, um.data.carga);
    assert.equal(r.status, 200, r.text);
    const lido = leituras.zerar(), e = r.data.espelho;
    assert.equal(lido.week_plan, e.week_plan.length, `lote ${n}: week_plan só na faixa do lote`);
    for (const t of Object.keys(lido)) if (lido[t]) assert.ok(t === "gym" || e[t].length > 0, `lote ${n}: ${t} lida sem ir no lote`);
    assert.ok(soma(lido) < soma(lido1) / 2, `lote ${n}: ${soma(lido)} linhas, o lote 1 leu ${soma(lido1)}`);
    assert.equal(r.data.versao, um.data.versao);
    assert.equal(r.data.impressao, um.data.impressao);
  }
  leituras.parar();
});

test("#272 séries partidas entre lotes: as sessões entram só pelos IDs e a numeração bate, até com sessão descartada", async () => {
  const { env, uidA, token } = await producao();
  const db = env.DB.raw;
  const sessao = db.prepare("INSERT INTO session (id, user_id, date, plan, started_at) VALUES (?, ?, '2026-09-10', ?, ?)");
  const serie = db.prepare("INSERT INTO set_log (user_id, session_id, exercise_id, muscle, set_no, kg, reps, created_at) VALUES (?, ?, ?, ?, ?, 20, 10, ?)");
  const sid = (i: number) => `e${String(i).padStart(7, "0")}-0000-4000-8000-000000000001`;
  db.exec("BEGIN");
  sessao.run(sid(0), uidA, "isto não é um plano", T0 - 1); // a allowlist descarta: a numeração das outras não pode contar esta
  for (let i = 1; i <= 300; i++) {
    sessao.run(sid(i), uidA, "{\"items\":[]}", T0 + i);
    for (let n = 1; n <= 45; n++) serie.run(uidA, sid(i), EX.id, EX.m, n, T0 + i * 100 + n);
  }
  db.exec("COMMIT");
  const ls = await lotes(env, token); // qualquer diferença da leitura completa daria 409
  assert.ok(ls.length >= 2, `vários lotes (${ls.length})`);
  const ultimo = ls[ls.length - 1].data.espelho;
  assert.equal(ultimo.session.length, 0, "as sessões foram no lote 1");
  assert.ok(ultimo.set_log.length > 0);
  const ids = new Set(ls[0].data.espelho.session.map((s: any) => s.id));
  assert.ok(ls.every((l) => l.data.espelho.set_log.every((x: any) => ids.has(x.session_id))), "toda série aponta para uma sessão do espelho");
  assert.equal(ls.reduce((n, l) => n + l.data.espelho.set_log.length, 0), 300 * 45 + 3);
});

test("#272 carga vale 15 minutos a partir do lote 1: no prazo passa; vencida → 400", async () => {
  const { env, uidA, token } = await producao();
  encher(env, uidA);
  const um = await pedir(env, token, 1);
  try {
    adiantado = 15 * 60_000;
    assert.equal((await pedir(env, token, 2, um.data.carga)).status, 200, "no limite do prazo");
    adiantado += 1;
    const r = await pedir(env, token, 2, um.data.carga);
    assert.equal(r.status, 400);
    assert.equal(r.data.code, "lote");
  } finally { adiantado = 0; }
});

test("#272 carga: sem ela, mexida ou de outro token não há lote 2; conta que mudou → 409", async () => {
  const { env, a, uidA, token } = await producao();
  encher(env, uidA);
  const um = await pedir(env, token, 1);
  const carga = um.data.carga as string;
  assert.match(carga, /^[A-Za-z0-9_-]+\.[0-9a-f]{64}$/);
  assert.equal((await pedir(env, token, 2)).status, 400, "sem carga");
  assert.equal((await pedir(env, token, 2, `${carga.slice(0, -1)}${carga.endsWith("0") ? "1" : "0"}`)).status, 400, "assinatura mexida");
  assert.equal((await pedir(env, token, 2, `A${carga}`)).status, 400, "conteúdo mexido");
  const outro = (await call(env, "POST", TOK, { user: a.cookie, body: {} })).data.token as string;
  assert.equal((await pedir(env, outro, 2, carga)).status, 400, "carga de outro token");
  const nova = (await pedir(env, outro, 1)).data.carga as string;
  assert.equal((await pedir(env, outro, 2, nova)).status, 200);
  env.DB.raw.prepare("INSERT INTO conta_versao (user_id, versao) VALUES (?, 99) ON CONFLICT(user_id) DO UPDATE SET versao = versao + 1").run(uidA);
  assert.equal((await pedir(env, outro, 2, nova)).status, 409, "a versão da conta mudou");
});
