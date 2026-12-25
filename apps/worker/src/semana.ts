// Semana completa planejada (#24): monta a entrada do core a partir do D1, guarda versões (desfazer) e as escolhas
// por dia. Todo SQL com bind e filtrado por user_id; o uid vem da autenticação.
import {
  EQUIPMENT_BY_ID, JANELA_MES, MAX_SESSION_MS, PRESENCA_DO_TREINO, respostaTreinei, semBaseParaGerar, MUSCLE_IDS, MUSCULOS_DO_PLANO, soForaDoPlano, pumpPorMusculo, pumpResumo, altsDoBanco, applyDayAction, comMeta, metaGuardada, exerciciosCansados, parametrosDoPerfil, diffWeeks, empurrarTreinos, entradaTreinoAtual, formatoDe, mondayOf, planWeek, resumirDia, avisosDaSemana, semanaComGerador, salvosSubstituidos, treinoDoDia, trocasDoDia,
  weekDates, weekProgression, weekView, weeklyTargets, validateProfilePatch,
} from "@ciclo/core";
import type { CardioEntry, DayAction, DayOpts, DayOverride, DayPlan, Intensity, MuscleId, Progression, Sets, WeekInput, WeekPlan, WeekProfile } from "@ciclo/core";
import type { Env } from "./env.ts";
import { HttpError, date, int, oneOf, str } from "./http.ts";
import { EMPTY_MSG, getProfile, listGyms, parse, weekState } from "./db.ts";
import type { EmptyReason } from "./db.ts";
import { dataSP, hojeSP } from "./relogio.ts";
import { entradaGeradorSalva } from "./gerador.ts";

export type Source = "auto" | "regenerar" | "ajuste" | "falta" | "extra" | "desfazer";
/** O que vai no plan_json de cada versão. */
export interface Stored {
  plan: WeekPlan; overrides: Record<string, DayOverride>; progression: Progression; basis: string[];
  /** #74 trocas forçadas já consideradas (data:planejado>feito): uma troca nova reorganiza o resto da semana */
  trocas?: string;
  /** #113 presença marcada da semana (data:status): "treinei"/"não treinei" em qualquer dia reorganiza o resto */
  presenca?: string;
}

const addDays = (iso: string, k: number) => new Date(Date.parse(iso + "T12:00:00Z") + k * 864e5).toISOString().slice(0, 10);
const MAX_VERSIONS = 20;

interface Ctx {
  uid: string; today: string; weekStart: string; dates: string[];
  profile: WeekProfile; base: Record<MuscleId, number>;
  sets: Record<string, Sets>; attendance: WeekInput["attendance"];
  /** #701 dias com "Treinei" marcado pela pessoa (presença "fui" que não veio do Terminar): com séries parciais, vale o maior */
  marcouTreinei: string[];
  /** #123 dias com sessão aberta (começou, não terminou): ainda não é "feito" */
  abertas: string[];
  /** #692 dias com sessão aberta começada no próprio dia (registrar hoje o treino de ontem não é treinar agora) */
  emCurso: string[];
  overrides: Record<string, DayOverride>; fixed: NonNullable<WeekInput["fixed"]>;
  latest: { version: number; stored: Stored | null; createdAt: number } | null;
  versions: { version: number; source: Source; createdAt: number }[];
  gymIds: string[];
  cardioLog: CardioEntry[];
  /** #74 séries por dia e exercício (o que foi FEITO), para achar a troca forçada */
  feitos: Record<string, Record<string, number>>;
  /** #90 anti-repetição: exercícios repetidos demais nas 4 semanas antes desta */
  cansados: string[];
  /** #105 o que o gerador da semana precisa além do WeekProfile (saneado em generate) e a saúde do perfil ATUAL (só aviso, na leitura) */
  gerador: { sex: unknown; level: unknown; saude: unknown };
}

