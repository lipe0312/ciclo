// Ajuste de volume por feedback e deload (#24, absorve #14 e #15). Roda no começo da semana com os dados da anterior.
// - pump, dor residual e desempenho → ±1–2 séries por músculo (limites 4–20). Só sobe volume se o músculo teve 2×.
// - deload: fim do bloco (4 semanas de carga) ou antes, com ≥ 3 exercícios estagnados ou 2 semanas de prontidão "segurar".
// O motivo vira texto curto para a tela da semana ("+1 série de tríceps: pouca dor, progrediu").

import { EXERCISE_BY_ID, MUSCLES, MUSCLE_IDS, MUSCULOS_DO_PLANO, doPlano } from "./catalog.ts";
import type { MuscleId, SubMuscleId } from "./catalog.ts";
import { readiness } from "./checkin.ts";
import type { Checkin } from "./checkin.ts";
import { stalled } from "./loads.ts";
import { PUMP_BAIXO } from "./pump.ts";

/** Piso e teto de séries semanais por músculo. docs/09-base-cientifica.md#volume-semanal */
export const VOLUME_MIN = 4;
export const VOLUME_MAX = 20;
/** Semanas de carga por bloco; a seguinte é deload (com ~60% do volume). docs/09-base-cientifica.md#deload */
export const BLOCK_LOAD_WEEKS = 4;
export const DELOAD_FACTOR = 0.6;

export type Perf = "subiu" | "igual" | "caiu";
export interface MuscleSignal { pump?: number | null; soreness?: number | null; perf?: Perf | null; freq?: number }
export interface VolumeChange { muscle: MuscleId; delta: number; reasons: string[]; text: string }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

export function changeText(m: MuscleId, delta: number, reasons: string[]): string {
  const k = Math.abs(delta);
  return `${delta > 0 ? "+" : "−"}${k} série${k > 1 ? "s" : ""} de ${MUSCLES[m].nm.toLowerCase()}: ${reasons.join(", ")}`;
}

/** Quanto mexer em um músculo. Dor alta ou queda de desempenho mandam (segurança primeiro). */
export function volumeDelta(s: MuscleSignal): { delta: number; reasons: string[] } {
  const sore = s.soreness ?? 1;
  const down: string[] = [];
  if (sore >= 1.5) down.push("muita dor residual");
  if (s.perf === "caiu") down.push("desempenho caiu");
  if (down.length) return { delta: -Math.min(2, down.length), reasons: down };
  if ((s.freq ?? 0) < 2) return { delta: 0, reasons: [] }; // 2× por músculo antes de bater volume
  const up: string[] = [];
  if (s.perf === "subiu" && sore < 1) up.push("pouca dor", "progrediu");
  if (s.pump != null && s.pump < PUMP_BAIXO && sore < 1.5) up.push("pump baixo");
  const delta = (up.includes("progrediu") ? 1 : 0) + (up.includes("pump baixo") ? 1 : 0);
  return { delta: Math.min(2, delta), reasons: delta ? up : [] };
}

/** Aplica os sinais sobre o ajuste acumulado (offsets) e devolve os alvos novos e o que mudou. */
export function adjustVolume(base: Record<MuscleId, number>, offsets: Partial<Record<MuscleId, number>>, signals: Partial<Record<MuscleId, MuscleSignal>>) {
  const off: Partial<Record<MuscleId, number>> = {};
  const changes: VolumeChange[] = [];
  const targets = {} as Record<MuscleId, number>;
  for (const m of MUSCLE_IDS) {
    if (!doPlano(m)) { targets[m] = 0; continue; } // #692 fora do plano: o piso não cria alvo
    const prev = offsets[m] ?? 0;
    const cur = clamp(base[m] + prev, VOLUME_MIN, VOLUME_MAX);
    const { delta, reasons } = signals[m] ? volumeDelta(signals[m]!) : { delta: 0, reasons: [] };
    const next = clamp(cur + delta, VOLUME_MIN, VOLUME_MAX);
    targets[m] = next;
    off[m] = next - base[m];
    if (next !== cur) changes.push({ muscle: m, delta: next - cur, reasons, text: changeText(m, next - cur, reasons) });
  }
  return { targets, offsets: off, changes };
}

