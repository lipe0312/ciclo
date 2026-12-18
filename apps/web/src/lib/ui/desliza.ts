// #516 Passo 4 do vídeo · a aba do Seg desliza até a opção escolhida: a frente sai primeiro e o resto corre atrás (mola slide,
// ζ 1, sem quique: M10). Só `transform` anima (translateX + scaleX, origem na borda esquerda); posição e tamanho finais vão direto
// no estilo. Regras e quadros no core (`planoAba`, em `desliza-anima.ts`). Econômico: só desliza, 200 ms. Reduzir movimento: troca seca.
// Aqui fica só medir e posicionar (JS inicial); quem anima (`desliza-anima.ts`, com o core) baixa depois do primeiro desenho.
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";

export type Caixa = { x: number; y: number; w: number; h: number };
export type Animador = (ind: HTMLElement, de: Caixa, para: Caixa) => void;
let anima: Animador | null = null, pedido = false;
/** Baixa o animador uma vez; se o import falhar (rede), tenta de novo na próxima troca. */
const baixa = () => {
  if (anima || pedido) return;
  pedido = true;
  setTimeout(() => void import("./desliza-anima.ts").then((m) => { anima = m.anima; }, () => { pedido = false; }), 300);
};
const caixaDe = (b: HTMLElement): Caixa | null =>
  typeof b.offsetWidth === "number" && b.offsetWidth > 0 ? { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth, h: b.offsetHeight } : null;
const poe = (ind: HTMLElement, c: Caixa) => {
  ind.style.setProperty("translate", `${c.x}px ${c.y}px`); ind.style.setProperty("width", `${c.w}px`); ind.style.setProperty("height", `${c.h}px`);
};
const pecas = (seg: HTMLElement) => ({
  ind: seg.querySelector<HTMLElement>(":scope>.seg-ind"), b: seg.querySelector<HTMLElement>(':scope>button[aria-pressed="true"]'),
});
/** Onde a aba está na tela agora (no meio de uma animação, não é a opção de antes). */
function vistaDe(seg: HTMLElement, ind: HTMLElement, base: Caixa): Caixa {
  if (!ind.getAnimations?.().length) return base;
  const s = seg.getBoundingClientRect(), r = ind.getBoundingClientRect();
  return { x: r.left - s.left - seg.clientLeft, y: base.y, w: r.width, h: base.h };
}

/** A escolha mudou: põe a marca na opção nova e anima de `antes` (se na mesma linha). Devolve a caixa nova (null = sem marca). */
export function assenta(seg: HTMLElement, antes: Caixa | null, animar: Animador | null): Caixa | null {
  const { ind, b } = pecas(seg), para = b ? caixaDe(b) : null;
  if (!ind || !para) { seg.removeAttribute("data-ind"); return null; }
  const de = antes ? vistaDe(seg, ind, antes) : null;
  poe(ind, para); seg.setAttribute("data-ind", "");
  ind.getAnimations?.().forEach((a) => a.cancel());
  if (de && de.y === para.y) animar?.(ind, de, para); // antes de baixar (só nos primeiros 300 ms), a marca troca seca
  return para;
}
/** As opções mudaram de tamanho ou de rótulo: a marca reassenta na escolhida, sem animar. */
export function reassenta(seg: HTMLElement): Caixa | null {
  const { ind, b } = pecas(seg), c = b ? caixaDe(b) : null;
  if (ind && c) { poe(ind, c); seg.setAttribute("data-ind", ""); }
  return c;
}

/** Liga a aba que desliza num `.seg` (o primeiro filho `.seg-ind`). `chave` muda com a escolha; `rotulos`, com as opções. */
export function useDesliza(ref: { current: HTMLElement | null }, liga: boolean, chave: string, rotulos = "") {
  const antes = useRef<Caixa | null>(null);
  useLayoutEffect(() => {
    const seg = ref.current;
    if (typeof seg?.querySelector !== "function") return; // fora do navegador (DOM mínimo sem seletor)
    if (!liga) { seg.removeAttribute("data-ind"); antes.current = null; return; }
    baixa();
    antes.current = assenta(seg, antes.current, anima);
  }, [liga, chave]);
  // as opções mudam de largura (rótulo novo, giro, fonte, painel) mesmo com o grupo do mesmo tamanho: observa o grupo e cada opção
  useLayoutEffect(() => {
    const seg = ref.current;
    if (!liga || typeof seg?.querySelector !== "function") return;
    if (antes.current) antes.current = reassenta(seg) ?? antes.current;
  }, [liga, rotulos]);
  useEffect(() => {
    const seg = ref.current;
    if (!liga || typeof seg?.querySelectorAll !== "function" || typeof ResizeObserver !== "function") return;
    const ro = new ResizeObserver(() => { const c = reassenta(seg); if (c) antes.current = c; });
    ro.observe(seg);
    seg.querySelectorAll<HTMLElement>(":scope>button").forEach((b) => ro.observe(b));
    return () => ro.disconnect();
  }, [liga, rotulos]);
}
