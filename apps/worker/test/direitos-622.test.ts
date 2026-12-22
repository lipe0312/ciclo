// #622 Direitos do titular: "era um erro" corrige a cópia no histórico (app e MCP, só a própria conta) e o export traz tudo que é da
// pessoa, com uma decisão explícita por tabela; segredo nunca sai. Worker real sobre D1 em memória. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { call, mcp } from "./fakes.ts";
import { contaPorConvite, dono, envConta } from "./conta-helpers.ts";
import { EXPORT_TABELAS, USER_TABLES } from "../src/db.ts";
import { pseudonimoDe } from "../src/uso.ts";
import { hojeCadastro, idade } from "@ciclo/core";

// idades relativas a hoje: o teste não vence com o tempo
const IDADE_ERRADA = idade("1980-01-15", hojeCadastro(Date.now())), IDADE_CERTA = idade("1990-01-15", hojeCadastro(Date.now()));
const uidDe = (env: any, nome: string) => env.DB.raw.prepare("SELECT id FROM user WHERE name = ?1").get(nome).id as string;
const historico = (env: any, uid: string) => env.DB.raw.prepare("SELECT data FROM profile_history WHERE user_id = ?1 ORDER BY id").all(uid).map((r: any) => JSON.parse(r.data));
const perfil = (env: any, uid: string) => JSON.parse(env.DB.raw.prepare("SELECT data FROM profile WHERE user_id = ?1").get(uid).data);

async function duasContas() {
  const env = envConta();
  const d = await dono(env);
  const a = await contaPorConvite(env, d.cookie, "Ana");
  const b = await contaPorConvite(env, d.cookie, "Bia");
  for (const c of [a, b]) {
    assert.equal((await call(env, "PATCH", "/api/account/perfil", { headers: { Cookie: c.cookie }, body: { nascimento: "1980-01-15", alturaCm: 170, pesoKg: 90 } })).status, 200);
    // o histórico do perfil de treino: um peso legítimo antigo (68) e depois o digitado errado (90)
    for (const data of [{ weightKg: 68, heightCm: 170, age: IDADE_ERRADA }, { weightKg: 90, minutes: 45 }]) {
      assert.equal((await call(env, "PATCH", "/api/profile", { headers: { Cookie: c.cookie }, body: { data } })).status, 200);
    }
  }
  return { env, d, a, b, uidA: uidDe(env, "Ana"), uidB: uidDe(env, "Bia") };
}
const corrigir = (env: any, cookie: string, body: Record<string, unknown>) => call(env, "PATCH", "/api/account/perfil", { headers: { Cookie: cookie }, body });

test("era um erro: troca a cópia no histórico e no perfil de treino, só da própria conta e só o valor errado", async () => {
  const { env, a, uidA, uidB } = await duasContas();
  const antesB = JSON.stringify([historico(env, uidB), perfil(env, uidB)]);
  const r = await corrigir(env, a.cookie, { pesoKg: 72, alturaCm: 180, nascimento: "1990-01-15", eraErro: true });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.data.perfil.pesoKg, 72);
  assert.deepEqual(historico(env, uidA).map((p: any) => [p.weightKg, p.heightCm, p.age]), [[68, 180, IDADE_CERTA], [72, 180, IDADE_CERTA]]);
  assert.deepEqual([perfil(env, uidA).weightKg, perfil(env, uidA).heightCm, perfil(env, uidA).age, perfil(env, uidA).minutes], [72, 180, IDADE_CERTA, 45]);
  assert.equal(JSON.stringify([historico(env, uidB), perfil(env, uidB)]), antesB, "a conta B não muda");
});