export async function loadCtx(env: Env, uid: string, today: string): Promise<Ctx | { empty: EmptyReason }> {
  const weekStart = mondayOf(today), dates = weekDates(weekStart), [from, to] = [dates[0], dates[6]];
  const [profile, gyms, week] = await Promise.all([getProfile(env, uid), listGyms(env, uid), weekState(env, uid, today)]);
  if (!profile || semBaseParaGerar(profile, gyms.length)) return { empty: "sem_perfil" };
  // #79/#139 sem academia a semana sai com o que a pessoa marcou em `equipamentos` (ou peso corporal; core: equipamentoDoDia) e gymId null
  const [sets, ovr, fixed, vers, latest, cardio, porEx, mes, abertas] = await env.DB.batch([
    env.DB.prepare(`SELECT s.date AS date, l.muscle AS muscle, COUNT(*) AS n FROM set_log l JOIN session s ON s.user_id = l.user_id AND s.id = l.session_id
      WHERE l.user_id = ?1 AND s.date BETWEEN ?2 AND ?3 GROUP BY s.date, l.muscle`).bind(uid, from, to),
    env.DB.prepare("SELECT date, kind, opts FROM day_override WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3").bind(uid, from, to),
    env.DB.prepare("SELECT date, plan, source FROM day_plan WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 AND source IN ('claude', 'manual')").bind(uid, from, to),
    env.DB.prepare("SELECT version, source, created_at FROM week_plan WHERE user_id = ?1 AND week_start = ?2 ORDER BY version DESC LIMIT ?3").bind(uid, weekStart, MAX_VERSIONS),
    env.DB.prepare("SELECT version, plan_json, created_at FROM week_plan WHERE user_id = ?1 AND week_start = ?2 ORDER BY version DESC LIMIT 1").bind(uid, weekStart),
    env.DB.prepare("SELECT id, date, type, minutes, intensity, distance_km FROM cardio_log WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 ORDER BY date, created_at").bind(uid, from, to),
    env.DB.prepare(`SELECT s.date AS date, l.exercise_id AS ex, COUNT(*) AS n FROM set_log l JOIN session s ON s.user_id = l.user_id AND s.id = l.session_id
      WHERE l.user_id = ?1 AND s.date BETWEEN ?2 AND ?3 GROUP BY s.date, l.exercise_id`).bind(uid, from, to),
    // #90 o que foi feito nas 4 semanas antes desta (data + exercício): anti-repetição
    env.DB.prepare(`SELECT DISTINCT s.date AS date, l.exercise_id AS ex FROM set_log l JOIN session s ON s.user_id = l.user_id AND s.id = l.session_id
      WHERE l.user_id = ?1 AND s.date BETWEEN ?2 AND ?3 ORDER BY s.date DESC LIMIT 2000`).bind(uid, addDays(weekStart, -JANELA_MES), addDays(weekStart, -1)),
    env.DB.prepare("SELECT date, started_at FROM session WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 AND finished_at IS NULL AND started_at > ?4").bind(uid, from, to, Date.now() - MAX_SESSION_MS),
  ]);
  const feitos: Record<string, Record<string, number>> = {};
  for (const r of porEx.results as { date: string; ex: string; n: number }[]) (feitos[r.date] ??= {})[r.ex] = r.n;
  const setsBy: Record<string, Sets> = {};
  for (const r of sets.results as { date: string; muscle: MuscleId; n: number }[]) if (MUSCLE_IDS.includes(r.muscle)) (setsBy[r.date] ??= {})[r.muscle] = r.n;
  const lr = (latest.results as { version: number; plan_json: string; created_at: number }[])[0];
  const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  const p = profile;
  return {
    uid, today, weekStart, dates,
    profile: {
      daysUsual: strs(p.daysUsual), daysTarget: typeof p.daysTarget === "number" ? p.daysTarget : 4, minutes: typeof p.minutes === "number" ? p.minutes : 60,
      priorities: (p.priorities ?? []).filter((m) => MUSCULOS_DO_PLANO.includes(m)), dayGym: (p.dayGym ?? {}) as Record<string, string>,
      gyms: gyms.map((g) => ({ id: g.id, equipment: g.equipment })), equipamentos: strs(p.equipamentos), prefs: p.prefs, pinned: p.pinned, avoid: p.avoid,
      pains: week.pains.map((x) => ({ region: x.region, intensity: x.intensity })),
      goalId: typeof (p.goal as { id?: unknown } | undefined)?.id === "string" ? (p.goal as { id: string }).id : null,
      ...entradaTreinoAtual(p), // #74 "Meu treino atual": só prioriza; sem cadastro, igual a antes
      formato: formatoDe(p.dynamics), // #125 superséries = preferir pares
      frequencia: parametrosDoPerfil(p as Record<string, unknown>).frequenciaMin, // #90 frequência do método
    },
    base: weeklyTargets(([0, 1, 2, 3].includes(p.level) ? p.level : 1) as 0 | 1 | 2 | 3, (p.priorities ?? []).filter((m) => MUSCULOS_DO_PLANO.includes(m))),
    sets: setsBy,
    abertas: [...new Set((abertas.results as { date: string }[]).map((r) => r.date))],
    emCurso: (abertas.results as { date: string; started_at: number }[]).filter((r) => dataSP(r.started_at) === r.date).map((r) => r.date),
    attendance: Object.fromEntries((week.attendance as { date: string; status: "fui" | "nao_fui" | "folga" }[]).map((a) => [a.date, a.status])),
    marcouTreinei: (week.attendance as { date: string; status: string; source: string }[])
      .filter((a) => a.status === "fui" && !(PRESENCA_DO_TREINO as readonly string[]).includes(a.source)).map((a) => a.date),
    overrides: Object.fromEntries((ovr.results as { date: string; kind: DayOverride["kind"]; opts: string }[]).map((o) => [o.date, { kind: o.kind, opts: parse<DayOpts>(o.opts, {}) }])),
    fixed: Object.fromEntries((fixed.results as { date: string; plan: string; source: "claude" | "manual" }[]).flatMap((f) => {
      const plan = parse<DayPlan | null>(f.plan, null);
      return Array.isArray(plan?.items) ? [[f.date, { plan: plan!, source: f.source }]] : [];
    })),
    latest: lr ? { version: lr.version, stored: parse<Stored | null>(lr.plan_json, null), createdAt: lr.created_at } : null,
    versions: (vers.results as { version: number; source: Source; created_at: number }[]).map((v) => ({ version: v.version, source: v.source, createdAt: v.created_at })),
    gymIds: gyms.map((g) => g.id),
    cardioLog: (cardio.results as { id: string; date: string; type: string; minutes: number; intensity: Intensity; distance_km: number | null }[])
      .map((r) => ({ id: r.id, date: r.date, type: r.type, minutes: r.minutes, intensity: r.intensity, distanceKm: r.distance_km })),
    feitos,
    cansados: exerciciosCansados(sessoesDoMes(mes.results as { date: string; ex: string }[]), Object.values((p.pinned ?? {}) as Record<string, string>)),
    gerador: { sex: p.sex, level: p.level, saude: p.saude },
  };
}
const sessoesDoMes = (rows: { date: string; ex: string }[]) => {
  const m = new Map<string, string[]>();
  for (const r of rows) m.set(r.date, [...(m.get(r.date) ?? []), r.ex]);
  return [...m].map(([date, ids]) => ({ date, ids }));
};

