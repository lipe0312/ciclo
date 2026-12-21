// #482 "Seus próximos passos" da Hoje: no máximo 3 itens, ordem fixa, cada um some quando a resposta existe. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EQUIP_ACADEMIA_PADRAO, PERFIL_ADIA_DIAS, proximosPassos } from "../src/index.ts";

const HOJE = "2026-12-17";
const gymPadrao = { id: "acad1", name: "Academia 1", kind: "academia", equipment: [...EQUIP_ACADEMIA_PADRAO] };
import type { ProximosPassosCtx } from "../src/index.ts";
const ctx: ProximosPassosCtx = { primeiroValor: true, checkup: "feito", gyms: [gymPadrao], adiadoEm: null, hoje: HOJE };
const ids = (p: object, c = ctx) => proximosPassos(p, c).map((x) => x.id);

test("conta sem respostas opcionais: IA, aparelhos e comida, nessa ordem, no máximo 3", () => {
  assert.deepEqual(ids({}), ["ia", "aparelhos", "comida"]);
  assert.deepEqual(ids({}, { ...ctx, checkup: "pulado" }), ["ia", "aparelhos", "comida"], "o 4º (perfil) fica de fora do teto de 3");
  assert.ok(proximosPassos({}, { ...ctx, checkup: "pulado" }).length <= 3);
});
test("cada item some quando a resposta existe", () => {
  assert.deepEqual(ids({ ia: { usa: ["chat"], principal: "claude" } }), ["aparelhos", "comida"]);
  assert.deepEqual(ids({ diet: { mode: "leve" } }), ["ia", "aparelhos"]);
  assert.deepEqual(ids({}, { ...ctx, gyms: [{ ...gymPadrao, equipment: ["halteres"] }] }), ["ia", "comida"], "academia editada");
  assert.deepEqual(ids({}, { ...ctx, gyms: [{ ...gymPadrao, name: "Smart Fit" }] }), ["ia", "comida"], "academia renomeada");
  assert.deepEqual(ids({ ia: { usa: [], principal: "claude" }, diet: { mode: "zero" } }, { ...ctx, gyms: [] }), []);
});
test("IA vazia: sem objeto, sem uso e sem principal", () => {
  assert.ok(ids({ ia: { usa: [] } }).includes("ia"));
  assert.ok(!ids({ ia: { usa: [], principal: "claude" } }).includes("ia"));
});
test("Casa nunca é 'academia do padrão'", () => {
  assert.ok(!ids({}, { ...ctx, gyms: [{ id: "casa", name: "Casa", kind: "casa", equipment: ["halteres"] }] }).includes("aparelhos"));
});
test("Perfil de treino: só com checkup pulado; entra quando há vaga", () => {
  const sem = { ia: { usa: [], principal: "claude" }, diet: { mode: "leve" } };
  assert.deepEqual(ids(sem, { ...ctx, gyms: [], checkup: "pulado" }), ["perfil"]);
  assert.deepEqual(ids(sem, { ...ctx, gyms: [] }), []);
  assert.equal(proximosPassos(sem, { ...ctx, gyms: [], checkup: "pulado" })[0].href, "#perfil");
});
test("destinos", () => {
  const p = proximosPassos({}, ctx);
  assert.deepEqual(p.map((x) => x.href), ["#perfil/ia", "#academias", null]);
  assert.equal(p[2].acao, "folha-comida");
});
test("antes do primeiro valor ou adiado há menos de 7 dias: lista vazia; depois dos 7 dias volta", () => {
  assert.deepEqual(ids({}, { ...ctx, primeiroValor: false }), []);
  assert.deepEqual(ids({}, { ...ctx, adiadoEm: "2026-12-12" }), []);
  assert.equal(PERFIL_ADIA_DIAS, 7);
  assert.equal(ids({}, { ...ctx, adiadoEm: "2026-12-10" }).length, 3);
});