test("mudou de verdade (ou nada informado): o histórico fica como está; apagar com 'erro' tira a cópia", async () => {
  const { env, a, uidA } = await duasContas();
  const antes = JSON.stringify([historico(env, uidA), perfil(env, uidA)]);
  assert.equal((await corrigir(env, a.cookie, { pesoKg: 72 })).status, 200);
  assert.equal((await corrigir(env, a.cookie, { pesoKg: 90 })).status, 200);
  assert.equal((await corrigir(env, a.cookie, { pesoKg: 73, eraErro: false })).status, 200);
  assert.equal(JSON.stringify([historico(env, uidA), perfil(env, uidA)]), antes);
  assert.equal((await corrigir(env, a.cookie, { alturaCm: null, eraErro: true })).status, 200);
  assert.deepEqual(historico(env, uidA).map((p: any) => "heightCm" in p), [false, false]);
  assert.equal("heightCm" in perfil(env, uidA), false);
});

test("eraErro que não é booleano = 400 e nada muda", async () => {
  const { env, a, uidA } = await duasContas();
  const antes = JSON.stringify(historico(env, uidA));
  assert.equal((await corrigir(env, a.cookie, { pesoKg: 72, eraErro: "sim" })).status, 400);
  assert.equal(env.DB.raw.prepare("SELECT peso_kg FROM user WHERE id = ?1").get(uidA).peso_kg, 90);
  assert.equal(JSON.stringify(historico(env, uidA)), antes);
});

test("MCP ciclo_perfil_atualizar: eraErro corrige o histórico; sem ele preserva; a conta B não muda", async () => {
  const { env, a, uidA, uidB } = await duasContas();
  const t = await call(env, "POST", "/api/account/tokens", { headers: { Cookie: a.cookie }, body: { label: "teste" } });
  const tool = async (args: Record<string, unknown>) => {
    const r = await mcp(env, t.data.token, "ciclo_perfil_atualizar", args);
    assert.equal(r.status, 200, r.text);
    assert.ok(!r.data.result.isError, r.data.result.content[0].text);
  };
  const antesB = JSON.stringify(historico(env, uidB));
  await tool({ perfil: { weightKg: 88 } });
  assert.deepEqual(historico(env, uidA).map((p: any) => p.weightKg), [68, 90, 88]);
  await tool({ perfil: { weightKg: 72 }, eraErro: true });
  assert.deepEqual(historico(env, uidA).map((p: any) => p.weightKg), [68, 90, 72, 72], "só o valor que acabou de ser corrigido (88)");
  assert.equal(JSON.stringify(historico(env, uidB)), antesB);
});

test("toda tabela de USER_TABLES tem decisão no export: sai (SELECT por user_id) ou é segredo, com motivo", () => {
  assert.deepEqual(Object.keys(EXPORT_TABELAS).sort(), [...USER_TABLES].sort(), "tabela nova em USER_TABLES: decida em EXPORT_TABELAS (db.ts)");
  for (const [t, d] of Object.entries(EXPORT_TABELAS) as [string, { sql?: string; segredo?: string }][]) {
    if (d.sql) {
      assert.match(d.sql, new RegExp(`\\bFROM ${t}\\b`), t);
      assert.match(d.sql, /\?1/, `${t}: sem filtro pela conta`);
      // coluna secreta nunca entra no SELECT (o `hash` de consent é o do texto aceito, público)
      assert.doesNotMatch(d.sql, /\b(id_hash|code_hash|token_hash|refresh_hash|secret_hash|ip_hash|ciphertext|iv|dek_cifrada|public_key|p256dh|auth|endpoint|challenge|code_challenge)\b|SELECT \*/, `${t}: coluna secreta`);
      if (t !== "consent") assert.doesNotMatch(d.sql, /\bhash\b/, `${t}: coluna secreta`);
    } else assert.ok((d.segredo ?? "").length > 10, `${t}: segredo sem motivo`);
  }
});