/** Alvos da semana: perfil + ajuste por feedback da semana passada + deload (core: weekProgression). */
async function progression(env: Env, c: Ctx): Promise<Progression> {
  const uid = c.uid, lastStart = addDays(c.weekStart, -7), lastEnd = addDays(c.weekStart, -1), from = addDays(c.weekStart, -42);
  const [prev, ses, cks, freq, e1] = await env.DB.batch([
    env.DB.prepare(`SELECT w.week_start AS ws, w.plan_json AS pj FROM week_plan w WHERE w.user_id = ?1 AND w.week_start < ?2 AND w.week_start >= ?3
      AND w.version = (SELECT MAX(x.version) FROM week_plan x WHERE x.user_id = ?1 AND x.week_start = w.week_start) ORDER BY w.week_start DESC LIMIT 6`).bind(uid, c.weekStart, from),
    env.DB.prepare("SELECT feedback FROM session WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3").bind(uid, lastStart, lastEnd),
    env.DB.prepare("SELECT date, sleep_h, energy, soreness, stress FROM checkin WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3").bind(uid, addDays(c.weekStart, -21), lastEnd),
    env.DB.prepare(`SELECT l.muscle AS muscle, COUNT(DISTINCT l.session_id) AS f FROM set_log l JOIN session s ON s.user_id = l.user_id AND s.id = l.session_id
      WHERE l.user_id = ?1 AND s.date BETWEEN ?2 AND ?3 GROUP BY l.muscle`).bind(uid, lastStart, lastEnd),
    env.DB.prepare(`SELECT s.date AS date, l.exercise_id AS ex, l.muscle AS muscle, MAX(l.kg * (1 + l.reps / 30.0)) AS v FROM set_log l JOIN session s ON s.user_id = l.user_id AND s.id = l.session_id
      WHERE l.user_id = ?1 AND s.date BETWEEN ?2 AND ?3 AND l.kg > 0 AND l.reps > 0 GROUP BY l.session_id, l.exercise_id ORDER BY s.started_at LIMIT 2000`).bind(uid, from, lastEnd),
  ]);
  // #251/#279 pump fora dos 5 níveis (ou músculo fora do catálogo) é descartado em silêncio pelo core: não entra na média
  const pump = pumpPorMusculo((ses.results as { feedback: string | null }[]).map((r) => parse<unknown>(r.feedback, null)));
  const weekIdx = (d: string) => Math.round((Date.parse(c.weekStart) - Date.parse(mondayOf(d))) / 6048e5) - 1;
  const checkinsByWeek: { sleepH: 5 | 6 | 7 | 8 | 9; energy: 1 | 2 | 3; soreness: 0 | 1 | 2; stress: 1 | 2 | 3 }[][] = [[], [], []];
  for (const r of cks.results as { date: string; sleep_h: 5 | 6 | 7 | 8 | 9; energy: 1 | 2 | 3; soreness: 0 | 1 | 2; stress: 1 | 2 | 3 }[]) {
    const k = weekIdx(r.date);
    if (k >= 0 && k < 3) checkinsByWeek[k].push({ sleepH: r.sleep_h, energy: r.energy, soreness: r.soreness, stress: r.stress });
  }
  return weekProgression({
    base: c.base,
    prevWeeks: (prev.results as { pj: string }[]).map((r) => { const s = parse<Partial<Stored>>(r.pj, {}); return { offsets: s.progression?.offsets, deload: !!s.progression?.deload?.on }; }),
    checkinsByWeek, pump,
    freq: Object.fromEntries((freq.results as { muscle: MuscleId; f: number }[]).map((r) => [r.muscle, r.f])),
    e1rm: (e1.results as { date: string; ex: string; muscle: MuscleId; v: number }[]).filter((r) => MUSCLE_IDS.includes(r.muscle)).map((r) => ({ exerciseId: r.ex, muscle: r.muscle, week: weekIdx(r.date), value: r.v })),
  });
}

