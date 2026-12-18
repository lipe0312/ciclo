// #422 Selo "Novo recorde · e1RM" no canto do palco (baixa à parte: fora do JS inicial, #64). Ver timeline.tsx.
import { useEffect, useRef } from "preact/hooks";
import { fmt } from "../../lib/util.ts";

/** #422 Selo "Novo recorde · e1RM" no canto do palco, sem empurrar nada (D-02 §2.5). Anima só na 1ª vez que a série passa (máscara da
 *  esquerda 320 ms, pulso 1,08 com --mola-press e tremidinha ±3/±2/±1 px em 420 ms); mexer de novo sem cair abaixo não repete. Com
 *  reduzir movimento (ou no Econômico) aparece parado. `data-animou` conta as animações (o e2e confere). */
const seloVisto = new Set<string>();
export function SeloRecorde({ chave, e1rm, antes }: { chave: string; e1rm: number; antes: number | null }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || seloVisto.has(chave)) return;
    seloVisto.add(chave);
    const solta = () => { seloVisto.delete(chave); }; // saiu (caiu abaixo do recorde): a próxima vez que passar anima de novo
    const reduz = matchMedia("(prefers-reduced-motion:reduce)").matches || document.documentElement.getAttribute("data-graf") === "eco";
    if (reduz || !el.animate) return solta;
    el.dataset.animou = String(Number(el.dataset.animou ?? 0) + 1);
    el.animate({ clipPath: ["inset(0 100% 0 0 round 999px)", "inset(0 0 0 0 round 999px)"] }, { duration: 320, easing: "cubic-bezier(.3,.9,.2,1)", fill: "backwards" });
    const mola = getComputedStyle(document.documentElement).getPropertyValue("--mola-press").trim() || "cubic-bezier(.3,1.4,.5,1)";
    el.animate({ scale: ["1", "1.08", "1"], offset: [0, 0.3, 1] } as unknown as Keyframe[], { duration: 420, delay: 100, easing: mola });
    el.animate({ translate: ["0", "-3px", "3px", "-2px", "2px", "-1px", "1px", "0"] } as unknown as Keyframe[], { duration: 420, delay: 340, easing: "linear" });
    return solta;
  }, [chave]);
  return <p class="pr-sel" role="status" aria-live="polite"><span ref={ref} class="pr-selo num"><TrofeuIc /><span>Novo recorde · e1RM {fmt(e1rm, 1)} kg</span>
    {antes != null && <span class="sr"> (antes {fmt(antes, 1)} kg)</span>}</span></p>;
}
const TrofeuIc = () => <svg class="mt-i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
  <path d="M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2" /><path d="M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2" /><path d="M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3" /><path d="M4 22h16" /><path d="M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z" /><path d="M6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3" /></svg>;

