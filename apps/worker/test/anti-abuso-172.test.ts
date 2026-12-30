// #172 Anti-abuso distribuído pelo Worker real: mil IPs contra o convite e o Google param no Turnstile (10× fecha) e o dono
// segue entrando por passkey; espera por alvo (convite e conta) que dobra e zera; uma resposta só para o convite inválido;
// aviso de aparelho novo depois do Google e do código de recuperação. Tudo fictício (IPs de documentação, e-mails de exemplo).
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { AUTH_GLOBAL, AUTH_GLOBAL_TURNSTILE_X, INVITE_MSG, inicioJanela } from "@ciclo/core";
import { SITEVERIFY } from "../src/limites.ts";
import { inviteHash } from "../src/auth-conta.ts";
import { GOOGLE_CLIENT_FICTICIO, call, googleFalso, relogioParado } from "./fakes.ts";
import { CAD, cadastro, convite, cookieDe, dono, entrar, envConta, ip, registrar } from "./conta-helpers.ts";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const G = { GOOGLE_CLIENT_ID: GOOGLE_CLIENT_FICTICIO, GOOGLE_CLIENT_SECRET: "segredo-ficticio" };
const TS = { TURNSTILE_SECRET: "secret-ficticio", TURNSTILE_SITE_KEY: "site-ficticio" };
let restaurar: (() => void)[] = [];
afterEach(() => { for (const r of restaurar.reverse()) r(); restaurar = []; });

/** Turnstile falso: só "token-bom" passa. Precisa vir ANTES do googleFalso (ele encadeia o fetch atual). */
function turnstileFalso() {
  const orig = globalThis.fetch;
  globalThis.fetch = (async (u: RequestInfo | URL, init?: RequestInit) => {
    if (String(u) !== SITEVERIFY) return orig(u, init);
    const p = new URLSearchParams(String(init?.body));
    return Response.json({ success: p.get("response") === "token-bom", hostname: "localhost" });
  }) as typeof fetch;
  restaurar.push(() => { globalThis.fetch = orig; });
}
let ipN = 0;
/** IP de documentação diferente a cada chamada (198.18.0.0/15): simula o atacante com mil origens. */
const outroIp = () => ({ "CF-Connecting-IP": `198.18.${(ipN >> 8) & 255}.${ipN++ & 255}` });
const globalEm = (env: any, rota: keyof typeof AUTH_GLOBAL, n: number) =>
  env.DB.raw.prepare("UPDATE auth_rate_limit SET count = ? WHERE key = ? AND window_start = ?").run(n, `g:${rota}`, inicioJanela(Date.now(), AUTH_GLOBAL[rota].windowMs));
const alvos = (env: any) => env.DB.raw.prepare("SELECT key, falhas, ate, updated_at FROM auth_falhas WHERE key LIKE 'alvo:%'").all() as { key: string; falhas: number; ate: number; updated_at: number }[];
/** O tempo passa para os alvos: a última falha fica `ms` mais velha. */
const envelhecer = (env: any, ms: number) => env.DB.raw.prepare("UPDATE auth_falhas SET updated_at = updated_at - ?, ate = ate - ? WHERE key LIKE 'alvo:%'").run(ms, ms);
const S = () => Math.floor(Date.now() / 1000);
const claims = (o: Record<string, unknown>) => ({ iss: "https://accounts.google.com", aud: GOOGLE_CLIENT_FICTICIO, azp: GOOGLE_CLIENT_FICTICIO, sub: "g-sub-172",
  email: "ninguem@exemplo.com", email_verified: true, iat: S(), exp: S() + 3600, auth_time: S() - 5, ...o });