const input = (c: Ctx, s: { overrides: Record<string, DayOverride>; progression: Progression }, prev: WeekPlan | null): WeekInput => ({
  weekStart: c.weekStart, today: c.today, sets: c.sets, attendance: c.attendance, marcouTreinei: c.marcouTreinei, abertas: c.abertas, profile: c.profile,
  targets: s.progression.targets, overrides: s.overrides, fixed: c.fixed, cardioLog: c.cardioLog, prev, feitos: c.feitos, cansados: c.cansados, alternativasDe: altsDoBanco,
});
/** Assinatura das trocas forçadas da semana até hoje (o dia guardado tem o planejado; `feitos`, o que foi feito). */
const trocasSig = (c: Ctx, plan: WeekPlan) => plan.days.filter((d) => d.date <= c.today)
  .flatMap((d) => trocasDoDia(d.plan, c.feitos[d.date], d.date)).map((t) => `${t.date}:${t.planejado}>${t.feito}`).join("|");

/** #113 Presenças que mudam o que a semana sabe: "treinei" num dia sem treino planejado, ou "não treinei"/folga num dia
 *  que tinha treino. "Treinei" num dia já de treino (o que registrar séries grava) não reorganiza nada.
 *  #692 Dia só com músculo fora do plano (rosca de punho): na folga não há volume a redistribuir; no dia de treino o que estava planejado
 *  não foi feito, e o resto da semana é o de quem faltou. */
const SO_FORA = ":so_fora";
const presencaSig = (c: Ctx, plan: WeekPlan) => {
  const kind = (d: string) => plan.days.find((x) => x.date === d)?.kind;
  return [
    ...Object.entries(c.attendance).filter(([d, s]) => kind(d) != null && (s === "fui" ? kind(d) === "folga" && !soForaDoPlano(c.sets[d]) : kind(d) !== "folga")).map(([d, s]) => `${d}:${s}`),
    ...plan.days.filter((d) => d.kind !== "folga" && soForaDoPlano(c.sets[d.date])).map((d) => d.date + SO_FORA),
  ].sort().join("|");
};
/** #692 A presença mudou desde a versão guardada? Com a sessão do dia em curso o punho ainda não diz nada: o treino pode vir depois dele, na
 *  mesma sessão ou em outra. A semana só decide quando ela termina. */
const presencaMudou = (c: Ctx, plan: WeekPlan, guardada: string) => {
  const vale = (sig: string) => sig.split("|").filter((t) => !(t.endsWith(SO_FORA) && c.emCurso.includes(t.slice(0, 10)))).join("|");
  return vale(presencaSig(c, plan)) !== vale(guardada);
};

/** #105 A semana sai do gerador determinístico (core: semanaComGerador) quando está limpa; com treino feito ou escolha do
 *  dono, o planWeek reorganiza. O que já está salvo é saneado (nunca 400: dado legado não trava a semana); a entrada nova
 *  é validada no perfil (validarPatchGerador). Nada de saúde no que é gravado. */
async function generate(env: Env, c: Ctx, overrides: Record<string, DayOverride>, fresh: boolean, mudou = fresh): Promise<Stored> {
  const e = entradaGeradorSalva({ sex: c.gerador.sex, level: c.gerador.level });
  const prog = !fresh && c.latest?.stored?.progression ? c.latest.stored.progression : await progression(env, c);
  const antes = c.latest?.stored?.plan ?? null, inp = input(c, { overrides, progression: prog }, antes);
  // #667 a meta nasce com a semana e segue nas versões (falta, folga, extra); trocar o conteúdo ou regenerar a refaz. Na 1ª semana da conta ela começa hoje (o que já passou não é falta);
  // numa semana que ainda não chegou (a IA salvou um treino nela), `today` é a data do treino: ela vale inteira
  const primeira = !antes && c.weekStart <= hojeSP() && !(await env.DB.prepare("SELECT 1 AS x FROM week_plan WHERE user_id = ?1 AND week_start < ?2 LIMIT 1").bind(c.uid, c.weekStart).first());
  const plan = comMeta(inp, semanaComGerador(inp, { sexo: e.sexo, nivel: e.nivel }).plan, antes, { mudou, primeira });
  return { plan, overrides, progression: prog, basis: Object.keys(c.sets).filter((d) => !soForaDoPlano(c.sets[d])).sort(), trocas: trocasSig(c, plan), presenca: presencaSig(c, plan) };
}

