// #664 Treino em casa sem nenhum equipamento: peso do corpo cobre os grupos que dá para cobrir, sem tomar o lugar
// dos aparelhos de quem treina em academia.
import { test } from "node:test";
import assert from "node:assert/strict";
import { TEXTO } from "../src/catalog-texto.ts";
import {
  AVISO_PESO_DO_CORPO_PP, avisoTreinoVazio, BANCO_ALTERNATIVAS, respostaTreinoHoje, topAlternativas, EQUIPMENT, EXERCISES, EXERCISE_BY_ID, MUSCULOS_DO_PLANO, SUB_MUSCLE_IDS, alternativas,
  altsDoBanco, entradaTreinoAtual, gerarSemana, planDay, planWeek, prioritiesFromSubs, semanaComGerador, weeklyTargets,
} from "../src/index.ts";
import type { DayInput, DayPlan, MuscleId, Pain, PlanItem, WeekInput } from "../src/index.ts";

const NOVOS = [
  "Knee_Push-Up", "Wall_Push-Up", "Push-Ups_-_Close_Triceps_Position", "Knee_Close_Push-Up", "Pike_Push-Up",
  "Prone_W_Raise", "Prone_Y_Raise", "Prone_T_Raise", "Bodyweight_Squat", "Bodyweight_Split_Squat", "Long_Lever_Glute_Bridge",
  "Single_Leg_Bodyweight_Deadlift", "Bodyweight_Reverse_Lunge", "Single_Leg_Glute_Bridge", "Side_Lying_Hip_Abduction",
  "Single_Leg_Bodyweight_Calf_Raise", "Bodyweight_Calf_Raise",
];
const NIVEIS = [0, 1, 2] as const, MINUTOS = [30, 45, 60];
const DOR_OMBRO: Pain[] = [{ region: "ombro_d", intensity: 1 }];
const ALL = EQUIPMENT.map((e) => e.id);
const COM_BICEPS_FORA = MUSCULOS_DO_PLANO.filter((m) => m !== "biceps");
const soCorpo = (itens: PlanItem[]) => itens.every((i) => EXERCISE_BY_ID[i.exerciseId].eq.length === 0);
const musculos = (itens: PlanItem[]) => new Set(itens.map((i) => i.muscle));

test("catálogo: os novos são só peso do corpo (sem móvel, barra ou toalha), sem nota 3 e com texto e alternativas", () => {
  for (const id of NOVOS) {
    const e = EXERCISE_BY_ID[id];
    assert.ok(e, id);
    assert.deepEqual(e.eq, [], `${id}: aparelho`);
    assert.equal(e.kind, "corpo", id);
    assert.equal(e.inc, 0, id);
    assert.ok(!e.planOff && !e.stretch, id);
    assert.ok(e.r[0] >= 5 && e.r[1] <= 30 && e.r[0] <= e.r[1], `${id}: reps`);
    assert.ok(e.rest >= 45 && e.rest <= 180, `${id}: descanso`);
    // sem carga para progredir: nunca "o principal" da subparte (assim o aparelho da academia continua na frente)
    assert.ok(Object.values(e.eficiencia ?? {}).length && Object.values(e.eficiencia ?? {}).every((v) => v <= 2), `${id}: nota`);
    const t = TEXTO[id];
    assert.ok(t && t.howTo.length >= 3 && t.tips.length && t.mistakes.length, `${id}: texto`);
    const tudo = [e.nm, ...(e.aliases ?? []), ...t.howTo, ...t.tips, ...t.mistakes].join(" ").toLowerCase();
    assert.doesNotMatch(tudo, /(?<![a-zà-ú])(cadeira|mesa|toalha|porta|barra|banco|sofá|degrau|cama|caixa|elástico|halter)/, `${id}: pede objeto`);
    assert.ok((BANCO_ALTERNATIVAS[id]?.length ?? 0) >= 1, `${id}: sem alternativa no banco`);
  }
  // região de dor: o que apoia o peso nas mãos carrega o ombro; o que ajoelha, o joelho; a flexão em V é a mais pesada
  for (const id of ["Knee_Push-Up", "Wall_Push-Up", "Push-Ups_-_Close_Triceps_Position", "Knee_Close_Push-Up"]) assert.ok(EXERCISE_BY_ID[id].joints.ombro, id);
  for (const id of ["Knee_Push-Up", "Knee_Close_Push-Up"]) assert.ok(EXERCISE_BY_ID[id].joints.joelho, id);
  assert.equal(EXERCISE_BY_ID["Pike_Push-Up"].joints.ombro, 3);
});

