// #529 A conversa abre no fim (decisao-comida §8). No celular quem rola é a página; no computador, o painel da conversa (.cv-painel-rola de lib/conversa).
// Sem DOM (testes), não faz nada.

/** Leva a rolagem ao fim: o painel, se ele é quem rola (overflow próprio), senão a página. */
export function rolarAoFim(painel: HTMLElement | null | undefined) {
  if (typeof document === "undefined" || typeof getComputedStyle !== "function") return;
  if (painel && getComputedStyle(painel).overflowY === "auto") { painel.scrollTop = painel.scrollHeight; return; }
  const el = document.scrollingElement;
  if (el) scrollTo(0, el.scrollHeight);
}
