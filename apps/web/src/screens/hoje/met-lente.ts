// #404 Lente de vidro sob o dedo nos boxes de métrica (D-01 §3.4e): aparece ao apertar, segue o dedo enquanto arrasta e some com mola ao soltar.
// Só ponteiro apertado (nada de hover) e nunca com "reduzir movimento". Escreve só --mx/--my e a classe `lente-on`; o CSS faz o resto.
const REDUZ = "(prefers-reduced-motion: reduce)";

/** onPointerDown do box. Os ouvintes de mover e soltar entram só enquanto o dedo está apertado. */
export function lenteAoToque(e: PointerEvent) {
  const m = e.currentTarget as HTMLElement | null;
  if (!m || !e.isPrimary || matchMedia(REDUZ).matches) return;
  const pos = (p: PointerEvent) => {
    const r = m.getBoundingClientRect();
    m.style.setProperty("--mx", `${(p.clientX - r.left).toFixed(1)}px`); m.style.setProperty("--my", `${(p.clientY - r.top).toFixed(1)}px`);
  };
  const id = e.pointerId;
  const mover = (p: PointerEvent) => { if (p.pointerId === id) pos(p); };
  const soltar = (p: PointerEvent) => {
    if (p.pointerId !== id) return;
    m.classList.remove("lente-on");
    document.removeEventListener("pointermove", mover); document.removeEventListener("pointerup", soltar); document.removeEventListener("pointercancel", soltar);
  };
  pos(e); m.classList.add("lente-on");
  document.addEventListener("pointermove", mover, { passive: true });
  document.addEventListener("pointerup", soltar); document.addEventListener("pointercancel", soltar);
}
