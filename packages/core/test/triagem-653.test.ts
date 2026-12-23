// #653 As duas perguntas novas dos Primeiros passos (o que atrapalha; o que mais cuidar): schema, patch, contexto da IA e "Seus próximos
// passos". Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ACOMPANHAR, BARREIRAS, PERFIL_ROTULO, contextSummary, contexto, manterOpcionais, montarPerfilApp, patchDoPasso, perfilVazio,
  proximosPassos, validateProfilePatch,
} from "../src/index.ts";
import type { ProximosPassosCtx } from "../src/index.ts";

test("lista fechada: valores válidos passam, inválido e repetido são recusados com rótulo humano", () => {
  assert.deepEqual(Object.keys(BARREIRAS), ["tempo", "constancia", "nao_sei", "enjoo", "nada"]);
  assert.deepEqual(Object.keys(ACOMPANHAR), ["comida", "sono", "agua", "medidas"]);
  for (const barreira of Object.keys(BARREIRAS)) assert.equal(validateProfilePatch({ barreira }).ok, true, barreira);
  for (const acompanhar of [[], ["comida"], Object.keys(ACOMPANHAR)]) {
    const r = validateProfilePatch({ acompanhar });
    assert.deepEqual(r.ok && r.value.acompanhar, acompanhar, "lista vazia = só o treino, e fica salva");
  }
  for (const ruim of [{ barreira: "preguica" }, { barreira: 1 }, { barreira: ["tempo"] }, { acompanhar: "sono" }, { acompanhar: ["alcool"] }, { acompanhar: ["sono", "sono"] }]) {
    const r = validateProfilePatch(ruim);
    assert.equal(r.ok, false, JSON.stringify(ruim));
  }
  assert.ok(PERFIL_ROTULO.barreira && PERFIL_ROTULO.acompanhar);
});

test("patchDoPasso: só o que foi respondido; o app remonta e o PUT inteiro não apaga", () => {
  assert.deepEqual(patchDoPasso("barreira", perfilVazio()), {});
  assert.deepEqual(patchDoPasso("acompanhar", perfilVazio()), {});
  assert.deepEqual(patchDoPasso("barreira", { barreira: "tempo", acompanhar: ["sono"] }), { barreira: "tempo" });
  assert.deepEqual(patchDoPasso("acompanhar", { acompanhar: [] }), { acompanhar: [] });
  const salvo = { barreira: "enjoo", acompanhar: ["agua"] };
  const app = montarPerfilApp(salvo);
  assert.equal(app.barreira, "enjoo");
  assert.deepEqual(app.acompanhar, ["agua"]);
  assert.equal(montarPerfilApp({ barreira: ["x"], acompanhar: "y" }).barreira, undefined);
  assert.deepEqual(manterOpcionais(salvo, { minutes: 45 }), { minutes: 45, ...salvo });
});

test("o que a IA da pessoa lê leva as duas respostas, só quando respondidas", () => {
  const sem = contextSummary({}, 1).texto;
  assert.doesNotMatch(sem, /Atrapalha|cuidar/);
  const com = contextSummary({ barreira: "tempo", acompanhar: ["comida", "sono"] }, 1).texto;
  assert.match(com, /Atrapalha o treino: falta de tempo\./);
  assert.match(com, /Quer cuidar também de: comida, sono\./);
  assert.match(contextSummary({ acompanhar: [] }, 1).texto, /Quer cuidar só do treino/);
  const e = { data: "2026-12-23", aparelhos: [], dores: [] };
  const fatia = contexto("tempo", { ...e, perfil: { barreira: "nao_sei", acompanhar: ["agua"] } }).objetivo as Record<string, unknown>;
  assert.equal(fatia.atrapalha, "não saber o que fazer");
  assert.deepEqual(fatia.cuidar, ["água"]);
  const vazia = contexto("tempo", { ...e, perfil: {} }).objetivo;
  assert.ok(!("atrapalha" in vazia) && !("cuidar" in vazia));
  const lixo = contexto("tempo", { ...e, perfil: { barreira: "constructor", acompanhar: ["__proto__"] } }).objetivo;
  assert.ok(!("atrapalha" in lixo) && !("cuidar" in lixo));
});

// ---------- Seus próximos passos ----------
const ctx: ProximosPassosCtx = { primeiroValor: true, checkup: "feito", gyms: [], adiadoEm: null, hoje: "2026-12-23" };
const casa = (equipment: string[]) => ({ id: "casa", name: "Casa", kind: "casa", equipment });
const ids = (p: object, c: ProximosPassosCtx = ctx) => proximosPassos(p, c).map((x) => x.id);
const BASE = { ia: { usa: [], testarGratis: false }, diet: { mode: "leve" } };

test("casa: pede o equipamento a quem marcou Casa e não informou, e leva à tela que já existe", () => {
  const p = { ...BASE, places: ["casa"] };
  const item = proximosPassos(p, { ...ctx, gyms: [casa([])] })[0];
  assert.deepEqual([item.id, item.titulo, item.href], ["casa", "O que você tem em casa?", "#academias/casa"]);
  assert.deepEqual(ids(p, { ...ctx, gyms: [casa(["halteres"])] }), [], "já marcou na academia Casa");
  assert.deepEqual(ids({ ...p, equipamentos: [] }, { ...ctx, gyms: [casa([])] }), [], "respondeu 'nada' na tela antiga: não volta");
  assert.deepEqual(ids({ ...p, equipamentos: ["elastico"] }), [], "sem academia, o perfil vale");
  assert.equal(proximosPassos(p, ctx)[0].href, "#perfil/onde", "sem lugar nenhum, o seletor do Perfil vale");
  assert.equal(proximosPassos(p, { ...ctx, gyms: [{ id: "acad2", name: "Studio", equipment: ["halteres"] }] })[0].href, "#academias/novo");
  assert.deepEqual(ids({ ...BASE, places: ["academia"] }), [], "sem Casa marcada");
});

test("'Não uso IA' não vê 'Conectar a sua IA'; quem quer testar ou não respondeu vê", () => {
  assert.ok(!ids({ ia: { usa: [], testarGratis: false } }).includes("ia"));
  assert.ok(ids({ ia: { usa: [], testarGratis: true } }).includes("ia"));
  assert.ok(ids({ ia: { usa: [] } }).includes("ia"), "rascunho sem a escolha do teste");
  assert.ok(ids({}).includes("ia"));
});

test("acompanhar define a ordem: comida escolhida vem primeiro; 'só o treino' joga a comida para o fim; nunca mais de 3", () => {
  const gyms = [casa([])], p = { places: ["casa"] };
  assert.deepEqual(ids(p, { ...ctx, gyms }), ["ia", "casa", "comida"]);
  assert.deepEqual(ids({ ...p, acompanhar: ["comida"] }, { ...ctx, gyms }), ["comida", "ia", "casa"]);
  assert.deepEqual(ids({ ...p, acompanhar: ["sono"] }, { ...ctx, gyms }), ["ia", "casa", "comida"], "sem item de sono: nada muda");
  assert.deepEqual(ids({ ...p, acompanhar: [] }, { ...ctx, gyms, checkup: "pulado" }), ["ia", "casa", "perfil"]);
});
