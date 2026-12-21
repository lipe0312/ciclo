// #416 Porções de dor no Worker: a rota valida pela lista do core (68 ids: as 16 articulações de sempre + 26 porções × lado),
// recusa o que está fora dela, filtra por conta e o MCP anuncia a mesma lista. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { PAIN_REGIONS } from "@ciclo/core";
import { call, makeEnv, mcp } from "./fakes.ts";

const D = "2026-11-12";
const as = (env: any, user: string) => (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });
const abertas = (env: any, uid: string) => env.DB.raw.prepare("SELECT region, intensity FROM pain WHERE user_id = ?1 AND resolved_at IS NULL ORDER BY region").all(uid);

test("POST /api/pains aceita porção com lado (manguito-d) e os 16 ids antigos; recusa região fora da lista", async () => {
  const env = makeEnv(), c = as(env, "ana");
  for (const region of ["manguito-d", "panturrilha-e", "ombro_e", "lombar", "cervical"]) {
    const r = await c("POST", "/api/pains", { region, intensity: 2 });
    assert.ok(r.status < 300, `${region}: ${r.text}`);
  }
  for (const region of ["manguito", "manguito-x", "manguito_d", "ombro_esq", "mao-d", "pe-e", "fascia-plantar-d", "__proto__", "", 7, null]) {
    const r = await c("POST", "/api/pains", { region, intensity: 2 });
    assert.equal(r.status, 400, `${String(region)} deveria ser recusada (${r.status})`);
  }
  assert.equal((await c("POST", "/api/pains", { region: "manguito-d", intensity: 4 })).status, 400, "a escala continua 1 a 3");
  assert.equal((await c("POST", "/api/pains", { region: "manguito-d", intensity: 0 })).status, 400);
  const uid = env.DB.raw.prepare("SELECT user_id FROM pain LIMIT 1").get().user_id;
  assert.deepEqual(abertas(env, uid).map((x: any) => x.region), ["cervical", "lombar", "manguito-d", "ombro_e", "panturrilha-e"]);
});

test("toda região da lista do core é aceita pela rota (68), e registrar de novo atualiza a mesma dor aberta", async () => {
  const env = makeEnv(), c = as(env, "ana");
  assert.equal(PAIN_REGIONS.length, 68);
  for (const r of PAIN_REGIONS) assert.ok((await c("POST", "/api/pains", { region: r.id, intensity: 1 })).status < 300, r.id);
  const antes = (await c("GET", `/api/state?date=${D}`)).data.week.pains.find((p: any) => p.region === "manguito-d");
  const a = await c("POST", "/api/pains", { region: "manguito-d", intensity: 3 });
  assert.equal(a.data.id, antes.id, "a atualização mantém o mesmo id");
  const uid = env.DB.raw.prepare("SELECT user_id FROM pain LIMIT 1").get().user_id;
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM pain WHERE user_id = ?1 AND region = 'manguito-d'").get(uid).n, 1);
  assert.equal(env.DB.raw.prepare("SELECT intensity FROM pain WHERE id = ?1").get(a.data.id).intensity, 3);
});

test("a dor de uma porção da conta A não aparece na conta B", async () => {
  const env = makeEnv(), a = as(env, "ana"), b = as(env, "bia");
  await a("POST", "/api/pains", { region: "manguito-d", intensity: 2, context: "MARCA_A" });
  await b("POST", "/api/pains", { region: "joelho_d", intensity: 1 });
  const pa = (await a("GET", `/api/state?date=${D}`)).data.week.pains, pb = (await b("GET", `/api/state?date=${D}`)).data.week.pains;
  assert.deepEqual(pa.map((p: any) => p.region), ["manguito-d"]);
  assert.deepEqual(pb.map((p: any) => p.region), ["joelho_d"]);
  assert.ok(!JSON.stringify(pb).includes("MARCA_A"));
});

test("MCP ciclo_registrar_dor anuncia as 68 regiões e grava porção com lado; fora da lista é recusada", async () => {
  const env = makeEnv(), c = as(env, "ana");
  const tok = (await c("POST", "/api/account/tokens", { label: "t" })).data.token as string;
  const list = await call(env, "POST", "/mcp", { bearer: tok, body: { jsonrpc: "2.0", id: 1, method: "tools/list" } });
  const t = list.data.result.tools.find((x: any) => x.name === "ciclo_registrar_dor");
  assert.deepEqual(t.inputSchema.properties.region.enum, PAIN_REGIONS.map((r) => r.id));
  const ok = await mcp(env, tok, "ciclo_registrar_dor", { region: "isquio-d", intensity: 1 });
  assert.ok(ok.data.result.isError, "isquio-d não existe (a porção é posterior-d)");
  const bom = await mcp(env, tok, "ciclo_registrar_dor", { region: "posterior-d", intensity: 2 });
  assert.ok(!bom.data.result.isError, bom.text);
  const pains = (await c("GET", `/api/state?date=${D}`)).data.week.pains;
  assert.deepEqual(pains.map((p: any) => [p.region, p.intensity]), [["posterior-d", 2]]);
});
