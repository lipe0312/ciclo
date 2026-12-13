// #397 GET/PUT /api/preferencias: preferência de aparência por conta (user_id da sessão), padrão sem linha e entrada validada.
import assert from "node:assert/strict";
import { test } from "node:test";
import { call, makeEnv } from "./fakes.ts";
import { dono, envConta } from "./conta-helpers.ts";

const enc = (s: string) => new TextEncoder().encode(s);
const PADRAO = { tema: "reishi", modo: "escuro", vidro: "padrao", graf: "auto" };

test("conta sem linha: GET devolve Reishi escuro e não cria registro", async () => {
  const env = makeEnv();
  const r = (await call(env, "GET", "/api/preferencias", { user: "ana" })) as any;
  assert.equal(r.status, 200, r.text);
  assert.deepEqual(r.data.preferencias, PADRAO);
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) AS n FROM ui_pref").get().n, 0, "GET não grava");
});

test("PUT grava por conta: parcial muda só o campo; uma conta não lê nem grava a da outra", async () => {
  const env = makeEnv();
  const api = async (user: string, method: string, body?: unknown) => (await call(env, method, "/api/preferencias", { user, body })) as any;
  const bia = await api("bia", "PUT", { tema: "musgo", modo: "claro", vidro: "solido", graf: "eco" });
  assert.equal(bia.status, 200, bia.text);
  assert.deepEqual(bia.data.preferencias, { tema: "musgo", modo: "claro", vidro: "solido", graf: "eco" });

  assert.deepEqual((await api("ana", "GET")).data.preferencias, PADRAO, "a A leu a preferência da B");
  const ana = await api("ana", "PUT", { tema: "lume" });
  assert.deepEqual(ana.data.preferencias, { ...PADRAO, tema: "lume" });
  assert.deepEqual((await api("ana", "PUT", { modo: "sistema" })).data.preferencias, { ...PADRAO, tema: "lume", modo: "sistema" });
  assert.deepEqual((await api("bia", "GET")).data.preferencias, { tema: "musgo", modo: "claro", vidro: "solido", graf: "eco" }, "a A mudou a da B");

  // a linha da B fica intacta e as outras colunas da ui_pref (#73/#81) seguem funcionando junto
  assert.equal((await call(env, "PATCH", "/api/home/preferencias", { user: "ana", body: { comidaAprovacao: "nunca" } })).status, 200);
  assert.deepEqual((await api("ana", "GET")).data.preferencias, { ...PADRAO, tema: "lume", modo: "sistema" });
});

test("entrada inválida → 400 e nada gravado: fora da lista, tipo errado, campo a mais, __proto__, vazio", async () => {
  const env = makeEnv();
  await call(env, "PUT", "/api/preferencias", { user: "ana", body: { tema: "trufa" } });
  const ruins: unknown[] = [
    { tema: "piano" }, { tema: "REISHI" }, { modo: "auto" }, { vidro: "vidro" }, { graf: "max" },
    { tema: 1 }, { modo: true }, { vidro: null }, { graf: ["auto"] }, { tema: { id: "lume" } },
    { tema: "lume", lateral: "recolhida" }, { vibrar: true }, {}, [], "lume", null,
  ];
  for (const body of ruins) {
    const r = await call(env, "PUT", "/api/preferencias", { user: "ana", body });
    assert.equal(r.status, 400, `${JSON.stringify(body)}: ${r.status} ${r.text}`);
  }
  const proto = await call(env, "PUT", "/api/preferencias", { user: "ana", raw: enc('{"__proto__":{"tema":"lume"},"tema":"lume"}'), ct: "application/json" });
  assert.equal(proto.status, 400, proto.text);
  const txt = await call(env, "PUT", "/api/preferencias", { user: "ana", raw: enc('{"tema":"lume"}'), ct: "text/plain" });
  assert.equal(txt.status, 415, txt.text);
  assert.deepEqual(((await call(env, "GET", "/api/preferencias", { user: "ana" })) as any).data.preferencias, { ...PADRAO, tema: "trufa" });
});

test("export leva a preferência (apagar a conta já leva a ui_pref: USER_TABLES, deploy.test)", async () => {
  const env = makeEnv();
  await call(env, "PUT", "/api/preferencias", { user: "ana", body: { tema: "enoki", graf: "alto" } });
  const exp = ((await call(env, "GET", "/api/account/export", { user: "ana" })) as any).data;
  assert.equal(exp.ui_pref.length, 1);
  assert.deepEqual([exp.ui_pref[0].tema, exp.ui_pref[0].modo, exp.ui_pref[0].vidro, exp.ui_pref[0].graf], ["enoki", null, null, "alto"]);
});

test("conta de administração: lê a própria aparência (padrão) e grava só com o Face ID recente", async () => {
  const env = envConta();
  const d = await dono(env);
  const g = await call(env, "GET", "/api/preferencias", { user: d.cookie });
  assert.equal(g.status, 200, g.text);
  assert.deepEqual(g.data.preferencias, PADRAO);
  env.DB.raw.prepare("UPDATE sessions SET reauth_at = ?").run(Date.now() - 6 * 60_000);
  const sem = await call(env, "PUT", "/api/preferencias", { user: d.cookie, body: { tema: "lume" } });
  assert.equal(sem.status, 403, sem.text); assert.equal(sem.data.code, "reauth");
  env.DB.raw.prepare("UPDATE sessions SET reauth_at = ?, reauth_via = 'passkey'").run(Date.now());
  const com = await call(env, "PUT", "/api/preferencias", { user: d.cookie, body: { tema: "lume" } });
  assert.equal(com.status, 200, com.text); assert.equal(com.data.preferencias.tema, "lume");
});