/** Grava uma versão nova (e as escolhas vivas, se mudaram). "auto" só entra se a semana ainda não tem versão. */
async function persist(env: Env, c: Ctx, s: Stored, source: Source, writeOverrides: boolean, antes: D1PreparedStatement[] = []): Promise<number> {
  const now = Date.now();
  const stmts = [...antes];
  if (writeOverrides) {
    stmts.push(env.DB.prepare("DELETE FROM day_override WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3").bind(c.uid, c.dates[0], c.dates[6]));
    for (const [d, o] of Object.entries(s.overrides)) if (c.dates.includes(d))
      stmts.push(env.DB.prepare("INSERT INTO day_override (user_id, date, kind, opts, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(c.uid, d, o.kind, JSON.stringify(o.opts ?? {}), now));
  }
  stmts.push(env.DB.prepare(`INSERT INTO week_plan (user_id, week_start, version, plan_json, source, created_at)
    SELECT ?1, ?2, COALESCE(MAX(version), 0) + 1, ?3, ?4, ?5 FROM week_plan WHERE user_id = ?1 AND week_start = ?2 HAVING ?4 != 'auto' OR COUNT(*) = 0`)
    .bind(c.uid, c.weekStart, JSON.stringify(s), source, now));
  stmts.push(env.DB.prepare(`DELETE FROM week_plan WHERE user_id = ?1 AND week_start = ?2
    AND version <= (SELECT MAX(version) - ?3 FROM week_plan WHERE user_id = ?1 AND week_start = ?2)`).bind(c.uid, c.weekStart, MAX_VERSIONS));
  await env.DB.batch(stmts);
  const r = await env.DB.prepare("SELECT MAX(version) AS v FROM week_plan WHERE user_id = ?1 AND week_start = ?2").bind(c.uid, c.weekStart).first<{ v: number }>();
  return r?.v ?? 1;
}

function view(c: Ctx, s: Stored, version: number) {
  const v = weekView(input(c, s, null), s.plan);
  return {
    ...v, version, versions: c.versions,
    avisos: avisosDaSemana(s.plan, entradaGeradorSalva({ saude: c.gerador.saude }).saude), // #105 saúde do perfil atual: desmarcou → some
    progression: { changes: s.progression.changes, deload: s.progression.deload, base: c.base },
  };
}

/** Lê a semana; na 1ª vez (segunda de manhã) gera e grava a versão 1. Treino num dia não planejado reorganiza o resto. */
export async function getWeek(env: Env, uid: string, today: string) {
  let c = await loadCtx(env, uid, today);
  if ("empty" in c) return { week: null, empty: c.empty, message: EMPTY_MSG[c.empty] };
  if (!c.latest?.stored?.plan) {
    const s = await generate(env, c, c.overrides, true);
    await persist(env, c, s, "auto", false);
  } else {
    const st = c.latest.stored, sets = c.sets;
    const extra = Object.keys(sets).filter((d) => !st.basis?.includes(d) && !soForaDoPlano(sets[d]) && st.plan.days.find((x) => x.date === d)?.kind === "folga");
    // #98 treino salvo pelo Chat/à mão que a semana guardada ainda não tem (ou com resumo antigo): reaplica sozinho
    const velho = Object.entries(c.fixed).some(([d, f]) => { const sd = st.plan.days.find((x) => x.date === d)?.plan; return !!sd && JSON.stringify(sd) !== JSON.stringify(resumirDia(f.plan)); });
    if (extra.length || velho) await persist(env, c, await generate(env, c, c.overrides, false, velho), extra.length ? "extra" : "ajuste", false);
    // #74 troca forçada nova (ex.: desenvolvimento no lugar do crucifixo inverso): repõe a subparte nos próximos dias
    else if (trocasSig(c, st.plan) !== (st.trocas ?? "")) await persist(env, c, await generate(env, c, c.overrides, false, true), "ajuste", false);
    // #113 presença marcada fora do app (MCP, diário) desde a última versão: a semana se reorganiza a partir dela
    else if (presencaMudou(c, st.plan, st.presenca ?? "")) await persist(env, c, await generate(env, c, c.overrides, false), "falta", false);
    else return { week: view(c, st, c.latest.version) };
  }
  c = (await loadCtx(env, uid, today)) as Ctx;
  return { week: view(c, c.latest!.stored!, c.latest!.version) };
}

async function ready(env: Env, uid: string, today: string): Promise<Ctx> {
  const c = await loadCtx(env, uid, today);
  if ("empty" in c) throw new HttpError(409, EMPTY_MSG[c.empty]);
  if (c.latest?.stored?.plan) return c;
  await persist(env, c, await generate(env, c, c.overrides, true), "auto", false);
  return (await loadCtx(env, uid, today)) as Ctx;
}

/** #121 Tira do contexto os treinos salvos que a regeração substitui (o algoritmo gera esses dias de novo). */
function substituir(c: Ctx, datas: string[]): string[] {
  if (datas.length) c.fixed = Object.fromEntries(Object.entries(c.fixed).filter(([d]) => !datas.includes(d)));
  return datas;
}
/** #121 Apaga o treino salvo dos dias substituídos (só desta conta), no mesmo lote da versão nova da semana. */
const apagarSalvos = (env: Env, uid: string, datas: string[]) =>
  datas.map((d) => env.DB.prepare("DELETE FROM day_plan WHERE user_id = ?1 AND date = ?2").bind(uid, d));

/** #121 O treino do dia, da fonte única: a semana (que já traz o salvo pela IA, o gerado e o editado à mão). Semana desta
 *  conta ainda sem versão (outra semana): o salvo no dia. `null` = sem semana (sem perfil/academia); `plan: null` = folga/livre. */
/** #279 Pump por músculo dos treinos de `de` a `ate` (rótulos agregados do core, nunca o valor), só desta conta. Para o MCP e a revisão.
 * Quem chama passa no máximo uma semana; só lê sessão com pump gravado e sem corte por quantidade (o resumo não cresce com ela). */
export async function pumpDoPeriodo(env: Env, uid: string, de: string, ate: string) {
  const r = await env.DB.prepare("SELECT feedback FROM session WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 AND json_valid(feedback) AND json_type(feedback, '$.pump') = 'object'")
    .bind(uid, de, ate).all<{ feedback: string }>();
  return pumpResumo(r.results.map((x) => parse<unknown>(x.feedback, null)));
}

export async function lerTreinoDoDia(env: Env, uid: string, d: string, hoje: string): Promise<{ plan: DayPlan | null; source: string; gymId: string | null; createdAt: number } | null> {
  if (mondayOf(d) === mondayOf(hoje)) {
    const w = await getWeek(env, uid, hoje);
    if (!w.week) return null;
    const dia = w.week.days.find((x) => x.date === d);
    return { plan: treinoDoDia(w.week, d), source: dia?.source ?? "auto", gymId: dia?.gymId ?? null, createdAt: w.week.versions[0]?.createdAt ?? Date.now() };
  }
  const [wk, dp] = await env.DB.batch([
    env.DB.prepare("SELECT plan_json, created_at FROM week_plan WHERE user_id = ?1 AND week_start = ?2 ORDER BY version DESC LIMIT 1").bind(uid, mondayOf(d)),
    env.DB.prepare("SELECT plan, gym_id, source, created_at FROM day_plan WHERE user_id = ?1 AND date = ?2").bind(uid, d),
  ]);
  const w = (wk.results as { plan_json: string; created_at: number }[])[0];
  const st = w ? parse<Stored | null>(w.plan_json, null) : null;
  if (st?.plan) {
    const dia = st.plan.days.find((x) => x.date === d);
    return { plan: treinoDoDia(st.plan, d), source: dia?.source ?? "auto", gymId: dia?.gymId ?? null, createdAt: w.created_at };
  }
  const r = (dp.results as { plan: string; gym_id: string | null; source: string; created_at: number }[])[0];
  const plan = r ? parse<DayPlan | null>(r.plan, null) : null;
  return r && Array.isArray(plan?.items) ? { plan, source: r.source, gymId: r.gym_id, createdAt: r.created_at } : null;
}

/** Regenerar: devolve o diff; com apply grava. `reset` descarta as trocas dos dias que ainda não passaram. */
export async function regenerate(env: Env, uid: string, b: Record<string, unknown>) {
  const c = await ready(env, uid, date(b.date));
  // #139 prévia do Manter/Ajustar da divisão: "como ficaria" com a escolha, sem salvar (só sem apply; a escolha grava no PATCH do perfil)
  if (b.divisaoEscolha != null) {
    if (b.apply === true) throw new HttpError(400, "divisaoEscolha só vale na prévia");
    const v = validateProfilePatch({ divisaoEscolha: b.divisaoEscolha });
    if (!v.ok) throw new HttpError(400, "divisaoEscolha inválida");
    c.profile = { ...c.profile, divisaoEscolha: v.value.divisaoEscolha };
  }
  const keep = Object.fromEntries(Object.entries(c.overrides).filter(([d]) => !b.reset || d < c.today || !!c.sets[d]));
  // #121 regerar substitui: o treino salvo (IA ou gerado; à mão só com reset) dos dias abertos sai e o algoritmo gera de novo
  const fora = substituir(c, salvosSubstituidos({ tipo: "semana" }, c.fixed, c, { manual: !!b.reset }));
  const s = await generate(env, c, keep, true);
  const diff = diffWeeks(c.latest!.stored!.plan, s.plan);
  if (b.apply !== true) return { diff, week: null };
  await persist(env, c, s, "regenerar", !!b.reset, apagarSalvos(env, uid, fora));
  const c2 = (await loadCtx(env, uid, c.today)) as Ctx;
  return { diff, week: view(c2, c2.latest!.stored!, c2.latest!.version) };
}

/** #667 A meta por músculo da semana de `d` (a mesma do app), para o contexto da IA. Só lê: nunca cria nem ajusta a semana. Semana guardada
 *  antes da meta: calculada aqui, sem gravar. Sem semana ou com falha na leitura: null (o contexto fica só com o recomendado). */
export async function metaDaSemanaDe(env: Env, uid: string, d: string): Promise<Record<MuscleId, number> | null> {
  try {
    const r = await env.DB.prepare("SELECT plan_json FROM week_plan WHERE user_id = ?1 AND week_start = ?2 ORDER BY version DESC LIMIT 1").bind(uid, mondayOf(d)).first<{ plan_json: string }>();
    const st = parse<Stored | null>(r?.plan_json, null);
    if (!st?.plan) return null;
    const meta = metaGuardada(st.plan.meta);
    if (meta) return meta.series;
    const c = await loadCtx(env, uid, d);
    return "empty" in c ? null : weekView(input(c, st, null), st.plan).meta.series;
  } catch { return null; }
}

/** #98 Treino salvo pelo MCP/IA (dia ou "treino atual"): a semana já nasce com ele, sem passo manual. Dia já treinado e escolha manual
 *  ficam como estão (o core fecha o dia). Sem perfil/academia não há semana: não faz nada. */
export async function aplicarNaSemana(env: Env, uid: string, today: string): Promise<boolean> {
  const c = await loadCtx(env, uid, today);
  if ("empty" in c) return false;
  await persist(env, c, await generate(env, c, c.overrides, !c.latest?.stored?.progression, true), c.latest ? "ajuste" : "auto", false);
  return true;
}

const SPLITS = ["sup", "inf", "full"] as const;
const MODES = ["normal", "compensatorio", "expresso"] as const;
const FORMATS = ["tradicional", "superserie", "circuito"] as const;
function opts(v: unknown, gymIds: string[]): DayOpts {
  if (v == null) return {};
  if (typeof v !== "object" || Array.isArray(v)) throw new HttpError(400, "opts inválido");
  const o = v as Record<string, unknown>, out: DayOpts = {};
  if (o.split != null) out.split = oneOf(o.split, "split", SPLITS);
  if (o.focus != null) {
    if (!Array.isArray(o.focus) || o.focus.length > 3 || !o.focus.every((m) => MUSCULOS_DO_PLANO.includes(m as MuscleId))) throw new HttpError(400, "focus: até 3 músculos válidos");
    if (o.focus.length) out.focus = o.focus as MuscleId[];
  }
  if (o.mode != null) out.mode = oneOf(o.mode, "mode", MODES);
  if (o.minutes != null) out.minutes = int(o.minutes, "minutes", 15, 150)!;
  if (o.gymId != null) { const g = str(o.gymId, "gymId", 40)!; if (!gymIds.includes(g)) throw new HttpError(400, "gymId inválido"); out.gymId = g; }
  if (o.format != null) out.format = oneOf(o.format, "format", FORMATS);
  if (o.crowded != null) out.crowded = o.crowded === true;
  Object.assign(out, geracao(o));
  return out;
}
const ESTILOS = ["livre", "maquina"] as const;
/** As 4 escolhas do "Gerar outro treino" (#44): aparelhos ocupados, estilo, mais leve e músculo a adiantar. Tudo opcional. */
function geracao(o: Record<string, unknown>): Pick<DayOpts, "ocupados" | "estilo" | "leve" | "adiantar"> {
  const out: Pick<DayOpts, "ocupados" | "estilo" | "leve" | "adiantar"> = {};
  if (o.ocupados != null) {
    if (!Array.isArray(o.ocupados) || o.ocupados.length > 60 || !o.ocupados.every((q) => typeof q === "string" && !!EQUIPMENT_BY_ID[q])) throw new HttpError(400, "ocupados: lista de aparelhos válidos");
    if (o.ocupados.length) out.ocupados = [...new Set(o.ocupados as string[])];
  }
  if (o.estilo != null) out.estilo = oneOf(o.estilo, "estilo", ESTILOS);
  if (o.leve != null) out.leve = o.leve === true || undefined;
  if (o.adiantar != null) { if (!MUSCULOS_DO_PLANO.includes(o.adiantar as MuscleId)) throw new HttpError(400, "adiantar: músculo inválido"); out.adiantar = o.adiantar as MuscleId; }
  return out;
}

const ACTIONS = ["gerar", "outro", "mover", "trocar", "folga", "treino", "extra", "manter", "falta"] as const;
/** Ações num dia: trocar a geração, mover, trocar com outro, folga/treino/extra, manter (sem compensatório) e responder falta. */
export async function dayAction(env: Env, uid: string, d: string, b: Record<string, unknown>,
  o: { manual?: boolean; gerarDia?: (day: string, today: string, opts: DayOpts) => Promise<DayPlan> } = {}) {
  const day = date(d);
  const c = await ready(env, uid, date(b.today, "today"));
  const action = oneOf(b.action, "action", ACTIONS);
  let overrides = c.overrides, source: Source = "ajuste", fora: string[] = [];
  if (action === "falta") {
    if (!c.dates.includes(day) || day > c.today) throw new HttpError(400, "falta só para dias desta semana até hoje");
    const resp = oneOf(b.resposta, "resposta", ["fui", "nao_fui", "folga"] as const), now = Date.now();
    // #123 "Treinei"/"Não treinei" atualiza o check-in do dia (foi treinar?); trocar Treinei → Não volta o dia a pendente
    // #124 "Treinei" apaga o motivo da falta do dia; "Não treinei" mantém o que a pessoa escreveu no check-in
    const r = resp === "folga" ? { presenca: "folga" as const, checkin: null } : respostaTreinei(c.attendance[day], resp === "fui");
    await env.DB.batch([
      r.presenca ? env.DB.prepare("INSERT INTO attendance (user_id, date, status, source, updated_at) VALUES (?1, ?2, ?3, 'app', ?4) ON CONFLICT(user_id, date) DO UPDATE SET status = ?3, source = 'app', updated_at = ?4")
        .bind(uid, day, r.presenca, now) : env.DB.prepare("DELETE FROM attendance WHERE user_id = ?1 AND date = ?2").bind(uid, day),
      // #199 o "Treinou?" do Diário é a própria presença; o check-in do dia só guarda o motivo da falta
      ...(r.checkin == null ? [] : [env.DB.prepare(`INSERT INTO checkout (user_id, date, source, updated_at) VALUES (?1, ?2, 'app', ?4)
        ON CONFLICT(user_id, date) DO UPDATE SET motivo_falta = CASE WHEN ?3 = 1 THEN NULL ELSE motivo_falta END, updated_at = ?4`).bind(uid, day, r.checkin ? 1 : 0, now)]),
    ]);
    const att = { ...c.attendance };
    if (r.presenca) att[day] = r.presenca; else delete att[day];
    c.attendance = att;
    source = "falta";
  } else {
    const a = (action === "gerar" ? { type: action, date: day, opts: opts(b.opts, c.gymIds) }
      : action === "outro" ? { type: action, date: day, geracao: geracao((typeof b.opts === "object" && b.opts && !Array.isArray(b.opts) ? b.opts : {}) as Record<string, unknown>) }
      : action === "mover" || action === "trocar" ? { type: action, date: day, to: date(b.to, "to") }
      : { type: action, date: day }) as DayAction;
    const r = applyDayAction(c.latest!.stored!.plan, c.overrides, a, c);
    if ("error" in r) throw new HttpError(409, r.error);
    overrides = r.overrides;
    // #121 gerar o dia de novo substitui o treino salvo nele (o da IA sempre; o feito à mão só pelo toque da pessoa no app)
    if (action === "gerar" || action === "outro") fora = substituir(c, salvosSubstituidos({ tipo: "dia", date: day }, c.fixed, c, { manual: o.manual !== false }));
    // #605 "Gerar outro": o gerador profundo grava o dia (com as respostas já validadas) e a semana nova já nasce com ele
    if (action === "outro" && o.gerarDia) {
      const plan = await o.gerarDia(day, c.today, (overrides[day]?.opts ?? {}) as DayOpts);
      c.fixed = { ...c.fixed, [day]: { plan, source: "claude" } };
      fora = fora.filter((x) => x !== day);
    }
  }
  const s = await generate(env, c, overrides, false, !["falta", "folga", "extra"].includes(action));
  await persist(env, c, s, source, action !== "falta", apagarSalvos(env, uid, fora));
  const c2 = (await loadCtx(env, uid, c.today)) as Ctx;
  return { week: view(c2, c2.latest!.stored!, c2.latest!.version) };
}

/** #113 Empurrar treino: os treinos de hoje em diante andam um dia, hoje vira folga, feito não se move e o que passa
 *  do domingo volta para o orçamento. Sem apply devolve só a prévia (o que anda e o diff). Treino salvo (Chat/gerado/à mão)
 *  muda de data junto; o que sai da semana é apagado. */
export async function empurrar(env: Env, uid: string, b: Record<string, unknown>) {
  const t = date(b.today, "today");
  // o `today` vem do aparelho: aceita só ±1 dia do relógio do servidor (fuso de São Paulo), nunca empurra o passado
  if (Math.abs(Date.parse(t) - Date.parse(hojeSP())) > 864e5) throw new HttpError(400, "today: data do aparelho fora do dia atual");
  const c = await ready(env, uid, t);
  const st = c.latest!.stored!;
  const r = empurrarTreinos(input(c, st, st.plan), st.plan);
  if ("error" in r) throw new HttpError(409, r.error);
  // a prévia carrega a versão da semana e o que anda: confirmar só aplica exatamente o que foi mostrado
  const previa = { moves: r.moves, diff: r.diff, versao: c.latest!.version, assinatura: JSON.stringify(r.moves) };
  const esp = b.esperado as { versao?: unknown; assinatura?: unknown } | undefined;
  if (esp && (esp.versao !== previa.versao || esp.assinatura !== previa.assinatura))
    throw new HttpError(409, "a semana mudou desde a prévia: simule de novo e mostre a prévia atualizada");
  if (b.apply !== true) return { ...previa, week: null };
  // do último para o primeiro: o destino de cada um já está livre quando ele anda
  const stmts = [...r.fixos].reverse().flatMap((f) => f.para
    ? [env.DB.prepare("DELETE FROM day_plan WHERE user_id = ?1 AND date = ?2").bind(uid, f.para),
      env.DB.prepare("UPDATE day_plan SET date = ?3 WHERE user_id = ?1 AND date = ?2").bind(uid, f.de, f.para)]
    : [env.DB.prepare("DELETE FROM day_plan WHERE user_id = ?1 AND date = ?2").bind(uid, f.de)]);
  if (stmts.length) await env.DB.batch(stmts);
  c.fixed = r.fixed;
  await persist(env, c, await generate(env, c, r.overrides, false, true), "ajuste", true);
  const c2 = (await loadCtx(env, uid, c.today)) as Ctx;
  return { ...previa, week: view(c2, c2.latest!.stored!, c2.latest!.version) };
}
