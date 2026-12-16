// #426 Regras puras do dia da Comida: a data vinda do link, a janela de 30 dias e o gesto de arrastar. Sem DOM nem store (testável).

/** AAAA-MM-DD que existe no calendário (2026-02-30 não passa). */
export const ehDataISO = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = new Date(`${s}T12:00:00Z`).getTime(); // mês 13 dá Invalid Date: sem toISOString, que lançaria RangeError
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
};

/** Dia que a Comida aceita: data real, não mais antiga que `minimo` e nunca depois de `hoje`. */
export const diaValido = (d: string, hoje: string, minimo: string) => ehDataISO(d) && d >= minimo && d <= hoje;

/** Dia inicial da tela: a data do link (`#comida/2026-12-10`) se for válida; sem data ou inválida, hoje. */
export const diaInicial = (parte: string | undefined, hoje: string, minimo: string) => parte != null && diaValido(parte, hoje, minimo) ? parte : hoje;

/** Arrastar para a direita volta um dia (-1), para a esquerda avança (+1); curto ou mais vertical que lateral é rolagem (0). */
export function sentidoDoArrasto(dx: number, dy: number, minimo = 64): -1 | 0 | 1 {
  if (Math.abs(dx) < minimo || Math.abs(dx) < Math.abs(dy) * 1.6) return 0;
  return dx > 0 ? -1 : 1;
}
