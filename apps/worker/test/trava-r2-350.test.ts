// #350 Acompanhamento da #285: /api/transcribe reserva a escrita antes do provedor (trava de 95%), o total de bytes do R2
// vem de uma linha guardada (não do SUM de media a cada upload), e o catch do upload não perde erro nem apaga arquivo de
// mídia guardada; o que sobra no R2 sem linha fica marcado e o cron reconcilia. Tudo fictício.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { diaUtc } from "@ciclo/core";
import { ORFAOS, reconciliarOrfaos } from "../src/api.ts";
import { DIA_R2_TOTAL, ESCRITAS_TRAVA, R2_BYTES_TRAVA, purgeLimites, usoGlobal } from "../src/limites.ts";
import { contaPorConvite, dono, envConta } from "./conta-helpers.ts";
import { autorizarEnvios, call } from "./fakes.ts";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]);
const audio = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
// Relógio preso ao meio-dia UTC (andando a partir dali): o dia do contador não vira no meio do teste.
const relogio = Date.now, inicio = relogio(), d0 = new Date(inicio);
const meioDia = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate(), 12);
Date.now = () => meioDia + (relogio() - inicio);
after(() => { Date.now = relogio; });
const hoje = () => diaUtc(Date.now());

async function cenario(nome = "Rui Fictício") {
  const env = autorizarEnvios(envConta()), d = await dono(env);
  const a = await contaPorConvite(env, d.cookie, nome);
  const sql = env.DB.raw;
  const uso = () => sql.prepare("SELECT escritas FROM uso_dia WHERE dia = ?").get(hoje())?.escritas ?? 0;
  const setUso = (n: number) => sql.prepare("INSERT INTO uso_dia (dia, escritas) VALUES (?1, ?2) ON CONFLICT(dia) DO UPDATE SET escritas = ?2").run(hoje(), n);
  const total = () => sql.prepare("SELECT r2_bytes FROM uso_dia WHERE dia = ?").get(DIA_R2_TOTAL)?.r2_bytes as number | undefined;
  const setTotal = (n: number) => sql.prepare("INSERT INTO uso_dia (dia, r2_bytes) VALUES (?1, ?2) ON CONFLICT(dia) DO UPDATE SET r2_bytes = ?2").run(DIA_R2_TOTAL, n);
  const midias = () => sql.prepare("SELECT COUNT(*) AS n FROM media").get().n as number;
  const upload = (user = a.cookie) => call(env, "POST", "/api/media", { user, raw: png, ct: "image/png" });
  const transcrever = () => call(env, "POST", "/api/transcribe", { user: a.cookie, raw: audio, ct: "audio/webm" });
  return { env, d, a, sql, uso, setUso, total, setTotal, midias, upload, transcrever };
}
/** Captura console.error durante `f` (para conferir que nenhum log leva chave, conta ou conteúdo). */
async function comLog<T>(f: () => Promise<T>): Promise<{ r: T; log: string }> {
  const orig = console.error, linhas: string[] = [];
  console.error = (...a: unknown[]) => { linhas.push(a.map(String).join(" ")); };
  try { return { r: await f(), log: linhas.join("\n") }; } finally { console.error = orig; }
}

// ---- 1. transcrição na trava ----
test("transcrição e upload na borda da trava: a transcrição reserva antes do provedor e o upload é recusado (nunca 9.501)", async () => {
  const c = await cenario();
  c.setUso(ESCRITAS_TRAVA - 1); // 9.499: sobra uma vaga
  let noProvedor!: () => void, solta!: () => void;
  const chegou = new Promise<void>((ok) => { noProvedor = ok; }), liberado = new Promise<void>((ok) => { solta = ok; });
  c.env.AI.run = async () => { noProvedor(); await liberado; return { text: "ok" }; };
  const t = c.transcrever();
  await chegou; // a transcrição está no provedor; o upload chega agora
  const u = await c.upload();
  solta();
  const tr = await t;
  assert.equal(tr.status, 200);
  assert.equal(u.status, 429); assert.equal(u.data.code, "cota_global");
  assert.equal(c.uso(), ESCRITAS_TRAVA, "nunca passa de 9.500");
  assert.equal(c.midias(), 0);
  assert.equal(c.env.MEDIA.m.size, 0, "o arquivo do recusado sai do R2");
});

