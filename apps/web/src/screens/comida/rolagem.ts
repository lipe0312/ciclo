// #529 A conversa abre no fim (decisao-comida §8). No celular quem rola é a página; no computador, o painel da conversa (.cv-painel-rola de lib/conversa).
// Sem DOM (testes), não faz nada.

/** Leva a rolagem ao fim: o painel, se ele é quem rola (overflow próprio), senão a página. */
export function rolarAoFim(painel: HTMLElement | null | undefined) {
  if (typeof document === "undefined" || typeof getComputedStyle !== "function") return;
  if (painel && getComputedStyle(painel).overflowY === "auto") { painel.scrollTop = painel.scrollHeight; return; }
  const el = document.scrollingElement;
  if (el) scrollTo(0, el.scrollHeight);
}

// #545 "Ir ao fim" é só o padrão de quem ainda não mexeu: ele sai de cena quando a pessoa toca, rola ou digita (eventos do usuário) e também quando o
// app rola a tela de propósito (tocar na coluna da refeição, voltar ao resumo pela faixa). Sem isso a rolagem ao fim, que reage a cada mudança de
// altura da conversa, desfazia a rolagem pedida (um clique por script não é um gesto de quem usa).
const parados = new Set<() => void>();
/** Registra o que deve parar a rolagem ao fim; devolve o cancelamento. */
export function aoPararRolagemAoFim(f: () => void): () => void { parados.add(f); return () => { parados.delete(f); }; }
/** A tela vai rolar para outro lugar: a rolagem ao fim não disputa mais com ela. */
export function pararRolagemAoFim() { [...parados].forEach((f) => f()); }
