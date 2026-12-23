// #626 Logout atrasado (saída que ficou por terminar no aparelho): encerra a sessão que existia no toque em Sair e nunca a de quem
// entrou depois. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CLEAR_SESSION } from "../src/auth-conta.ts";
import { call } from "./fakes.ts";
import { dono, envConta } from "./conta-helpers.ts";

const MIN = 60_000, DIA = 86_400_000;
const sair = (env: any, cookie: string | undefined, ha?: string) => call(env, "POST", "/auth/logout", { body: {}, user: cookie, headers: ha === undefined ? {} : { "X-Ciclo-Saiu-Ha": ha } });
async function cenario(idadeDaSessao: number) {
  const env = envConta();
  const d = await dono(env);
  env.DB.raw.prepare("UPDATE sessions SET created_at = ?").run(Date.now() - idadeDaSessao);
  const sessoes = () => env.DB.raw.prepare("SELECT COUNT(*) n FROM sessions").get().n as number;
  return { env, cookie: d.cookie!, sessoes };
}

test("sessão que já existia quando a pessoa tocou em Sair: encerra e limpa o cookie", async () => {
  const { env, cookie, sessoes } = await cenario(2 * DIA);
  const r = await sair(env, cookie, String(30 * MIN));
  assert.equal(r.status, 200); assert.equal(r.data.ok, true); assert.equal(r.headers.get("set-cookie"), CLEAR_SESSION);
  assert.equal(sessoes(), 0);
});

test("sessão criada depois do toque (outra pessoa entrou): não encerra nem apaga o cookie", async () => {
  const { env, cookie, sessoes } = await cenario(1 * MIN);
  const r = await sair(env, cookie, String(5 * MIN));
  assert.equal(r.status, 200); assert.equal(r.data.ok, true); assert.equal(r.data.sessaoNova, true);
  assert.equal(r.headers.get("set-cookie"), null);
  assert.equal(sessoes(), 1);
  assert.equal((await call(env, "GET", "/api/account", { user: cookie })).status, 200, "a sessão nova segue valendo");
});

test("relógio adiantado no aparelho (idade enorme): a sessão antiga é encerrada do mesmo jeito", async () => {
  const { env, cookie, sessoes } = await cenario(2 * DIA);
  assert.equal((await sair(env, cookie, String(400 * DIA))).headers.get("set-cookie"), CLEAR_SESSION);
  assert.equal(sessoes(), 0);
});

test("sem cabeçalho ou com cabeçalho inválido: o logout de sempre; repetir sem sessão responde 200", async () => {
  for (const ha of [undefined, "abc", "-1"]) {
    const { env, cookie, sessoes } = await cenario(0);
    assert.equal((await sair(env, cookie, ha)).headers.get("set-cookie"), CLEAR_SESSION, String(ha));
    assert.equal(sessoes(), 0);
    const de_novo = await sair(env, cookie, "1000");
    assert.equal(de_novo.status, 200); assert.equal(de_novo.headers.get("set-cookie"), CLEAR_SESSION);
  }
});
