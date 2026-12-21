// #576 Água do resumo da Comida: o servidor soma ou tira só a água do checkout (sem ler e regravar a linha inteira). Preserva o "não fui" e a nota,
// soma duas vezes sem perder, fica entre 0 e 10 L, é por conta e não vira check-out feito. O jejum entra no export e cabe no limite de 300 caracteres. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv } from "./fakes.ts";

const DIA = "2026-11-12";
const as = (env: any, user: string) => (m: string, p: string, body?: unknown) => call(env, m, p, { user, body });

test("água: +250 ml cria só a água, soma sem perder e respeita 0 e 10 L", async () => {
  const env = makeEnv(), c = as(env, "ana");
  const r1 = await c("POST", `/api/checkout/${DIA}/agua`, { deltaMl: 250 });
  assert.equal(r1.status, 200, r1.text);
  assert.equal(r1.data.waterMl, 250);
  const [a, b] = await Promise.all([c("POST", `/api/checkout/${DIA}/agua`, { deltaMl: 250 }), c("POST", `/api/checkout/${DIA}/agua`, { deltaMl: 250 })]);
  assert.ok(a.status === 200 && b.status === 200);
  const lido = (await c("GET", `/api/diario?from=${DIA}&to=${DIA}`)).data.checkouts.find((x: any) => x.date === DIA);
  assert.equal(lido.waterMl, 750, "duas somas ao mesmo tempo, nenhuma perdida");
  assert.equal(lido.trained, null);
  assert.equal(lido.note, null);
  assert.equal((await c("POST", `/api/checkout/${DIA}/agua`, { deltaMl: -250 })).data.waterMl, 500);
  assert.equal((await c("POST", `/api/checkout/${DIA}/agua`, { deltaMl: -10000 })).data.waterMl, 0, "não passa de 0");
  assert.equal((await c("POST", `/api/checkout/${DIA}/agua`, { deltaMl: 10000 })).data.waterMl, 10000);
  assert.equal((await c("POST", `/api/checkout/${DIA}/agua`, { deltaMl: 250 })).data.waterMl, 10000, "não passa de 10 L");
});

test("água: preserva o 'não fui', a nota e o resto do checkout; entrada inválida é 400", async () => {
  const env = makeEnv(), c = as(env, "ana");
  assert.ok((await c("PUT", `/api/checkout/${DIA}`, { trained: false, motivoFalta: "reunião fictícia", note: "nota fictícia", mood: 4, waterMl: 1000 })).status < 300);
  assert.equal((await c("POST", `/api/checkout/${DIA}/agua`, { deltaMl: 250 })).data.waterMl, 1250);
  const lido = (await c("GET", `/api/diario?from=${DIA}&to=${DIA}`)).data.checkouts.find((x: any) => x.date === DIA);
  assert.equal(lido.note, "nota fictícia");
  assert.equal(lido.mood, 4);
  assert.equal(lido.motivoFalta, "reunião fictícia");
  assert.equal(lido.trained, false, "o 'não fui' continua");
  for (const body of [{}, { deltaMl: 0 }, { deltaMl: 1.5 }, { deltaMl: 99999 }, { deltaMl: "250" }]) assert.equal((await c("POST", `/api/checkout/${DIA}/agua`, body)).status, 400, JSON.stringify(body));
  assert.equal((await c("POST", "/api/checkout/ontem/agua", { deltaMl: 250 })).status, 400);
});

test("água: tirar sem checkout não cria linha, e a linha criada pela água é só água (o app não a conta como check-out feito)", async () => {
  const env = makeEnv(), c = as(env, "ana");
  const nada = await c("POST", `/api/checkout/${DIA}/agua`, { deltaMl: -250 });
  assert.equal(nada.status, 200);
  assert.equal(nada.data.waterMl, 0);
  assert.equal((await c("GET", `/api/diario?from=${DIA}&to=${DIA}`)).data.checkouts.length, 0);
  await c("POST", `/api/checkout/${DIA}/agua`, { deltaMl: 250 });
  const lido = (await c("GET", `/api/diario?from=${DIA}&to=${DIA}`)).data.checkouts[0];
  assert.deepEqual([lido.waterMl, lido.trained, lido.mood, lido.note, lido.smoke, lido.sleptWell, lido.cardio, lido.alcoholReported], [250, null, null, null, null, null, null, null]);
});

test("água: cada conta soma na sua (isolamento A/B)", async () => {
  const env = makeEnv(), a = as(env, "ana"), b = as(env, "bia");
  await a("POST", `/api/checkout/${DIA}/agua`, { deltaMl: 500 });
  await b("POST", `/api/checkout/${DIA}/agua`, { deltaMl: 250 });
  assert.equal((await a("POST", `/api/checkout/${DIA}/agua`, { deltaMl: 250 })).data.waterMl, 750);
  assert.equal((await b("GET", `/api/diario?from=${DIA}&to=${DIA}`)).data.checkouts[0].waterMl, 250);
});

test("jejum: entra no export da conta (ui_pref) e a janela cabe no limite de 300 caracteres", async () => {
  const env = makeEnv(), c = as(env, "ana");
  const r = await c("PUT", "/api/food-metricas", { completar: { cafe: true, almoco: true, lanche: true, jantar: true, ceia: true }, diaVazio: "zero", mostrar: { kcal: true, porRef: true, agua: true }, jejum: { ativo: true, abre: 12, fecha: 20 } });
  assert.equal(r.status, 200, r.text);
  assert.ok(JSON.stringify(r.data.regras).length < 300);
  assert.deepEqual((await c("GET", "/api/food-metricas")).data.regras.jejum, { ativo: true, abre: 12, fecha: 20 });
  const exp = await c("GET", "/api/account/export");
  assert.equal(exp.status, 200, exp.text);
  const guardado = JSON.parse(exp.text).ui_pref[0].comida_medias as string;
  assert.ok(guardado.length <= 300, `${guardado.length} caracteres`);
  assert.deepEqual(JSON.parse(guardado).jejum, { ativo: true, abre: 12, fecha: 20 });
});

test("jejum: o PATCH é conferido contra a janela JÁ salva (abre e fecha nunca iguais) e um patch parcial não perde a janela", async () => {
  const env = makeEnv(), c = as(env, "ana");
  assert.equal((await c("PUT", "/api/food-metricas", { jejum: { ativo: true, abre: 10, fecha: 18 } })).status, 200);
  assert.equal((await c("PUT", "/api/food-metricas", { jejum: { abre: 18 } })).status, 400, "ficaria 18 e 18");
  assert.equal((await c("PUT", "/api/food-metricas", { jejum: { abre: 24 } })).status, 400);
  assert.equal((await c("PUT", "/api/food-metricas", { jejum: { ativo: false } })).status, 200);
  assert.deepEqual((await c("GET", "/api/food-metricas")).data.regras.jejum, { ativo: false, abre: 10, fecha: 18 });
  assert.equal((await c("PUT", "/api/food-metricas", { jejum: { fecha: 22 } })).status, 200);
  assert.deepEqual((await c("GET", "/api/food-metricas")).data.regras.jejum, { ativo: false, abre: 10, fecha: 22 });
});
