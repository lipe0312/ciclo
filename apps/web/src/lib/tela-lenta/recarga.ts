// #506 PWA aberto por dias: depois de um deploy, a página antiga pede um pedaço (chunk) com hash que não existe mais e o import()
// falha. Um recarregamento pega o index novo. Vale UM por janela de 60 s (guarda em sessionStorage): se repetir, a tela mostra o erro
// com "Tentar de novo" e não entra em laço. Sem sinal não recarrega (não adianta), nem durante treino em andamento.
const CHAVE = "ciclo:v1:recarga-chunk", JANELA = 60_000;
type Armazem = Pick<Storage, "getItem" | "setItem">;
let pode = () => true;
/** O app diz quando recarregar é seguro (ex.: sem treino em andamento). */
export const setPodeRecarregar = (f: () => boolean) => { pode = f; };

/** Recarrega uma vez por janela; devolve se recarregou. Injetável para teste. */
export function recarregarPorChunk(o: { agora?: number; armazem?: Armazem | null; online?: boolean; recarregar?: () => void } = {}): boolean {
  const agora = o.agora ?? Date.now(), online = o.online ?? navigator.onLine;
  if (!online || !pode()) return false;
  let ar: Armazem | null = null;
  try { ar = o.armazem === undefined ? sessionStorage : o.armazem; } catch { ar = null; }
  if (!ar) return false; // sem como guardar a guarda, não arrisca laço
  try {
    const ultima = Number(ar.getItem(CHAVE));
    if (Number.isFinite(ultima) && ultima > 0 && agora - ultima < JANELA) return false;
    ar.setItem(CHAVE, String(agora));
  } catch { return false; }
  (o.recarregar ?? (() => location.reload()))();
  return true;
}
