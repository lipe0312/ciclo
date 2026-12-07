// #251 Pump em 5 níveis: o fechamento só aceita os 5 valores; dado antigo 0/1/2 continua válido. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv } from "./fakes.ts";

const D = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);

test("finish: rejeita valor fora dos 5 (sessão segue aberta); aceita os 5 níveis e 0/1/2 antigos", async () => {
  const env = makeEnv();
  const sid = "0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c5d";
  const c = await call(env, "POST", "/api/sessions", { user: "ana", body: { id: sid, date: D, plan: { name: "x", groups: ["sup"], items: [] }, startedAt: Date.now() } });
  assert.equal(c.status, 201, c.text);
  const fechar = (pump: unknown) => call(env, "POST", `/api/sessions/${sid}/finish`, { user: "ana", body: { feedback: { pump } } });
  const estado = async () => (await call(env, "GET", `/api/sessions/${sid}`, { user: "ana" })).data.finishedAt;
  const feedbackGravado = async () => {
    const ex = await call(env, "GET", "/api/account/export", { user: "ana" });
    const linha = (ex.data.session as { id: string; feedback: string | null }[]).find((x) => x.id === sid);
    return linha?.feedback ? JSON.parse(linha.feedback) : null;
  };
  for (const ruim of [{ ombor: 0.5 }, { ombro: 0.5, ombor: 1 }, { ombro: 0.25 }, { ombro: 3 }, { ombro: "1" }, { ombro: null }, { ombro: -1 }, null, [1], 2]) {
    assert.equal((await fechar(ruim)).status, 400, JSON.stringify(ruim));
    assert.equal(await estado(), null, `sessão continua aberta após ${JSON.stringify(ruim)}`);
    assert.equal(await feedbackGravado(), null, "nada gravado");
  }
  const enviado = { ombro: 0, triceps: 0.5, biceps: 1, peito: 1.5, costas: 2 };
  const r = await fechar(enviado);
  assert.equal(r.status, 200, r.text);
  assert.ok((await estado()) != null, "fechou");
  assert.deepEqual((await feedbackGravado()).pump, enviado, "o pump gravado é o enviado (0,5 lido de volta)");
  assert.equal(r.data.ok, true, r.text);
});

test("finish: pump antigo 0/1/2 e feedback sem pump continuam valendo", async () => {
  const env = makeEnv();
  const sid = "1c8d7b3f-2e30-4b4c-9d0e-1f2a3b4c5d6e";
  await call(env, "POST", "/api/sessions", { user: "ana", body: { id: sid, date: D, plan: { name: "x", groups: ["sup"], items: [] }, startedAt: Date.now() } });
  const r = await call(env, "POST", `/api/sessions/${sid}/finish`, { user: "ana", body: { feedback: { pump: { ombro: 0, triceps: 1, biceps: 2 }, effort: 2 } } });
  assert.equal(r.data.ok, true, r.text);
});
