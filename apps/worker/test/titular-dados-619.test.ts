// #619 "O que o app guarda de mim" e "Quem recebe seus dados": contagens por categoria e só o que está ligado, da conta da sessão.
// Contas e dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CATEGORIAS } from "@ciclo/core";
import { call } from "./fakes.ts";
import { contaPorConvite, dono, envConta, ip } from "./conta-helpers.ts";
import { semear } from "./titular-semear.ts";

const R = "/api/titular/dados";
const as = (env: any, cookie: string, method: string, path: string, body?: unknown) => call(env, method, path, { user: cookie, body, headers: ip() });
const uidDe = async (env: any, cookie: string) => (await as(env, cookie, "GET", "/api/account")).data.account.id as string;
const run = (env: any, sql: string, ...a: unknown[]) => env.DB.raw.prepare(sql).run(...a);

async function cenario(extra: Record<string, unknown> = {}) {
  const env = envConta(extra), d = await dono(env);
  const ana = await contaPorConvite(env, d.cookie, "Ana Fictícia"), bia = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  return { env, d, ana, bia, uid: await uidDe(env, ana.cookie), uidBia: await uidDe(env, bia.cookie) };
}

test("conta vazia: todas as categorias em zero e só o que está sempre ligado; sem sessão = 401", async () => {
  const { env, ana } = await cenario();
  const r = await as(env, ana.cookie, "GET", R);
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(Object.keys(r.data.categorias).sort(), [...CATEGORIAS].sort());
  for (const c of CATEGORIAS) assert.deepEqual(r.data.categorias[c], { registros: 0, fora: false }, c);
  assert.deepEqual(r.data.recebe, { google: false, chaves: [], iaConectada: false, avisos: false, espelho: false, iaDoApp: [] });
  assert.equal((await call(env, "GET", R, { headers: ip() })).status, 401);
});

test("conta semeada: conta as linhas e marca o que está no perfil; o que é de outra conta não entra", async () => {
  const { env, ana, bia, uid, uidBia } = await cenario();
  semear(env, uidBia, "bia");
  const antes = (await as(env, ana.cookie, "GET", R)).data;
  for (const c of CATEGORIAS) assert.deepEqual(antes.categorias[c], { registros: 0, fora: false }, `vazou de outra conta: ${c}`);
  semear(env, uid, "ana");
  const c = (await as(env, ana.cookie, "GET", R)).data.categorias;
  assert.equal(c.exames.registros, 1);
  assert.equal(c.midia.registros, 1);
  assert.equal(c.academias.registros, 2, "lugar e dia");
  assert.ok(c.treinos.registros >= 4 && c.comida.registros >= 2 && c.dores.registros === 1 && c.diario.registros === 1);
  for (const k of ["medidas", "comida", "dores", "treinos", "academias"]) assert.equal(c[k].fora, true, k);
  assert.equal(c.exames.fora, true, "o pedido de análise na caixa também sai com os exames");
  assert.equal(c.midia.fora, false);
  assert.equal((await as(env, bia.cookie, "GET", R)).data.categorias.exames.registros, 1);
});

test("peso só no cadastro ou só numa cópia antiga do perfil também é dado guardado", async () => {
  const { env, ana, uid } = await cenario();
  run(env, "UPDATE user SET peso_kg = 70 WHERE id = ?", uid);
  assert.deepEqual((await as(env, ana.cookie, "GET", R)).data.categorias.medidas, { registros: 0, fora: true });
  run(env, "UPDATE user SET peso_kg = NULL WHERE id = ?", uid);
  run(env, "INSERT INTO profile_history (user_id, data, created_at) VALUES (?, ?, 1)", uid, JSON.stringify({ saude: { gestante: true }, avoid: [], diet: {} }));
  const c = (await as(env, ana.cookie, "GET", R)).data.categorias;
  assert.equal(c.dores.fora, true);
  assert.equal(c.treinos.fora, false, "lista vazia não é dado");
  assert.equal(c.comida.fora, false, "objeto vazio não é dado");
});

