// #739 De quem é o que está guardado no aparelho (treino do dia, sessão aberta, Home, Semana e rascunhos): essas chaves não são por conta.
// Passou pela tela de entrar, outra pessoa pode ter entrado: nada disso aparece nem é regravado até o servidor dizer a conta (loadServer).
// Sem rede na própria conta não se passa por lá, e tudo segue à vista. A fila offline não é tocada: cada item já é preso à conta (#360).
import { rascunhoVencido } from "@ciclo/core";
import { lsGet, lsSet } from "../util.ts";
import { SERVER, contaDoAparelho, liberarFila, paginaEmDia } from "../api/index.ts";
import { CONFERIR, DONO, aConfirmar, apagarDaConta, marcaAtual, marcarConferir, memoria, reterSessaoNova } from "./reter.ts";

/** A demonstração tem a sua chave: nunca toca nos rascunhos reais. */
export const CHAVE_RASCUNHOS = SERVER ? "ciclo:v1:rascunhos" : "ciclo:v1:demo:rascunhos";
const dono = () => lsGet<string | null>(DONO, null);

/** Passou por entrar ou cadastro (1), ou o login acabou de dar certo: até o servidor confirmar, o guardado pode ser de outra pessoa.
 *  "mesma": Face ID de novo, a sessão é a que já estava marcada. */
export function reterCache(como?: 1 | "mesma") {
  if (!SERVER || (como === "mesma" && typeof marcaAtual() === "string")) return;
  reterSessaoNova(contaDoAparelho(), como === 1 ? 1 : undefined);
  if (como !== 1) paginaEmDia(); // o login foi nesta página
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
const marcar = () => {
  if (/^#(entrar|convite)\b/.test(location.hash)) reterCache(1);
  else if (SERVER && VOLTOU.test(location.hash)) {
    if (marcarConferir(contaDoAparelho())) history.replaceState(null, "", location.pathname + location.search + location.hash.replace(VOLTOU, ""));
    else memoria.semMarca = true;
    paginaEmDia();
  }
};
/** De quem era o aparelho quando esta página o leu: uma aba que ficou para trás não lê nem grava o que já é de outra conta. */
let daPagina = dono() ?? contaDoAparelho();
marcar();
limparVencidos();
if (typeof addEventListener === "function") addEventListener("hashchange", marcar);

export const cacheConfiavel = () => !SERVER || !aConfirmar();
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

/** O servidor disse a conta, em resposta da sessão atual. Chame ANTES de pô-la na tela. `paginaNova`: a página abriu sem conta
 *  carregada; só ela solta a retenção de uma sessão nova (a aba antiga não solta a marca que protege o login feito em outra). Onde só
 *  se passou por entrar (marca 1), a aba logada que ouve a mesma conta também solta.
 *  "outra": apaga o que era da anterior (retido sem dono conhecido conta como de outra). "liberada": é a mesma e o cache pode ser lido.
 *  `pedida`: a marca de quando o pedido saiu; mudou no meio (outro login), a resposta não solta nada. */
export function confirmarConta(id: string | null | undefined, paginaNova: boolean, pedida = marcaAtual()): "outra" | "liberada" | "igual" {
  if (!SERVER || !id) return "igual";
  const retido = !cacheConfiavel(), antes = dono() ?? (retido ? null : contaDoAparelho());
  const outra = antes ? antes !== id : retido && paginaNova;
  if (outra) apagarDaConta(id);
  const solta = (paginaNova || outra || pedida === 1) && marcaAtual() === pedida;
  if (solta) { memoria.semMarca = false; try { localStorage.removeItem(CONFERIR); } catch { /* sem storage */ } }
  lsSet(DONO, id);
  daPagina = id;
  paginaEmDia(id);
  if (outra) aoTrocar.forEach((f) => f(paginaNova));
  if (retido && solta) liberarFila(id, pedida); // o que esperava a confirmação sai agora
  return outra ? "outra" : retido && solta && paginaNova ? "liberada" : "igual";
}
