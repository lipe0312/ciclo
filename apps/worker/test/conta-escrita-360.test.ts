// #360 (acompanhamento da #322) Toda escrita autenticada por sessão vale só para a conta que a tela tem aberta (X-Ciclo-Conta): com
// outra conta no cookie (login em outra aba) = 409 conta_mudou e nada gravado. Header ausente = sem amarra (cliente antigo, dev).
// O export (GET) também fica amarrado: pelo header ou pelo ?conta= do link de download. Contas A (Ana) e B (Bia). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call } from "./fakes.ts";
import { contaPorConvite, dono, envConta } from "./conta-helpers.ts";

const idDe = async (env: any, cookie: string) => (await call(env, "GET", "/api/account", { user: cookie })).data.account.id as string;
async function duasContas() {
  const env = envConta();
  const donaCookie = (await dono(env)).cookie;
  const a = await contaPorConvite(env, donaCookie, "Ana Fictícia");
  const b = await contaPorConvite(env, donaCookie, "Bia Fictícia");
  return { env, a, b, idA: await idDe(env, a.cookie), idB: await idDe(env, b.cookie) };
}
const medidas = (env: any) => env.DB.raw.prepare("SELECT user_id, arm_cm FROM measurement ORDER BY arm_cm").all() as { user_id: string; arm_cm: number }[];

test("escrita com a tela de A e o cookie de B → 409 conta_mudou, nada gravado em nenhuma conta", async () => {
  const { env, b, idA } = await duasContas();
  const r = await call(env, "PUT", "/api/measurements/2026-01-05", { user: b.cookie, body: { armCm: 33 }, headers: { "X-Ciclo-Conta": idA } });
  assert.equal(r.status, 409, r.text); assert.equal(r.data.code, "conta_mudou");
  assert.deepEqual(medidas(env), [], "nada gravado em B (nem em A)");
  // DELETE também é escrita
  const d = await call(env, "DELETE", "/api/account", { user: b.cookie, body: { confirm: "APAGAR" }, headers: { "X-Ciclo-Conta": idA } });
  assert.equal(d.status, 409, d.text); assert.equal(d.data.code, "conta_mudou");
});

test("escrita com o header da própria conta vale; sem header (cliente antigo) também", async () => {
  const { env, b, idB } = await duasContas();
  const ok = await call(env, "PUT", "/api/measurements/2026-01-05", { user: b.cookie, body: { armCm: 33 }, headers: { "X-Ciclo-Conta": idB } });
  assert.equal(ok.status, 200, ok.text);
  const semHeader = await call(env, "PUT", "/api/measurements/2026-01-06", { user: b.cookie, body: { armCm: 34 } });
  assert.equal(semHeader.status, 200, semHeader.text);
  assert.deepEqual(medidas(env).map((m) => [m.user_id, m.arm_cm]), [[idB, 33], [idB, 34]]);
});

test("leitura comum não é amarrada (o app recarrega pelo /api/state); o export é: header ou ?conta= de outra conta → 409", async () => {
  const { env, b, idA, idB } = await duasContas();
  const leitura = await call(env, "GET", "/api/account", { user: b.cookie, headers: { "X-Ciclo-Conta": idA } });
  assert.equal(leitura.status, 200, leitura.text);
  for (const o of [{ path: "/api/account/export", headers: { "X-Ciclo-Conta": idA } }, { path: `/api/account/export?conta=${idA}`, headers: {} }]) {
    const r = await call(env, "GET", o.path, { user: b.cookie, headers: o.headers });
    assert.equal(r.status, 409, `${o.path}: ${r.text}`); assert.equal(r.data.code, "conta_mudou");
    assert.equal(r.headers.get("Content-Disposition"), null, "nenhum arquivo de B");
  }
  for (const o of [{ path: `/api/account/export?conta=${idB}`, headers: {} }, { path: "/api/account/export", headers: { "X-Ciclo-Conta": idB } }, { path: "/api/account/export", headers: {} }]) {
    const r = await call(env, "GET", o.path, { user: b.cookie, headers: o.headers });
    assert.equal(r.status, 200, `${o.path}: ${r.text}`);
  }
});

test("a escrita recusada por conta_mudou não gasta o limite de escritas da conta do cookie", async () => {
  const { env, b, idA, idB } = await duasContas();
  const usos = () => env.DB.raw.prepare("SELECT COALESCE(SUM(count), 0) AS n FROM rate_limit WHERE user_id = ?1 AND bucket = 'write'").get(idB).n as number;
  const antes = usos();
  await call(env, "PUT", "/api/measurements/2026-01-05", { user: b.cookie, body: { armCm: 33 }, headers: { "X-Ciclo-Conta": idA } });
  assert.equal(usos(), antes);
});
