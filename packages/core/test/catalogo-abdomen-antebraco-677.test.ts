// #677 Abdômen, oblíquos, antebraço, ênfase por cabeça e "o que muda": o catálogo cresce sem mexer na semana de ninguém.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { TEXTO } from "../src/catalog-texto.ts";
import {
  CATALOG_BY_ID, EQUIPMENT, EXERCISES, EXERCISE_BY_ID, altsDoBanco, gerarSemana, planWeek, weeklyTargets,
} from "../src/index.ts";
import type { MuscleId, SubMuscleId, WeekInput } from "../src/index.ts";

const ABDOMEN = [
  "Air_Bike", "Flat_Bench_Lying_Leg_Raise", "Knee_Hip_Raise_On_Parallel_Bars", "Sit-Up", "Jackknife_Sit-Up", "Cross-Body_Crunch",
  "Oblique_Crunches_-_On_The_Floor", "Decline_Crunch", "Russian_Twist", "Pallof_Press",
];
const ANTEBRACO = [
  "Palms-Up_Barbell_Wrist_Curl_Over_A_Bench", "Palms-Down_Wrist_Curl_Over_A_Bench", "Seated_Dumbbell_Palms-Up_Wrist_Curl", "Farmers_Walk",
];
const NOVOS = [...ABDOMEN, ...ANTEBRACO];
/** Todos os IDs que já existiam antes da #677 (Worker, MCP e D1 guardam estes). */
const IDS_ANTIGOS = `
  Incline_Dumbbell_Press Leverage_Chest_Press Butterfly Cable_Crossover Dumbbell_Bench_Press Barbell_Bench_Press_-_Medium_Grip Pushups
  Wide-Grip_Lat_Pulldown Seated_Cable_Rows Leverage_Iso_Row One-Arm_Dumbbell_Row Pullups Bent_Over_Barbell_Row Straight-Arm_Pulldown
  Cable_Seated_Lateral_Raise Side_Lateral_Raise Machine_Shoulder_Military_Press Seated_Dumbbell_Press Lateral_Raise_-_With_Bands Dumbbell_Scaption
  Face_Pull Reverse_Flyes Reverse_Machine_Flyes Band_Pull_Apart External_Rotation_with_Band Scapular_Pull-Up Incline_Dumbbell_Curl Preacher_Curl
  Hammer_Curls High_Cable_Curls Machine_Bicep_Curl EZ-Bar_Curl Barbell_Curl Cable_Rope_Overhead_Triceps_Extension Triceps_Pushdown
  Machine_Triceps_Extension EZ-Bar_Skullcrusher Dips_-_Triceps_Version Close-Grip_Barbell_Bench_Press Hack_Squat Leg_Press Smith_Machine_Squat
  Barbell_Full_Squat Leg_Extensions Goblet_Squat Dumbbell_Lunges Romanian_Deadlift Seated_Leg_Curl Lying_Leg_Curls Stiff-Legged_Dumbbell_Deadlift
  Barbell_Hip_Thrust Dumbbell_Rear_Lunge Butt_Lift_Bridge Standing_Calf_Raises Calf_Press_On_The_Leg_Press_Machine Seated_Calf_Raise
  Standing_Dumbbell_Calf_Raise Cable_Crunch Hanging_Leg_Raise Dead_Bug Plank Arnold_Dumbbell_Press Standing_Military_Press Seated_Side_Lateral_Raise
  One-Arm_Incline_Lateral_Raise Standing_Low-Pulley_Deltoid_Raise Front_Dumbbell_Raise Front_Cable_Raise Upright_Barbell_Row Cable_Rear_Delt_Fly
  Bent_Over_Dumbbell_Rear_Delt_Raise_With_Head_On_Bench Cable_Rope_Rear-Delt_Rows Dumbbell_Bicep_Curl Cable_Preacher_Curl Machine_Preacher_Curls
  Standing_Biceps_Cable_Curl Cable_Hammer_Curls_-_Rope_Attachment Spider_Curl Concentration_Curls Zottman_Curl Reverse_Barbell_Curl
  Triceps_Pushdown_-_Rope_Attachment Standing_Dumbbell_Triceps_Extension Standing_Overhead_Barbell_Triceps_Extension Lying_Dumbbell_Tricep_Extension
  Reverse_Grip_Triceps_Pushdown Cable_One_Arm_Tricep_Extension Tricep_Dumbbell_Kickback Bench_Dips Close-Grip_Front_Lat_Pulldown
  Underhand_Cable_Pulldowns One_Arm_Lat_Pulldown Chin-Up T-Bar_Row_with_Handle Seated_One-arm_Cable_Pulley_Rows Bent_Over_Two-Dumbbell_Row Inverted_Row
  Bent-Arm_Dumbbell_Pullover Barbell_Shrug Hyperextensions_Back_Extensions Barbell_Incline_Bench_Press_-_Medium_Grip Leverage_Incline_Chest_Press
  Dumbbell_Flyes Incline_Dumbbell_Flyes Low_Cable_Crossover Smith_Machine_Incline_Bench_Press Front_Barbell_Squat Split_Squat_with_Dumbbells
  Dumbbell_Step_Ups Thigh_Adductor Barbell_Deadlift Pull_Through Barbell_Glute_Bridge One-Legged_Cable_Kickback Thigh_Abductor Donkey_Calf_Raises
  Crunches Reverse_Crunch Ab_Crunch_Machine Ab_Roller Side_Bridge Star_Jump Knee_Push-Up Wall_Push-Up Push-Ups_-_Close_Triceps_Position
  Knee_Close_Push-Up Pike_Push-Up Prone_W_Raise Prone_Y_Raise Prone_T_Raise Bodyweight_Squat Bodyweight_Split_Squat Long_Lever_Glute_Bridge
  Single_Leg_Bodyweight_Deadlift Bodyweight_Reverse_Lunge Single_Leg_Glute_Bridge Side_Lying_Hip_Abduction Single_Leg_Bodyweight_Calf_Raise
  Bodyweight_Calf_Raise Running_Treadmill Walking_Treadmill Bicycling_Stationary Recumbent_Bike Elliptical_Trainer Stairmaster Rowing_Stationary
  Trail_Running_Walking Rope_Jumping HIIT
`.trim().split(/\s+/);