test("duas transcrições na borda: só uma chega ao provedor; na trava, 429 cota_global sem chamar o provedor", async () => {
  const c = await cenario();
  c.setUso(ESCRITAS_TRAVA - 1);
  let chamadas = 0;
  c.env.AI.run = async () => { chamadas++; await new Promise((ok) => setTimeout(ok, 5)); return { text: "ok" }; };
  const juntas = await Promise.all([c.transcrever(), c.transcrever()]);
  assert.deepEqual(juntas.map((r) => r.status).sort(), [200, 429]);
  assert.equal(juntas.find((r) => r.status === 429)!.data.code, "cota_global");
  assert.equal(chamadas, 1);
  assert.equal(c.uso(), ESCRITAS_TRAVA);
  // bytes do R2 na trava também param a transcrição (sem escrita contada)
  c.setUso(0); c.setTotal(R2_BYTES_TRAVA);
  const r = await c.transcrever();
  assert.equal(r.status, 429); assert.equal(r.data.code, "cota_global");
  assert.equal(chamadas, 1); assert.equal(c.uso(), 0);
});

// ---- 2. total de bytes guardado ----
test("o total de bytes do R2 vem da linha guardada: o upload soma nela, a trava a lê e o cron a refaz pela soma de media", async () => {
  const c = await cenario();
  assert.equal(c.total(), undefined, "antes do primeiro cron não há linha (cai na soma de media)");
  assert.equal((await c.upload()).status, 201);
  await purgeLimites(c.env as any);
  assert.equal(c.total(), png.length, "o cron grava a soma de media");
  assert.equal((await c.upload()).status, 201);
  assert.equal(c.total(), 2 * png.length, "o upload soma no próprio batch");
  // a linha manda (o SUM de media não roda): faltam 4 bytes no total guardado → o envio de 8 é recusado por cota_global
  c.setTotal(R2_BYTES_TRAVA - 4);
  const borda = await c.upload();
  assert.equal(borda.status, 429); assert.equal(borda.data.code, "cota_global");
  assert.equal((await usoGlobal(c.env as any)).nivel, "aviso");
  c.setTotal(R2_BYTES_TRAVA);
  assert.equal((await usoGlobal(c.env as any)).nivel, "trava");
  // apagar mídia não desconta na hora (erra para mais); o cron corrige
  await purgeLimites(c.env as any);
  assert.equal(c.total(), 2 * png.length);
  assert.equal((await c.upload()).status, 201);
  // a limpeza de dias velhos não apaga a linha do total
  await purgeLimites(c.env as any, Date.now() + 400 * 86_400_000);
  assert.equal(c.total(), 3 * png.length);
});

// ---- 3. falha ao apagar no catch ----
test("se apagar o arquivo falhar no catch, o erro original volta, o órfão fica marcado (log sem chave) e o cron reconcilia", async () => {
  const c = await cenario();
  c.setUso(ESCRITAS_TRAVA - 1); // o pré-cheque passa; depois do put o contador chega à trava e a reserva recusa no batch
  const put = c.env.MEDIA.put.bind(c.env.MEDIA);
  c.env.MEDIA.put = async (k: string, b: any, o?: any) => { const r = await put(k, b, o); if (!k.startsWith(ORFAOS)) c.setUso(ESCRITAS_TRAVA); return r; };
  const del = c.env.MEDIA.delete;
  c.env.MEDIA.delete = async () => { throw new Error("r2 fora"); };
  const { r, log } = await comLog(() => c.upload());
  c.env.MEDIA.delete = del; c.env.MEDIA.put = put;
  assert.equal(r.status, 429, "o erro original (cota_global) não vira 500"); assert.equal(r.data.code, "cota_global");
  const chaves = [...c.env.MEDIA.m.keys()];
  const arquivo = chaves.find((k) => !k.startsWith(ORFAOS))!;
  assert.ok(arquivo, "o arquivo ficou no R2");
  assert.ok(chaves.includes(ORFAOS + arquivo), "e ficou marcado para reconciliar");
  const uid = arquivo.split("/")[1];
  assert.ok(!log.includes(uid) && !log.includes(arquivo), "log sem conta nem chave");
  assert.equal(await reconciliarOrfaos(c.env as any), 1);
  assert.equal(c.env.MEDIA.m.size, 0, "arquivo e marcador saem");
});

