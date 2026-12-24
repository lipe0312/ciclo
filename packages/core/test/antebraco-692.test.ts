// #692 (ADR-0024) Antebraço é músculo próprio com volume-base 0: registrado e mostrado, nunca planejado, e não tira série de ninguém.
// Todo teste aqui compara a mesma pessoa com e sem punho, ou mostra o que ela vê. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  EQUIPMENT, EXERCISES, EXERCISE_BY_ID, MUSCLES, MUSCLE_IDS, MUSCULOS_DO_PLANO, SUB_MUSCLES, adjustVolume, comMeta, contexto, creditoMusculos,
  creditoSubpartes, deloadTargets, doPlano, faixasSemana, gerarTreinoProfundo, historicoGeracao, metaGuardada, musculosComVolume, musculosDoPump, normalizeProfile, painBlocks, REGION_BY_ID, planDay, planWeek,
  pumpResumo, resumoHistorico, semanaComGerador, soForaDoPlano, stalledCount, trocasDoDia, validarExercicioPersonalizado, validateItems, validateProfilePatch,
  weekDates, weekProgression, weekView, weeklyTargets,
} from "../src/index.ts";
import { degrauDoMusculo, regioesDoMusculo } from "../src/evolucao-musculo.ts";
import { evolucao, janelaEvolucao } from "../src/evolucao.ts";
import { REGRAS_MEDIAS_PADRAO } from "../src/comida-medias.ts";
import type { EvolucaoRaw } from "../src/evolucao.ts";
import type { DayPlan, MuscleId, Sets, WeekInput, WeekPlan, WeekProfile } from "../src/index.ts";

const ALL = EQUIPMENT.map((e) => e.id);
const PUNHO = "Palms-Up_Barbell_Wrist_Curl_Over_A_Bench", INVERSA = "Palms-Down_Wrist_Curl_Over_A_Bench", CAMINHADA = "Farmers_Walk";
const NOVOS = [PUNHO, INVERSA, "Seated_Dumbbell_Palms-Up_Wrist_Curl", CAMINHADA];
const MON = "2026-11-09", D = weekDates(MON), T = weeklyTargets(1, ["biceps"]);
const prof = (o: Partial<WeekProfile> = {}): WeekProfile => ({
  daysUsual: ["seg", "ter", "qui", "sex"], daysTarget: 4, minutes: 60, priorities: ["biceps"], dayGym: {}, gyms: [{ id: "a1", equipment: ALL }], ...o,
});
const inp = (o: Partial<WeekInput> = {}): WeekInput => ({ weekStart: MON, today: D[0], sets: {}, attendance: {}, profile: prof(), targets: T, ...o });
/** Da semana, o que a pessoa vai treinar. */
const treinos = (w: WeekPlan, desde = "") => w.days.filter((d) => d.date >= desde).map((d) => [d.date, d.kind, d.plan?.items.map((i) => [i.exerciseId, i.sets])]);

test("catálogo: 4 exercícios de antebraço, só por escolha; martelo e rosca inversa seguem no bíceps", () => {
  assert.deepEqual(EXERCISES.filter((e) => e.m === "antebraco").map((e) => e.id).sort(), [...NOVOS].sort());
  for (const id of NOVOS) { const e = EXERCISE_BY_ID[id]; assert.ok(e.planOff, id); assert.equal(e.subMuscles?.[0], "antebraco", id); }
  assert.equal(EXERCISE_BY_ID[CAMINHADA].medida, "tempo");
  for (const id of ["Hammer_Curls", "Reverse_Barbell_Curl"]) assert.equal(EXERCISE_BY_ID[id]?.m, "biceps", id);
  assert.equal(MUSCLES.antebraco.base, 0);
  assert.equal(SUB_MUSCLES.antebraco.muscle, "biceps", "a prioridade fina que já existe não muda de dono");
  assert.deepEqual(MUSCLE_IDS.filter((m) => !doPlano(m)), ["antebraco"]);
  assert.deepEqual(creditoMusculos({ Incline_Dumbbell_Curl: 3, [PUNHO]: 4, [CAMINHADA]: 2 }), { biceps: 3, antebraco: 6 });
});

