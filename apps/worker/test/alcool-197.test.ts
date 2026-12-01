import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { consultaAlcool, diasAlcool } from "../src/alcool.ts";
import { saveRecap } from "../src/diario.ts";
import { call, fakeD1, makeEnv, mcp } from "./fakes.ts";

const seg = "2026-11-09", ter = "2026-11-10", qua = "2026-11-11", qui = "2026-11-12";
test("migration converte por conta, reaproveita o recap e preserva zero, NULL e kcal legadas sem volume", async () => {
  const migration = "0197_197_alcool_por_dia.sql";
  const DB = fakeD1(migration), db = DB.raw, env = makeEnv({ DB });
  for (const uid of ["ana", "bia"]) {
    db.prepare("INSERT INTO user (id,email,created_at) VALUES (?,?,1)").run(uid, uid + "@example.invalid");
  }
  const antigo = db.prepare("INSERT INTO checkout (user_id,date,alcohol_units,source,updated_at) VALUES (?,?,?,'app',1)");
  antigo.run("ana", seg, 2); antigo.run("ana", ter, 0); antigo.run("ana", qua, null); antigo.run("bia", seg, 3);
  const comida = db.prepare("INSERT INTO food_log (user_id,id,date,raw_text,kcal,source,created_at) VALUES (?,?,?,'fictício',?,'local',1)");
  comida.run("ana", "bebida-antiga", seg, 800); comida.run("ana", "bebida-sem-checkout", qui, 75);
  comida.run("ana", "refeicao", seg, 500);
  antigo.run("bia", ter, 4);
  comida.run("bia", "bebida-manual", ter, 87);
  db.prepare("UPDATE food_log SET manual=1, kcal_est=111, raw_text='ajuste manual' WHERE user_id=? AND id=?").run("bia", "bebida-manual");
  db.exec(readFileSync(new URL("../migrations/" + migration, import.meta.url), "utf8"));
  const linhas = db.prepare("SELECT date, bebida_ml, bebida_teor, kcal, bebida_estimada FROM food_log WHERE user_id=? AND bebida=1 ORDER BY date");
  assert.deepEqual(linhas.all("ana").map(Object.values), [[seg, 100, 40, 221, 1], [qui, null, null, 75, 1]]);
  assert.deepEqual(linhas.all("bia").map(Object.values), [[seg, 150, 40, 331, 1], [ter, null, null, 87, 0]]);
  assert.deepEqual(db.prepare("SELECT date,alcohol_yes FROM checkout WHERE user_id=? ORDER BY date").all("ana").map(Object.values), [[seg, 1], [ter, 0], [qua, null]]);
  assert.equal(db.prepare("SELECT kcal FROM food_log WHERE user_id=? AND id=?").get("ana", "refeicao")?.kcal, 500);
  assert.throws(() => db.prepare("UPDATE checkout SET alcohol_yes=2 WHERE user_id=?").run("ana"), /CHECK/);
  const manual = db.prepare("SELECT raw_text, kcal, kcal_est, source, manual, bebida_diario FROM food_log WHERE user_id=? AND id=?");
  const original = ["ajuste manual", 87, 111, "local", 1, 0];
  assert.deepEqual(Object.values(manual.get("bia", "bebida-manual")!), original);
  assert.deepEqual(diasAlcool(await consultaAlcool(env, "bia", ter, ter).all()), [{ date: ter, alcohol: true, ml: null, kcal: 87, estimado: false }]);
  await saveRecap(env, "bia", { from: ter, to: ter, dias: [{ date: ter, alcohol: false, bebidas: [] }] });
  assert.deepEqual(Object.values(manual.get("bia", "bebida-manual")!), original);
  db.close();
});

