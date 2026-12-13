// #406 Fila global do "Desfazer" por 5 s: vive fora de qualquer tela, para trocar de conversa ou de rota NÃO efetivar a ação
// (só o prazo vencendo ou o `pagehide`, quando a aba fecha e o POST sai com keepalive). O toast de Desfazer é montado no app.
import { perfilDaConta } from "../api/index.ts";

export const PRAZO_DESFAZER = 5000;

export interface ItemDesfazer {
  id: string; texto: string;
  /** O prazo venceu: efetiva (e reverte se a rede falhar). */ efetivar: () => Promise<void>;
  /** A aba vai embora: um POST keepalive (sem esperar resposta) em `url`. Sem ele (demo), nada sai. */ saida?: { url: string; corpo: unknown };
  /** A pessoa tocou em Desfazer: volta a tela ao que era. */ desfazer: () => void;
}

const itens = new Map<string, ItemDesfazer & { t: ReturnType<typeof setTimeout> }>();
const ouvintes = new Set<() => void>();
const avisa = () => { ouvintes.forEach((f) => f()); dispatchEvent(new Event("ciclo-desfazer")); }; // o casco do app baixa a vista

export const ouvirFila = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; };
/** O Desfazer que aparece no toast: o mais recente. */
export const itemAtual = (): ItemDesfazer | undefined => [...itens.values()].pop();
export const pendentes = () => itens.size;

export function agendar(it: ItemDesfazer, prazo = PRAZO_DESFAZER) {
  clearTimeout(itens.get(it.id)?.t);
  itens.set(it.id, { ...it, t: setTimeout(() => { itens.delete(it.id); avisa(); void it.efetivar(); }, prazo) }); avisa();
}
export function desfazerItem(id: string) {
  const it = itens.get(id); if (!it) return;
  clearTimeout(it.t); itens.delete(id); avisa(); it.desfazer();
}
/** A aba fecha com Desfazer no ar: tudo o que está esperando sai agora, com keepalive e os mesmos cabeçalhos do api(). */
export function efetivarNaSaida() {
  const conta = perfilDaConta.atual();
  for (const it of itens.values()) {
    clearTimeout(it.t);
    if (it.saida) fetch(it.saida.url, { method: "POST", keepalive: true, credentials: "same-origin",
      headers: { "Content-Type": "application/json", ...(conta ? { "X-Ciclo-Conta": conta } : {}) }, body: JSON.stringify(it.saida.corpo) }).catch(() => {});
  }
  itens.clear(); avisa();
}
addEventListener("pagehide", efetivarNaSaida);
