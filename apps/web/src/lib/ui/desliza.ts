// #516 Passo 4 do vídeo · a aba do Seg desliza até a opção escolhida: a frente sai primeiro e o resto corre atrás (mola slide,
// ζ 1, sem quique: M10). Só `transform` anima (translateX + scaleX, origem na borda esquerda); posição e tamanho finais vão direto
// no estilo. Regras e quadros no core (`planoAba`, em `desliza-anima.ts`). Econômico: só desliza, 200 ms. Reduzir movimento: troca seca.
// Aqui fica só medir e posicionar (JS inicial); quem anima (`desliza-anima.ts`, com o core) baixa depois do primeiro desenho.
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";

type Caixa = { x: number; y: number; w: number; h: number };
let anima: ((ind: HTMLElement, de: Caixa, para: Caixa) => void) | null = null, pedido = false;
const baixa = () => { if (!pedido) { pedido = true; setTimeout(() => void import("./desliza-anima.ts").then((m) => { anima = m.anima; }), 300); } };
const caixaDe = (b: HTMLElement): Caixa | null =>
  typeof b.offsetWidth === "number" && b.offsetWidth > 0 ? { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight } : null;
const poe = (ind: HTMLElement, c: Caixa) => {
  ind.style.setProperty("translate", `${c.x}px ${c.y}px`); ind.style.setProperty("width", `${c.w}px`); ind.style.setProperty("height", `${c.h}px`);
};
/** Onde a aba está na tela agora (no meio de uma animação, não é a opção de antes). */
function vistaDe(seg: HTMLElement, ind: HTMLElement, base: Caixa): Caixa {
  if (!ind.getAnimations?.().length) return base;
  const s = seg.getBoundingClientRect(), r = ind.getBoundingClientRect();
  return { x: r.left - s.left - seg.clientLeft, y: base.y, w: r.width, h: base.h };
}

/** Liga a aba que desliza num `.seg` (o primeiro filho `.seg-ind`). `chave` muda quando a opção escolhida muda. */
export function useDesliza(ref: { current: HTMLElement | null }, liga: boolean, chave: string) {
  const antes = useRef<Caixa | null>(null);
  useLayoutEffect(() => {
    const seg = ref.current;
    if (typeof seg?.querySelector !== "function") return; // fora do navegador (teste com DOM mínimo)
    const ind = seg.querySelector<HTMLElement>(":scope>.seg-ind"), b = seg.querySelector<HTMLElement>(':scope>button[aria-pressed="true"]');
    const para = b ? caixaDe(b) : null;
    if (!liga || !ind || !para) { seg.removeAttribute("data-ind"); antes.current = null; return; }
    const de = antes.current ? vistaDe(seg, ind, antes.current) : null;
    antes.current = para; poe(ind, para); seg.setAttribute("data-ind", "");
    ind.getAnimations?.().forEach((a) => a.cancel());
    baixa();
    if (de && de.y === para.y) anima?.(ind, de, para); // antes de baixar (só nos primeiros 300 ms), a marca troca seca
  }, [liga, chave]);
  // o seletor muda de largura (giro, fonte, painel): a aba reassenta na opção, sem animar
  useEffect(() => {
    const seg = ref.current;
    if (!liga || !seg || typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(() => {
      const ind = seg.querySelector<HTMLElement>(":scope>.seg-ind"), b = seg.querySelector<HTMLElement>(':scope>button[aria-pressed="true"]');
      const c = b && caixaDe(b);
      if (ind && c) { antes.current = c; poe(ind, c); seg.setAttribute("data-ind", ""); }
    });
    ro.observe(seg);
    return () => ro.disconnect();
  }, [liga]);
}
