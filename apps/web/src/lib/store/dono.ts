// #739 De quem é o que está guardado no aparelho (treino do dia, sessão aberta, Home, Semana e rascunhos): essas chaves não são por conta.
// Passou pela tela de entrar, outra pessoa pode ter entrado: nada disso aparece nem é regravado até o servidor dizer a conta (loadServer).
// Sem rede na própria conta não se passa por lá, e tudo segue à vista. A fila offline não é tocada: cada item já é preso à conta (#360).
import { rascunhoVencido } from "@ciclo/core";
import { lsGet, lsSet } from "../util.ts";
import { SERVER, contaDoAparelho } from "../api/index.ts";

const DONO = "ciclo:v1:cache-conta", CONFERIR = "ciclo:v1:cache-conferir";
/** A demonstração tem a sua chave: nunca toca nos rascunhos reais. */
export const CHAVE_RASCUNHOS = SERVER ? "ciclo:v1:rascunhos" : "ciclo:v1:demo:rascunhos";
/** O que é de uma conta só e não traz o dono na própria chave. */
const DA_CONTA = /^ciclo:(v1:(srv:|treinar:|rascunhos$)|pp-rascunho$)/;
const dono = () => lsGet<string | null>(DONO, null);

/** Apaga o que é de uma conta (o que se diz de `menosDe` fica). */
function apagarDaConta(menosDe?: string) {
  try {
    const chaves = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!);
    for (const k of chaves) if (DA_CONTA.test(k) && (!menosDe || lsGet<{ conta?: string } | null>(k, null)?.conta !== menosDe)) localStorage.removeItem(k);
  } catch { /* sem storage */ }
}

/** Passou por entrar ou cadastro, ou o login acabou de dar certo: até o servidor confirmar, o guardado pode ser de outra pessoa. */
export function reterCache() {
  if (!SERVER) return;
  const c = contaDoAparelho();
  if (!dono() && c) lsSet(DONO, c); // fixa de quem é ANTES de o próximo pedido regravar o ciclo:v1:conta
  lsSet(CONFERIR, 1);
  if (!lsGet(CONFERIR, null)) { apagarDaConta(); lsSet(CONFERIR, 1); } // armazenamento cheio: sem poder marcar, apaga
}

/** O vencido sai do aparelho (a cada abertura do app e a cada leitura de rascunho). Devolve se tirou algo. */
export function limparVencidos(agora = Date.now()): boolean {
  const g = lsGet<{ itens?: Record<string, { em: number }> } | null>(CHAVE_RASCUNHOS, null);
  if (!g) return false;
  const todos = Object.entries(g.itens ?? {}), vivos = todos.filter(([, it]) => !rascunhoVencido(it?.em, agora));
  if (vivos.length === todos.length && vivos.length) return false;
  try {
    if (!vivos.length) localStorage.removeItem(CHAVE_RASCUNHOS);
    else localStorage.setItem(CHAVE_RASCUNHOS, JSON.stringify({ ...g, itens: Object.fromEntries(vivos) }));
  } catch { try { localStorage.removeItem(CHAVE_RASCUNHOS); } catch { /* sem storage */ } }
  return true;
}

const marcar = () => { if (/^#(entrar|convite)\b/.test(location.hash)) reterCache(); };
/** De quem era o aparelho quando esta página o leu: uma aba que ficou para trás não lê nem grava o que já é de outra conta. */
let daPagina = dono() ?? contaDoAparelho();
marcar();
limparVencidos();
if (typeof addEventListener === "function") addEventListener("hashchange", marcar);

export const cacheConfiavel = () => !SERVER || !lsGet(CONFERIR, null);
/** A conta desta tela é a dona do que está no aparelho? (sem dono registrado, vale) */
export const donoConfere = (conta: string) => !SERVER || (dono() ?? conta) === conta;
/** Pode regravar o que é da conta? Com a conta na tela, se ela é a dona; sem ela, só o que a própria página leu e não está retido. */
export function podeGuardarCache(conta?: string | null): boolean {
  if (!SERVER) return true;
  const d = dono();
  if (conta) return d ? d === conta : cacheConfiavel();
  return cacheConfiavel() && (!d || d === daPagina);
}
/** A conta dona do que está no aparelho quando a tela ainda não tem uma (aberto sem sinal). "" = não se sabe: nada se mostra. */
export function donoDoAparelho(): string {
  const d = dono() ?? contaDoAparelho() ?? "";
  return cacheConfiavel() && (!daPagina || d === daPagina) ? d : "";
}

const aoTrocar = new Set<() => void>();
/** Quem tem cópia em memória de um desses caches larga a cópia quando a conta é outra. */
export const aoTrocarDeConta = (f: () => void) => { aoTrocar.add(f); };

/** O servidor disse a conta. Chame ANTES de pô-la na tela (o `ciclo:v1:conta` é regravado a cada pedido dela). `paginaNova`: a página
 *  abriu sem conta carregada; só ela solta a retenção (a aba antiga não solta a marca que protege o login feito em outra).
 *  "outra": apaga o que era da anterior (retido sem dono conhecido conta como de outra). "liberada": é a mesma e o cache pode ser lido. */
export function confirmarConta(id: string | null | undefined, paginaNova: boolean): "outra" | "liberada" | "igual" {
  if (!SERVER || !id) return "igual";
  const retido = !cacheConfiavel(), antes = dono() ?? (retido ? null : contaDoAparelho());
  const outra = antes ? antes !== id : retido && paginaNova;
  if (outra) apagarDaConta(id);
  if (paginaNova || outra) try { localStorage.removeItem(CONFERIR); } catch { /* sem storage */ }
  lsSet(DONO, id);
  daPagina = id;
  if (outra) aoTrocar.forEach((f) => f());
  return outra ? "outra" : retido && paginaNova ? "liberada" : "igual";
}
