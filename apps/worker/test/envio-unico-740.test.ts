// #740 Envio único no servidor (ADR-0026): o reenvio com a mesma chave não grava de novo, a chave vale só na conta dela, chave com outro
// conteúdo é recusada, falha no meio não deixa chave sem registro e a tabela não guarda o corpo. Contas e dados fictícios.
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { ENVIO_VALIDADE_MS, ROTAS_COM_CHAVE } from "@ciclo/core/envio-unico";
import { routeSignatures } from "../src/api.ts";
import { jaEnviado, lerEnvio, purgeEnvios } from "../src/envio-unico.ts";
import { uploadMedia } from "../src/api.ts";
import { impressaoDoEnvio, resumoSha256 } from "@ciclo/core/envio-unico";
import { EQUIPMENT } from "@ciclo/core";
import { call, makeEnv } from "./fakes.ts";

const DIA = "2026-01-05", K = "chave-ficticia-000001", K2 = "chave-ficticia-000002";
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]);
const n = (env: any, t: string, u = "ana") => env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = (SELECT id FROM user WHERE email LIKE ?)`).get(`%${u}%`).n as number;
const manda = (env: any, path: string, body: unknown, chave: string | null = K, user = "ana", method = "POST") =>
  call(env, method, path, { user, body, headers: chave ? { "X-Ciclo-Envio": chave } : {} });
async function comErroMudo<T>(f: () => Promise<T>) { const o = console.error; console.error = () => {}; try { return await f(); } finally { console.error = o; } }

const CRIA: [string, string, unknown][] = [
  ["/api/food", "food_log", { date: DIA, text: "arroz e feijão", meal: "almoco" }],
  ["/api/food", "food_log", { date: DIA, bebida: true, text: "suco fictício", meal: "almoco" }],
  ["/api/cardio", "cardio_log", { date: DIA, type: "Walking_Outdoor", minutes: 20, intensity: "zona2" }],
  ["/api/pains", "pain", { region: "lombar", intensity: 1 }],
  ["/api/inbox", "inbox", { text: "pedido fictício", date: DIA }],
  ["/api/meal-templates", "meal_template", { name: "Marmita", text: "arroz e frango" }],
  ["/api/claude/memoria", "claude_memory", { fato: "prefere treinar cedo" }],
];

test("resposta perdida e reenvio: um único registro, com o mesmo id", async () => {
  for (const [path, tabela, body] of CRIA) {
    const env = makeEnv(), a = await manda(env, path, body), antes = n(env, tabela), b = await manda(env, path, body);
    assert.ok(a.status < 300, `${path} ${a.text}`); assert.equal(b.status, 200, path);
    assert.equal(n(env, tabela), antes, path);
    assert.equal(b.data.id, a.data.id, path); assert.equal(b.data.repetido, true);
  }
});

test("água soma uma vez só; sem chave (app antigo) segue como antes; chave nova soma de novo", async () => {
  const env = makeEnv(), agua = (c: string | null) => manda(env, `/api/checkout/${DIA}/agua`, { deltaMl: 250 }, c);
  const ml = () => env.DB.raw.prepare("SELECT water_ml AS n FROM checkout").get().n;
  await agua(K); await agua(K); assert.equal(ml(), 250);
  await agua(K2); assert.equal(ml(), 500);
  await agua(null); await agua(null); assert.equal(ml(), 1000);
});

test("dois envios ao mesmo tempo com a mesma chave: um grava, o outro recebe o mesmo resultado", async () => {
  const env = makeEnv();
  await call(env, "GET", "/api/account", { user: "ana" });
  const rs = await Promise.all([1, 2, 3].map(() => manda(env, "/api/food", CRIA[0]![2])));
  assert.ok(rs.every((r) => r.status < 300), rs.map((r) => r.text).join());
  assert.equal(n(env, "food_log"), 1); assert.equal(new Set(rs.map((r) => r.data.id)).size, 1);
});

test("a mesma chave em outra conta é outra ação (isolamento por user_id)", async () => {
  const env = makeEnv();
  const a = await manda(env, "/api/food", CRIA[0]![2]), b = await manda(env, "/api/food", CRIA[0]![2], K, "bia");
  assert.equal(b.status, 201); assert.notEqual(b.data.id, a.data.id); assert.ok(!b.text.includes(a.data.id));
  assert.deepEqual([n(env, "food_log"), n(env, "food_log", "bia")], [1, 1]);
});

test("mesma chave com outro corpo ou outra rota: 422, nada gravado e nada trocado", async () => {
  const env = makeEnv();
  await manda(env, "/api/food", { date: DIA, text: "arroz" });
  for (const r of [await manda(env, "/api/food", { date: DIA, text: "feijão" }), await manda(env, "/api/inbox", { text: "outro" })]) {
    assert.equal(r.status, 422); assert.equal(r.data.code, "chave_reusada");
  }
  assert.equal(n(env, "food_log"), 1);
  assert.equal((await manda(env, "/api/food", { date: DIA, text: "pão" }, "x y")).status, 400, "chave fora do formato");
  assert.equal(n(env, "food_log"), 1);
});

test("falha antes de gravar não gasta a chave: o reenvio grava", async () => {
  const env = makeEnv();
  await call(env, "GET", "/api/account", { user: "ana" });
  env.DB.raw.exec("CREATE TRIGGER quebra BEFORE INSERT ON food_log BEGIN SELECT RAISE(ABORT, 'falha fictícia'); END;");
  assert.equal((await comErroMudo(() => manda(env, "/api/food", CRIA[0]![2]))).status, 500);
  assert.equal(n(env, "envio_unico"), 0);
  env.DB.raw.exec("DROP TRIGGER quebra;");
  assert.equal((await manda(env, "/api/food", CRIA[0]![2])).status, 201); assert.equal(n(env, "food_log"), 1);
  // recusado (corpo inválido) também não gasta
  assert.equal((await manda(env, "/api/food", { date: "x" }, K2)).status, 400);
  assert.equal((await manda(env, "/api/food", CRIA[0]![2], K2)).status, 201);
});

test("limite de refeições salvas cheio: a recusa não vira 'já enviado' no reenvio", async () => {
  const env = makeEnv();
  for (let i = 0; i < 20; i++) await manda(env, "/api/meal-templates", { name: `R${i}`, text: "arroz" }, `chave-ficticia-lote-${i}`);
  for (let i = 0; i < 2; i++) assert.equal((await manda(env, "/api/meal-templates", { name: "a mais", text: "arroz" })).status, 409);
});

test("foto: reenvio não duplica linha nem arquivo; apagada, a mesma foto pode ser enviada de novo; em outra conta, à parte", async () => {
  const env = makeEnv(), sobe = (user = "ana") => call(env, "POST", "/api/media?exerciseId=Pushups", { user, raw: png, ct: "image/png", headers: { "X-Ciclo-Envio": K } });
  const a = await sobe(), b = await sobe();
  assert.equal(a.status, 201); assert.equal(b.data.id, a.data.id); assert.equal(n(env, "media"), 1); assert.equal(env.MEDIA.m.size, 1);
  assert.equal((await sobe("bia")).status, 201); assert.equal(n(env, "media", "bia"), 1);
  env.DB.raw.prepare("UPDATE media SET deleted_at = 1 WHERE id = ?").run(a.data.id);
  const c = await sobe(); assert.equal(c.status, 201); assert.notEqual(c.data.id, a.data.id);
});

test("foto: a mesma chave com outra foto do mesmo tipo e tamanho não devolve o id da primeira", async () => {
  const env = makeEnv(), tres = (fim: number) => new Uint8Array([...png, fim]);
  const sobe = (raw: Uint8Array) => call(env, "POST", "/api/media?exerciseId=Pushups", { user: "ana", raw, ct: "image/png", headers: { "X-Ciclo-Envio": K } });
  const a = await sobe(tres(1)), b = await sobe(tres(2));
  assert.equal(a.status, 201); assert.equal(b.status, 422); assert.equal(b.data.code, "chave_reusada"); assert.ok(!b.text.includes(a.data.id));
  assert.equal(n(env, "media"), 1); assert.equal(env.MEDIA.m.size, 1);
  assert.equal((await sobe(tres(1))).data.id, a.data.id, "a mesma foto segue reconhecida");
});

test("fotos diferentes ao mesmo tempo com a mesma chave: uma entra, a outra é recusada", async () => {
  const env = makeEnv(); await call(env, "GET", "/api/account", { user: "ana" });
  const rs = await comErroMudo(() => Promise.all([1, 2].map((x) => call(env, "POST", "/api/media?exerciseId=Pushups", { user: "ana", raw: new Uint8Array([...png, x]), ct: "image/png", headers: { "X-Ciclo-Envio": K } }))));
  assert.deepEqual(rs.map((r) => r.status).sort(), [201, 422]); assert.equal(n(env, "media"), 1); assert.equal(env.MEDIA.m.size, 1);
});

test("edição do treino: reenviar não aplica duas vezes", async () => {
  const env = makeEnv(), D = "2026-11-05", c = async (m: string, p: string, b: unknown) => { const r = await manda(env, p, b, null, "ana", m); assert.ok(r.status < 300, r.text); return r.data; };
  await c("PUT", "/api/profile", { data: { level: 1, priorities: ["ombro"], minutes: 60, daysTarget: 4, prefs: {}, pinned: {}, avoid: [] } });
  await c("PUT", "/api/gyms/acad1", { name: "Academia fictícia", equipment: EQUIPMENT.map((e) => e.id) });
  const { plan } = await c("POST", "/api/plan-day", { date: D, daysLeft: 3 });
  await c("PUT", `/api/day-plan/${D}`, { plan, gymId: "acad1" });
  const salvo = () => env.DB.raw.prepare("SELECT plan FROM day_plan WHERE date = ?").get(D).plan, edita = () => manda(env, "/api/plan-edits", { date: D, edit: { index: 0, sets: 2 } });
  const a = await edita(); assert.equal(a.status, 200, a.text); assert.equal(n(env, "plan_edit"), 1); assert.equal(JSON.parse(salvo()).items[0].sets, 2);
  // outro aparelho mexeu depois: o reenvio não pode desfazer
  env.DB.raw.prepare("UPDATE day_plan SET plan = json_set(plan, '$.items[0].sets', 4) WHERE date = ?").run(D);
  const depois = salvo(), b = await edita();
  assert.equal(b.status, 200, b.text); assert.equal(b.data.repetido, true); assert.equal(n(env, "plan_edit"), 1); assert.equal(salvo(), depois);
});

test("rotas já idempotentes: série, sessão, check-in, recap e fim repetidos dão um registro", async () => {
  const env = makeEnv(), S = "0b9f3a52-1111-4222-8333-944444444444";
  const duas = async (m: string, p: string, b: unknown) => { for (let i = 0; i < 2; i++) { const r = await manda(env, p, b, null, "ana", m); assert.ok(r.status < 300, `${p} ${r.text}`); } };
  const hoje = new Date().toISOString().slice(0, 10);
  await duas("POST", "/api/sessions", { id: S, date: hoje, plan: { name: "Treino A", items: [] }, startedAt: Date.now() });
  await duas("POST", `/api/sessions/${S}/sets`, { exerciseId: "Pushups", muscle: "peito", setNo: 1, kg: null, reps: 10 });
  await duas("PUT", `/api/checkin/${DIA}`, { sleepH: 7, energy: 3, soreness: 1, stress: 2, food: 0 });
  await duas("POST", "/api/diario/recap", { from: DIA, to: DIA, dias: [], refeicoes: [{ date: DIA, meal: "almoco", text: "arroz e feijão" }] });
  await duas("POST", `/api/sessions/${S}/finish`, { feedback: {} });
  for (const t of ["session", "set_log", "checkin", "food_log"]) assert.equal(n(env, t), 1, t);
});

test("a tabela não guarda o corpo; o export traz só o que é da pessoa; a limpeza apaga a chave vencida e só ela", async () => {
  const env = makeEnv();
  await manda(env, "/api/food", { date: DIA, text: "arroz secreto" }); await manda(env, "/api/food", { date: DIA, text: "outro" }, K2);
  const chaves = () => env.DB.raw.prepare("SELECT chave FROM envio_unico").all().map((r: any) => r.chave) as string[];
  assert.doesNotMatch(JSON.stringify(env.DB.raw.prepare("SELECT * FROM envio_unico").all()), /arroz|secreto|chave-ficticia/, "nem o corpo nem a chave como veio");
  for (const x of chaves()) assert.match(x, /^[0-9a-f]{64}$/);
  await manda(env, "/api/food", { date: DIA, text: "arroz secreto" }, K, "bia"); assert.equal(new Set(chaves()).size, 3, "a mesma chave em outra conta não se liga a esta");
  env.DB.raw.exec("DELETE FROM envio_unico WHERE user_id = (SELECT id FROM user WHERE email LIKE '%bia%')");
  const ex = (await call(env, "GET", "/api/account/export", { user: "ana" })).data;
  assert.equal(ex.envio_unico.length, 2); assert.equal("impressao" in ex.envio_unico[0], false);
  const [velha, nova] = chaves();
  env.DB.raw.prepare("UPDATE envio_unico SET criado_em = ? WHERE chave = ?").run(Date.now() - ENVIO_VALIDADE_MS - 1, velha);
  await purgeEnvios(env, Date.now());
  assert.deepEqual(chaves(), [nova]);
});

// Inventário: toda escrita que o app manda pela fila (send/enfileirar) ou tem chave, ou está aqui com o motivo de já ser idempotente.
const JA_UNICA: Record<string, string> = {
  "PUT|PATCH|DELETE": "grava ou apaga por id, dia ou estado: repetir dá no mesmo",
  "POST /api/sessions": "id do aparelho", "POST /api/sessions/:id/sets": "sessão + exercício + número da série", "POST /api/sessions/:id/skip": "sessão + exercício",
  "POST /api/sessions/:id/finish": "só fecha a aberta", "POST /api/pains/:id/resolve": "estado", "POST /api/inbox/:id/status": "estado",
  "POST /api/diario/recap": "por dia; relato só entra em refeição vazia",
};
test("toda escrita da fila tem chave ou é idempotente (rota nova na fila precisa decidir)", () => {
  const SRC = new URL("../../web/src/", import.meta.url), rotas = routeSignatures();
  const vistas = new Set<string>();
  for (const f of readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f)))
    for (const m of readFileSync(new URL(f, SRC), "utf8").matchAll(/\b(?:send(?:<[^;(]*?>)?|enfileirar)\(\s*"POST",\s*[`"]([^`"]+)[`"]/g)) {
      const p = m[1]!.replace(/\$\{[^}]*\}/g, "x");
      const r = rotas.find((x) => x.startsWith("POST ") && new RegExp("^" + x.slice(5).replace(/:\w+/g, "[^/]+") + "$").test(p));
      assert.ok(r, `${f}: ${p}`); vistas.add(r);
    }
  assert.ok(vistas.size >= 12, [...vistas].join());
  for (const r of vistas) assert.ok(ROTAS_COM_CHAVE.includes(r) !== r in JA_UNICA, r);
  for (const r of ROTAS_COM_CHAVE) assert.ok(rotas.includes(r), r);
});

test("reenvio de mídia: sem tamanho declarado, ou com tamanho falso, o corpo não é lido sem limite", async () => {
  const env = makeEnv(), a = await call(env, "POST", "/api/media?exerciseId=Pushups", { user: "ana", raw: png, ct: "image/png", headers: { "X-Ciclo-Envio": K } });
  assert.equal(a.status, 201);
  const uid = env.DB.raw.prepare("SELECT user_id FROM envio_unico").get().user_id as string, MB = 2 ** 20;
  const pedido = (len: string | null) => {
    const x = { lidos: 0, req: null as unknown as Request };
    const body = new ReadableStream({ pull(c) { if (x.lidos >= 40 * MB) return c.close(); x.lidos += MB; const b = new Uint8Array(MB); b.set(png); c.enqueue(b); } }, { highWaterMark: 0 });
    x.req = new Request("https://x.test/api/media?exerciseId=Pushups", { method: "POST", body, duplex: "half", headers: { "Content-Type": "image/png", "X-Ciclo-Envio": K, ...(len === null ? {} : { "Content-Length": len }) } } as RequestInit);
    return x;
  };
  for (const len of [null, "0", "abc", "-5", "1e3", "", String(21 * MB)]) {
    const x = pedido(len); assert.equal(await jaEnviado(x.req, env as any, uid, (await lerEnvio(x.req, uid, "POST /api/media"))!), null, `${len}`); assert.equal(x.lidos, 0, `Content-Length ${len}`);
    await assert.rejects(uploadMedia(x.req, env as any, uid), (e: any) => e.status === 413, `${len}`); assert.equal(x.lidos, 0, `envio novo com Content-Length ${len}`);
  }
  // menor que o corpo de verdade: para assim que passa do declarado
  for (const ler of [async (r: Request) => jaEnviado(r, env as any, uid, (await lerEnvio(r, uid, "POST /api/media"))!), (r: Request) => uploadMedia(r, env as any, uid)]) {
    const x = pedido("8"); await assert.rejects(ler(x.req), (e: any) => e.status === 413); assert.ok(x.lidos <= 2 * MB, `${x.lidos / MB} MB lidos`);
  }
  assert.equal(n(env, "media"), 1);
});

test("a linha guardada não deixa adivinhar o registro: a conferência usa a chave crua, que não é gravada", async () => {
  const env = makeEnv(), body = { region: "lombar", intensity: 2 };
  await manda(env, "/api/pains", body); await call(env, "POST", "/api/media?exerciseId=Pushups", { user: "ana", raw: png, ct: "image/png", headers: { "X-Ciclo-Envio": K2 } });
  const linhas = env.DB.raw.prepare("SELECT * FROM envio_unico").all() as any[], foto = await resumoSha256(png);
  assert.equal(linhas.length, 2); assert.doesNotMatch(JSON.stringify(linhas), /chave-ficticia/);
  for (const l of linhas) for (const sal of [l.chave, l.user_id, l.ref, ""]) {
    assert.notEqual(await impressaoDoEnvio(sal, "POST /api/pains /api/pains", JSON.stringify(body)), l.impressao);
    assert.notEqual(await impressaoDoEnvio(sal, "POST /api/media /api/media?exerciseId=Pushups\nimage/png", foto), l.impressao);
  }
});