test("cobertura: todo grupo tem opção sem equipamento, menos o bíceps; peito e glúteo com mais de uma", () => {
  const sem = (m: MuscleId) => EXERCISES.filter((e) => e.m === m && !e.eq.length && !e.planOff);
  for (const m of COM_BICEPS_FORA) assert.ok(sem(m).length >= 1, `${m} sem opção`);
  assert.equal(sem("biceps").length, 0, "bíceps: não há exercício verdadeiro sem puxar nada");
  for (const m of ["peito", "gluteo", "quad", "isquio", "costas"] as const) assert.ok(sem(m).length >= 2, m);
});

test("a frase de quem treina em casa diz o limite", () => {
  assert.match(AVISO_PESO_DO_CORPO_PP, /só o peso do corpo/);
  assert.match(AVISO_PESO_DO_CORPO_PP, /costas/);
  assert.match(AVISO_PESO_DO_CORPO_PP, /bíceps/);
});

const dia = (nivel: 0 | 1 | 2, minutes: number, pains: Pain[], lastGroup: DayInput["lastGroup"]) => planDay({
  targets: weeklyTargets(nivel, []), done: {}, freq: {}, priorities: [], daysLeft: 3, minutes, lastGroup, mode: "normal", equipment: [], pains,
});
// piso de exercícios por treino (superior / inferior), com e sem dor leve no ombro. No superior curto, o planDay ainda reserva
// séries para o músculo sem opção (bíceps; ombro com dor) antes de cortar pelo tempo: daí 3 exercícios e 60% do tempo.
const PISO: Record<number, number> = { 30: 3, 45: 4, 60: 4 };

test("treino do dia: 3 níveis × 30/45/60 min × com e sem dor no ombro chega perto do tempo pedido", () => {
  for (const nivel of NIVEIS) for (const min of MINUTOS) for (const pains of [[], DOR_OMBRO]) for (const lg of [null, "sup"] as const) {
    const p = dia(nivel, min, pains, lg), onde = `nível ${nivel}, ${min} min, ${pains.length ? "ombro" : "sem dor"}, ${lg ? "inferior" : "superior"}`;
    assert.ok(soCorpo(p.items), onde);
    assert.ok(p.items.length >= PISO[min], `${onde}: ${p.items.length} exercícios`);
    assert.ok(p.estMinutes >= min * 0.6 && p.estMinutes <= min, `${onde}: ${p.estMinutes} min`);
    const tem = musculos(p.items);
    const esperados: MuscleId[] = lg ? ["quad", "isquio", "gluteo", "pant"] : ["peito", "costas", "triceps", ...(pains.length ? [] : ["ombro"] as MuscleId[])];
    for (const m of esperados) assert.ok(tem.has(m), `${onde}: sem ${m} (${[...tem].join()})`);
    if (pains.length) assert.ok(p.items.every((i) => (EXERCISE_BY_ID[i.exerciseId].joints.ombro ?? 0) < 3), onde);
  }
});

const semana = (nivel: 0 | 1 | 2, minutes: number, pains: Pain[], gyms: WeekInput["profile"]["gyms"], extra: Partial<WeekInput> = {}, profile: Record<string, unknown> = {}): WeekInput => ({
  weekStart: "2026-07-06", today: "2026-07-06", sets: {}, attendance: {}, targets: weeklyTargets(nivel, []),
  profile: { daysUsual: ["seg", "qua", "sex"], daysTarget: 3, minutes, priorities: [], dayGym: {}, gyms, pains, ...profile }, ...extra,
});

test("semana dos Primeiros passos (planWeek): todo dia com treino de verdade e a semana cobre o que dá", () => {
  for (const nivel of NIVEIS) for (const min of MINUTOS) for (const pains of [[], DOR_OMBRO]) {
    const dias = planWeek(semana(nivel, min, pains, [])).days.filter((d) => d.kind === "treino");
    assert.equal(dias.length, 3);
    for (const d of dias) {
      const onde = `nível ${nivel}, ${min} min, ${pains.length ? "ombro" : "sem dor"}, ${d.dow}`;
      assert.ok(soCorpo(d.plan!.items), onde);
      assert.ok(d.plan!.items.length >= PISO[min], `${onde}: ${d.plan!.items.length} exercícios`);
      assert.ok(d.plan!.estMinutes >= min * 0.6, `${onde}: ${d.plan!.estMinutes} min`);
    }
    const tem = musculos(dias.flatMap((d) => d.plan!.items));
    for (const m of COM_BICEPS_FORA) if (!(m === "ombro" && pains.length)) assert.ok(tem.has(m), `${nivel}/${min}: sem ${m}`);
  }
});

