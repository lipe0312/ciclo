// #399 Arrastar a lente da pílula com o dedo (e esticá-la ao trocar de destino). Carrega à parte (fora do JS inicial): o toque nos links navega sem isto.
// A lente só vale pela rota efetiva: se a navegação não acontece (ex.: folha "salvar antes de sair"), ela volta ao item da rota atual.
const LIMIAR_ARRASTO = 8; // px: abaixo disso é um toque comum

export function ligarArrasto(nav: HTMLElement, lente: HTMLElement, destinos: { id: string }[], indiceAtual: () => number): () => void {
  const n = destinos.length;
  let gesto: { x0: number; arrastou: boolean; id: number } | null = null;
  let bloqueia = false;
  const timers: number[] = [];
  const depois = (f: () => void, ms: number) => { timers.push(window.setTimeout(f, ms)); };
  const fracao = (x: number) => {
    const r = nav.getBoundingClientRect(), larg = (r.width - 10) / n;
    return Math.min(n - 1, Math.max(0, (x - r.left - 5) / larg - 0.5));
  };
  const reassentar = () => lente.style.setProperty("--i", String(Math.max(indiceAtual(), 0)));
  const aoTocar = (e: PointerEvent) => { if (indiceAtual() >= 0 && e.isPrimary) gesto = { x0: e.clientX, arrastou: false, id: e.pointerId }; };
  const aoMover = (e: PointerEvent) => {
    const g = gesto; if (!g || e.pointerId !== g.id) return; // outros dedos não mexem no gesto do primeiro
    if (!g.arrastou) {
      if (Math.abs(e.clientX - g.x0) < LIMIAR_ARRASTO) return;
      g.arrastou = true; nav.setPointerCapture?.(e.pointerId); lente.classList.add("arrasta");
    }
    lente.style.setProperty("--i", String(fracao(e.clientX)));
  };
  const aoSoltar = (e: PointerEvent) => {
    const g = gesto; if (!g || e.pointerId !== g.id) return;
    gesto = null;
    if (!g.arrastou) return;
    const i = Math.round(fracao(e.clientX));
    bloqueia = true; depois(() => { bloqueia = false; }, 0);
    lente.classList.remove("arrasta");
    lente.style.setProperty("--i", String(i)); // assenta no item mais próximo enquanto a rota troca
    if (i !== indiceAtual()) location.hash = `#${destinos[i].id}`;
    depois(reassentar, 450);
  };
  const aoCancelar = (e: PointerEvent) => {
    if (!gesto || e.pointerId !== gesto.id) return;
    gesto = null; lente.classList.remove("arrasta"); reassentar();
  };
  const aoClicar = (e: Event) => { if (bloqueia) { e.preventDefault(); e.stopPropagation(); } };
  // a lente estica um instante quando o destino troca (a mola em si vem do CSS)
  const obs = new MutationObserver(() => { lente.classList.remove("estica"); void lente.offsetWidth; lente.classList.add("estica"); });
  obs.observe(nav, { attributes: true, attributeFilter: ["aria-current"], subtree: true });
  nav.addEventListener("pointerdown", aoTocar); nav.addEventListener("pointermove", aoMover);
  nav.addEventListener("pointerup", aoSoltar); nav.addEventListener("pointercancel", aoCancelar);
  nav.addEventListener("click", aoClicar, true);
  return () => {
    nav.removeEventListener("pointerdown", aoTocar); nav.removeEventListener("pointermove", aoMover);
    nav.removeEventListener("pointerup", aoSoltar); nav.removeEventListener("pointercancel", aoCancelar);
    nav.removeEventListener("click", aoClicar, true);
    timers.forEach(clearTimeout); obs.disconnect();
  };
}
