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
