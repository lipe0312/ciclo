// #206 Faixa do dono: a API de Pessoas devolve `alertaEscritasPct` (null abaixo de 70%). Só um número, nunca dado de outra conta.
export const LIMIAR_ALERTA_PCT = 70;
/** Texto da faixa, ou null se não há o que mostrar (ausente, inválido ou abaixo de 70%). */
export function textoAlertaCota(pct: unknown): string | null {
  if (typeof pct !== "number" || !Number.isFinite(pct) || pct < LIMIAR_ALERTA_PCT) return null;
  return `As escritas grátis de hoje chegaram a ${Math.round(pct)}%. A partir de 95%, fotos, vídeos e convites novos ficam pausados até a virada do dia (UTC); o treino continua salvando.`;
}

/** #284 Geração: resposta de uma leitura iniciada antes de um load() novo é velha e deve ser descartada. */
export function criarGeracao() {
  let g = 0;
  return { nova: () => { g++; }, iniciar: () => { const minha = g; return () => g === minha; } };
}
/** #284 O percentual vivo (se já veio da reconferência) vale mais que o da lista carregada. */
export const pctDaFaixa = (vivo: number | null | undefined, daLista: number | null | undefined) => (vivo !== undefined ? vivo : daLista);