test("nenhum ID antigo mudou ou sumiu", () => {
  assert.equal(IDS_ANTIGOS.length, 149);
  for (const id of IDS_ANTIGOS) assert.ok(CATALOG_BY_ID[id], `sumiu: ${id}`);
});

test("≥ 15 de abdômen e oblíquos e ≥ 4 de antebraço, com músculos, repetições, dor e como fazer", () => {
  assert.ok(EXERCISES.filter((e) => e.m === "core").length >= 15);
  assert.ok(EXERCISES.filter((e) => e.subMuscles?.[0] === "antebraco").length >= 4);
  for (const id of NOVOS) {
    const e = EXERCISE_BY_ID[id];
    assert.ok(e, id);
    assert.ok(e.subMuscles?.length && e.eficiencia && e.popularidade, `${id}: músculos`);
    assert.ok(e.r[0] >= 5 && e.r[0] <= e.r[1], `${id}: faixa`);
    assert.ok(Object.keys(e.joints).length, `${id}: regiões de dor`);
    assert.ok(e.planOff, `${id}: fora da montagem automática`);
    const t = TEXTO[id];
    assert.ok(t && t.howTo.length >= 3 && t.tips.length >= 2 && t.mistakes.length >= 2, `${id}: texto`);
  }
});

// ---------- a semana de quem já usa o app ----------
const EQUIPAMENTOS = { academia: EQUIPMENT.map((e) => e.id), halteres: ["halteres", "banco"], semNada: [] as string[] };
const PERFIS: { priorities: MuscleId[]; subPriorities: SubMuscleId[] }[] = [
  { priorities: [], subPriorities: [] }, { priorities: ["biceps"], subPriorities: [] }, { priorities: ["biceps", "core"], subPriorities: [] },
  { priorities: ["biceps"], subPriorities: ["antebraco"] }, { priorities: ["core"], subPriorities: ["obliquos"] },
];