test("Comida, Diário, Evolução e MCP concordam entre si e só veem a própria conta", async () => {
  const env = makeEnv();
  const api = async (user: string, method: string, path: string, body?: unknown) => {
    const r = await call(env, method, path, { user, body });
    assert.ok(r.status >= 200 && r.status < 300, r.text);
    return r.data;
  };
  const ana = (m: string, p: string, b?: unknown) => api("ana", m, p, b);
  const token = (await ana("POST", "/api/account/tokens", { label: "teste" })).token;
  const tool = async (name: string, args: Record<string, unknown>) => {
    const r = await mcp(env, token, name, args);
    assert.ok(!r.data.result.isError, r.text);
    return JSON.parse(r.data.result.content[0].text);
  };
  const bebida = await ana("POST", "/api/food", { date: seg, bebida: true, ml: 150, teor: 14.5, kcal: 999 });
  assert.equal(bebida.kcal, 120);
  await api("bia", "POST", "/api/food", { date: seg, bebida: true, ml: 350, teor: 45 });
  assert.equal((await call(env, "PUT", "/api/food/" + bebida.id, { user: "bia", body: { ml: 200, teor: 40 } })).status, 404);
  await ana("PUT", "/api/checkout/" + ter, { alcohol: true });
  await ana("PUT", "/api/checkout/" + qua, { alcohol: false });
  const relato = { dias: [{ date: qua, alcohol: true, bebidas: [{ ml: 100, teor: 45 }] }, { date: qui, alcohol: true, bebidas: [{ ml: 150, teor: 45 }, { ml: 150, teor: 14.5 }] }] };
  await tool("ciclo_registrar_resumo_dias", relato);
  await tool("ciclo_registrar_resumo_dias", relato);
  const periodo = "?from=" + seg + "&to=" + qui;
  const diario = await ana("GET", "/api/diario" + periodo);
  assert.equal(diario.checkouts.length, 3);
  assert.deepEqual(diario.alcool.map((d: any) => [d.date, d.alcohol, d.ml, d.kcal]), [[seg, true, 150, 120], [ter, true, null, null], [qua, false, null, null], [qui, true, 300, 493]]);
  assert.deepEqual((await ana("GET", "/api/food" + periodo)).alcool, diario.alcool);
  assert.deepEqual((await ana("GET", "/api/evolucao?de=2026-11&ate=2026-11")).evolucao.alcool, diario.alcool);
  const estado = await tool("ciclo_estado", { date: qui });
  assert.deepEqual([estado.saude.alcoolDias, estado.saude.alcoolMl, estado.saude.alcoolKcal, estado.saude.manutencaoSugerida], [3, 450, 613, true]);
  await ana("PUT", "/api/checkout/" + seg, { alcohol: false });
  assert.equal((await ana("GET", "/api/diario" + periodo)).checkouts[0].alcohol, true);
  await ana("PUT", "/api/food/" + bebida.id, { ml: null, teor: null });
  assert.deepEqual((await ana("GET", "/api/food" + periodo)).alcool[0], { date: seg, alcohol: true, ml: null, kcal: null, estimado: false });
  await ana("DELETE", "/api/food/" + bebida.id);
  assert.equal((await ana("GET", "/api/diario" + periodo)).alcool[0].alcohol, false);
  assert.equal((await api("bia", "GET", "/api/food" + periodo)).alcool[0].ml, 350);
  await ana("POST", "/api/food", { date: seg, bebida: true, ml: 20 });
  const parcial = await ana("GET", "/api/diario" + periodo);
  assert.deepEqual(parcial.alcool[0], { date: seg, alcohol: true, ml: 20, kcal: null, estimado: false });
  assert.equal(parcial.checkouts[0].alcoholReported, false);
  for (const body of [{ teor: 40 }, { ml: 0, teor: 1 }, { ml: 100, teor: 100.1 }, { ml: "150", teor: 40 }]) {
    assert.equal((await call(env, "POST", "/api/food", { user: "ana", body: { date: seg, bebida: true, ...body } })).status, 400);
  }
});

test("recap acrescenta bebidas com os mesmos IDs por conta, preserva as anteriores e aceita reenvio", async () => {
  const env = makeEnv();
  const reg = (user: string, dia: object) => call(env, "POST", "/api/diario/recap", { user, body: { from: seg, to: seg, dias: [{ date: seg, ...dia }] } });
  const listar = async (user: string) => (await call(env, "GET", "/api/food?from=" + seg + "&to=" + seg, { user })).data;
  assert.equal((await reg("ana", { bebidas: [{ ml: 150, teor: 14.5 }] })).status, 200);
  const original = (await listar("ana")).entries[0];
  const id = "11111111-1111-4111-8111-111111111111";
  const add = { bebidasAdicionar: [{ id, ml: 150, teor: 45 }] };
  for (const user of ["ana", "ana", "bia"]) assert.equal((await reg(user, add)).status, 200);
  const ana = await listar("ana"), bia = await listar("bia");
  assert.deepEqual(ana.entries.find((e: any) => e.id === original.id), original);
  assert.equal(ana.entries.length, 2);
  assert.deepEqual(ana.alcool, [{ date: seg, alcohol: true, ml: 300, kcal: 493, estimado: false }]);
  assert.equal(bia.entries.length, 1);
  assert.equal(bia.entries[0].kcal, 373);
  assert.notEqual(bia.entries[0].id, ana.entries.find((e: any) => e.id !== original.id).id);
  for (const invalido of [{ ...add, bebidas: [] }, { bebidasAdicionar: [{ id: "x", ml: 50 }] }, { bebidasAdicionar: [add.bebidasAdicionar[0], add.bebidasAdicionar[0]] }]) {
    assert.equal((await reg("ana", invalido)).status, 400);
  }
});
