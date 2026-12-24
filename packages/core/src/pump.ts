// Pump ao fechar o treino (#251): 5 níveis em meios na escala 0–2. Fonte única para tela, Worker e revisão.
// Dado antigo (0, 1, 2) segue válido com o mesmo sentido. Limiar do ajuste de volume: docs/09-base-cientifica.md, "Pump em 5 níveis".
import { MUSCLE_IDS, doPlano } from "./catalog.ts";
import type { MuscleId } from "./catalog.ts";
import { mondayOf, weekDates } from "./checkin.ts";
export const PUMP_NIVEIS = [
  { valor: 0, rotulo: "muito fraco" },
  { valor: 0.5, rotulo: "fraco" },
  { valor: 1, rotulo: "normal" },
  { valor: 1.5, rotulo: "forte" },
  { valor: 2, rotulo: "muito forte" },
] as const;
export const PUMP_VALORES: readonly number[] = PUMP_NIVEIS.map((n) => n.valor);
/** Média abaixo disso = pump baixo (soma série). Fraco (0,5) entra; normal (1) não; fraco + normal (0,75) não. */
export const PUMP_BAIXO = 0.75;
export const pumpValido = (v: unknown): v is number => typeof v === "number" && PUMP_VALORES.includes(v);
export const pumpRotulo = (v: unknown): string | null => PUMP_NIVEIS.find((n) => n.valor === v)?.rotulo ?? null;

/** #279 Pump gravado no fechamento (session.feedback, já parseado) → valores válidos por músculo. Valor fora dos 5 níveis
 * (0,25, 3, "1", null…) ou músculo fora do catálogo é descartado em silêncio: o dado ruim não quebra a semana nem a revisão. */
export function pumpPorMusculo(feedbacks: readonly unknown[]): Partial<Record<MuscleId, number[]>> {
  const out: Partial<Record<MuscleId, number[]>> = {};
  for (const fb of feedbacks) {
    const p = fb && typeof fb === "object" ? (fb as { pump?: unknown }).pump : undefined;
    if (!p || typeof p !== "object" || Array.isArray(p)) continue;
    for (const m of MUSCLE_IDS) { const v = (p as Record<string, unknown>)[m]; if (pumpValido(v)) (out[m] ??= []).push(v); }
  }
  return out;
}

/** #692 De quais músculos perguntar o pump ao terminar: os do treino. Se houve série de músculo fora do plano (rosca de punho, pelo app ou pelo
 *  Chat), só os que têm série registrada: o pump do bíceps que não foi treinado mudaria a semana seguinte. */
export function musculosDoPump(itens: readonly { muscle: MuscleId }[], feitos: Partial<Record<MuscleId, number>>): MuscleId[] {
  const comSerie = MUSCLE_IDS.filter((m) => (feitos[m] ?? 0) > 0);
  return comSerie.some((m) => !doPlano(m)) ? comSerie : [...new Set(itens.map((i) => i.muscle))];
}

/** #279 Para o MCP e a revisão: por músculo, quantos treinos em cada nível, em rótulo ("fraco ×2 · normal ×1"; nunca o valor),
 * na ordem da escala; o tamanho não cresce com o número de treinos (no máximo 5 níveis por músculo). `baixo`: média < PUMP_BAIXO. */
export function pumpResumo(feedbacks: readonly unknown[]): { porMusculo: Partial<Record<MuscleId, string>>; baixo: MuscleId[] } {
  const por = pumpPorMusculo(feedbacks), porMusculo: Partial<Record<MuscleId, string>> = {}, baixo: MuscleId[] = [];
  for (const m of MUSCLE_IDS) {
    const vs = por[m];
    if (!vs?.length) continue;
    porMusculo[m] = PUMP_NIVEIS.flatMap((n) => { const k = vs.filter((v) => v === n.valor).length; return k ? [`${n.rotulo} ×${k}`] : []; }).join(" · ");
    if (doPlano(m) && vs.reduce((a, b) => a + b, 0) / vs.length < PUMP_BAIXO) baixo.push(m); // #692 `baixo` é o que soma série: só no plano
  }
  return { porMusculo, baixo };
}

/** #341 Período do pump de qualquer dia `d`: a semana inteira (seg–dom). Fonte única de ciclo_estado e ciclo_contexto(revisao),
 * para o mesmo `baixo` nos dois com `date` no meio da semana (treino ainda não feito não tem pump, então não muda o dado). */
export function periodoDoPump(d: string): { de: string; ate: string } {
  const de = mondayOf(d);
  return { de, ate: weekDates(de)[6] };
}