test("sem alvo em lugar nenhum: nível, rampa, pump forte, descarga e ajuste guardado nunca criam volume de antebraço", () => {
  for (const nivel of [0, 1, 2] as const) for (const pri of [[], ["biceps"], ["antebraco"]] as MuscleId[][]) for (const f of [1, 0.6]) assert.equal(weeklyTargets(nivel, pri, false, f).antebraco, 0);
  assert.equal(deloadTargets(weeklyTargets(1, [])).antebraco, 0);
  assert.equal(adjustVolume(weeklyTargets(1, []), { antebraco: 3 }, { antebraco: { pump: 0, soreness: 0, perf: "subiu", freq: 2 } }).targets.antebraco, 0);
  const ok = { sleepH: 8, energy: 3, soreness: 0, stress: 1 } as const;
  const p = weekProgression({ base: weeklyTargets(1, []), prevWeeks: [{ offsets: {} }], checkinsByWeek: [[ok, ok, ok, ok]], pump: { antebraco: [0, 0] }, freq: { antebraco: 2 }, e1rm: [] });
  assert.equal(p.targets.antebraco, 0);
  assert.ok(!p.offsets.antebraco);
  const volta = faixasSemana({ sexo: null, nivel: 1, prioridades: ["biceps"], equipamentos: ALL, dias: ["seg", "qui"], minutos: 60, historico: { ...historicoGeracao({}, MON), pausa: true } });
  assert.equal(volta.musculos.antebraco.alvo, 0, "volta de pausa");
});

test("mesmo dia de treino, com e sem punho: o resto da semana é o mesmo", () => {
  const w = planWeek(inp()), feito = { ...w.days[0].plan!.perMuscle };
  const base = (extra: Sets, feitos: Record<string, number>) => inp({ today: D[1], sets: { [D[0]]: { ...feito, ...extra } }, attendance: { [D[0]]: "fui" },
    feitos: { [D[0]]: { ...Object.fromEntries(w.days[0].plan!.items.map((i) => [i.exerciseId, i.sets])), ...feitos } }, profile: prof({ subPrioridades: ["antebraco"] }) });
  const sem = { ...base({}, {}), prev: w }, com = { ...base({ antebraco: 10 }, { [PUNHO]: 8, [CAMINHADA]: 2 }), prev: w };
  for (const gera of [planWeek, (i: WeekInput) => semanaComGerador(i, { sexo: null, nivel: 1 }).plan]) {
    const a = gera(sem), b = gera(com);
    assert.ok(treinos(a, D[1]).some(([, k]) => k === "treino"));
    assert.deepEqual(treinos(b, D[1]), treinos(a, D[1]));
    assert.deepEqual(comMeta(com, b).meta, comMeta(sem, a).meta, "meta da semana");
  }
});

test("folga só com punho: dia feito, mas a semana segue com os mesmos treinos", () => {
  const i0 = inp(), w = planWeek(i0), folga = w.days[2];
  assert.equal(folga.kind, "folga");
  const dias = (sets: Record<string, Sets>, attendance: WeekInput["attendance"]) => {
    const i = inp({ today: D[3], attendance: { [D[0]]: "fui", [D[1]]: "fui", ...attendance }, sets: { [D[0]]: w.days[0].plan!.perMuscle, [D[1]]: w.days[1].plan!.perMuscle, ...sets } });
    const comPrev = { ...i, prev: w };
    return { i: comPrev, w: planWeek(comPrev), g: semanaComGerador(comPrev, { sexo: null, nivel: 1 }).plan };
  };
  const sem = dias({}, {}), com = dias({ [D[2]]: { antebraco: 6 } }, { [D[2]]: "fui" });
  assert.deepEqual(treinos(com.w, D[3]), treinos(sem.w, D[3]));
  assert.deepEqual(treinos(com.g, D[3]), treinos(sem.g, D[3]), "também no gerador");
  assert.deepEqual(comMeta(com.i, com.w).meta, comMeta(sem.i, sem.w).meta);
  assert.equal(com.w.days[2].kind, "folga");
  assert.equal(weekView(com.i, com.w).days[2].status, "extra", "a tela mostra como feito");
  assert.equal(weekView(com.i, com.w).projected.done.antebraco, 6, "e o volume aparece");
});

