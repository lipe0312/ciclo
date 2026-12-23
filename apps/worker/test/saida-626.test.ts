// #626 O logout encerra SEMPRE a sessão do cookie: nada informado pelo aparelho (idade, relógio) faz o servidor poupá-la. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CLEAR_SESSION } from "../src/auth-conta.ts";
import { call } from "./fakes.ts";
import { dono, envConta } from "./conta-helpers.ts";

test("relógio adiantado ou atrasado no aparelho, sessão recém-criada ou antiga: encerra e limpa o cookie; repetir responde 200", async () => {
  for (const idade of [60_000, 2 * 86_400_000]) for (const ha of [undefined, "0", "300000", "34560000000", "-1"]) {
    const env = envConta();
    const d = await dono(env);
    env.DB.raw.prepare("UPDATE sessions SET created_at = ?").run(Date.now() - idade);
    const sair = () => call(env, "POST", "/auth/logout", { body: {}, user: d.cookie, headers: ha === undefined ? {} : { "X-Ciclo-Saiu-Ha": ha } });
    const r = await sair();
    assert.equal(r.status, 200, `${idade} ${ha}`); assert.equal(r.data.ok, true); assert.equal(r.headers.get("set-cookie"), CLEAR_SESSION);
    assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM sessions").get().n, 0, `sessão poupada (${idade} ${ha})`);
    assert.equal((await sair()).status, 200);
  }
});

test("banco fora no logout: 500 SEM expirar o cookie (a sessão segue lá); a repetição, com o mesmo cookie, apaga e só então expira", async () => {
  const env = envConta();
  const d = await dono(env);
  const sair = () => call(env, "POST", "/auth/logout", { body: {}, user: d.cookie });
  const sessoes = () => env.DB.raw.prepare("SELECT COUNT(*) n FROM sessions").get().n;
  const real = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql: string) => { if (/DELETE FROM sessions/.test(sql)) throw new Error("D1 fora"); return real(sql); };
  const antes = console.error; console.error = () => {};
  let r: any;
  try { r = await sair(); } finally { console.error = antes; env.DB.prepare = real; }
  assert.equal(r.status, 500);
  assert.equal(r.headers.get("set-cookie"), null, "cookie expirado com a sessão viva: a repetição sem cookie responderia ok");
  assert.equal(sessoes(), 1);
  const de_novo = await sair();
  assert.equal(de_novo.data.ok, true); assert.equal(de_novo.headers.get("set-cookie"), CLEAR_SESSION); assert.equal(sessoes(), 0);
});
