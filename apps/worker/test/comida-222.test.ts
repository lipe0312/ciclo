// #222 PUT da Comida: medida omitida da bebida é preservada; null explícito apaga; kcal das medidas finais.
import assert from "node:assert/strict";
import { test } from "node:test";
import { call, makeEnv } from "./fakes.ts";

const D = "2026-11-09";
const kcal = (ml: number, teor: number) => Math.round(ml * teor / 100 * 0.789 * 7);

test("PUT de bebida: ausente preserva, null apaga, kcal acompanha, outra conta intacta", async () => {
  const env = makeEnv();
  const api = async (user: string, method: string, path: string, body?: unknown) => (await call(env, method, path, { user, body })) as any;
  const ana = (await api("ana", "POST", "/api/food", { date: D, bebida: true, ml: 500, teor: 5 })).data;
  const bia = (await api("bia", "POST", "/api/food", { date: D, bebida: true, ml: 350, teor: 45 })).data;

  const soMl = await api("ana", "PUT", "/api/food/" + ana.id, { ml: 300 });
  assert.deepEqual([soMl.data.ml, soMl.data.teor, soMl.data.kcal], [300, 5, kcal(300, 5)]);
  const soTeor = await api("ana", "PUT", "/api/food/" + ana.id, { teor: 12 });
  assert.deepEqual([soTeor.data.ml, soTeor.data.teor, soTeor.data.kcal], [300, 12, kcal(300, 12)]);
  const semTeor = await api("ana", "PUT", "/api/food/" + ana.id, { teor: null });
  assert.deepEqual([semTeor.data.ml, semTeor.data.teor, semTeor.data.kcal], [300, null, null]);
  const volta = await api("ana", "PUT", "/api/food/" + ana.id, { ml: 400 });
  assert.deepEqual([volta.data.ml, volta.data.teor], [400, null]);
  await api("ana", "PUT", "/api/food/" + ana.id, { teor: 6 });
  const semMl = await api("ana", "PUT", "/api/food/" + ana.id, { ml: null });
  assert.deepEqual([semMl.data.ml, semMl.data.teor, semMl.data.kcal], [null, null, null]);

  assert.equal((await api("ana", "PUT", "/api/food/" + ana.id, { ml: null, teor: 6 })).status, 400);
  assert.equal((await api("ana", "PUT", "/api/food/" + ana.id, { ml: null, teor: -1 })).status, 400);
  await api("ana", "PUT", "/api/food/" + ana.id, { ml: 250, teor: 5 });
  for (const teor of [-1, 101, 0]) assert.equal((await api("ana", "PUT", "/api/food/" + ana.id, { teor })).status, 400);
  assert.equal((await api("ana", "PUT", "/api/food/" + ana.id, { ml: -5 })).status, 400);
  const intacta = (await api("ana", "GET", "/api/food?from=" + D + "&to=" + D)).data.entries.find((x: any) => x.id === ana.id);
  assert.deepEqual([intacta.ml, intacta.teor], [250, 5]);
  assert.equal((await api("bia", "PUT", "/api/food/" + ana.id, { ml: 1 })).status, 404);
  const doBia = (await api("bia", "GET", "/api/food?from=" + D + "&to=" + D)).data;
  const linha = doBia.entries.find((x: any) => x.id === bia.id);
  assert.deepEqual([linha?.ml, linha?.teor, linha?.kcal], [350, 45, kcal(350, 45)]);
});