test("propriedade: 250 contas fictícias, punho e caminhada em qualquer dia já passado nunca mudam o resto da semana", () => {
  let semente = 692;
  const rnd = () => { semente = (semente * 1664525 + 1013904223) >>> 0; return semente / 2 ** 32; };
  const um = <X,>(l: readonly X[]) => l[Math.floor(rnd() * l.length)];
  const alguns = <X,>(l: readonly X[], k: number) => [...l].sort(() => rnd() - 0.5).slice(0, k);
  const DW = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"] as const, difere: string[] = [];
  let folgas = 0, faltas = 0;
  for (let k = 0; k < 250; k++) {
    const dias = DW.filter((d) => alguns(DW, um([2, 3, 4, 5])).includes(d)), prios = [...new Set<MuscleId>([...(k % 2 ? ["biceps" as const] : []), ...alguns(MUSCULOS_DO_PLANO, um([1, 2]))])];
    const profile = prof({ daysUsual: dias.length ? [...dias] : ["seg", "qui"], daysTarget: um([2, 3, 4, 5]), minutes: um([30, 45, 60, 90]), priorities: prios, frequencia: um([undefined, 2, 3] as const), subPrioridades: um([["antebraco"], ["antebraco", "biceps", "braquial"], ["biceps", "antebraco", "braquial"], ["trapezio"], ["braquial", "antebraco"], []]) as WeekProfile["subPrioridades"] });
    const i0 = inp({ profile, targets: weeklyTargets(um([0, 1, 2] as const), prios) }), w = planWeek(i0), hoje = um([2, 3, 4]);
    const [a, b] = [false, true].map((punho) => {
      const sets: Record<string, Sets> = {}, feitos: Record<string, Record<string, number>> = {}, attendance: WeekInput["attendance"] = {};
      for (let d = 0; d < hoje; d++) {
        const p = w.days[d].plan, faltou = !!p && (k + d) % 4 === 0;
        if (p && !faltou) { sets[D[d]] = { ...p.perMuscle }; feitos[D[d]] = Object.fromEntries(p.items.map((x) => [x.exerciseId, x.sets])); attendance[D[d]] = "fui"; }
        else if (faltou) { attendance[D[d]] = "nao_fui"; if (punho) faltas++; }
        else if (punho) { folgas++; attendance[D[d]] = "fui"; }
        if (punho && !faltou) { sets[D[d]] = { ...sets[D[d]], antebraco: 7 }; feitos[D[d]] = { ...feitos[D[d]], [PUNHO]: 4, [CAMINHADA]: 3 }; }
      }
      const i = { ...i0, today: D[hoje], sets, feitos, attendance, prev: w }, novo = planWeek(i);
      return JSON.stringify([treinos(novo, D[hoje]), comMeta(i, novo).meta, semanaComGerador(i, { sexo: null, nivel: 1 }).plan.days.slice(hoje).map((x) => x.plan?.items.map((y) => [y.exerciseId, y.sets]))]);
    });
    if (a !== b) difere.push(`${k}: ${dias} ${prios} ${profile.subPrioridades}`);
  }
  assert.ok(folgas > 50 && faltas > 50, `casos: ${folgas} folgas, ${faltas} faltas`);
  assert.deepEqual(difere, []);
});

test("dia de treino em que só saiu punho: o resto da semana é o de quem faltou (o que ficou é cobrado), nem mais nem menos", () => {
  const w = planWeek(inp()), nada = (o: Partial<WeekInput>) => treinos(planWeek(inp({ today: D[1], prev: w, ...o })), D[1]);
  assert.deepEqual(nada({ sets: { [D[0]]: { antebraco: 5 } }, feitos: { [D[0]]: { [PUNHO]: 5 } }, attendance: { [D[0]]: "fui" } }), nada({ attendance: { [D[0]]: "nao_fui" } }));
});

test("soForaDoPlano: só punho sim; misturado, vazio ou sem série não", () => {
  assert.deepEqual([{ antebraco: 3 }, { antebraco: 3, biceps: 1 }, {}, undefined, { biceps: 2 }].map((s) => soForaDoPlano(s as Sets)), [true, false, false, false, false]);
});