test("convite com mil IPs: o global (50/h) dispara, sem Turnstile recusa, com Turnstile segue, 10× fecha; o dono entra por passkey", async (t) => {
  relogioParado(t);
  turnstileFalso();
  const env = envConta(TS);
  const d = await dono(env);
  const inv = (await convite(env, d.cookie)).data;
  const logs: string[] = [];
  const orig = { log: console.log, error: console.error, warn: console.warn };
  for (const k of ["log", "error", "warn"] as const) console[k] = (...a: unknown[]) => { logs.push(a.map(String).join(" ")); };
  const st: Record<number, number> = {};
  try {
    for (let i = 0; i < 1000; i++) {
      const r = await call(env, "POST", "/auth/convite", { body: { convite: `ZZZZ-ZZZZ-ZZZZ-${String(i).padStart(4, "0")}` }, headers: outroIp() });
      st[r.status] = (st[r.status] ?? 0) + 1;
    }
  } finally { Object.assign(console, orig); }
  assert.deepEqual(st, { 410: AUTH_GLOBAL.convite.max, 403: 1000 - AUTH_GLOBAL.convite.max }, "depois de 50 falhas, ninguém passa sem Turnstile");
  const semRobo = await call(env, "POST", "/auth/convite", { body: { convite: inv.codigo }, headers: outroIp() });
  assert.equal(semRobo.status, 403); assert.equal(semRobo.data.code, "turnstile");
  const comRobo = await call(env, "POST", "/auth/convite", { body: { convite: inv.codigo, turnstile: "token-bom" }, headers: outroIp() });
  assert.equal(comRobo.status, 200, "com Turnstile o convidado de verdade segue");
  const dn = await entrar(env, d.auth);
  assert.equal(dn.status, 200, "o dono entra por passkey durante o ataque"); assert.ok(dn.cookie);
  globalEm(env, "convite", AUTH_GLOBAL.convite.max * AUTH_GLOBAL_TURNSTILE_X);
  const fechado = await call(env, "POST", "/auth/convite", { body: { convite: inv.codigo, turnstile: "token-bom" }, headers: outroIp() });
  assert.equal(fechado.status, 429); assert.equal(fechado.data.code, "limite_global"); assert.ok(Number(fechado.headers.get("Retry-After")) >= 1);
  assert.equal((await entrar(env, d.auth)).status, 200, "10× fecha o convite, não o passkey");
  const banco = JSON.stringify([env.DB.raw.prepare("SELECT * FROM auth_rate_limit").all(), env.DB.raw.prepare("SELECT * FROM auth_falhas").all()]);
  assert.ok(!banco.includes("198.18.") && !banco.includes("ZZZZ"), "nem IP nem código puro no D1 de limites");
  assert.ok(!logs.join("\n").includes("198.18.") && !logs.join("\n").includes("ZZZZ"), "nem no log");
});

test("sem Turnstile ligado, o convite no teto global espera (429) em vez de passar", async (t) => {
  relogioParado(t);
  const env = envConta();
  for (let i = 0; i < AUTH_GLOBAL.convite.max; i++) assert.equal((await call(env, "POST", "/auth/convite", { body: { convite: "ZZZZ-ZZZZ-ZZZZ-ZZZZ" }, headers: outroIp() })).status, 410);
  const r = await call(env, "POST", "/auth/convite", { body: { convite: "ZZZZ-ZZZZ-ZZZZ-ZZZZ" }, headers: outroIp() });
  assert.equal(r.status, 429); assert.equal(r.data.code, "limite_global");
});

test("convite inexistente, malformado, usado e vencido: mesmo status e mesmo corpo, na prévia e nas opções de registro", async () => {
  const env = envConta();
  const d = await dono(env);
  const usado = (await convite(env, d.cookie)).data;
  assert.equal((await registrar(env, cadastro(usado, "Bia Fictícia"))).status, 201);
  const vencido = (await convite(env, d.cookie)).data;
  env.DB.raw.prepare("UPDATE invites SET expires_at = 1 WHERE id = ?").run(vencido.id);
  const casos = { inexistente: "ZZZZ-ZZZZ-ZZZZ-ZZZZ", malformado: "<lixo>", usado: usado.codigo, vencido: vencido.codigo };
  const respostas: string[] = [];
  for (const [nome, codigo] of Object.entries(casos)) {
    const p = await call(env, "POST", "/auth/convite", { body: { convite: codigo }, headers: ip() });
    const o = await call(env, "POST", "/auth/register/options", { body: cadastro({ codigo, email: "x@exemplo.com" }, "X"), headers: ip() });
    for (const r of [p, o]) { assert.equal(r.status, 410, nome); respostas.push(r.text); }
  }
  assert.equal(new Set(respostas).size, 1, "um corpo só: " + [...new Set(respostas)].join(" | "));
  assert.deepEqual(JSON.parse(respostas[0]), { error: INVITE_MSG, code: "convite_invalido", msg_humana: true });
});

