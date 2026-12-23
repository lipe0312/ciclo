// #285 Acompanhamento da #202: a trava global de 95% vale mesmo com uploads simultâneos (reserva atômica no batch do upload),
// o contador de escritas não diverge do que foi guardado, e /api/transcribe só soma quando aceito. Tudo fictício.
import assert from "node:assert/strict";
import { after, test } from "node:test";
import { diaUtc, nivelGlobal } from "@ciclo/core";
import { newMcpToken } from "../src/auth.ts";
import { ESCRITAS_TRAVA, R2_BYTES_TRAVA } from "../src/limites.ts";
import { contaPorConvite, dono, envConta } from "./conta-helpers.ts";
import { autorizarEnvios, call } from "./fakes.ts";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]);
const audio = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
const mb = 1024 ** 2;
// Relógio preso ao meio-dia UTC (andando a partir dali): o dia do contador não vira no meio do teste à meia-noite UTC.
const relogio = Date.now, inicio = relogio(), d0 = new Date(inicio);
const meioDia = Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate(), 12);
Date.now = () => meioDia + (relogio() - inicio);
after(() => { Date.now = relogio; });
const hoje = () => diaUtc(Date.now());
/** Barreira no R2 falso: os dois envios só gravam depois que ambos passaram da leitura da cota (força a corrida de verdade). */
function barreiraNoR2(env: any) {
  const put = env.MEDIA.put, chegaram: (() => void)[] = [];
  env.MEDIA.put = async (...a: unknown[]) => {
    await new Promise<void>((ok) => { chegaram.push(ok); if (chegaram.length === 2) chegaram.forEach((f) => f()); });
    return put(...a);
  };
  return () => { env.MEDIA.put = put; };
}

async function cenario(nome = "Rui Fictício") {
  const env = autorizarEnvios(envConta()), d = await dono(env);
  const a = await contaPorConvite(env, d.cookie, nome);
  const uso = () => env.DB.raw.prepare("SELECT escritas FROM uso_dia WHERE dia = ?").get(hoje())?.escritas ?? 0;
  const setUso = (n: number) => env.DB.raw.prepare("INSERT INTO uso_dia (dia, escritas) VALUES (?1, ?2) ON CONFLICT(dia) DO UPDATE SET escritas = ?2").run(hoje(), n);
  const midias = () => env.DB.raw.prepare("SELECT COUNT(*) AS n FROM media").get().n as number;
  const upload = (user = a.cookie) => call(env, "POST", "/api/media", { user, raw: png, ct: "image/png" });
  const transcrever = (o: { raw?: Uint8Array; ct?: string } = {}) => call(env, "POST", "/api/transcribe", { user: a.cookie, raw: o.raw ?? audio, ct: o.ct ?? "audio/webm" });
  return { env, d, a, uso, setUso, midias, upload, transcrever };
}

test("o limite em escritas é exatamente onde o core começa a travar", () => {
  assert.equal(nivelGlobal({ escritasHoje: ESCRITAS_TRAVA, r2Bytes: 0 }).nivel, "trava");
  assert.notEqual(nivelGlobal({ escritasHoje: ESCRITAS_TRAVA - 1, r2Bytes: 0 }).nivel, "trava");
});

test("dois uploads simultâneos na borda da trava: só um passa e o contador para em 95%", async () => {
  const c = await cenario();
  c.setUso(ESCRITAS_TRAVA - 1); // 9.499: a leitura inicial libera os dois
  const solta = barreiraNoR2(c.env);
  const juntos = await Promise.all([c.upload(), c.upload()]);
  solta();
  assert.deepEqual(juntos.map((r) => r.status).sort(), [201, 429]);
  assert.equal(juntos.find((r) => r.status === 429)!.data.code, "cota_global");
  assert.equal(c.uso(), ESCRITAS_TRAVA, "nunca passa de 9.500");
  assert.equal(c.midias(), 1);
  assert.equal(c.env.MEDIA.m.size, 1, "o arquivo do recusado sai do R2");
  const depois = await c.upload();
  assert.equal(depois.status, 429); assert.equal(depois.data.code, "cota_global");
  assert.equal(c.uso(), ESCRITAS_TRAVA);
});