test("punho pulado não vira reposição de bíceps; bíceps pulado não é coberto por punho", () => {
  const plano = (id: string) => ({ items: [{ exerciseId: id, muscle: EXERCISE_BY_ID[id].m, sets: 3, reps: [8, 12] }] }) as unknown as DayPlan;
  assert.deepEqual(trocasDoDia(plano(PUNHO), { Incline_Dumbbell_Curl: 3 }, D[0]), []);
  assert.deepEqual(trocasDoDia(plano("Incline_Dumbbell_Curl"), { [PUNHO]: 3 }, D[0]), []);
  assert.ok(trocasDoDia(plano("Reverse_Flyes"), { Seated_Dumbbell_Press: 3 }, D[0]).length, "controle: troca de verdade continua repondo");
});

test("prioridade fina de antebraço continua atendida pelo bíceps, com ou sem punho feito", () => {
  const p = (feitos?: Record<string, number>) => {
    const i = inp({ today: D[1], profile: prof({ subPrioridades: ["antebraco"] }), sets: { [D[0]]: { peito: 3, ...(feitos ? { antebraco: 9 } : {}) } }, attendance: { [D[0]]: "fui" }, feitos: { [D[0]]: { "Barbell_Bench_Press_-_Medium_Grip": 3, ...feitos } } });
    return treinos(planWeek({ ...i, prev: planWeek(inp({ profile: i.profile })) }), D[1]);
  };
  assert.ok((creditoSubpartes(PUNHO, 9).antebraco ?? 0) > 0, "controle: no mapa o punho credita o antebraço");
  assert.deepEqual(p({ [PUNHO]: 9 }), p());
});

test("semana seguinte: punho estagnado, com pump baixo ou feito 1× não muda alvo nem liga a descarga", () => {
  const ok = { sleepH: 8, energy: 3, soreness: 0, stress: 1 } as const;
  const parado = (id: string, muscle: MuscleId) => [4, 3, 2, 1, 0].map((week) => ({ exerciseId: id, muscle, week, value: 30 }));
  const base = { base: T, prevWeeks: [{ offsets: {} }, { offsets: {} }, { offsets: {} }], checkinsByWeek: [[ok, ok, ok, ok]], pump: {}, freq: { biceps: 2 } as Sets, e1rm: [] as ReturnType<typeof parado> };
  const punhos = NOVOS.flatMap((id) => parado(id, "antebraco"));
  assert.equal(stalledCount(punhos), 0);
  assert.ok(stalledCount(parado("Incline_Dumbbell_Curl", "biceps")) > 0, "controle: bíceps parado conta");
  assert.deepEqual(weekProgression({ ...base, pump: { antebraco: [0] }, freq: { biceps: 2, antebraco: 1 }, e1rm: punhos }), weekProgression(base));
});

test("histórico do gerador: dia só de punho é dia treinado, mas não encurta a duração nem esconde a pausa", () => {
  const HOJE = "2026-11-20", serie = (date: string, muscle: string, exercise_id: string) => ({ date, exercise_id, muscle, kg: 20, reps: 10 });
  const longo = (date: string, min: number, so_fora = 0) => { const t = Date.parse(`${date}T10:00:00Z`); return { date, started_at: t, finished_at: t + min * 60e3, closed_by: null, so_fora }; };
  const h = historicoGeracao({ series: [serie("2026-11-18", "antebraco", PUNHO)], sessoes: [longo("2026-11-18", 15)] }, HOJE);
  assert.equal(h.treinos7d, 1, "conta como dia treinado");
  assert.equal(h.ultimoTreino, "2026-11-18");
  const aberta = historicoGeracao({ series: [serie(HOJE, "antebraco", PUNHO)], sessoes: [{ date: HOJE, started_at: Date.parse(`${HOJE}T10:00:00Z`), finished_at: null, closed_by: null }] }, HOJE);
  assert.deepEqual([aberta.treinos7d, aberta.ultimoTreino], [1, HOJE], "também com a sessão aberta");
  // quem voltou de 16 dias parado e ontem fez só punho continua "voltando de pausa"
  const antes = [serie("2026-11-02", "peito", "Barbell_Bench_Press_-_Medium_Grip")];
  assert.deepEqual([historicoGeracao({ series: antes }, HOJE).pausa, historicoGeracao({ series: [...antes, serie("2026-11-19", "antebraco", PUNHO)] }, HOJE).pausa], [true, true]);
  assert.equal(historicoGeracao({ series: [...antes, serie("2026-11-19", "peito", "Barbell_Bench_Press_-_Medium_Grip")] }, HOJE).pausa, false, "controle");
  const cheias = ["2026-11-09", "2026-11-11", "2026-11-13"], punhos = ["2026-11-09", "2026-11-11", "2026-11-16"]; // dois no mesmo dia de um treino: conta a sessão, não a data
  const series = [...cheias.map((d) => serie(d, "peito", "Barbell_Bench_Press_-_Medium_Grip"))], sessoes = cheias.map((d) => longo(d, 60));
  const so = historicoGeracao({ series, sessoes }, HOJE), mais = historicoGeracao({ series: [...series, ...punhos.map((d) => serie(d, "antebraco", PUNHO))], sessoes: [...sessoes, ...punhos.map((d) => longo(d, 12, 1))] }, HOJE);
  assert.deepEqual([mais.duracaoMin, mais.sessoesValidas], [so.duracaoMin, so.sessoesValidas]);
  assert.equal(so.duracaoMin, 60);
});