test("espera por convite: e-mail errado com código válido dobra a espera (1, 2, 4 s… até 15 min) por convite, não por IP; acerto zera", async () => {
  const env = envConta();
  const d = await dono(env);
  const inv = (await convite(env, d.cookie)).data;
  const outro = (await convite(env, d.cookie)).data;
  const errado = (i = inv) => call(env, "POST", "/auth/register/options", { body: cadastro({ ...i, email: "intrusa@exemplo.com" }, "Intrusa"), headers: outroIp() });
  assert.equal((await errado()).status, 403);
  let a = alvos(env);
  assert.equal(a.length, 1); assert.equal(a[0].ate - a[0].updated_at, 1000, "1 s");
  const preso = await errado();
  assert.equal(preso.status, 429, "outro IP, mesmo convite: espera"); assert.equal(preso.data.code, "limite"); assert.equal(preso.headers.get("Retry-After"), "1");
  const passos: number[] = [];
  for (let i = 0; i < 10; i++) {
    envelhecer(env, a[0].ate - a[0].updated_at); // a espera acabou (e ainda não passaram 15 min sem falha)
    assert.equal((await errado()).status, 403);
    a = alvos(env); passos.push((a[0].ate - a[0].updated_at) / 1000);
  }
  assert.deepEqual(passos, [2, 4, 8, 16, 32, 64, 128, 256, 512, 900], "dobra e para em 15 min");
  env.DB.raw.prepare("UPDATE auth_falhas SET falhas = 40 WHERE key LIKE 'alvo:%'").run();
  const teto = await errado();
  assert.equal(teto.status, 429); assert.ok(Number(teto.headers.get("Retry-After")) <= 900, "com 40 falhas, ainda no máximo 15 min");
  envelhecer(env, 15 * 60_000);
  assert.equal((await errado()).status, 403, "15 min sem falha: a vítima volta");
  assert.equal(alvos(env)[0].falhas, 1, "e a contagem recomeçou");
  envelhecer(env, 1000);
  assert.equal((await errado(outro)).status, 403, "outro convite não herda a espera");
  envelhecer(env, 15 * 60_000);
  const ok = await call(env, "POST", "/auth/register/options", { body: cadastro(inv, "Convidada"), headers: outroIp() });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(alvos(env).length, 1, "o acerto zerou o alvo deste convite (só o do outro fica)");
  const chaves = JSON.stringify(env.DB.raw.prepare("SELECT * FROM auth_falhas").all());
  for (const segredo of [inv.codigo, inv.codigo.replace(/-/g, ""), inv.email, "intrusa@exemplo.com", await inviteHash(inv.codigo.replace(/-/g, "")), "198.18."])
    assert.ok(!chaves.includes(segredo), "a chave do alvo é HMAC: nada de " + segredo);
  assert.ok(alvos(env).every((r) => /^alvo:[0-9a-f]{32}$/.test(r.key)));
});

test("espera por código de recuperação: o mesmo código repetido espera 1 s, 2 s… em qualquer IP; o código certo entra e avisa o aparelho novo", async () => {
  const env = envConta();
  const d = await dono(env);
  const [c1, c2] = d.codigos!;
  const rec = (codigo: string, h: Record<string, string> = outroIp()) => call(env, "POST", "/auth/recover", { body: { codigo }, headers: h });
  assert.equal((await rec(c1)).status, 200);
  assert.equal(alvos(env).length, 0, "sucesso não deixa alvo");
  assert.equal((await rec(c1)).status, 401, "já usado");
  const preso = await rec(c1);
  assert.equal(preso.status, 429, "o mesmo código, de outro IP, espera 1 s"); assert.equal(preso.data.code, "limite");
  envelhecer(env, 1000);
  assert.equal((await rec(c1)).status, 401);
  assert.equal(alvos(env)[0].ate - alvos(env)[0].updated_at, 2000, "a espera dobrou");
  const ok = await rec(c2, { ...outroIp(), "User-Agent": IPHONE });
  assert.equal(ok.status, 200, "outro código da conta não herda a espera");
  const chaves = JSON.stringify(env.DB.raw.prepare("SELECT * FROM auth_falhas").all());
  assert.ok(!chaves.includes(c1) && !chaves.includes(c1.replace(/-/g, "")), "a chave é HMAC, nunca o código");
  const dev = (await call(env, "GET", "/api/account/devices", { headers: { Cookie: d.cookie } })).data.sessions;
  const aviso = dev.find((s: any) => s.aviso);
  assert.ok(aviso, "Novo acesso em {aparelho} depois do código de recuperação"); assert.equal(aviso.via, "recuperacao"); assert.equal(aviso.aparelho, "iPhone · Safari");
});