test("gerador: semana válida e cobre tudo menos o bíceps; com dor no ombro, o que apoia o ombro sai como nas academias", () => {
  for (const nivel of NIVEIS) for (const min of MINUTOS) for (const pains of [[], DOR_OMBRO]) {
    const s = gerarSemana({ sexo: "m", nivel, prioridades: [], equipamentos: [], dias: ["seg", "qua", "sex"], minutos: min, dores: pains });
    const fora = s.fora.map((f) => `${f.musculo}/${f.motivo}`);
    assert.ok(fora.includes("biceps/aparelho"), fora.join());
    // #604 no gerador, qualquer carga no ombro sai com qualquer dor (peito, ombro e tríceps), igual numa academia
    const pela = fora.filter((f) => f !== "biceps/aparelho" && !f.endsWith("/tempo"));
    // as elevações de bruços também declaram ombro: com dor no ombro, o dia de superior do gerador fica sem nada em casa
    assert.deepEqual(pela.sort(), pains.length ? ["costas/dor", "ombro/dor", "peito/dor", "post/dor", "triceps/dor"] : [], `${nivel}/${min}: ${fora.join()}`);
    for (const d of s.dias) assert.ok(d.itens.length >= (pains.length ? (d.split === "sup" ? 0 : 5) : 4), `${nivel}/${min} ${d.dow}: ${d.itens.length}`);
    // e a semana do app não usa essa: cai no planWeek, que com dor leve ainda treina as costas
    if (pains.length) {
      const w = semanaComGerador(semana(nivel, min, pains, []), { sexo: "m", nivel });
      assert.equal(w.fonte, "semana", `${nivel}/${min}`);
      for (const d of w.plan.days.filter((x) => x.kind === "treino")) assert.ok(d.plan!.items.length >= PISO[min], `${nivel}/${min} ${d.dow}`);
      assert.ok(musculos(w.plan.days.flatMap((d) => d.plan?.items ?? [])).has("costas"), `${nivel}/${min}`);
    }
  }
});

// ---------- academia: nada muda ----------
const nenhumNovo = (itens: PlanItem[], onde: string) => assert.deepEqual(itens.filter((i) => NOVOS.includes(i.exerciseId)).map((i) => i.exerciseId), [], onde);
const DORES: Pain[][] = [[], DOR_OMBRO, [{ region: "joelho_e", intensity: 2 }], [{ region: "lombar", intensity: 2 }]];
const GYM = [{ id: "a", equipment: ALL }];

test("academia completa: nenhum exercício novo entra no treino do dia, na semana nem no gerador", () => {
  for (const nivel of [0, 1, 2, 3] as const) for (const pains of DORES) {
    for (const min of [30, 60, 90]) for (const crowded of [false, true]) for (const lastGroup of [null, "sup"] as const) {
      nenhumNovo(planDay({ targets: weeklyTargets(nivel, []), done: {}, freq: {}, priorities: [], daysLeft: 3, minutes: min, lastGroup, mode: "normal", equipment: ALL, pains, crowded }).items, `dia ${nivel}/${min}/${crowded}`);
    }
    for (const alternativasDe of [undefined, altsDoBanco]) {
      const w = planWeek(semana((nivel % 3) as 0 | 1 | 2, 60, pains, GYM, { alternativasDe }, { daysUsual: ["seg", "ter", "qui", "sex"], daysTarget: 4 }));
      for (const d of w.days) nenhumNovo(d.plan?.items ?? [], `semana ${nivel} ${d.dow}`);
    }
    for (const sexo of ["m", "f"] as const) for (const d of gerarSemana({ sexo, nivel, prioridades: [], equipamentos: ALL, dias: ["seg", "ter", "qui", "sex"], minutos: 60, dores: pains }).dias) nenhumNovo(d.itens, `gerador ${nivel} ${sexo} ${d.dow}`);
  }
});

test("academia completa: nem com prioridade fina", () => {
  for (const s of SUB_MUSCLE_IDS) {
    const priorities = prioritiesFromSubs([s]);
    const w = planWeek({ ...semana(1, 75, [], GYM, {}, { priorities, ...entradaTreinoAtual({ level: 1, subPriorities: [s] }) }), targets: weeklyTargets(1, priorities) });
    for (const d of w.days) nenhumNovo(d.plan?.items ?? [], `${s} ${d.dow}`);
  }
});

test("trocar em casa sem equipamento: há variação mais fácil e mais difícil, sem aparelho", () => {
  const ids = (id: string) => alternativas(id, { equipment: [] }).mesmaParte.map((a) => a.ex.id);
  assert.deepEqual(ids("Pushups").slice(0, 2), ["Knee_Push-Up", "Wall_Push-Up"]);
  assert.ok(ids("Butt_Lift_Bridge").includes("Single_Leg_Glute_Bridge"));
  assert.ok(ids("Bodyweight_Squat").includes("Bodyweight_Split_Squat"));
});

