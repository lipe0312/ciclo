// #664 Quem tem pouco equipamento não perde exercício com carga para as variações sem carga (`reserva`).
import { test } from "node:test";
import assert from "node:assert/strict";
import { candidates, EQUIPMENT, EXERCISES, EXERCISE_BY_ID, gerarSemana, planDay, planWeek, weeklyTargets } from "../src/index.ts";
import type { MuscleId, Pain, PlanItem } from "../src/index.ts";

const RESERVA = EXERCISES.filter((e) => e.reserva).map((e) => e.id);
const ACADEMIA_PARCIAL = ["halteres", "banco", "polia", "legpress", "extensora", "flexora"];
const KITS: [string, string[]][] = [["elástico", ["elastico"]], ["barra fixa", ["barrafixa"]], ["halteres", ["halteres"]],
  ["halteres e banco", ["halteres", "banco"]], ["academia parcial", ACADEMIA_PARCIAL], ["academia completa", EQUIPMENT.map((e) => e.id)]];
const DORES: Pain[][] = [[], [{ region: "ombro_d", intensity: 1 }], [{ region: "joelho_e", intensity: 2 }]];
const comCarga = (itens: readonly PlanItem[]) => itens.filter((i) => EXERCISE_BY_ID[i.exerciseId].eq.length).map((i) => i.exerciseId);

/** Os treinos de um kit, com (`evitar` vazio) e sem (`evitar` = reserva) as variações sem carga. Cada entrada é um dia. */
function treinos(equipment: string[], nivel: 0 | 1 | 2 | 3, min: number, pains: Pain[], evitar: string[]): [string, PlanItem[]][] {
  const out: [string, PlanItem[]][] = [];
  for (const lg of [null, "sup"] as const) out.push([`dia ${lg}`, planDay({ targets: weeklyTargets(nivel, []), done: {}, freq: {}, priorities: [], daysLeft: 3, minutes: min, lastGroup: lg, mode: "normal", equipment, pains, avoid: evitar }).items]);
  const w = planWeek({ weekStart: "2026-07-06", today: "2026-07-06", sets: {}, attendance: {}, targets: weeklyTargets(nivel, []),
    profile: { daysUsual: ["seg", "ter", "qui", "sex"], daysTarget: 4, minutes: min, priorities: [], dayGym: {}, gyms: [{ id: "a", equipment }], pains, avoid: evitar } });
  for (const d of w.days) if (d.plan) out.push([`semana ${d.dow}`, d.plan.items]);
  const g = gerarSemana({ sexo: "m", nivel, prioridades: [], equipamentos: equipment, dias: ["seg", "ter", "qui", "sex"], minutos: min, dores: pains, evitar });
  for (const d of g.dias) out.push([`gerador ${d.dow}`, d.itens]);
  return out;
}

for (const [nome, equipment] of KITS) test(`${nome}: nenhum exercício com carga é trocado por um sem carga`, () => {
  const falhas: string[] = [];
  for (const nivel of [0, 1, 2, 3] as const) for (const min of [30, 45, 60, 90]) for (const pains of DORES) {
    const antes = treinos(equipment, nivel, min, pains, RESERVA), depois = treinos(equipment, nivel, min, pains, []);
    antes.forEach(([onde, a], k) => {
      const d = depois[k]?.[1] ?? [], agora = comCarga(d), sumiram = comCarga(a).filter((id) => !agora.includes(id));
      const caso = `${onde}, nível ${nivel}, ${min} min, ${pains[0]?.region ?? "sem dor"}`;
      if (sumiram.length) falhas.push(`${caso}: saiu ${sumiram.join()}`);
      // e nenhuma reserva num músculo que já tem exercício com carga no dia
      const carregados = new Set<MuscleId>(d.filter((i) => EXERCISE_BY_ID[i.exerciseId].eq.length).map((i) => i.muscle));
      for (const i of d) if (EXERCISE_BY_ID[i.exerciseId].reserva && carregados.has(i.muscle)) falhas.push(`${caso}: ${i.exerciseId} junto de carga`);
    });
  }
  assert.deepEqual(falhas.slice(0, 8), [], `${falhas.length} casos`);
});

test("a variação sem carga que a pessoa fixou continua candidata", () => {
  const ids = (pinned: Record<string, string>) => candidates("peito", { equipment: EQUIPMENT.map((e) => e.id), pinned }).map((c) => c.ex.id);
  assert.ok(ids({ peito: "Wall_Push-Up" }).includes("Wall_Push-Up"));
  assert.ok(!ids({}).includes("Wall_Push-Up"));
});
