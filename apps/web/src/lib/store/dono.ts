// #739 De quem é o que está guardado no aparelho (treino do dia, sessão aberta, Home, Semana e rascunhos): essas chaves não são por conta.
// Passou pela tela de entrar, outra pessoa pode ter entrado: nada disso aparece nem é regravado até o servidor dizer a conta (loadServer).
// Sem rede na própria conta não se passa por lá, e tudo segue à vista. A fila offline não é tocada: cada item já é preso à conta (#360).
import { rascunhoVencido } from "@ciclo/core";
import { lsGet, lsSet } from "../util.ts";
import { SERVER, contaDoAparelho } from "../api/index.ts";
import { CONFERIR, DONO, apagarDaConta, marcarConferir, reterSessaoNova } from "./reter.ts";

/** A demonstração tem a sua chave: nunca toca nos rascunhos reais. */
export const CHAVE_RASCUNHOS = SERVER ? "ciclo:v1:rascunhos" : "ciclo:v1:demo:rascunhos";
const dono = () => lsGet<string | null>(DONO, null);

/** Passou por entrar ou cadastro, ou o login acabou de dar certo: até o servidor confirmar, o guardado pode ser de outra pessoa. */
export function reterCache() {
  if (SERVER) reterSessaoNova(contaDoAparelho());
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

/** A volta do Google cai direto no app: `?entrou=1` na rota (worker/auth-google) diz que a sessão é nova. Um link qualquer também pode
 *  trazer o sinal, por isso ele só retém, nunca apaga; sem poder gravar a marca, fica na rota e vale em memória. */
const VOLTOU = /[?&]entrou=1$/; // `&` quando a tela de volta já tem consulta (#741)
let semMarca = false;
const marcar = () => {
  if (/^#(entrar|convite)\b/.test(location.hash)) reterCache();
  else if (SERVER && VOLTOU.test(location.hash)) {
    if (marcarConferir(contaDoAparelho())) history.replaceState(null, "", location.pathname + location.search + location.hash.replace(VOLTOU, ""));
    else semMarca = true;
  }
};
/** De quem era o aparelho quando esta página o leu: uma aba que ficou para trás não lê nem grava o que já é de outra conta. */
let daPagina = dono() ?? contaDoAparelho();
marcar();
limparVencidos();
if (typeof addEventListener === "function") addEventListener("hashchange", marcar);

export const cacheConfiavel = () => !SERVER || (!semMarca && !lsGet(CONFERIR, null));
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

const aoTrocar = new Set<(paginaNova: boolean) => void>();
/** Quem tem cópia em memória de um desses caches larga a cópia quando a conta é outra. Sem `paginaNova`, a memória da página já é
 *  da conta que o servidor disse (outra conta recarrega antes): só o que foi relido do aparelho precisa sair. */
export const aoTrocarDeConta = (f: (paginaNova: boolean) => void) => { aoTrocar.add(f); };

/** O servidor disse a conta. Chame ANTES de pô-la na tela (o `ciclo:v1:conta` é regravado a cada pedido dela). `paginaNova`: a página
 *  abriu sem conta carregada; só ela solta a retenção (a aba antiga não solta a marca que protege o login feito em outra).
 *  "outra": apaga o que era da anterior (retido sem dono conhecido conta como de outra). "liberada": é a mesma e o cache pode ser lido. */
export function confirmarConta(id: string | null | undefined, paginaNova: boolean): "outra" | "liberada" | "igual" {
  if (!SERVER || !id) return "igual";
  const retido = !cacheConfiavel(), antes = dono() ?? (retido ? null : contaDoAparelho());
  const outra = antes ? antes !== id : retido && paginaNova;
  if (outra) apagarDaConta(id);
  if (paginaNova || outra) { semMarca = false; try { localStorage.removeItem(CONFERIR); } catch { /* sem storage */ } }
  lsSet(DONO, id);
  daPagina = id;
  if (outra) aoTrocar.forEach((f) => f(paginaNova));
  return outra ? "outra" : retido && paginaNova ? "liberada" : "igual";
}
