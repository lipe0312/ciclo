// Pump ao fechar o treino (#251): 5 níveis em meios na escala 0–2. Fonte única para tela, Worker e revisão.
// Dado antigo (0, 1, 2) segue válido com o mesmo sentido. Limiar do ajuste de volume: docs/09-base-cientifica.md, "Pump em 5 níveis".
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
