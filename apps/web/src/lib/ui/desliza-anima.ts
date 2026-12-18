// #516 Passo 4 · a parte que anima a aba do Seg (fora do JS inicial: `desliza.ts` baixa isto depois do primeiro desenho).
// Quadros e regra no core (`planoAba`): Alto = mola slide com a frente adiantada; Econômico = só desliza; reduzir = nada.
import { planoAba } from "@ciclo/core";
import type { Faixa } from "@ciclo/core";

export function anima(ind: HTMLElement, de: Faixa, para: Faixa) {
  const p = planoAba(de, para, {
    nivel: document.documentElement.getAttribute("data-graf") === "eco" ? "eco" : "alto",
    reduzir: typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches,
  });
  if (p && ind.animate) ind.animate(p.quadros.map((q) => ({ transform: `translateX(${q.x}px) scaleX(${q.sx})` })), { duration: p.ms, easing: p.curva });
}
