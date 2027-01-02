// #406 Fila global do "Desfazer" por 5 s: vive fora de qualquer tela, para trocar de conversa ou de rota NÃO efetivar a ação
// (só o prazo vencendo ou o `pagehide`, quando a aba fecha e o POST sai com keepalive). O toast de Desfazer é montado no app.
import { ENVIO_HEADER } from "@ciclo/core/envio-unico";
import { carimbo, concluir, enfileirar, perfilDaConta, podeSairAgora } from "../api/index.ts";
import { marcaDaSaida, saiuDesde } from "../saida/marca.ts";

export const PRAZO_DESFAZER = 5000;

export interface ItemDesfazer {
  id: string; texto: string;
  /** A conta de quando a pessoa agiu (não a aberta no `pagehide`): é a dona do cabeçalho e da fila offline. */ conta?: string | null;
  /** O prazo venceu: efetiva (e reverte se a rede falhar). */ efetivar: () => Promise<void>;
  /** A aba vai embora: um POST keepalive (sem esperar resposta) em `url`. Sem ele (demo), nada sai. */ saida?: { url: string; corpo: unknown };
  /** A pessoa tocou em Desfazer: volta a tela ao que era. */ desfazer: () => void;
}

const itens = new Map<string, ItemDesfazer & { t: ReturnType<typeof setTimeout>; /** a última saída, quando a pessoa agiu */ marca: unknown }>();
const ouvintes = new Set<() => void>();
const avisa = () => { ouvintes.forEach((f) => f()); dispatchEvent(new Event("ciclo-desfazer")); }; // o casco do app baixa a vista

export const ouvirFila = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
/** O Desfazer que aparece no toast: o mais recente. */
export const itemAtual = (): ItemDesfazer | undefined => [...itens.values()].pop();
export const pendentes = () => itens.size;

export function agendar(it: ItemDesfazer, prazo = PRAZO_DESFAZER) {
  clearTimeout(itens.get(it.id)?.t);
  itens.set(it.id, { ...it, marca: marcaDaSaida(), t: setTimeout(() => { itens.delete(it.id); avisa(); void it.efetivar(); }, prazo) }); avisa();
}
export function desfazerItem(id: string) {
  const it = itens.get(id); if (!it) return;
  clearTimeout(it.t); itens.delete(id); avisa(); it.desfazer();
}
/** A aba fecha com Desfazer no ar: tudo o que está esperando sai agora, com keepalive e os mesmos cabeçalhos do api().
 *  #740 Antes vai para a fila do aparelho, com a chave: se o keepalive se perder, sai quando o app reabrir; se chegou, o reenvio não duplica. */
export function efetivarNaSaida() {
  for (const it of itens.values()) {
    clearTimeout(it.t);
    const conta = it.conta !== undefined ? it.conta : perfilDaConta.atual();
    if (!it.saida || saiuDesde(it.marca)) continue; // a página fecha porque a pessoa saiu: nada volta para o aparelho
    const { url, corpo } = it.saida, item = enfileirar("POST", url, corpo, conta);
    if (!item || !podeSairAgora() || (typeof navigator !== "undefined" && navigator.onLine === false)) continue; // #739
    fetch(url, { method: "POST", keepalive: true, credentials: "same-origin",
      headers: { "Content-Type": "application/json", [ENVIO_HEADER]: item.chave!, ...carimbo(item), ...(item.conta ? { "X-Ciclo-Conta": item.conta } : {}) }, body: JSON.stringify(corpo) })
      .then((r) => { if (r.ok && r.headers.get("Content-Type")?.includes("json")) concluir(item); }).catch(() => { /* fica na fila */ });
  }
  itens.clear(); avisa();
}
addEventListener("pagehide", efetivarNaSaida);