test("dois uploads simultâneos na borda da trava de bytes: só cabe um, e o recusado é cota_global", async () => {
  const c = await cenario();
  const b = await contaPorConvite(c.env, c.d.cookie, "Nina Fictícia");
  assert.equal((await c.upload(b.cookie)).status, 201);
  // a outra conta ocupa o R2 até faltar exatamente um envio para a trava (a cota da conta desta não entra)
  c.env.DB.raw.prepare("UPDATE media SET bytes = ?").run(R2_BYTES_TRAVA - png.length);
  const antes = c.uso();
  const solta = barreiraNoR2(c.env);
  const juntos = await Promise.all([c.upload(), c.upload()]);
  solta();
  assert.deepEqual(juntos.map((r) => r.status).sort(), [201, 429]);
  assert.equal(juntos.find((r) => r.status === 429)!.data.code, "cota_global");
  assert.equal(c.env.DB.raw.prepare("SELECT SUM(bytes) AS n FROM media").get().n, R2_BYTES_TRAVA, "nunca passa da trava");
  assert.equal(c.uso(), antes + 1);
  assert.equal(c.env.MEDIA.m.size, 2, "o arquivo do recusado sai do R2");
  // borda: faltam 4 bytes e o envio tem 8 → recusa (SUM + tamanho ≤ trava). Outra conta apaga mídia logo depois do batch
  // (lixeira/purga no intervalo): o código vem do que a reserva recusou, então segue cota_global, não cota_conta.
  const daOutra = c.env.DB.raw.prepare("SELECT id FROM media WHERE bytes > ?").get(png.length).id;
  c.env.DB.raw.prepare("UPDATE media SET bytes = ? WHERE id = ?").run(R2_BYTES_TRAVA - 4 - png.length, daOutra); // total = trava − 4
  const batch = c.env.DB.batch;
  c.env.DB.batch = async (st: unknown[]) => { const r = await batch(st); c.env.DB.raw.prepare("DELETE FROM media WHERE id = ?").run(daOutra); return r; };
  const borda = await c.upload();
  c.env.DB.batch = batch;
  assert.equal(borda.status, 429); assert.equal(borda.data.code, "cota_global");
});

test("upload aceito soma 1 e só 1 (API e MCP); recusado do dono não soma", async () => {
  const c = await cenario();
  const antes = c.uso();
  assert.equal((await c.upload()).status, 201);
  assert.equal(c.uso(), antes + 1);
  const uidA = c.env.DB.raw.prepare("SELECT id FROM user WHERE role = 'user' LIMIT 1").get().id;
  const tok = await newMcpToken();
  c.env.DB.raw.prepare("INSERT INTO mcp_token (id, user_id, hash, label, created_at, escopo) VALUES (?, ?, ?, 'x', ?, 'ler escrever')").run(tok.id, uidA, tok.hash, Date.now());
  assert.equal((await call(c.env, "POST", "/mcp/media", { bearer: tok.token, raw: png, ct: "image/png" })).status, 201);
  assert.equal(c.uso(), antes + 2);
  assert.equal((await c.upload(c.d.cookie)).status, 403, "#234 a conta de administração não sobe mídia");
  assert.equal(c.uso(), antes + 2);
});

test("upload com 5xx não soma: falha no R2 ou no batch desfaz tudo (sem mídia, sem arquivo, sem contador)", async () => {
  const c = await cenario();
  const antes = c.uso();
  const put = c.env.MEDIA.put;
  c.env.MEDIA.put = async () => null;
  assert.equal((await c.upload()).status, 500);
  c.env.MEDIA.put = put;
  assert.equal(c.uso(), antes);
  // o contador falha dentro do batch: a mídia não fica guardada sem a escrita contada (nem o contrário)
  c.env.DB.raw.exec("CREATE TRIGGER uso_falha BEFORE UPDATE OF escritas ON uso_dia BEGIN SELECT RAISE(ABORT, 'falha simulada'); END");
  c.env.DB.raw.exec("CREATE TRIGGER uso_falha_ins BEFORE INSERT ON uso_dia WHEN NEW.escritas > 0 BEGIN SELECT RAISE(ABORT, 'falha simulada'); END");
  const r = await c.upload();
  assert.equal(r.status, 500);
  c.env.DB.raw.exec("DROP TRIGGER uso_falha"); c.env.DB.raw.exec("DROP TRIGGER uso_falha_ins");
  assert.equal(c.uso(), antes);
  assert.equal(c.midias(), 0);
  assert.equal(c.env.MEDIA.m.size, 0);
  assert.equal((await c.upload()).status, 201);
  assert.equal(c.uso(), antes + 1);
});

test("isolamento: a cota cheia de outra conta não trava a reserva desta, e o contador soma só o aceito", async () => {
  const c = await cenario("Lia Fictícia");
  const b = await contaPorConvite(c.env, c.d.cookie, "Téo Fictício");
  assert.equal((await c.upload(b.cookie)).status, 201);
  const uidB = c.env.DB.raw.prepare("SELECT user_id FROM media LIMIT 1").get().user_id;
  c.env.DB.raw.prepare("UPDATE media SET bytes = ? WHERE user_id = ?").run(151 * mb, uidB);
  const antes = c.uso();
  const negada = await c.upload(b.cookie);
  assert.equal(negada.status, 429); assert.equal(negada.data.code, "cota_conta");
  assert.equal(c.uso(), antes);
  assert.equal((await c.upload()).status, 201, "a soma de bytes da reserva é só da conta");
  assert.equal(c.uso(), antes + 1);
});

test("/api/transcribe: recusado não soma; aceito soma 1 e só 1", async () => {
  const c = await cenario();
  const antes = c.uso();
  assert.equal((await c.transcrever({ ct: "image/png" })).status, 415);
  assert.equal((await c.transcrever({ raw: new Uint8Array(0) })).status, 400);
  const run = c.env.AI.run;
  c.env.AI.run = async () => { throw new Error("fora"); };
  assert.equal((await c.transcrever()).status, 502);
  c.env.AI.run = run;
  assert.equal(c.uso(), antes, "recusas e falha do modelo não somam");
  const ok = await c.transcrever();
  assert.equal(ok.status, 200); assert.equal(ok.data.engine, "whisper");
  assert.equal(c.uso(), antes + 1);
});