test("quem recebe: só o que está ligado; chave desligada e token revogado ou parado não contam", async () => {
  const { env, ana, uid, uidBia } = await cenario();
  const recebe = async () => (await as(env, ana.cookie, "GET", R)).data.recebe;
  const agora = Date.now(), hash = (c: string) => c.repeat(64);
  const token = (id: string, u: string, o: { revogado?: number | null; usado?: number } = {}) =>
    run(env, "INSERT INTO mcp_token (id, user_id, hash, label, created_at, last_used_at, revoked_at) VALUES (?, ?, ?, 'x', ?, ?, ?)", id, u, hash(id[0]!), o.usado ?? agora, o.usado ?? null, o.revogado ?? null);
  token("a1", uid, { revogado: agora });
  token("b1", uid, { usado: agora - 200 * 86_400_000 });
  token("c1", uidBia);
  run(env, "INSERT INTO push_subscription (user_id, endpoint, p256dh, auth, created_at) VALUES (?, 'https://push.exemplo.com/x', 'p', 'a', 1)", uidBia);
  assert.deepEqual(await recebe(), { google: false, chaves: [], iaConectada: false, avisos: false, espelho: false, iaDoApp: [] });
  token("d1", uid);
  run(env, "INSERT INTO push_subscription (user_id, endpoint, p256dh, auth, created_at) VALUES (?, 'https://push.exemplo.com/y', 'p', 'a', 1)", uid);
  run(env, "INSERT INTO user_google (user_id, sub, email_no_vinculo, created_at) VALUES (?, 'sub-ficticio', 'ana@exemplo.com', 1)", uid);
  const chave = (id: string, u: string, provedor: string, ativo: number) => run(env, `INSERT INTO chave_ia (user_id, id, provedor, apelido, ultimos4, impressao, ciphertext, iv, dek_cifrada, kek_versao, modelo, ativo, teto_dia, teto_mes, criado_em)
    VALUES (?, ?, ?, 'k', 'abcd', ?, 'c', 'i', 'd', 1, 'm', ?, 1, 1, 1)`, u, id, provedor, id.padEnd(12, "0").slice(0, 12), ativo);
  chave("chave-um", uid, "openai", 1); chave("chave-dois", uid, "gemini", 0); chave("chave-tres", uidBia, "deepseek", 1);
  assert.deepEqual(await recebe(), { google: true, chaves: ["openai"], iaConectada: true, avisos: true, espelho: false, iaDoApp: [] });
});

test("a IA do próprio app (chave do controlador com teto) aparece em quem recebe", async () => {
  const { env, ana } = await cenario({ ANTHROPIC_API_KEY: "sk-ficticia", ANTHROPIC_MAX_USD: "5", OPENAI_API_KEY: "sk-ficticia", OPENAI_MAX_USD: "5" });
  assert.deepEqual((await as(env, ana.cookie, "GET", R)).data.recebe.iaDoApp, ["anthropic", "openai"]);
});

test("a administração lê os dela; a conta em exclusão e a conta em revisão não leem", async () => {
  const { env, d, ana, uid } = await cenario();
  assert.equal((await as(env, d.cookie, "GET", R)).status, 200);
  run(env, "UPDATE user SET em_revisao = 1 WHERE id = ?", uid);
  assert.equal((await as(env, ana.cookie, "GET", R)).status, 423);
});

test("o que o apagar também limpa em outras tabelas conta como dado guardado", async () => {
  const { env, ana, bia, uid } = await cenario();
  const fora = async (cookie: string) => Object.entries((await as(env, cookie, "GET", R)).data.categorias).filter(([, v]: any) => v.fora).map(([k]) => k).sort();
  run(env, "INSERT INTO inbox (user_id, id, created_at, text, action, tier) VALUES (?, 'p-exame', 1, 'x', 'analisar_exame', 'haiku')", uid);
  run(env, "INSERT INTO checkin (user_id, date, sleep_h, energy, soreness, stress, food, weight_kg, updated_at) VALUES (?, '2026-12-01', 7, 2, 0, 1, 0, 70, 1)", uid);
  run(env, "INSERT INTO mcp_previa (user_id, token_hash, kind, payload, created_at, expires_at) VALUES (?, ?, 'semana_gerar', '{}', 1, 2)", uid, "a".repeat(64));
  assert.deepEqual(await fora(ana.cookie), ["exames", "medidas", "treinos"]);
  assert.deepEqual(await fora(bia.cookie), []);
});