test("prioridades salvas continuam valendo; antebraço nunca vira prioridade de músculo", () => {
  const p = normalizeProfile({ level: 1, priorities: ["biceps", "antebraco"], subPriorities: ["antebraco"], prefs: {}, pinned: {}, avoid: [] } as never);
  assert.deepEqual([p.priorities, p.subPriorities], [["biceps"], ["antebraco"]]);
  assert.deepEqual(normalizeProfile({ level: 1, priorities: ["antebraco", "peito"], prefs: {}, pinned: {}, avoid: [] } as never).priorities, ["peito"]);
  assert.ok(validateProfilePatch({ subPriorities: ["antebraco"] }).ok);
  assert.equal(validateProfilePatch({ priorities: ["antebraco"] }).ok, false);
});

test("treino do dia com antebraço como foco não inventa exercício nem quebra", () => {
  const base = { targets: T, done: {}, freq: {}, priorities: ["biceps"] as MuscleId[], daysLeft: 3, minutes: 60, lastGroup: null, mode: "normal" as const, focus: null, equipment: ALL };
  assert.deepEqual(planDay({ ...base, done: { antebraco: 20 }, freq: { antebraco: 3 } } as never).items, planDay(base as never).items);
  const perfil = { sexo: null, nivel: 1 as const, prioridades: ["biceps"] as MuscleId[], equipamentos: ALL, dias: ["seg", "ter", "qui", "sex"] as const, diasMeta: 4, minutos: 60 };
  const treino = (extra: MuscleId[]) => gerarTreinoProfundo({ perfil: { ...perfil, dias: [...perfil.dias] }, dia: D[1], hoje: D[1], usuario: "u1",
    dados: { series: ["biceps" as MuscleId, ...extra].map((muscle) => ({ date: D[0], exercise_id: muscle === "biceps" ? "Incline_Dumbbell_Curl" : PUNHO, muscle, kg: 10, reps: 12 })) } });
  const sem = treino([]), com = treino(Array(8).fill("antebraco"));
  assert.ok(sem.treino && com.treino);
  assert.deepEqual(com.treino.semana.dias, sem.treino.semana.dias);
});

test("muitas séries numa sessão: o aviso vale para o antebraço", () => {
  const it = (sets: number) => [{ exerciseId: PUNHO, nm: "x", muscle: "antebraco" as const, kind: "livre" as const, sets, reps: [12, 20] as [number, number], rest: 60, alts: [] }];
  const base = { targets: T, done: {}, freq: {}, priorities: ["biceps"] as MuscleId[], daysLeft: 1, minutes: 60, lastGroup: null, mode: "normal" as const, focus: null, equipment: ALL };
  const aviso = validateItems(it(11), base as never).find((i) => i.code === "volume_sessao");
  assert.match(aviso?.msg ?? "", /Antebraço: 11 séries/);
  assert.ok(!validateItems(it(10), base as never).some((i) => i.code === "volume_sessao"));
});