test("export: aceites com versão e hash, histórico, toda tabela não secreta, medição detalhada só da própria conta; nenhum segredo", async () => {
  const { env, a, uidA, uidB } = await duasContas();
  const db = env.DB.raw, now = Date.now();
  // uma linha em cada tabela que faltava, das duas contas; os segredos levam um canário
  for (const [uid, m] of [[uidA, "da-ana"], [uidB, "da-bia"]] as const) {
    db.prepare("INSERT INTO push_subscription (user_id, endpoint, p256dh, auth, created_at) VALUES (?, ?, ?, ?, ?)").run(uid, `https://push.exemplo/SEGREDO-${m}`, `SEGREDO-p256dh-${m}`, `SEGREDO-auth-${m}`, now);
    db.prepare("INSERT INTO rest_timer (user_id, session_id, fire_at) VALUES (?, ?, ?)").run(uid, `sessao-${m}`, now);
    db.prepare("INSERT INTO rate_limit (user_id, bucket, window_start, count) VALUES (?, ?, ?, 1)").run(uid, `balde-${m}`, now);
    db.prepare("INSERT INTO busca (texto, user_id, fonte, ref, date) VALUES (?, ?, 'memoria', ?, '2026-12-22')").run(`texto ${m}`, uid, `ref-${m}`);
  }
  const p = await pseudonimoDe("ciclo-uso-dev", uidA), pb = await pseudonimoDe("ciclo-uso-dev", uidB);
  db.prepare("INSERT INTO uso_detalhado (pseudonimo, dia, tela, contagem, segundos) VALUES (?, '2026-12-20', 'hoje', 3, 40)").run(p);
  db.prepare("INSERT INTO uso_detalhado (pseudonimo, dia, tela, contagem, segundos) VALUES (?, '2026-12-20', 'comida', 9, 90)").run(pb);
  // o hash só existe para texto publicado (nos testes não há): uma linha com hash confere que ele sai
  const HASH = "ab".repeat(32);
  db.prepare("INSERT INTO consent (user_id, doc, versao, aceito_em, hash, acao, controle) VALUES (?, 'privacidade', 'v-teste', ?, ?, 'aceito', 'privacidade')").run(uidA, now, HASH);
  const r = await call(env, "GET", "/api/account/export", { headers: { Cookie: a.cookie } });
  assert.equal(r.status, 200, r.text);
  for (const [t, d] of Object.entries(EXPORT_TABELAS)) assert.equal(t in r.data, "sql" in d, t);
  assert.ok(r.data.consent.length >= 2);
  for (const c of r.data.consent) assert.ok(c.item && c.versao && "hash" in c && c.acao && c.aceito_em_utc, JSON.stringify(c));
  assert.equal(r.data.consent.find((c: any) => c.versao === "v-teste").hash, HASH);
  assert.ok(r.data.profile_history.length >= 2);
  assert.deepEqual(r.data.medicao_detalhada, [{ dia: "2026-12-20", tela: "hoje", contagem: 3, segundos: 40 }]);
  assert.equal(r.data.rest_timer[0].session_id, "sessao-da-ana");
  assert.equal(r.data.rate_limit.some((x: any) => x.bucket === "balde-da-ana"), true);
  assert.equal(r.data.busca.some((x: any) => x.texto === "texto da-ana"), true);
  assert.deepEqual(r.data.push_subscription, [{ created_at: now }]);
  for (const s of ["SEGREDO", "da-bia", uidB, p, pb, "ciclo-uso-dev"]) assert.ok(!r.text.includes(s), `vazou: ${s}`);
  // o que o banco guarda como segredo (hashes, chaves) não aparece
  for (const [t, col] of [["sessions", "id_hash"], ["passkeys", "public_key"], ["recovery_codes", "code_hash"]] as const) {
    for (const row of db.prepare(`SELECT ${col} AS v FROM ${t} WHERE user_id = ?`).all(uidA) as { v: unknown }[]) assert.ok(!r.text.includes(String(row.v)), `${t}.${col}`);
  }
});

test("docs/export.md descreve toda chave do export", async () => {
  const { env, a } = await duasContas();
  const r = await call(env, "GET", "/api/account/export", { headers: { Cookie: a.cookie } });
  const doc = readFileSync(new URL("../../../docs/export.md", import.meta.url), "utf8");
  for (const k of Object.keys(r.data)) assert.ok(doc.includes(`\`${k}\``), `falta em docs/export.md: ${k}`);
});