function semanas() {
  const out: Record<string, unknown> = {};
  for (const [onde, equipamentos] of Object.entries(EQUIPAMENTOS)) for (const [i, p] of PERFIS.entries()) for (const nivel of [0, 2] as const) for (const min of [30, 75]) {
    const k = `${onde}/perfil ${i}/nível ${nivel}/${min} min`, dias = ["seg", "ter", "qui", "sex"];
    const inp: WeekInput = {
      weekStart: "2026-07-06", today: "2026-07-06", sets: {}, attendance: {}, targets: weeklyTargets(nivel, p.priorities), alternativasDe: altsDoBanco,
      profile: { daysUsual: dias, daysTarget: 4, minutes: min, dayGym: {}, gyms: equipamentos.length ? [{ id: "g", equipment: equipamentos }] : [], pains: [], ...p },
    };
    out[`${k}/semana`] = planWeek(inp).days.map((d) => d.plan?.items ?? []);
    for (const semente of [undefined, "a", "b"]) out[`${k}/gerador ${semente ?? ""}`] = gerarSemana({
      sexo: "m", nivel, prioridades: p.priorities, equipamentos, dias, minutos: min, semente,
    }).dias;
  }
  return out;
}

test("semana idêntica com e sem os exercícios novos: nada troca e o volume de bíceps não cai", () => {
  const com = semanas();
  const guardados = [...EXERCISES];
  let sem: Record<string, unknown>;
  EXERCISES.splice(0, EXERCISES.length, ...guardados.filter((e) => !NOVOS.includes(e.id)));
  try { sem = semanas(); } finally { EXERCISES.splice(0, EXERCISES.length, ...guardados); }
  for (const k of Object.keys(com)) assert.deepEqual(com[k], sem[k], k);
  const itens = JSON.stringify(Object.values(com));
  assert.match(itens, /"muscle":"biceps"/);
  for (const id of ANTEBRACO) assert.ok(!itens.includes(id), `${id} entrou na semana`);
});

test("quem ativa o flexor do quadril marca dor no quadril", () => {
  for (const id of ["Sit-Up", "Jackknife_Sit-Up", "Russian_Twist", "Knee_Hip_Raise_On_Parallel_Bars"]) assert.ok(EXERCISE_BY_ID[id].joints.quadril, id);
});

// ---------- ênfase por cabeça ----------
test("ênfase por cabeça: só em bíceps e tríceps, com a cabeça certa; no tríceps bate com a subparte principal", () => {
  const marcados = EXERCISES.filter((e) => e.cabeca);
  for (const e of marcados) {
    assert.ok(e.m === "biceps" || e.m === "triceps", e.id);
    if (e.m === "biceps") { assert.ok(e.cabeca === "longa" || e.cabeca === "curta", e.id); assert.equal(e.subMuscles![0], "biceps", e.id); }
    else assert.equal(e.subMuscles![0], `triceps_${e.cabeca === "medial" ? "lateral" : e.cabeca}`, e.id);
  }
  assert.equal(EXERCISE_BY_ID.Incline_Dumbbell_Curl.cabeca, "longa");
  assert.equal(EXERCISE_BY_ID.Preacher_Curl.cabeca, "curta");
  assert.equal(EXERCISE_BY_ID.Cable_Rope_Overhead_Triceps_Extension.cabeca, "longa");
});

// ---------- o que muda ----------
test("\"o que muda\": uma frase em toda rosca, extensão de tríceps, supino, elevação lateral, remada e puxada", () => {
  const nome = /^(Rosca|Supino|Remada|Puxada|Pulldown|Elevação lateral|Barra fixa|Tríceps)|\(serrote\)/;
  const familias = ["curl", "ext", "lateral", "row", "pull_v"];
  const alvo = EXERCISES.filter((e) => nome.test(e.nm) || familias.includes(e.fam ?? ""));
  assert.ok(alvo.length >= 60, `${alvo.length}`);
  for (const e of alvo) {
    const m = TEXTO[e.id]?.muda ?? "";
    assert.ok(m.length >= 30 && m.length <= 160 && m.endsWith(".") && !m.slice(0, -1).includes(". "), `${e.id}: ${m.length} "${m}"`);
  }
});

test("docs/animacoes/porcoes.md está em dia com o catálogo", () => {
  execFileSync(process.execPath, ["--no-warnings", fileURLToPath(new URL("../../../scripts/porcoes.mjs", import.meta.url)), "--check"], { stdio: "pipe" });
});