test("terminar: treino só de punho não pergunta o pump do bíceps; treino misto pergunta o que tem série", () => {
  const itens = [{ muscle: "biceps" as const }, { muscle: "antebraco" as const }, { muscle: "biceps" as const }];
  assert.deepEqual(musculosDoPump(itens, { antebraco: 3 }), ["antebraco"]);
  assert.deepEqual(musculosDoPump([{ muscle: "biceps" }], { antebraco: 3 }), ["antebraco"], "punho fora do treino planejado");
  assert.deepEqual(musculosDoPump(itens, { antebraco: 3, biceps: 1 }), ["biceps", "antebraco"]);
  assert.deepEqual(musculosDoPump([...itens, { muscle: "peito" }], { antebraco: 3, peito: 4 }), ["peito", "antebraco"], "bíceps planejado e não feito fica fora");
  assert.deepEqual(musculosDoPump([...itens, { muscle: "peito" }], { peito: 4 }), ["biceps", "antebraco", "peito"], "sem punho, pergunta como antes");
  assert.deepEqual(musculosDoPump(itens, {}), ["biceps", "antebraco"], "sem série marcada, pergunta como antes");
  const r = pumpResumo([{ pump: { antebraco: 0, ombro: 0 } }]);
  assert.deepEqual([r.porMusculo.antebraco, r.baixo], ["muito fraco ×1", ["ombro"]], "aparece, mas não pede mais série");
});

test("listas de volume: antebraço só com série; nunca '0 séries' para quem não treina", () => {
  assert.deepEqual(musculosComVolume({}), MUSCULOS_DO_PLANO);
  assert.deepEqual(musculosComVolume(null), MUSCULOS_DO_PLANO);
  assert.ok(musculosComVolume({ antebraco: 1 }).includes("antebraco"));
  const estado = (feito: Sets) => ({ data: D[1], perfil: normalizeProfile({ level: 1, priorities: ["ombro"], prefs: {}, pinned: {}, avoid: [] }), aparelhos: ALL, academiaCheia: false, dores: [],
    semana: { inicio: MON, diasRestantes: 3, minutos: 60, alvo: T, feito, freq: feito.antebraco ? { antebraco: 1 } : {}, presenca: { fui: 1, meta: 4 }, checkins: 1 }, comida: { registros: [], metas: { kcal: 2000, protein: 100 } }, medidas: [],
    series: feito.antebraco ? [["2026-11-03", 10], [D[0], 12]].map(([date, kg]) => ({ date, exerciseId: PUNHO, muscle: "antebraco", kg, reps: 15 })) : [] }) as never;
  const sem = contexto("revisao", estado({})) as any, com = contexto("revisao", estado({ antebraco: 4 })) as any;
  assert.ok(!JSON.stringify(sem).includes("antebraco"), "quem não treina não vê");
  assert.equal(com.volume.antebraco, "feito 4 · sem alvo · 1×");
  assert.match(String(com.cargas), /Wrist_Curl.*\+20%/, "a carga do punho aparece na revisão");
});

test("resumo de 4 semanas do histórico fala em séries, sem inventar meta", () => {
  const series = [1, 2, 3].map(() => ({ date: D[0], exerciseId: PUNHO, muscle: "antebraco" as const, kg: 10, reps: 15 }));
  const r = resumoHistorico({ hoje: D[1], series, alvo: T, prioridades: ["biceps"] }, { tipo: "semana" });
  assert.match(r.musculos.antebraco ?? "", /^3 séries, sem alvo · 1×/);
  assert.equal(resumoHistorico({ hoje: D[1], series: [], alvo: T }, { tipo: "semana" }).musculos.antebraco, undefined);
});

