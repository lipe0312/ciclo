// #206 Faixa do dono: a API de Pessoas devolve `alertaEscritasPct` (null abaixo de 70%). Só um número, nunca dado de outra conta.
export const LIMIAR_ALERTA_PCT = 70;
/** Texto da faixa, ou null se não há o que mostrar (ausente, inválido ou abaixo de 70%). */
export function textoAlertaCota(pct: unknown): string | null {
  if (typeof pct !== "number" || !Number.isFinite(pct) || pct < LIMIAR_ALERTA_PCT) return null;
  return `As escritas grátis de hoje chegaram a ${Math.round(pct)}%. Perto de 100%, o app pausa envios novos até amanhã.`;
}
