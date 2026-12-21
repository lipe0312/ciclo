// #418 O mínimo que vai no pacote inicial: o estado da lateral marcado no <html> antes do primeiro desenho (o resto baixa à parte).
export type EstadoLateral = "aberta" | "recolhida";

/** Guardado só no aparelho (localStorage), não na conta. */
export const CHAVE_LATERAL = "ciclo:lateral";
/** Abaixo de 1100 px (tablet) a lateral começa recolhida. */
export const TABLET = 1100;

/** A escolha da pessoa vence; sem escolha, a largura da janela decide (tablet começa recolhida). */
export function lateralInicial(guardada: string | null | undefined, largura: number): EstadoLateral {
  if (guardada === "aberta" || guardada === "recolhida") return guardada;
  return largura < TABLET ? "recolhida" : "aberta";
}

/** Marca o estado no <html> (o CSS muda a largura por ele). */
export const marcar = (e: EstadoLateral): void => { document.documentElement.dataset.lateral = e; };
export function marcarInicial(): void {
  let g: string | null = null;
  try { g = localStorage.getItem(CHAVE_LATERAL); } catch { /* sem armazenamento */ }
  marcar(lateralInicial(g, globalThis.innerWidth ?? 1280));
}
