// #741 O passo aberto do #entrar, para a página recarregada pelo sistema não recomeçar do zero. Fica no sessionStorage: só esta aba, com
// o passo, os campos não secretos do cadastro e, na ida ao Google, a tela de volta (regras em core/entrar-retomar.ts).
// Prazo: 30 min depois da última mudança. Com o #entrar aberto, um temporizador apaga; se a aba estava suspensa ou o app abriu direto numa
// tela, o que venceu não é mais usado e some na próxima abertura do #entrar, ao sair da conta ou ao fechar a aba.
import { PASSO_VALIDADE_MS, lerPasso, montarPasso } from "@ciclo/core/entrar-retomar";
import type { CadastroGuardado, PassoEntrar, PassoGuardado } from "@ciclo/core/entrar-retomar";

const CHAVE = "ciclo:v1:entrar";
let apagar: ReturnType<typeof setTimeout> | undefined;
const agendar = (em: number) => { clearTimeout(apagar); apagar = setTimeout(limparPasso, Math.max(0, em + PASSO_VALIDADE_MS - Date.now())); };

export function limparPasso() { clearTimeout(apagar); try { sessionStorage.removeItem(CHAVE); } catch { /* sem storage */ } }
export function passoGuardado(): PassoGuardado | null {
  let p: PassoGuardado | null = null;
  try { p = lerPasso(sessionStorage.getItem(CHAVE), Date.now()); } catch { /* sem storage */ }
  if (p) agendar(p.em); else limparPasso();
  return p;
}
/** Grava o passo e recomeça o prazo. O que não vem em `o` sai (o rascunho de um convite não passa para outro). */
export function guardarPasso(passo: PassoEntrar, o: { cad?: CadastroGuardado; volta?: string } = {}) {
  const em = Date.now();
  try { sessionStorage.setItem(CHAVE, montarPasso(passo, em, o)); agendar(em); } catch { /* sem storage: recarregar recomeça, como antes */ }
}
/** Abriu este passo: se já é o que está guardado, fica como está (nem apaga o rascunho, nem estica o prazo dele). */
export function abrirPasso(passo: PassoEntrar) { if (passoGuardado()?.passo !== passo) guardarPasso(passo); }
