// F-11 (#252): mídia de APARELHO em stand-by até a F-12 (#253). Os testes seguem a constante MIDIA_APARELHO_ATIVA do core:
// false → envio novo de aparelho recusado (403 + mensagem), true → aceito. Mídia de EXERCÍCIO é igual nos dois casos,
// e o que já estava guardado continua legível durante a pausa. (Mídia de exercício no app: coberta aqui; o cenário e2e não semeia mídia.)
import { test } from "node:test";
import assert from "node:assert/strict";
import { MIDIA_APARELHO_ATIVA } from "@ciclo/core";
import { call, makeEnv } from "./fakes.ts";
import { midiaAparelho } from "../src/api.ts";

const PNG = new Uint8Array([137, 80, 78, 71, 1, 2, 3, 4, 5, 6]);
const up = (env: any, qs: string) => call(env, "POST", `/api/media${qs}`, { user: "ana", raw: PNG, ct: "image/png" });
const lugar = (env: any) => call(env, "PUT", "/api/gyms/a", { user: "ana", body: { name: "A" } });

test("o interruptor do Worker segue a constante do core", () => {
  assert.equal(midiaAparelho.ativa, MIDIA_APARELHO_ATIVA);
});

test("envio de aparelho: recusado com 403 e mensagem em stand-by, 201 quando ligado", async () => {
  const env = makeEnv(); await lugar(env);
  const r = await up(env, "?gymId=a&equipmentId=halteres&note=pino");
  if (MIDIA_APARELHO_ATIVA) { assert.equal(r.status, 201); return; }
  assert.equal(r.status, 403);
  assert.match(r.text, /em pausa/);
  assert.equal(env.MEDIA.m.size, 0, "nada vai ao R2");
  assert.equal((await up(env, "?equipmentId=halteres")).status, 403, "sem lugar também recusa pelo stand-by");
});

test("mídia de exercício é aceita e listada (com ou sem lugar, sem equipmentId)", async () => {
  const env = makeEnv(); await lugar(env);
  assert.equal((await up(env, "?exerciseId=supino&note=ok")).status, 201);
  assert.equal((await up(env, "?gymId=a&exerciseId=supino")).status, 201, "gymId sem equipmentId não é mídia de aparelho");
  assert.equal(env.MEDIA.m.size, 2);
  assert.equal((await call(env, "GET", "/api/media?exerciseId=supino", { user: "ana" })).data.media.length, 2);
});

test("mídia de aparelho já guardada continua legível durante a pausa", async () => {
  const env = makeEnv(); await lugar(env);
  midiaAparelho.ativa = true;
  let id: string;
  try { id = (await up(env, "?gymId=a&equipmentId=halteres&note=antiga")).data.id; } finally { midiaAparelho.ativa = MIDIA_APARELHO_ATIVA; }
  assert.ok(id);
  const arq = await call(env, "GET", `/api/media/${id}`, { user: "ana" });
  assert.equal(arq.status, 200);
  const lista = (await call(env, "GET", "/api/media?gymId=a&equipmentId=halteres", { user: "ana" })).data.media;
  assert.equal(lista.length, 1); assert.equal(lista[0].note, "antiga");
});
