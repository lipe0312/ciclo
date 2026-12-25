// #638 PUT /plan no Worker real (D1 em memória): o plano só é gravado sobre a versão em que a edição se baseou (`base`), ou é o
// reenvio da mesma versão (fila). Cópia velha de outro aparelho → 409 e o plano do servidor fica. Tirar exercício muda a versão.
// Isolamento: a B não grava na sessão da A. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv } from "./fakes.ts";

const D = "2026-11-20", EX = "Incline_Dumbbell_Curl", EX2 = "Cable_Seated_Lateral_Raise", EX3 = "Cable_Rope_Overhead_Triceps_Extension";
const S1 = "0b7c6a2e-1d2f-4a3b-8c9d-0e1f2a3b4c5d";
const PLAN = { name: "Braços (fictício)", groups: ["sup"], items: [{ exerciseId: EX, sets: 3 }, { exerciseId: EX2, sets: 3 }] };
const ok = async (p: Promise<{ status: number; text: string; data: any }>) => { const r = await p; assert.ok(r.status >= 200 && r.status < 300, `${r.status} ${r.text}`); return r.data; };
const put = (env: any, plan: unknown, base: string | null, user = "ana") => call(env, "PUT", `/api/sessions/${S1}/plan`, { user, body: { plan, base } });
const ler = async (env: any) => (await ok(call(env, "GET", `/api/sessions/${S1}`, { user: "ana" }))).plan;

test("troca no A grava; o B com a cópia antiga (base velha) é recusado com 409 e a troca do A fica", async () => {
  const env = makeEnv();
  await ok(call(env, "POST", "/api/sessions", { user: "ana", body: { id: S1, date: D, plan: PLAN, startedAt: Date.now() } }));
  const doA = { ...PLAN, versao: "v-a", items: [{ exerciseId: EX3, sets: 3 }, { exerciseId: EX2, sets: 3 }] };
  assert.equal((await ok(put(env, doA, null))).saved, true);
  assert.equal((await ok(put(env, doA, null))).saved, true, "reenvio da mesma versão (fila) não é conflito");
  const doB = { ...PLAN, versao: "v-b", items: [{ exerciseId: EX, sets: 4 }] };
  const r = await put(env, doB, null);
  assert.equal(r.status, 409, r.text);
  assert.equal(r.data.code, "plano_mudou");
  const p = await ler(env);
  assert.equal(p.versao, "v-a");
  assert.deepEqual(p.items.map((i: any) => i.exerciseId), [EX3, EX2]);
  // a 2ª troca do A, sobre a 1ª, grava
  assert.equal((await ok(put(env, { ...doA, versao: "v-a2", items: [{ exerciseId: EX3, sets: 2 }] }, "v-a"))).saved, true);
  assert.equal((await ler(env)).versao, "v-a2");
});

test("versão e base inválidas → 400; a B não grava na sessão da A; tirar exercício muda a versão", async () => {
  const env = makeEnv();
  await ok(call(env, "POST", "/api/sessions", { user: "ana", body: { id: S1, date: D, plan: { ...PLAN, versao: "v0" }, startedAt: Date.now() } }));
  assert.equal((await put(env, { ...PLAN, versao: "x".repeat(80) }, "v0")).status, 400);
  assert.equal((await put(env, { ...PLAN, versao: 7 }, "v0")).status, 400);
  assert.equal((await put(env, { ...PLAN, versao: "v1" }, "b".repeat(80))).status, 400);
  assert.equal((await ok(put(env, { ...PLAN, versao: "v1" }, "v0", "bia"))).saved, false, "a B não toca a sessão da A");
  assert.equal((await ler(env)).versao, "v0");
  await ok(call(env, "DELETE", `/api/sessions/${S1}/exercises/${EX2}`, { user: "ana" }));
  const p = await ler(env);
  assert.notEqual(p.versao, "v0", "a mudança no servidor ganha versão nova (o aparelho com a v0 passa a ver o servidor)");
  assert.deepEqual(p.items.map((i: any) => i.exerciseId), [EX]);
  assert.equal((await put(env, { ...PLAN, versao: "v1" }, "v0")).status, 409, "a cópia de antes da mudança não volta");
});

test("tirar exercício perde a corrida para um PUT do plano: nada é apagado e o erro manda tentar de novo", async () => {
  const env = makeEnv();
  await ok(call(env, "POST", "/api/sessions", { user: "ana", body: { id: S1, date: D, plan: { ...PLAN, versao: "v0" }, startedAt: Date.now() } }));
  await ok(call(env, "POST", `/api/sessions/${S1}/sets`, { user: "ana", body: { exerciseId: EX2, setNo: 1, kg: 5, reps: 12 } }));
  const batch = env.DB.batch.bind(env.DB);
  env.DB.batch = async (st: any[]) => { // o PUT de outro aparelho grava entre a leitura e a escrita
    env.DB.batch = batch;
    assert.equal((await ok(put(env, { ...PLAN, versao: "v-outro" }, "v0"))).saved, true);
    return batch(st);
  };
  const r = await call(env, "DELETE", `/api/sessions/${S1}/exercises/${EX2}`, { user: "ana" });
  assert.equal(r.status, 409, r.text);
  assert.equal(r.data.code, "plano_mudou");
  assert.match(r.data.error, /tente de novo/i);
  const s = await ok(call(env, "GET", `/api/sessions/${S1}`, { user: "ana" }));
  assert.equal(s.plan.versao, "v-outro", "o plano do outro aparelho ficou");
  assert.deepEqual(s.plan.items.map((i: any) => i.exerciseId), [EX, EX2]);
  assert.equal(s.sets.length, 1, "a série não foi apagada");
  await ok(call(env, "DELETE", `/api/sessions/${S1}/exercises/${EX2}`, { user: "ana" })); // tentando de novo, vai
  assert.equal((await ok(call(env, "GET", `/api/sessions/${S1}`, { user: "ana" }))).sets.length, 0);
});