// ---- 4. batch comitado e resposta perdida ----
test("batch comitado e resposta perdida: a linha existe, então o arquivo fica e o envio vale (201, contador +1 só)", async () => {
  const c = await cenario();
  const antes = c.uso();
  const batch = c.env.DB.batch;
  c.env.DB.batch = async (st: unknown[]) => { await batch(st); throw new Error("resposta perdida"); };
  const r = await c.upload();
  c.env.DB.batch = batch;
  assert.equal(r.status, 201);
  const row = c.sql.prepare("SELECT r2_key FROM media WHERE id = ?").get(r.data.id);
  assert.ok(row, "a linha existe");
  assert.ok(c.env.MEDIA.m.has(row.r2_key), "o arquivo não foi apagado");
  assert.equal(c.uso(), antes + 1);
  assert.equal(c.env.MEDIA.m.size, 1, "sem marcador de órfão");
});

// isolamento (reconciliação de órfãos e marcadores ao apagar a conta): test/isolation.test.ts

// ---- #358 item 5: o total de bytes do R2 cai na hora ao apagar de vez (lixeira de 30 dias e apagar a conta), sem esperar o cron ----
test("purgeTrash desconta os bytes do total na hora (e só os da mídia apagada)", async () => {
  const c = await cenario();
  c.setTotal(0); // a linha do total existe depois do primeiro cron
  assert.equal((await c.upload()).status, 201);
  assert.equal((await c.upload()).status, 201);
  assert.equal(c.total(), 2 * png.length);
  const m = c.sql.prepare("SELECT id FROM media ORDER BY created_at LIMIT 1").get().id as string;
  c.sql.prepare("UPDATE media SET deleted_at = ?1 WHERE id = ?2").run(Date.now() - 40 * 864e5, m);
  const { purgeTrash } = await import("../src/db.ts");
  assert.equal((await purgeTrash(c.env, Date.now())).media, 1);
  assert.equal(c.total(), png.length, "só a mídia purgada saiu do total");
  assert.equal(c.midias(), 1);
});

test("apagar a conta desconta só os bytes dela (tamanhos diferentes nas duas contas) e mantém a mídia da outra", async () => {
  const c = await cenario();
  c.setTotal(0);
  const b = await contaPorConvite(c.env, c.d.cookie, "Bia Fictícia");
  const grande = new Uint8Array([...png, ...new Uint8Array(24)]); // 32 bytes (A usa 8)
  assert.equal((await c.upload()).status, 201);
  assert.equal((await call(c.env, "POST", "/api/media", { user: b.cookie, raw: grande, ct: "image/png" })).status, 201);
  assert.equal(c.total(), png.length + grande.length);
  const uid = (await call(c.env, "GET", "/api/account", { user: c.a.cookie })).data.account.id as string;
  const { deleteAccount } = await import("../src/db.ts");
  assert.equal(await deleteAccount(c.env, uid), true);
  assert.equal(c.total(), grande.length, "ficam só os bytes da outra conta (os 32 de B)");
  assert.equal(c.midias(), 1, "a mídia da outra conta continua");
});

test("a dona com outras contas é recusada: deleteAccount devolve false e o total não muda", async () => {
  const c = await cenario();
  c.setTotal(0);
  const donaId = (await call(c.env, "GET", "/api/account", { user: c.d.cookie })).data.account.id as string;
  c.sql.prepare("INSERT INTO media (user_id, id, kind, r2_key, mime, bytes, created_at) VALUES (?1, 'm-dona', 'foto', 'u/x/m-dona', 'image/png', 50, 1)").run(donaId);
  c.setTotal(50);
  const { deleteAccount } = await import("../src/db.ts");
  assert.equal(await deleteAccount(c.env, donaId), false);
  assert.equal(c.total(), 50, "o total não muda");
  assert.equal(c.midias(), 1);
});