export interface DeloadInput { weeksSinceDeload: number; stalledExercises: number; holdWeeks: number }
export function deloadCheck(d: DeloadInput): { on: boolean; reason: string | null } {
  if (d.weeksSinceDeload >= BLOCK_LOAD_WEEKS) return { on: true, reason: `Fim do bloco: ${BLOCK_LOAD_WEEKS} semanas de carga, esta é de deload.` };
  if (d.weeksSinceDeload >= 2 && d.stalledExercises >= 3) return { on: true, reason: `${d.stalledExercises} exercícios estagnados: semana de deload para recuperar.` };
  if (d.holdWeeks >= 2) return { on: true, reason: `${d.holdWeeks} semanas seguidas com prontidão "segurar": semana de deload.` };
  return { on: false, reason: null };
}
export const deloadTargets = (t: Record<MuscleId, number>) =>
  Object.fromEntries(MUSCLE_IDS.map((m) => [m, doPlano(m) ? Math.max(VOLUME_MIN, Math.round(t[m] * DELOAD_FACTOR)) : 0])) as Record<MuscleId, number>;

type Ck = Pick<Checkin, "sleepH" | "energy" | "soreness" | "stress">;
/** Semanas seguidas (da mais recente) em que metade ou mais dos check-ins deram "segurar" (mín. 2 check-ins). */
export function holdWeeks(checkinsByWeek: Ck[][]): number {
  let k = 0;
  for (const w of checkinsByWeek) {
    if (w.length < 2 || w.filter((c) => readiness(c).label === "segurar").length * 2 < w.length) break;
    k++;
  }
  return k;
}

export interface ProgressionInput {
  base: Record<MuscleId, number>;                                          // weeklyTargets do perfil
  prevWeeks: { offsets?: Partial<Record<MuscleId, number>>; deload?: boolean }[]; // semanas anteriores, a mais recente primeiro
  checkinsByWeek: Ck[][];                                                  // [0] = semana passada
  pump: Partial<Record<MuscleId, number[]>>;                               // pump no fim dos treinos da semana passada (0–2, em meios: pump.ts)
  freq: Partial<Record<MuscleId, number>>;                                 // estímulos na semana passada
  /** melhor e1RM de cada exercício por sessão, em ordem cronológica; week 0 = semana passada, 1 = retrasada */
  e1rm: { exerciseId: string; muscle: MuscleId; week: number; value: number }[];
}
export interface Progression {
  targets: Record<MuscleId, number>; offsets: Partial<Record<MuscleId, number>>;
  changes: VolumeChange[]; deload: { on: boolean; reason: string | null }; stalled: number;
}

/** Desempenho por músculo: melhor e1RM da semana passada × retrasada, nos exercícios que aparecem nas duas. */
export function perfByMuscle(e1rm: ProgressionInput["e1rm"]): Partial<Record<MuscleId, Perf>> {
  const best = new Map<string, { m: MuscleId; w0: number; w1: number }>();
  for (const r of e1rm) {
    const b = best.get(r.exerciseId) ?? { m: r.muscle, w0: 0, w1: 0 };
    if (r.week === 0) b.w0 = Math.max(b.w0, r.value); else if (r.week === 1) b.w1 = Math.max(b.w1, r.value);
    best.set(r.exerciseId, b);
  }
  const ratios: Partial<Record<MuscleId, number[]>> = {};
  for (const b of best.values()) if (b.w0 > 0 && b.w1 > 0) (ratios[b.m] ??= []).push(b.w0 / b.w1);
  const out: Partial<Record<MuscleId, Perf>> = {};
  for (const m of MUSCLE_IDS) { const r = avg(ratios[m] ?? []); if (r != null) out[m] = r > 1.01 ? "subiu" : r < 0.98 ? "caiu" : "igual"; }
  return out;
}

