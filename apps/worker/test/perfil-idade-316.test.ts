// #316 A idade do perfil de treino tem o mesmo mínimo do cadastro (IDADE_MINIMA = 18), mesmo sem nascimento: o app (PATCH /api/profile)
// e o Claude (ciclo_perfil_atualizar) recusam 17 e aceitam 18. #565: a recusa agora também marca a conta para revisão. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv, mcp } from "./fakes.ts";

const D = "2026-11-16";

test("PATCH /api/profile: age 18 grava; 17 → 423, nada gravado e a conta vai para revisão", async () => {
  const env = makeEnv();
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user: "ana", body });
  const ok = await c("PATCH", "/api/profile", { data: { age: 18 } });
  assert.equal(ok.status, 200, ok.text);
  assert.equal((await c("GET", `/api/state?date=${D}`)).data.profile.age, 18);
  const r = await c("PATCH", "/api/profile", { data: { age: 17 } });
  assert.equal(r.status, 423, r.text); assert.equal(r.data.code, "conta_revisao");
  assert.equal(JSON.parse(env.DB.raw.prepare("SELECT data FROM profile").get().data).age, 18);
});

test("ciclo_perfil_atualizar: age 18 grava; 17 recusada (isError), nada gravado e a conta vai para revisão", async () => {
  const env = makeEnv();
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user: "ana", body });
  const t = await c("POST", "/api/account/tokens", { label: "teste" });
  const ok = await mcp(env, t.data.token, "ciclo_perfil_atualizar", { perfil: { age: 18 } });
  assert.equal(ok.data.result?.isError, undefined, ok.text);
  assert.equal((await c("GET", `/api/state?date=${D}`)).data.profile.age, 18);
  const r = await mcp(env, t.data.token, "ciclo_perfil_atualizar", { perfil: { age: 17 } });
  assert.equal(r.data.result?.isError, true, r.text);
  assert.match(r.data.result.content[0].text, /revisão/);
  assert.equal(JSON.parse(env.DB.raw.prepare("SELECT data FROM profile").get().data).age, 18);
  assert.equal((await c("GET", `/api/state?date=${D}`)).status, 423);
});
