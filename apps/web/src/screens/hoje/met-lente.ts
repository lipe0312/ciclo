// #404 Lente de vidro sob o dedo nos boxes de métrica (D-01 §3.4e): aparece ao apertar, segue o dedo enquanto arrasta e some com mola ao soltar.
// SÓ toque e caneta (pointerType "touch" ou "pen"): mouse, mesmo com o botão apertado, não liga a lente (nada de ponteiro de computador),
// e nunca com "reduzir movimento". Escreve só --mx/--my e a classe `lente-on`; o CSS faz o resto. O arrasto do box em si (elástico de até
// 10 px, solta como gel) é o puxão de lib/onda/puxar.ts, que já cobre `.met`; aqui o `touch-action:pan-y` do CSS deixa o gesto chegar a ele.
const REDUZ = "(prefers-reduced-motion: reduce)";

/** A lente liga para este ponteiro? */
export const lenteLiga = (tipo: string, reduzir: boolean) => !reduzir && (tipo === "touch" || tipo === "pen");

/** onPointerDown do box. Os ouvintes de mover e soltar entram só enquanto o dedo está apertado, num AbortController: soltar, cancelar ou o box
 *  sair do DOM desligam todos juntos (nada fica preso no document). */
export function lenteAoToque(e: PointerEvent) {
  const m = e.currentTarget as HTMLElement | null;
  if (!m || !e.isPrimary || !lenteLiga(e.pointerType, matchMedia(REDUZ).matches)) return;
  const pos = (p: PointerEvent) => {
    const r = m.getBoundingClientRect();
    m.style.setProperty("--mx", `${(p.clientX - r.left).toFixed(1)}px`); m.style.setProperty("--my", `${(p.clientY - r.top).toFixed(1)}px`);
  };
  const id = e.pointerId, fim = new AbortController(), { signal } = fim;
  const solta = () => { m.classList.remove("lente-on"); fim.abort(); };
  pos(e); m.classList.add("lente-on");
  document.addEventListener("pointermove", (p) => { if (!m.isConnected) solta(); else if (p.pointerId === id) pos(p); }, { passive: true, signal });
  const soltou = (p: PointerEvent) => { if (p.pointerId === id) solta(); };
  document.addEventListener("pointerup", soltou, { signal }); document.addEventListener("pointercancel", soltou, { signal });
}
