// #739 A marca de "sessão nova neste aparelho", sem depender do app: /autorizar (página própria do build) usa sem levar o JS dele junto.
import { lsGet, lsSet } from "../util.ts";

export const DONO = "ciclo:v1:cache-conta", CONFERIR = "ciclo:v1:cache-conferir";
/** O que é de uma conta só e não traz o dono na própria chave. */
const DA_CONTA = /^ciclo:(v1:(srv:|treinar:|rascunhos$)|pp-rascunho$)/;

/** Apaga o que é de uma conta (o que se diz de `menosDe` fica). */
export function apagarDaConta(menosDe?: string) {
  try {
    const chaves = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!);
    for (const k of chaves) if (DA_CONTA.test(k) && (!menosDe || lsGet<{ conta?: string } | null>(k, null)?.conta !== menosDe)) localStorage.removeItem(k);
  } catch { /* sem storage */ }
}

/** Retém sem apagar nada. Diz se a marca ficou gravada. `conta`: a última que o aparelho abriu (#360). */
export function marcarConferir(conta = lsGet<string | null>("ciclo:v1:conta", null)) {
  if (!lsGet(DONO, null) && conta) lsSet(DONO, conta); // fixa de quem é ANTES de o próximo pedido regravar o ciclo:v1:conta
  lsSet(CONFERIR, 1);
  return !!lsGet(CONFERIR, null);
}

/** Sessão nova ou tela de entrar: até o servidor confirmar, o guardado pode ser de outra pessoa. */
export function reterSessaoNova(conta?: string | null) {
  if (marcarConferir(conta)) return;
  apagarDaConta(); lsSet(CONFERIR, 1); // armazenamento cheio: sem poder marcar, apaga
}
