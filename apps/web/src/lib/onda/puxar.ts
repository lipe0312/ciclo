// #401 PULL do kit sem React: o botão, chip, stepper ou box apertado segue o dedo por um elástico de até 10 px, estica na direção do
// puxão e afina na outra; ao soltar volta como gel (--mola-gel no CSS). Só ponteiro apertado (nada de hover). Baixa à parte, depois
// do primeiro desenho, e não liga com "reduzir movimento". Escreve só as variáveis --px/--py/--sx/--sy: o CSS anima translate e scale.
import { borracha, esticaDoPuxao, limiteDoPuxao } from "@ciclo/core";

export const ALVOS_PUXAR = ".botao,.chip,.stepper button,.botao-icone,.met";
const VARS = ["--px", "--py", "--sx", "--sy"];

export function ligarPuxar(raiz: Document | HTMLElement = document): () => void {
  let el: HTMLElement | null = null, x0 = 0, y0 = 0, id = -1;
  const solta = (e?: PointerEvent) => {
    if (!el || (e && e.pointerId !== id)) return;
    el.classList.remove("puxando"); for (const k of VARS) el.style.removeProperty(k); el = null;
  };
  const toca = (e: Event) => {
    const p = e as PointerEvent, alvo = (p.target as Element | null)?.closest?.(ALVOS_PUXAR) as HTMLElement | null;
    if (!p.isPrimary || !alvo || alvo.matches(":disabled")) return;
    solta(); el = alvo; x0 = p.clientX; y0 = p.clientY; id = p.pointerId; el.classList.add("puxando");
  };
  const move = (e: Event) => {
    const p = e as PointerEvent; if (!el || p.pointerId !== id) return;
    const r = el.getBoundingClientRect(), lim = limiteDoPuxao(Math.max(r.width, r.height));
    const dx = borracha(p.clientX - x0, lim), dy = borracha(p.clientY - y0, lim), { sx, sy } = esticaDoPuxao(dx, dy, r.width, r.height);
    el.style.setProperty("--px", `${dx.toFixed(1)}px`); el.style.setProperty("--py", `${dy.toFixed(1)}px`);
    el.style.setProperty("--sx", sx.toFixed(3)); el.style.setProperty("--sy", sy.toFixed(3));
  };
  const fim = (e: Event) => solta(e as PointerEvent);
  const evs: [string, (e: Event) => void][] = [["pointerdown", toca], ["pointermove", move], ["pointerup", fim], ["pointercancel", fim]];
  for (const [t, f] of evs) raiz.addEventListener(t, f, { passive: true });
  return () => { solta(); for (const [t, f] of evs) raiz.removeEventListener(t, f); };
}
