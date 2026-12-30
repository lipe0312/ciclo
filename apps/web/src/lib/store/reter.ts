// #739 A marca de "de quem é este aparelho ainda não se sabe", sem depender do app: /autorizar (página própria do build) usa sem levar
// o JS dele junto, e a fila (lib/api) lê daqui, sem ciclo de import.
import { lsGet, lsSet, uid } from "../util.ts";

export const DONO = "ciclo:v1:cache-conta", CONFERIR = "ciclo:v1:cache-conferir", SESSAO = "ciclo:v1:cache-sessao";
/** O que é de uma conta só e não traz o dono na própria chave. */
const DA_CONTA = /^ciclo:(v1:(srv:|treinar:|rascunhos$)|pp-rascunho$)/;

/** Sem poder gravar a marca (armazenamento cheio), a página a segura só em memória. */
export const memoria = { semMarca: false };
/** Texto = sessão nova criada aqui (a conta que o servidor disser a seguir é a de quem entrou); 1 = só passou por entrar. */
export const marcaAtual = () => lsGet<string | number | null>(CONFERIR, null);
export const aConfirmar = () => memoria.semMarca || !!marcaAtual();

/** O número da sessão deste aparelho: cresce a cada sessão nova. O Sair o apaga e o próximo nasce maior (é o relógio). O que foi
 *  pedido ou aberto sob um número antigo não sabe quem está no aparelho. */
export const sessaoAtual = () => lsGet<number>(SESSAO, 0);
const novaSessao = () => { const n = Math.max(Date.now(), sessaoAtual() + 1); lsSet(SESSAO, n); return sessaoAtual() === n; };

/** Apaga o que é de uma conta (o que se diz de `menosDe` fica). */
export function apagarDaConta(menosDe?: string) {
  try {
    const chaves = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!);
    for (const k of chaves) if (DA_CONTA.test(k) && (!menosDe || lsGet<{ conta?: string } | null>(k, null)?.conta !== menosDe)) localStorage.removeItem(k);
  } catch { /* sem storage */ }
}

/** Retém sem apagar nada. Diz se a marca ficou gravada. `conta`: a última que o aparelho abriu (#360). `marca` texto = sessão nova
 *  (substitui a anterior); 1 = só passou por entrar, o que nunca substitui a marca de uma sessão. */
export function marcarConferir(conta = lsGet<string | null>("ciclo:v1:conta", null), marca: string | 1 = uid()) {
  if (!lsGet(DONO, null) && conta) lsSet(DONO, conta); // fixa de quem é ANTES de o próximo pedido regravar o ciclo:v1:conta
  if (marca === 1 && typeof marcaAtual() === "string") return true;
  lsSet(CONFERIR, marca);
  if (marca === 1) return !!marcaAtual();
  return marcaAtual() === marca && novaSessao(); // sem o número gravado, uma resposta velha passaria por atual
}

/** Sessão nova (ou, com `marca` 1, tela de entrar): até o servidor confirmar, o guardado pode ser de outra pessoa. */
export function reterSessaoNova(conta?: string | null, marca?: 1) {
  if (marcarConferir(conta, marca)) return;
  apagarDaConta(); // armazenamento cheio: sem poder marcar, apaga e tenta de novo no espaço que abriu
  if (marcarConferir(conta, marca)) return;
  lsSet(CONFERIR, 1); if (!marca) novaSessao();
}
