// #653 As respostas novas dos Primeiros passos: gravadas só na conta de quem respondeu, saem no export e somem ao apagar a conta.
// Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, executarPedidos, makeEnv } from "./fakes.ts";

test("barreira e acompanhar: PATCH valida, export leva e apagar a conta remove", async () => {
  const env = makeEnv(), a = (m: string, p: string, body?: unknown) => call(env, m, p, { user: "ana", body });
  assert.equal((await a("PATCH", "/api/profile", { data: { barreira: "preguica" } })).status, 400);
  assert.equal((await a("PATCH", "/api/profile", { data: { barreira: "tempo", acompanhar: ["sono", "agua"] } })).status, 200);
  const exp = (await a("GET", "/api/account/export")).data;
  const texto = JSON.stringify(exp);
  assert.ok(texto.includes("barreira") && texto.includes("acompanhar"), "o export leva as duas");
  const uid = exp.user.id as string;
  const linhas = (t: string) => env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = ?1`).get(uid).n as number;
  assert.equal(linhas("profile"), 1);
  assert.equal((await a("DELETE", "/api/account", { confirm: "APAGAR" })).status, 200);
  await executarPedidos(env);
  assert.equal(linhas("profile"), 0);
  assert.equal(linhas("profile_history"), 0);
});

test("desmarcar: PATCH com null apaga do perfil salvo, sem mexer no resto", async () => {
  const env = makeEnv(), a = (m: string, p: string, body?: unknown) => call(env, m, p, { user: "ana", body });
  assert.equal((await a("PATCH", "/api/profile", { data: { barreira: "tempo", acompanhar: ["sono"], level: 2 } })).status, 200);
  assert.equal((await a("PATCH", "/api/profile", { data: { barreira: null, acompanhar: null } })).status, 200);
  const salvo = JSON.parse(env.DB.raw.prepare("SELECT data FROM profile").get().data as string);
  assert.ok(!("barreira" in salvo) && !("acompanhar" in salvo), JSON.stringify(salvo));
  assert.equal(salvo.level, 2);
});