test("mapa e Evolução: antebraço treinado pinta e entra na lista; '2× na semana' continua sobre os 11 do plano", () => {
  assert.deepEqual([degrauDoMusculo("antebraco", 4, 0), degrauDoMusculo("antebraco", 0, 0), degrauDoMusculo("biceps", 5, 0), degrauDoMusculo("biceps", 12, 12)], [1, 0, 0, 3]);
  assert.ok(regioesDoMusculo("antebraco").length > 0 && regioesDoMusculo("antebraco").every((r) => r.startsWith("antebraco")));
  const j = janelaEvolucao("semana", D[2], { primeiro: D[0] });
  assert.ok(j.ok);
  const raw = (l: [string, MuscleId, number][]): EvolucaoRaw => ({ de: "2026-11", ate: "2026-11", sets: l.map(([date, muscle, n]) => ({ date, muscle, n })), e1rm: [], sessoes: [...new Set(l.map((x) => x[0]))], presenca: [],
    cardio: [], refeicoes: [], naoComi: [], bebida: [], agua: [], sono: [], alcool: [], peso: [], medidas: [], recordeAntes: [], regrasMedias: REGRAS_MEDIAS_PADRAO, primeiro: D[0], comecoCorpo: { peso: null, braco: null, cintura: null, ombro: null } });
  const ver = (l: [string, MuscleId, number][]) => evolucao(j.j, [raw(l)], { hoje: D[2], prioridades: ["biceps"], diasMeta: 4, objetivo: { bracoCm: 0, cinturaCm: 0, pesoKg: 0 }, metaProteina: 0, metaKcal: 0, metaMusculo: T } as never);
  const todos = MUSCULOS_DO_PLANO.flatMap((m) => [[D[0], m, 3], [D[1], m, 3]] as [string, MuscleId, number][]);
  const sem = ver(todos), com = ver([...todos, [D[0], "antebraco", 5], [D[1], "antebraco", 2]]), so = ver([[D[0], "antebraco", 5]]);
  assert.equal(com.musculos.linhas.find((l) => l.muscle === "antebraco")?.total, 7);
  assert.ok(!sem.musculos.linhas.some((l) => l.muscle === "antebraco"), "quem não treina não vê a linha zerada");
  assert.equal(sem.treino.freq2.valor ?? sem.treino.freq2, 100, "11 de 11");
  assert.deepEqual(com.treino.freq2, sem.treino.freq2, "o 2× na semana não conta o antebraço");
  assert.ok(so.musculos.temDados, "só punho também é treino");
});

test("meta guardada antes do antebraço existir continua válida: nenhum dado é migrado", () => {
  const m = comMeta(inp(), planWeek(inp())).meta!;
  assert.deepEqual(Object.keys(m.series).sort(), [...MUSCULOS_DO_PLANO].sort(), "a meta nova nem grava o antebraço");
  assert.deepEqual(metaGuardada(JSON.parse(JSON.stringify(m)))?.series, m.series);
});

test("exercício criado pela pessoa: antebraço ainda não é opção (a tabela não aceita)", () => {
  const novo = (musculo: string) => validarExercicioPersonalizado({ nome: "Punho fictício", musculo, aparelho: null, descricao: "Descrição fictícia" });
  assert.equal(novo("biceps").ok, true, "controle");
  assert.equal(novo("antebraco").ok, false);
});

test("treino só de punho não gera cobrança de tríceps; o mesmo treino com bíceps gera, como antes", () => {
  const it = (id: string) => { const e = EXERCISE_BY_ID[id]; return { exerciseId: id, nm: e.nm, muscle: e.m, sets: 3, reps: e.r, rest: e.rest, alts: [], kind: e.kind }; };
  const base = { minutes: 60, pains: [], priorities: ["triceps"], targets: { triceps: 8 }, done: {}, freq: {}, daysLeft: 1, equipment: EXERCISES.flatMap((e) => e.eq) };
  const avisa = (id: string) => validateItems([it(id)] as never, base as never).some((i) => i.msg.startsWith("Tríceps"));
  assert.deepEqual([avisa(PUNHO), avisa("Incline_Dumbbell_Curl")], [false, true]);
});

test("dor no antebraço tira os exercícios de antebraço; a do bíceps, não", () => {
  const e = EXERCISE_BY_ID[PUNHO], dor = (region: string, intensity: number) => [{ region, intensity }] as never;
  for (const lado of ["e", "d"]) assert.equal(REGION_BY_ID[`antebraco-${lado}`].musculo, "antebraco");
  // caminhada: pouca carga no punho (1), então só o músculo da região explica o bloqueio com intensidade 2
  const c = EXERCISE_BY_ID.Farmers_Walk;
  assert.deepEqual([painBlocks(e, dor("antebraco-e", 2)), painBlocks(c, dor("antebraco-e", 2))], [true, true]);
  assert.equal(painBlocks(c, dor("biceps-e", 2)), false);
});