// ---------- revisão do PR #672 ----------
test("flexões: todas declaram ombro, cotovelo e punho; a dor forte no cotovelo tira todas", () => {
  const flexoes = ["Pushups", "Knee_Push-Up", "Wall_Push-Up", "Push-Ups_-_Close_Triceps_Position", "Knee_Close_Push-Up", "Pike_Push-Up"];
  for (const id of flexoes) for (const j of ["ombro", "cotovelo", "punho"] as const) assert.ok(EXERCISE_BY_ID[id].joints[j], `${id}: ${j}`);
  const p = planDay({ targets: weeklyTargets(1, []), done: {}, freq: {}, priorities: [], daysLeft: 3, minutes: 60, lastGroup: null, mode: "normal", equipment: [], pains: [{ region: "cotovelo_d", intensity: 3 }] });
  assert.ok(!p.items.some((i) => flexoes.includes(i.exerciseId)), p.items.map((i) => i.exerciseId).join());
});

test("dor forte no ombro: nada de elevação de bruços, e treino vazio sempre vem explicado", () => {
  const forte: Pain[] = [{ region: "ombro_d", intensity: 3 }];
  for (const id of ["Prone_W_Raise", "Prone_Y_Raise", "Prone_T_Raise"]) assert.ok(EXERCISE_BY_ID[id].joints.ombro, id);
  let vazios = 0;
  const conferir = (p: DayPlan, onde: string) => {
    assert.ok(p.items.every((i) => !EXERCISE_BY_ID[i.exerciseId].joints.ombro), onde);
    if (p.items.length) return assert.equal(avisoTreinoVazio(p), null, onde);
    vazios++;
    assert.match(avisoTreinoVazio(p) ?? "", /dor marcada.*profissional de saúde/, onde);
  };
  for (const nivel of NIVEIS) for (const min of MINUTOS) {
    for (const lg of [null, "sup"] as const) conferir(dia(nivel, min, forte, lg), `dia ${nivel}/${min}`);
    for (const d of planWeek(semana(nivel, min, forte, [])).days) if (d.kind === "treino") conferir(d.plan!, `semana ${nivel}/${min} ${d.dow}`);
  }
  assert.ok(vazios > 0, "em casa, o superior com dor forte no ombro não tem o que fazer: o caso tem de existir");
});

test("avisoTreinoVazio: só fala quando o treino está vazio por dor ou por aparelho", () => {
  assert.equal(avisoTreinoVazio({ items: [], missing: [] }), null);
  assert.equal(avisoTreinoVazio({ items: [], missing: [{ muscle: "peito", reason: "aparelho" }] }), null);
  assert.equal(avisoTreinoVazio({ items: [] }), null); // plano antigo, sem o campo
  assert.match(avisoTreinoVazio({ items: [], missing: [{ muscle: "biceps", reason: "aparelho" }, { muscle: "peito", reason: "dor" }] })!, /dor marcada/);
});

test("trocar em academia: as variações sem carga só depois das opções com aparelho", () => {
  for (const e of EXERCISES.filter((x) => !x.planOff)) {
    for (const equipment of [ALL, ["halteres", "banco"], ["elastico"]]) {
      const a = alternativas(e.id, { equipment, familiar: ["Knee_Push-Up", "Bodyweight_Squat"] });
      for (const [nome, lista] of [["mesma", a.mesmaParte], ["outra", a.outraParte]] as const) {
        const livres = lista.filter((x) => !x.blockedByPain).map((x) => x.ex);
        const i = livres.findIndex((x) => NOVOS.includes(x.id));
        if (i >= 0) assert.ok(livres.slice(i).every((x) => !x.eq.length), `${e.id} ${nome} ${equipment.length}: ${livres.map((x) => x.id).join()}`);
      }
    }
  }
  // sem aparelho nenhum, o que a pessoa já faz continua na frente
  assert.equal(alternativas("Pushups", { equipment: [], familiar: ["Wall_Push-Up"] }).mesmaParte[0].ex.id, "Wall_Push-Up");
});

test("Chat local: treino vazio por dor não vira 'descanso'", () => {
  const vazio = { name: "Superior A", estMinutes: 0, items: [] };
  assert.match(respostaTreinoHoje({ ...vazio, missing: [{ muscle: "peito", reason: "dor" }] }), /^Superior A: .*dor marcada/);
  assert.match(respostaTreinoHoje(vazio), /descanso/);
});

test("lista única de troca (Chat e MCP): sem carga depois de toda opção com aparelho, mesmo a de outra parte", () => {
  for (const e of EXERCISES.filter((x) => !x.planOff)) {
    const top = topAlternativas(alternativas(e.id, { equipment: ALL }), 99).map((a) => a.ex);
    const i = top.findIndex((x) => NOVOS.includes(x.id));
    if (i >= 0) assert.ok(top.slice(i).every((x) => !x.eq.length), `${e.id}: ${top.map((x) => x.id).join()}`);
  }
});