/** Google: POST /auth/google/inicio (com Turnstile opcional) → URL, state, nonce e cookie. */
async function inicioG(env: any, body: Record<string, unknown>, h = outroIp()) {
  const r = await call(env, "POST", "/auth/google/inicio", { body, headers: h });
  const q = r.data?.url ? new URL(r.data.url).searchParams : new URLSearchParams();
  return { status: r.status, data: r.data, state: q.get("state") ?? "", nonce: q.get("nonce") ?? "", challenge: q.get("code_challenge") ?? "", gcookie: cookieDe(r) };
}
async function voltaG(env: any, g: ReturnType<typeof googleFalso>, ini: Awaited<ReturnType<typeof inicioG>>, c: Record<string, unknown>, h: Record<string, string> = outroIp()) {
  const code = g.codigo(claims({ nonce: ini.nonce, ...c }), ini.challenge);
  const r = await call(env, "GET", `/auth/google/callback?code=${encodeURIComponent(code)}&state=${ini.state}`, { headers: { ...h, Cookie: ini.gcookie } });
  const sessao = r.headers.getSetCookie().map((x) => x.split(";")[0]).find((x) => /^__Host-ciclo=[0-9a-f]{64}$/.test(x)) ?? "";
  return { loc: r.headers.get("location") ?? "", cookie: sessao };
}

test("Google com muitos IPs no callback: 100 sub desconhecidos disparam o global; o link sem Turnstile para, o POST com Turnstile segue; 10× fecha; passkey intacto", async () => {
  turnstileFalso();
  const g = googleFalso(); restaurar.push(() => g.restaurar());
  const env = envConta({ ...G, ...TS });
  const d = await dono(env);
  const inv = (await convite(env, d.cookie)).data;
  const criar = await inicioG(env, { intencao: "criar", convite: inv.codigo, email: inv.email, nome: "Ana", ...CAD, turnstile: "token-bom" });
  assert.equal(criar.status, 200, JSON.stringify(criar.data));
  const ana = await voltaG(env, g, criar, { sub: "g-ana-172", email: inv.email });
  assert.equal(ana.loc, "/#personalizar?entrou=1"); assert.ok(ana.cookie);
  const antes = await inicioG(env, { intencao: "entrar" }); // começou sem Turnstile, antes do ataque
  // o atacante passa pelo Google de verdade com contas que o Ciclo não conhece, um IP por volta: só isso soma no global
  for (let i = 0; i < AUTH_GLOBAL.google.max; i++) {
    const ini = await inicioG(env, { intencao: "entrar" });
    assert.equal(ini.status, 200, `volta ${i}`);
    assert.equal((await voltaG(env, g, ini, { sub: `g-robo-${i}`, email: `robo${i}@exemplo.com` })).loc, "/#entrar?google=desconhecido");
  }
  const cheio = await inicioG(env, { intencao: "entrar" });
  assert.equal(cheio.status, 403, "no teto, o POST sem Turnstile para"); assert.equal(cheio.data.code, "turnstile");
  globalEm(env, "google", AUTH_GLOBAL.google.max); // de volta ao teto (só Turnstile), para ver os dois estados
  const link = await call(env, "GET", "/auth/google/inicio?intencao=entrar", { headers: outroIp() });
  assert.equal(link.headers.get("location"), "/#entrar?google=limite", "o link não carrega Turnstile");
  assert.equal((await voltaG(env, g, antes, { sub: "g-ana-172", email: inv.email })).loc, "/#entrar?google=limite", "state sem Turnstile não passa no teto");
  const semRobo = await inicioG(env, { intencao: "entrar" });
  assert.equal(semRobo.status, 403); assert.equal(semRobo.data.code, "turnstile");
  const comRobo = await inicioG(env, { intencao: "entrar", turnstile: "token-bom" });
  assert.equal(comRobo.status, 200);
  const h = { ...outroIp(), "User-Agent": IPHONE };
  const dentro = await voltaG(env, g, comRobo, { sub: "g-ana-172", email: inv.email }, h);
  assert.equal(dentro.loc, "/#hoje?entrou=1", "com Turnstile, a Ana entra"); assert.ok(dentro.cookie);
  const dev = (await call(env, "GET", "/api/account/devices", { headers: { Cookie: ana.cookie } })).data.sessions;
  const aviso = dev.find((s: any) => s.aviso);
  assert.ok(aviso, "Novo acesso em {aparelho} depois de entrar com Google"); assert.equal(aviso.via, "google"); assert.equal(aviso.aparelho, "iPhone · Safari");
  globalEm(env, "google", AUTH_GLOBAL.google.max * AUTH_GLOBAL_TURNSTILE_X);
  const de_novo = await inicioG(env, { intencao: "entrar", turnstile: "token-bom" });
  assert.equal(de_novo.status, 429); assert.equal(de_novo.data.code, "limite_global");
  assert.equal((await entrar(env, d.auth)).status, 200, "o dono entra por passkey com o Google fechado");
  assert.ok(!JSON.stringify(env.DB.raw.prepare("SELECT * FROM auth_rate_limit").all()).includes("198.18."));
});

