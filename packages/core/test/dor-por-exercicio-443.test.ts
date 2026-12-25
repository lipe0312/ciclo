// #443 Dor leve num músculo tira só o exercício que usa a região; dor média ou forte tira o músculo inteiro. Vale para toda
// porção com músculo (adutores e serrátil foram os casos da decisão). Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { EQUIPMENT, EXERCISES, EXERCISE_BY_ID, PAIN_PORCOES, contextoDaDor, dorDaLinha, exerciciosApontados, exerciciosDaDor, gerarSemana, painBlocks, validarSemana } from "../src/index.ts";
import { filtrarPii, suspeitaPii } from "../src/pii.ts";
import { carregaDor } from "../src/gerador.ts";
import type { MuscleId, Pain, PerfilGerador } from "../src/index.ts";

const base = (dores: Pain[]): PerfilGerador => ({
  sexo: "m", nivel: 1, prioridades: ["quad", "peito", "costas"], equipamentos: EQUIPMENT.map((e) => e.id), dias: ["seg", "ter", "qui", "sex"], diasMeta: 4, minutos: 60, dores,
});
const bloqueia = (id: string, region: string, intensity: 1 | 2 | 3) => {
  const d: Pain[] = [{ region, intensity }];
  return painBlocks(EXERCISE_BY_ID[id], d) || carregaDor(EXERCISE_BY_ID[id], d);
};
const semana = (region: string, intensity: 1 | 2 | 3) => {
  const p = base([{ region, intensity }]), s = gerarSemana(p);
  assert.deepEqual(validarSemana(s, p), []);
  return { s, itens: s.dias.flatMap((d) => d.itens) };
};
const tem = (itens: { muscle: MuscleId }[], m: MuscleId) => itens.some((i) => i.muscle === m);

test("adutores leve: o quadríceps continua na semana, só o que usa os adutores direto sai", () => {
  const { itens } = semana("adutores-d", 1);
  assert.ok(tem(itens, "quad"));
  assert.equal(bloqueia("Thigh_Adductor", "adutores-d", 1), true);
  assert.equal(bloqueia("Leg_Extensions", "adutores-d", 1), false);
  assert.equal(bloqueia("Leg_Press", "adutores-d", 1), false);
  assert.ok(!itens.some((i) => i.exerciseId === "Thigh_Adductor"));
});

test("serrátil leve: o peito continua na semana", () => {
  assert.ok(tem(semana("serratil-e", 1).itens, "peito"));
});

test("adutores e serrátil fortes: o músculo inteiro sai, com o motivo dor", () => {
  for (const [region, m] of [["adutores-d", "quad"], ["serratil-e", "peito"]] as const) {
    const { s, itens } = semana(region, 3);
    assert.ok(!tem(itens, m), region);
    assert.ok(s.fora.some((f) => f.musculo === m && f.motivo === "dor"), region);
  }
});

test("toda porção com músculo: leve nunca tira o músculo inteiro; média e forte tiram tudo", () => {
  for (const r of PAIN_PORCOES.filter((x) => x.musculo)) {
    const doMusculo = EXERCISES.filter((e) => e.m === r.musculo && !e.planOff);
    if (!doMusculo.length) continue; // sem exercício planejável (antebraço): não há o que liberar
    assert.ok(doMusculo.some((e) => !bloqueia(e.id, r.id, 1)), `${r.id} leve tirou ${r.musculo} inteiro`);
    for (const i of [2, 3] as const) for (const e of doMusculo) assert.equal(bloqueia(e.id, r.id, i), true, `${r.id} (${i}) libera ${e.id}`);
  }
});

test("leve numa parte do músculo tira o exercício que mira a parte e deixa o resto", () => {
  assert.equal(bloqueia("Incline_Dumbbell_Press", "peito-superior-d", 1), true);
  assert.equal(bloqueia("Butterfly", "peito-superior-d", 1), false);
  assert.equal(bloqueia("Side_Lateral_Raise", "deltoide-lateral-e", 1), true);
  assert.equal(bloqueia("Wide-Grip_Lat_Pulldown", "dorsal-e", 1), true);
  assert.equal(bloqueia("Seated_Cable_Rows", "romboides-e", 1), true);
  assert.equal(bloqueia("Wide-Grip_Lat_Pulldown", "romboides-e", 1), false);
});

test("articulação não muda: dor leve no ombro ainda tira tudo que carrega o ombro", () => {
  assert.equal(bloqueia("Side_Lateral_Raise", "ombro_e", 1), true);
});