/** Exercícios parados. #692 Só os de músculo do plano: rosca de punho estagnada não põe a semana inteira em deload. */
export function stalledCount(e1rm: ProgressionInput["e1rm"]): number {
  const series = new Map<string, number[]>();
  for (const r of e1rm) if (doPlano(r.muscle)) (series.get(r.exerciseId) ?? series.set(r.exerciseId, []).get(r.exerciseId)!).push(r.value);
  return [...series.values()].filter((s) => stalled(s, 3)).length;
}

/** Alvos da semana nova: base do perfil + ajuste acumulado + feedback da semana passada; deload quando a regra manda. */
export function weekProgression(p: ProgressionInput): Progression {
  const last = p.prevWeeks[0];
  let weeksSinceDeload = 0;
  for (const w of p.prevWeeks) { if (w.deload) break; weeksSinceDeload++; }
  const stalledN = stalledCount(p.e1rm);
  const deload = deloadCheck({ weeksSinceDeload, stalledExercises: stalledN, holdWeeks: holdWeeks(p.checkinsByWeek) });
  const offsets = last?.offsets ?? {};
  // feedback de semana de deload (ou sem semana anterior) não mexe no volume
  const useSignals = !!last && !last.deload && !deload.on;
  const soreness = avg((p.checkinsByWeek[0] ?? []).map((c) => c.soreness));
  const perf = perfByMuscle(p.e1rm);
  const signals: Partial<Record<MuscleId, MuscleSignal>> = {};
  if (useSignals) for (const m of MUSCULOS_DO_PLANO) signals[m] = { pump: avg(p.pump[m] ?? []), soreness, perf: perf[m] ?? null, freq: p.freq[m] ?? 0 };
  const adj = adjustVolume(p.base, offsets, signals);
  return { ...adj, targets: deload.on ? deloadTargets(adj.targets) : adj.targets, deload, stalled: stalledN };
}

// ---------- #74 volume por subparte (troca forçada credita pelo exercício FEITO) ----------
/** Quanto cada série vale para a subparte, pela nota de eficiência: 3 = série direta (1), 2 = indireta (0,5), 1 = quase nada (0).
 *  Contagem fracionada: docs/09-base-cientifica.md, seção "Volume por subparte". */
export const CREDITO_NOTA: Record<1 | 2 | 3, number> = { 3: 1, 2: 0.5, 1: 0 };
export type SubSets = Partial<Record<SubMuscleId, number>>;

/** Séries de um exercício creditadas por subparte (as subpartes reais do exercício feito, não as do planejado). */
export function creditoSubpartes(exId: string, series: number): SubSets {
  const out: SubSets = {};
  const ef = EXERCISE_BY_ID[exId]?.eficiencia;
  if (!ef || !(series > 0)) return out;
  for (const [s, nota] of Object.entries(ef) as [SubMuscleId, 1 | 2 | 3][]) { const v = series * CREDITO_NOTA[nota]; if (v > 0) out[s] = v; }
  return out;
}
/** Volume por subparte de um conjunto de séries feitas (exercício → nº de séries). */
export function volumeSubpartes(feitos: Record<string, number> | undefined): SubSets {
  const out: SubSets = {};
  for (const [id, k] of Object.entries(feitos ?? {})) for (const [s, v] of Object.entries(creditoSubpartes(id, k)) as [SubMuscleId, number][]) out[s] = (out[s] ?? 0) + v;
  return out;
}
/** Séries por músculo do orçamento, sempre pelo músculo do exercício FEITO (igual ao que o Worker grava em set_log.muscle). */
export function creditoMusculos(feitos: Record<string, number> | undefined): Partial<Record<MuscleId, number>> {
  const out: Partial<Record<MuscleId, number>> = {};
  for (const [id, k] of Object.entries(feitos ?? {})) { const m = EXERCISE_BY_ID[id]?.m; if (m && k > 0) out[m] = (out[m] ?? 0) + k; }
  return out;
}
