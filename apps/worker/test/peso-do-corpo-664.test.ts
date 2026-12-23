// #664 Em casa sem equipamento e com dor no ombro, o "Gerar treino" de um dia de superior não tem o que montar:
// a recusa diz que é pela dor. Dados fictícios (conta "ana").
import { test } from "node:test";
import assert from "node:assert/strict";
import { call, makeEnv } from "./fakes.ts";

const QUA = "2026-11-18", QUI = "2026-11-19";

test("gerar treino recusado por dor: a mensagem fala da dor e do profissional; sem dor, gera", async (t) => {
  t.mock.method(Date, "now", () => Date.parse(`${QUA}T15:00:00Z`));
  const env = makeEnv();
  const c = (m: string, p: string, body?: unknown) => call(env, m, p, { user: "ana", body });
  const perfil = await c("PUT", "/api/profile", { data: { level: 1, priorities: [], minutes: 60, daysTarget: 3, daysUsual: ["seg", "qua", "sex"], prefs: {}, pinned: {}, avoid: [], places: ["casa"], goal: { id: "massa_geral", statement: "objetivo fictício" }, meta: { confirmed: true } } });
  assert.equal(perfil.status, 200, perfil.text);
  const dor = await c("POST", "/api/pains", { region: "ombro_d", intensity: 1 });
  assert.equal(dor.status, 201, dor.text);
  const r = await c("POST", `/api/week/day/${QUI}/gerar-treino`, { today: QUA });
  assert.equal(r.status, 409, r.text);
  assert.match(r.text, /dor marcada.*profissional de saúde/);
  assert.equal((await c("POST", `/api/pains/${dor.data.id}/resolve`, {})).status, 200);
  const ok = await c("POST", `/api/week/day/${QUI}/gerar-treino`, { today: QUA });
  assert.equal(ok.status, 200, ok.text);
});
