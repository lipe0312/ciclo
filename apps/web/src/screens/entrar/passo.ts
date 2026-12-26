// #741 O passo aberto do #entrar, para a página recarregada pelo sistema não recomeçar do zero. Fica no sessionStorage (só esta aba,
// some ao fechar e ao sair), por 30 min, só com o passo e os campos não secretos do cadastro (regras em core/entrar-retomar.ts).
import { lerPasso, montarPasso } from "@ciclo/core/entrar-retomar";
import type { CadastroGuardado, PassoEntrar, PassoGuardado } from "@ciclo/core/entrar-retomar";

const CHAVE = "ciclo:v1:entrar";

export function limparPasso() { try { sessionStorage.removeItem(CHAVE); } catch { /* sem storage */ } }
export function passoGuardado(): PassoGuardado | null {
  let p: PassoGuardado | null = null;
  try { p = lerPasso(sessionStorage.getItem(CHAVE), Date.now()); } catch { /* sem storage */ }
  if (!p) limparPasso(); // o vencido não fica no aparelho
  return p;
}
/** Sem `cad`, mantém o cadastro que já estava guardado neste mesmo passo. */
export function guardarPasso(passo: PassoEntrar, cad?: CadastroGuardado) {
  const antes = cad ? null : passoGuardado();
  try { sessionStorage.setItem(CHAVE, montarPasso(passo, Date.now(), cad ?? (antes?.passo === passo ? antes.cad : undefined))); } catch { /* sem storage: recarregar recomeça, como antes */ }
}
