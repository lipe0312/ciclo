// #516 Passo 4 · a parte que anima a aba do Seg (fora do JS inicial: `desliza.ts` baixa isto depois do primeiro desenho).
// Quadros e regra no core (`planoAba`): Alto = mola slide com a frente adiantada; Econômico = só desliza; reduzir = nada.
// Se a pessoa liga "reduzir movimento" no meio do deslize, a marca vai direto ao fim (troca seca).
import { planoAba } from "@ciclo/core";
import type { Faixa } from "@ciclo/core";

const REDUZ = "(prefers-reduced-motion: reduce)";

export function anima(ind: HTMLElement, de: Faixa, para: Faixa): Animation | null {
  const mq = typeof matchMedia === "function" ? matchMedia(REDUZ) : null;
  const p = planoAba(de, para, { nivel: document.documentElement.getAttribute("data-graf") === "eco" ? "eco" : "alto", reduzir: !!mq?.matches });
  if (!p || !ind.animate) return null;
  const a = ind.animate(p.quadros.map((q) => ({ transform: `translateX(${q.x}px) scaleX(${q.sx})` })), { duration: p.ms, easing: p.curva });
  if (mq?.addEventListener) {
    const muda = (e: MediaQueryListEvent) => { if (e.matches) a.finish(); };
    const solta = () => mq.removeEventListener("change", muda);
    mq.addEventListener("change", muda);
    a.finished.then(solta, solta); // terminou, foi cancelada (outro toque) ou acabou seca: para de escutar
  }
  return a;
}
