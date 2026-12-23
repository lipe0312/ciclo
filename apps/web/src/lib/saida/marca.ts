// #626 A marca "sair pendente" no aparelho: só o horário do toque em Sair, nada da pessoa. Fica no pacote inicial (mínimo);
// quem refaz o logout (./concluir.ts) e a tela (./tela.tsx) baixam à parte.
export const CHAVE_SAINDO = "ciclo:v1:saindo";
export function saidaPendente(): string | null {
  try { return localStorage.getItem(CHAVE_SAINDO); } catch { return null; }
}
