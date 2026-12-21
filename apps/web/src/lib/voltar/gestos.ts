// Esc e gesto da borda esquerda do voltar (#64). Fora do JS inicial: o botão "‹ Destino" não depende disto.
import { isSheetOpen } from "../folha/index.tsx";

const digitando = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
const instalado = () => matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Liga Esc e o arrasto da borda (só no app instalado); `fazer` leva ao destino do voltar. Devolve quem desliga. */
export function ligarGestos(fazer: () => void): () => void {
  const k = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented || isSheetOpen() || digitando(e.target)) return;
    fazer();
  };
  let x0 = -1, y0 = 0;
  const ts = (e: TouchEvent) => { const t = e.touches[0]; x0 = e.touches.length === 1 && t.clientX < 24 && !isSheetOpen() ? t.clientX : -1; y0 = t.clientY; };
  const te = (e: TouchEvent) => {
    if (x0 < 0) return;
    const t = e.changedTouches[0], dx = t.clientX - x0, dy = Math.abs(t.clientY - y0);
    x0 = -1;
    if (dx > 72 && dy < 48) fazer();
  };
  addEventListener("keydown", k);
  const gesto = instalado();
  if (gesto) { addEventListener("touchstart", ts, { passive: true }); addEventListener("touchend", te, { passive: true }); }
  return () => { removeEventListener("keydown", k); if (gesto) { removeEventListener("touchstart", ts); removeEventListener("touchend", te); } };
}
