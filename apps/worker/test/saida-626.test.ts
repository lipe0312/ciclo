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

test("banco falhando só na escrita: o 500 expira o cookie do mesmo jeito (um app antigo não abre a conta); a sessão que sobra aparece em Segurança", async () => {
  const env = envConta();
  const d = await dono(env);
  const real = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql: string) => { if (/DELETE FROM sessions/.test(sql)) throw new Error("D1 só leitura"); return real(sql); };
  const antes = console.error; console.error = () => {};
  let r: any;
  try { r = await call(env, "POST", "/auth/logout", { body: {}, user: d.cookie }); } finally { console.error = antes; env.DB.prepare = real; }
  assert.equal(r.status, 500);
  assert.equal(r.headers.get("set-cookie"), CLEAR_SESSION, "o cookie ficaria no aparelho e /api/account responderia 200");
  assert.equal(env.DB.raw.prepare("SELECT COUNT(*) n FROM sessions").get().n, 1);
});
