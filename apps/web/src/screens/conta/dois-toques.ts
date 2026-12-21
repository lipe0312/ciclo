// #432 Ação de perigo em 2 toques: o 1º arma o botão por 3 s ("Toque de novo para ..."), o 2º confirma. Nada de confirm() do navegador.
// Toque colado no 1º (< 400 ms, duplo toque acidental) não confirma; passou de 3 s, o botão desarma e o toque seguinte arma de novo.
export const JANELA_MS = 3000;
export const GUARDA_MS = 400;
export interface Pedido { desde: number }
export function tocar(pedido: Pedido | null, agora: number): { pedido: Pedido | null; confirmou: boolean } {
  if (!pedido || agora - pedido.desde > JANELA_MS) return { pedido: { desde: agora }, confirmou: false };
  if (agora - pedido.desde < GUARDA_MS) return { pedido, confirmou: false };
  return { pedido: null, confirmou: true };
}
/** #517 O aviso enquanto segura: a consequência, sem a instrução dos 2 toques ("Toque de novo em 3 s…"), que ali não vale. */
export const consequencia = (aviso: string) => aviso.replace(/\s*Toque de novo[^.]*\.?\s*$/i, "").trim();
