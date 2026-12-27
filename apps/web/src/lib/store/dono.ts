// #739 De quem é o que está guardado no aparelho (treino do dia, sessão aberta, Home, Semana e rascunhos): essas chaves não são por conta.
// Passou pela tela de entrar, outra pessoa pode ter entrado: nada disso aparece nem é regravado até o servidor dizer a conta (loadServer).
// Sem rede na própria conta não se passa por lá, e tudo segue à vista. A fila offline não é tocada: cada item já é preso à conta (#360).
import { lsGet, lsSet } from "../util.ts";
import { SERVER, contaDoAparelho } from "../api/index.ts";

const DONO = "ciclo:v1:cache-conta", CONFERIR = "ciclo:v1:cache-conferir";
/** O que é de uma conta só e não traz o dono na própria chave. */
const DA_CONTA = /^ciclo:(v1:(srv:|treinar:|rascunhos$)|pp-rascunho$)/;
const marcar = () => { if (SERVER && /^#(entrar|convite)\b/.test(location.hash)) lsSet(CONFERIR, 1); };
marcar();
if (typeof addEventListener === "function") addEventListener("hashchange", marcar);

export const cacheConfiavel = () => !SERVER || !lsGet(CONFERIR, null);
/** Pode regravar o que é da conta? Não enquanto ela não for confirmada, nem de uma aba que ficou na conta anterior. */
export const podeGuardarCache = (conta?: string | null) => cacheConfiavel() && (!SERVER || !conta || (lsGet<string | null>(DONO, null) ?? conta) === conta);
/** A conta dona do que está no aparelho quando a tela ainda não tem uma (aberto sem sinal). "" = não se sabe: nada se mostra. */
export const donoDoAparelho = (): string => (cacheConfiavel() ? lsGet<string | null>(DONO, null) ?? contaDoAparelho() ?? "" : "");

const aoTrocar = new Set<() => void>();
/** Quem tem cópia em memória de um desses caches larga a cópia quando a conta é outra. */
export const aoTrocarDeConta = (f: () => void) => { aoTrocar.add(f); };

/** O servidor disse a conta. Chame ANTES de pô-la na tela (o `ciclo:v1:conta` é regravado a cada pedido dela).
 *  "outra": apaga o que era da anterior. "liberada": é a mesma e o cache estava retido, pode ler. */
export function confirmarConta(id: string | null | undefined): "outra" | "liberada" | "igual" {
  if (!SERVER || !id) return "igual";
  const antes = lsGet<string | null>(DONO, null) ?? contaDoAparelho(), retido = !cacheConfiavel();
  const outra = !!antes && antes !== id;
  try {
    if (outra) {
      const chaves = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!);
      for (const k of chaves) if (DA_CONTA.test(k) && lsGet<{ conta?: string } | null>(k, null)?.conta !== id) localStorage.removeItem(k);
    }
    localStorage.removeItem(CONFERIR);
  } catch { /* sem storage */ }
  lsSet(DONO, id);
  if (outra) aoTrocar.forEach((f) => f());
  return outra ? "outra" : retido ? "liberada" : "igual";
}