// ---------- o exercício apontado em "Em qual exercício?" ----------
const EXT = EXERCISE_BY_ID.Leg_Extensions;
const contexto = (nm: string) => `durante exercício · ${nm} · pontada`;

test("contexto da dor: só o nome inteiro do catálogo num trecho aponta o exercício", () => {
  assert.deepEqual(exerciciosDaDor(contexto(EXT.nm)), ["Leg_Extensions"]);
  assert.deepEqual(exerciciosDaDor(EXT.nm.toUpperCase()), ["Leg_Extensions"]);
  for (const x of [`doeu depois da ${EXT.nm} ontem`, "durante exercício · pontada", "", null, undefined, 7]) assert.deepEqual(exerciciosDaDor(x), [], String(x));
  assert.deepEqual(exerciciosDaDor(contextoDaDor("Leg_Extensions", "pontada ao subir")), ["Leg_Extensions"]);
  assert.ok(contextoDaDor("Leg_Extensions", "x".repeat(300))!.length <= 300);
  assert.equal(contextoDaDor(undefined, "pontada"), "pontada");
  assert.deepEqual(dorDaLinha({ region: "joelho_d", intensity: 1, context: contexto(EXT.nm) }), { region: "joelho_d", intensity: 1, exercicios: ["Leg_Extensions"] });
  assert.deepEqual(dorDaLinha({ region: "joelho_d", intensity: 1, context: null }), { region: "joelho_d", intensity: 1 }, "o texto livre não viaja");
});

test("o filtro de dado pessoal não corta o nome de nenhum exercício no contexto", () => {
  for (const e of EXERCISES) {
    const r = filtrarPii(contexto(e.nm)).texto;
    assert.deepEqual(exerciciosDaDor(r), [e.id], `${e.nm} → ${r}`);
    assert.equal(suspeitaPii(r), false, e.nm);
  }
});

test("exercício apontado sai em qualquer intensidade, da semana e do validador", () => {
  for (const intensity of [1, 2, 3] as const) {
    assert.equal(painBlocks(EXT, [{ region: "adutores-d", intensity, exercicios: ["Leg_Extensions"] }]), true);
    const p = base([{ region: "adutores-d", intensity, exercicios: ["Leg_Extensions"] }]), s = gerarSemana(p);
    assert.ok(!s.dias.some((d) => d.itens.some((i) => i.exerciseId === "Leg_Extensions")), `intensidade ${intensity}`);
    assert.deepEqual(validarSemana(s, p), []);
  }
});

test("dor leve: sai o apontado mais os de carga alta; sem apontar, a regra de cima", () => {
  const d: Pain[] = [{ region: "posterior-d", intensity: 1, exercicios: ["Romanian_Deadlift"] }];
  assert.equal(painBlocks(EXERCISE_BY_ID.Romanian_Deadlift, d), true);
  assert.equal(painBlocks(EXERCISE_BY_ID["Stiff-Legged_Dumbbell_Deadlift"], d), false);
  assert.equal(painBlocks(EXERCISE_BY_ID.Romanian_Deadlift, [{ region: "posterior-d", intensity: 1 }]), false);
  // apontar só soma: a cadeira adutora (mira a parte) continua fora e a carga alta também
  assert.equal(painBlocks(EXERCISE_BY_ID.Thigh_Adductor, [{ region: "adutores-d", intensity: 1, exercicios: ["Leg_Extensions"] }]), true);
  assert.equal(painBlocks(EXERCISE_BY_ID["Barbell_Bench_Press_-_Medium_Grip"], [{ region: "ombro_e", intensity: 1, exercicios: ["Leg_Extensions"] }]), true);
});

test("os apontados se somam: o id guardado vale mesmo sem o nome no texto, e um registro novo não solta o anterior", () => {
  const guardada = { context: "durante exercício · [nome removido]", exercicios: '["Leg_Extensions"]' }; // como vem do banco
  assert.deepEqual(exerciciosApontados(guardada), ["Leg_Extensions"]);
  assert.deepEqual(exerciciosApontados(guardada, { context: EXERCISE_BY_ID.Leg_Press.nm }), ["Leg_Extensions", "Leg_Press"]);
  assert.deepEqual(exerciciosApontados(guardada, { exercicios: ["Leg_Extensions"] }, { context: "pontada" }), ["Leg_Extensions"], "sem repetir");
  assert.deepEqual(dorDaLinha({ region: "joelho_d", intensity: 1, ...guardada }).exercicios, ["Leg_Extensions"]);
  for (const x of [null, undefined, "", "não é json", '{"a":1}', '["nao_existe",7]', 7]) assert.deepEqual(exerciciosApontados({ exercicios: x }), [], String(x));
});
