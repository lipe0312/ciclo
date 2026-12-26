// #643 A base da semana (dias, "treinou", "dia fechado"), usada por quem abre com o app (perfil, treino do dia).
// Fica fora de semana.ts para o planejador não ir junto no JS inicial. semana.ts reexporta tudo daqui.
import { MUSCULOS_DO_PLANO } from "./catalog.ts";
import type { Sets, WeekCtx } from "./semana.ts";

export const DOWS = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"] as const;
export type Dow = (typeof DOWS)[number];
export const sum = (s?: Sets) => Object.values(s ?? {}).reduce((a: number, b) => a + (b ?? 0), 0);

/** #692 Dia com série só de músculo fora do plano (antebraço). Conta como treinado, mas não muda o desenho da semana: num dia de folga ele
 *  segue folga (status "extra", feito) e não vira mais um dia de treino a dividir. */
export const soForaDoPlano = (s?: Sets | null) => sum(s ?? undefined) > 0 && !MUSCULOS_DO_PLANO.some((m) => (s?.[m] ?? 0) > 0);

/** #113 Treinou no dia: série registrada ou "treinei" marcado (vale em qualquer dia, dentro ou fora do cadastro). */
export const treinou = (ctx: Pick<WeekCtx, "sets" | "attendance">, date: string) => sum(ctx.sets[date]) > 0 || ctx.attendance[date] === "fui";

/** #692 Treinou algum músculo do plano (ou marcou "treinei"): é o que muda o desenho e a variação da semana. */
export const treinouPlano = (ctx: Pick<WeekCtx, "sets" | "attendance">, date: string) => treinou(ctx, date) && !soForaDoPlano(ctx.sets[date]);

/** #701 Regra do "Treinei" com séries parciais no mesmo dia: quando a pessoa marcou "Treinei" (presença dela, não a gravada pelo
 *  próprio treino ao Terminar) e também registrou séries, o crédito do dia é, por músculo, o MAIOR entre o treino planejado e as
 *  séries registradas. Assim registrar uma série a mais nunca derruba o fechamento da semana (antes, uma série apagava o planejado).
 *  Sem série, o "Treinei" vale o planejado; sem "Treinei" marcado (só séries, ou presença do Terminar), vale o registrado. */
export const marcouTreineiComSeries = (ctx: Pick<WeekCtx, "sets" | "attendance" | "marcouTreinei">, date: string) =>
  ctx.attendance[date] === "fui" && sum(ctx.sets[date]) > 0 && !!ctx.marcouTreinei?.includes(date);
/** O maior de dois volumes, músculo a músculo (vale para músculos e subpartes). */
export function maiorPorChave<K extends string>(a: Partial<Record<K, number>> | null | undefined, b: Partial<Record<K, number>> | null | undefined): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = { ...(a ?? {}) };
  for (const [k, v] of Object.entries(b ?? {}) as [K, number | undefined][]) if ((v ?? 0) > (out[k] ?? 0)) out[k] = v;
  return out;
}
/** Volume creditado no dia (#701): séries registradas; "Treinei" sem série, o planejado; "Treinei" + séries, o maior dos dois por músculo. */
export function creditoDoDia(ctx: Pick<WeekCtx, "sets" | "attendance" | "marcouTreinei">, date: string, plano: Sets | null | undefined): Sets | null | undefined {
  if (sum(ctx.sets[date]) > 0) return marcouTreineiComSeries(ctx, date) ? maiorPorChave(ctx.sets[date], plano) : ctx.sets[date];
  if (ctx.attendance[date] === "fui") return plano;
}

/** Dia "fechado": já passou, tem série registrada ou presença marcada. Só dias abertos são (re)gerados. */
export function isClosed(date: string, ctx: WeekCtx): boolean {
  return date < ctx.today || sum(ctx.sets[date]) > 0 || ctx.attendance[date] != null;
}

/** Dias de treino da semana: os habituais; se a meta pedir mais, completa com o dia mais afastado dos escolhidos. */
export function trainingDows(daysUsual: readonly string[], target: number): Dow[] {
  const set = new Set(DOWS.filter((d) => daysUsual.includes(d)));
  const idx = (d: Dow) => DOWS.indexOf(d);
  while (set.size < Math.min(7, Math.max(0, Math.round(target)))) {
    let best: Dow | null = null, bestDist = -1;
    for (const d of DOWS) {
      if (set.has(d)) continue;
      const dist = set.size ? Math.min(...[...set].map((x) => { const k = Math.abs(idx(x) - idx(d)); return Math.min(k, 7 - k); })) : 7 - idx(d);
      if (dist > bestDist) { best = d; bestDist = dist; }
    }
    set.add(best!);
  }
  return DOWS.filter((d) => set.has(d));
}
