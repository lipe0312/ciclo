// #313 O Worker aplica a suspeita em modo laudo na criação do exame (a mesma da prévia no aparelho): rótulo de nome com
// valor minúsculo que parece nome numa linha de resultado → 422, nada gravado. Nota livre comum segue passando. Tudo fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv } from "./fakes.ts";

const DIA = new Date(Date.now() - 3 * 3600e3 - 2 * 864e5).toISOString().slice(0, 10);
const c = (env: unknown) => (m: string, p: string, body?: unknown) => call(env, m, p, { user: "ana", body });
const conta = (env: any) => Object.fromEntries(["health_exam", "inbox"].map((t) => [t, env.DB.raw.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n]));

test("exame com 'paciente: odalina vasconcelos' na linha de resultado → 422 dado_pessoal, nada gravado", async () => {
  const env = makeEnv(), api = c(env), antes = conta(env);
  const r = await api("POST", "/api/exames", { label: "Sangue", text: "Glicose 92 mg/dL 70 a 99 paciente: odalina vasconcelos\nData da coleta: 20/11/2026" });
  assert.equal(r.status, 422, r.text); assert.equal(r.data.code, "dado_pessoal");
  assert.deepEqual(conta(env), antes, "nada gravado");
  // a linha sem resultado é descartada (não vai): o exame com o resto passa
  const ok = await api("POST", "/api/exames", { label: "Sangue", text: "paciente: odalina vasconcelos\nGlicose 92 mg/dL 70 a 99" });
  assert.ok(ok.status >= 200 && ok.status < 300, ok.text);
  assert.ok(!JSON.stringify(env.DB.raw.prepare("SELECT raw_text FROM health_exam").all()).includes("odalina"));
});

test("nota livre comum com rótulo de nome segue passando (sem 422)", async () => {
  const env = makeEnv(), api = c(env);
  for (const note of ["paciente: dormiu mal", "mãe: liguei pra ela hoje", "Senhora: ótima aula"]) {
    const r = await api("PUT", `/api/checkout/${DIA}`, { mood: 3, note });
    assert.ok(r.status >= 200 && r.status < 300, `${note}: ${r.text}`);
  }
  const r = await api("POST", "/api/exames", { label: "Sangue", text: "Glicose 92 mg/dL 70 a 99 | paciente: afebril" });
  assert.ok(r.status >= 200 && r.status < 300, r.text);
});