test("Google: sub desconhecido dá a mesma resposta tenha ou não conta com o e-mail", async () => {
  const g = googleFalso(); restaurar.push(() => g.restaurar());
  const env = envConta(G);
  await dono(env);
  const locs = [];
  for (const email of ["ninguem@exemplo.com", "dona@exemplo.com"]) {
    const ini = await inicioG(env, { intencao: "entrar" });
    locs.push((await voltaG(env, g, ini, { sub: "g-estranho-" + email, email })).loc);
  }
  assert.deepEqual(locs, ["/#entrar?google=desconhecido", "/#entrar?google=desconhecido"]);
});

test("revisão: state inválido de muitos IPs não soma no global do Google (só sub desconhecido e e-mail ≠ convite somam)", async () => {
  const g = googleFalso(); restaurar.push(() => g.restaurar());
  const env = envConta(G);
  for (let i = 0; i < AUTH_GLOBAL.google.max * AUTH_GLOBAL_TURNSTILE_X + 5; i++)
    assert.equal((await call(env, "GET", `/auth/google/callback?code=x&state=${i.toString(16).padStart(32, "0")}`, { headers: outroIp() })).headers.get("location"), "/#entrar?google=state");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM auth_rate_limit WHERE key = 'g:google'").get().n, 0, "state não conta no global");
  const link = await call(env, "GET", "/auth/google/inicio?intencao=entrar", { headers: outroIp() });
  assert.match(link.headers.get("location") ?? "", /^https:\/\/accounts\.google\.com\//, "o Google segue livre para todos");
  const ini = await inicioG(env, { intencao: "entrar" });
  assert.equal((await voltaG(env, g, ini, { sub: "g-ninguem-rev", email: "ninguem@exemplo.com" })).loc, "/#entrar?google=desconhecido");
  assert.equal(env.DB.raw.prepare("SELECT count FROM auth_rate_limit WHERE key = 'g:google'").get().count, 1, "sub desconhecido conta");
});

test("revisão: código de recuperação usado repetido não trava os outros códigos da conta (espera por código, não por conta)", async () => {
  const env = envConta();
  const d = await dono(env);
  const [c1, c2] = d.codigos!;
  const rec = (codigo: string) => call(env, "POST", "/auth/recover", { body: { codigo }, headers: outroIp() });
  assert.equal((await rec(c1)).status, 200);
  for (let i = 0; i < 3; i++) await rec(c1);
  assert.equal((await rec(c2)).status, 200, "o código válido da vítima entra na hora");
});

test("revisão: código inexistente e código usado dão a mesma sequência de status", async () => {
  const env = envConta();
  const d = await dono(env);
  const rec = (codigo: string) => call(env, "POST", "/auth/recover", { body: { codigo }, headers: outroIp() });
  assert.equal((await rec(d.codigos![0])).status, 200);
  const seq = async (codigo: string) => { const s: number[] = []; for (let i = 0; i < 3; i++) s.push((await rec(codigo)).status); return s; };
  const usado = await seq(d.codigos![0]), inexistente = await seq("ZZZZ-ZZZZ-ZZ");
  assert.deepEqual(inexistente, usado);
  assert.deepEqual(usado, [401, 429, 429]);
});
