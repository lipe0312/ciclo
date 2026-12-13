// #418 Lateral do computador (D-02 §12.2): medidas, estado inicial e quadros do FLIP. Sem DOM (test/lateral-418.test.ts).
import { TABLET } from "./inicial.ts";
import type { EstadoLateral } from "./inicial.ts";
export { CHAVE_LATERAL, lateralInicial, marcar } from "./inicial.ts";
export type { EstadoLateral } from "./inicial.ts";

/** Vidro de 260 (aberta) ou 84 px (recolhida) + 14 de margem; pontas de 28 px que não deformam; abaixo de 1100 px começa recolhida. */
export const LATERAL = { aberta: 260, recolhida: 84, margem: 14, ponta: 28, tablet: TABLET } as const;

/** Tempos dos nomes: somem em 120 ms ao recolher e voltam em 250 ms, com 80 ms de atraso, ao abrir. */
export const NOMES = { some: 120, volta: 250, atraso: 80 } as const;

export const larguraOcupada = (e: EstadoLateral): number => LATERAL[e] + LATERAL.margem;

export const alternar = (e: EstadoLateral): EstadoLateral => (e === "aberta" ? "recolhida" : "aberta");

/** O "invert" do FLIP, a partir do estado de antes: o meio do vidro começa em scaleX(meio), a ponta direita e o conteúdo
 *  começam deslocados `dx` px; tudo anima até a identidade (só transform). */
export function quadrosFlip(de: EstadoLateral, para: EstadoLateral): { meio: number; dx: number } {
  const meio = (l: EstadoLateral) => LATERAL[l] - 2 * LATERAL.ponta;
  return { meio: meio(de) / meio(para), dx: LATERAL[de] - LATERAL[para] };
}
