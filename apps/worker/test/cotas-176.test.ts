import assert from "node:assert/strict";
import { test } from "node:test";
import { diaUtc, inicioJanela } from "@ciclo/core";
import { contaPorConvite, dono, envConta } from "./conta-helpers.ts";
import { newMcpToken } from "../src/auth.ts";
import { call } from "./fakes.ts";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]);
const mb = 1024 ** 2;

test("401ª escrita do piloto, cota editável na fase, dono isento e contado no global", async () => {
  const env = envConta(), d = await dono(env);
  const a = await contaPorConvite(env, d.cookie, "Ana Fictícia");
  const write = (user: string) => call(env, "POST", "/api/inbox", { user, body: { text: "teste" } });
  const setUsoConta = (papel: string, count: number) => env.DB.raw.prepare(
    "INSERT OR REPLACE INTO rate_limit (user_id, bucket, window_start, count) SELECT id, 'dia', ?, ? FROM user WHERE role = ?"
  ).run(inicioJanela(Date.now(), 86_400_000), count, papel);
  const uso = () => env.DB.raw.prepare("SELECT escritas FROM uso_dia WHERE dia = ?").get(diaUtc(Date.now())).escritas;
  setUsoConta("user", 399);
  assert.equal((await write(a.cookie)).status, 201);
  const antes = uso();
  const recusada = await write(a.cookie);
  assert.equal(recusada.status, 429);
  assert.equal(recusada.data.code, "cota_conta");
  assert.ok(Number(recusada.headers.get("Retry-After")) > 0);
  assert.equal(uso(), antes);
  // #234 a conta de administração não escreve dado de treino (a isenção do owner não tem mais o que isentar)
  setUsoConta("owner", 2100);
  assert.equal((await write(d.cookie)).status, 403);
  assert.equal(uso(), antes);
  const ajuste = await call(env, "PATCH", "/api/account/fases/piloto-2027", { user: d.cookie, body: { cotaEscritasDia: 401 } });
  assert.equal(ajuste.status, 200);
  assert.equal((await write(a.cookie)).status, 201);
  assert.equal((await write(a.cookie)).status, 429);
});

test("R2 do piloto preserva mídia, limita uploads simultâneos da conta e acompanha a fase", async () => {
  const env = envConta(), d = await dono(env);
  const a = await contaPorConvite(env, d.cookie, "Lia Fictícia");
  const upload = (user: string, qs = "") => call(env, "POST", "/api/media" + qs, { user, raw: png, ct: "image/png" });
  assert.equal((await call(env, "PUT", "/api/gyms/treino", { user: a.cookie, body: { name: "Treino" } })).status, 200);
  const antigo = await upload(a.cookie, "?gymId=treino");
  assert.equal(antigo.status, 201);
  const tamanho = env.DB.raw.prepare("UPDATE media SET bytes = ? WHERE id = ?");
  tamanho.run(150 * mb - png.length, antigo.data.id);
  const juntos = await Promise.all([upload(a.cookie), upload(a.cookie)]);
  assert.deepEqual(juntos.map((r) => r.status).sort(), [201, 429]);
  assert.equal(env.MEDIA.m.size, 2);
  const totalR2 = env.DB.raw.prepare("SELECT r2_bytes FROM uso_dia WHERE dia = ?").get(diaUtc(Date.now()));
  assert.equal(totalR2.r2_bytes, 2 * png.length);
  tamanho.run(151 * mb, antigo.data.id);
  const cheia = await upload(a.cookie);
  assert.equal(cheia.status, 429);
  assert.equal(cheia.data.code, "cota_conta");
  assert.match(cheia.data.error, /150 MB/);
  assert.equal((await call(env, "GET", "/api/media/" + antigo.data.id, { user: a.cookie })).status, 200);
  assert.equal((await call(env, "DELETE", "/api/gyms/treino", { user: a.cookie })).status, 200);
  assert.equal((await call(env, "GET", "/api/media/" + antigo.data.id, { user: a.cookie })).status, 404);
  assert.equal((await upload(d.cookie)).status, 403, "#234 a conta de administração não sobe mídia");
  const ajuste = await call(env, "PATCH", "/api/account/fases/piloto-2027", { user: d.cookie, body: { cotaR2Mb: 152 } });
  assert.equal(ajuste.status, 200);
  assert.equal((await upload(a.cookie)).status, 201);
});

test("alerta de escritas em Pessoas é percentual agregado exclusivo do dono", async () => {
  const env = envConta(), d = await dono(env);
  const a = await contaPorConvite(env, d.cookie, "Bia Fictícia");
  const pessoas = (user: string) => call(env, "GET", "/api/account/people", { user });
  const escritas = env.DB.raw.prepare("UPDATE uso_dia SET escritas = ? WHERE dia = ?");
  escritas.run(6999, diaUtc(Date.now()));
  assert.equal((await pessoas(d.cookie)).data.alertaEscritasPct, null);
  escritas.run(7200, diaUtc(Date.now()));
  assert.equal((await pessoas(d.cookie)).data.alertaEscritasPct, 72);
  const negado = await pessoas(a.cookie);
  assert.equal(negado.status, 403);
  assert.ok(!("alertaEscritasPct" in negado.data));
});

test("#202 upload recusado por cota não entra na estimativa nem aciona a trava global (API e MCP)", async () => {
  const env = envConta(), d = await dono(env);
  const a = await contaPorConvite(env, d.cookie, "Caio Fictício");
  const b = await contaPorConvite(env, d.cookie, "Duda Fictícia");
  const upload = (user: string) => call(env, "POST", "/api/media", { user, raw: png, ct: "image/png" });
  const uso = () => env.DB.raw.prepare("SELECT escritas FROM uso_dia WHERE dia = ?").get(diaUtc(Date.now()))?.escritas ?? 0;
  const antes = uso();
  assert.equal((await upload(a.cookie)).status, 201);
  assert.equal(uso(), antes + 1, "upload aceito soma 1");
  const uidA = env.DB.raw.prepare("SELECT id FROM user WHERE role = 'user' ORDER BY created_at LIMIT 1").get().id;
  const tok = await newMcpToken();
  env.DB.raw.prepare("INSERT INTO mcp_token (id, user_id, hash, label, created_at, escopo) VALUES (?, ?, ?, 'x', ?, 'ler escrever')").run(tok.id, uidA, tok.hash, Date.now());
  env.DB.raw.prepare("UPDATE media SET bytes = ? WHERE user_id = ?").run(151 * mb, uidA);
  env.DB.raw.prepare("UPDATE uso_dia SET escritas = 9400 WHERE dia = ?").run(diaUtc(Date.now()));
  for (let i = 0; i < 5; i++) {
    const r = await upload(a.cookie);
    assert.equal(r.status, 429);
    assert.equal(r.data.code, "cota_conta");
    const m = await call(env, "POST", "/mcp/media", { bearer: tok.token, raw: png, ct: "image/png" });
    assert.equal(m.status, 429);
    assert.equal(m.data.code, "cota_conta");
  }
  assert.equal(uso(), 9400, "recusados repetidos não somam");
  assert.equal((await upload(b.cookie)).status, 201, "trava global não disparou para outra conta");
});
