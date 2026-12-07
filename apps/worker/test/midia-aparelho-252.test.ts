// F-11 (#252): mídia de APARELHO em stand-by até a F-12 (#253). Envio novo é recusado com mensagem clara; mídia de EXERCÍCIO segue igual;
// o que já estava guardado continua legível; religar é mudar a constante (aqui, o interruptor do Worker).
import { test } from "node:test";
import assert from "node:assert/strict";
import { MIDIA_APARELHO_ATIVA } from "@ciclo/core";
import { call, makeEnv } from "./fakes.ts";
import { midiaAparelho } from "../src/api.ts";

const PNG = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4, 5, 6]);
const up = (env: any, qs: string) => call(env, "POST", `/api/media${qs}`, { user: "ana", raw: PNG, ct: "image/png" });

test("a constante vem desligada e o Worker segue ela", () => {
  assert.equal(MIDIA_APARELHO_ATIVA, false);
  assert.equal(midiaAparelho.ativa, false);
});

test("stand-by: aparelho recusado com 403 e mensagem; exercício aceito; nada vai ao R2 no recusado", async () => {
  const env = makeEnv();
  assert.equal((await call(env, "PUT", "/api/gyms/a", { user: "ana", body: { name: "A" } })).status, 200);
  const r = await up(env, "?gymId=a&equipmentId=halteres&note=pino");
  assert.equal(r.status, 403);
  assert.match(r.text, /em pausa/);
  assert.equal(env.MEDIA.m.size, 0);
  assert.equal((await up(env, "?equipmentId=halteres")).status, 403, "sem lugar também recusa pelo stand-by");
  const ex = await up(env, "?exerciseId=supino&note=ok");
  assert.equal(ex.status, 201);
  assert.equal(env.MEDIA.m.size, 1);
  assert.equal((await call(env, "GET", "/api/media?exerciseId=supino", { user: "ana" })).data.media.length, 1);
});

test("religar (F-12): o mesmo envio de aparelho passa a ser aceito", async () => {
  const env = makeEnv();
  assert.equal((await call(env, "PUT", "/api/gyms/a", { user: "ana", body: { name: "A" } })).status, 200);
  midiaAparelho.ativa = true;
  try { assert.equal((await up(env, "?gymId=a&equipmentId=halteres")).status, 201); } finally { midiaAparelho.ativa = false; }
});
