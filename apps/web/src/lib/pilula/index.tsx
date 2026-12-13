// #399 Pílula de navegação flutuante (celular): 4 destinos + Mais, vidro, lente que desliza com mola e se arrasta com o dedo.
// Mantém a classe "bottom" (o Chat e os roteiros e2e medem a barra inferior por ela). No computador a lateral assume (app.css).
import { useEffect, useRef } from "preact/hooks";
import { PILULA } from "../../nav.ts";
import { Icon } from "../ui/index.tsx";
import "./pilula.css";

const N = PILULA.length;
const LIMIAR_ARRASTO = 8; // px: abaixo disso é um toque comum

export function Pilula({ indice }: { indice: number }) {
  const nav = useRef<HTMLElement>(null);
  const lente = useRef<HTMLSpanElement>(null);
  const antes = useRef(indice);
  const gesto = useRef<{ x0: number; i0: number; arrastou: boolean; id: number } | null>(null);
  const bloqueiaClique = useRef(false);

  // a lente estica um instante quando o destino troca (a mola em si vem do CSS)
  useEffect(() => {
    const l = lente.current;
    if (l && antes.current !== indice && indice >= 0) { l.classList.remove("estica"); void l.offsetWidth; l.classList.add("estica"); }
    antes.current = indice;
  }, [indice]);

  const fracao = (x: number) => {
    const r = nav.current!.getBoundingClientRect(), larg = (r.width - 10) / N;
    return Math.min(N - 1, Math.max(0, (x - r.left - 5) / larg - 0.5));
  };
  const aoTocar = (e: PointerEvent) => { if (indice >= 0 && e.isPrimary) gesto.current = { x0: e.clientX, i0: indice, arrastou: false, id: e.pointerId }; };
  const aoMover = (e: PointerEvent) => {
    const g = gesto.current; if (!g || e.pointerId !== g.id) return;
    if (!g.arrastou) {
      if (Math.abs(e.clientX - g.x0) < LIMIAR_ARRASTO) return;
      g.arrastou = true; nav.current?.setPointerCapture?.(e.pointerId); lente.current?.classList.add("arrasta");
    }
    lente.current?.style.setProperty("--i", String(fracao(e.clientX)));
  };
  const aoSoltar = (e: PointerEvent) => {
    const g = gesto.current; gesto.current = null;
    if (!g || e.pointerId !== g.id || !g.arrastou) return;
    const i = Math.round(fracao(e.clientX));
    bloqueiaClique.current = true; setTimeout(() => { bloqueiaClique.current = false; }, 0);
    lente.current?.classList.remove("arrasta");
    lente.current?.style.setProperty("--i", String(i)); // assenta no item mais próximo
    if (i !== indice) location.hash = `#${PILULA[i].id}`;
  };
  const aoCancelar = () => { gesto.current = null; lente.current?.classList.remove("arrasta"); lente.current?.style.setProperty("--i", String(Math.max(indice, 0))); };

  return <nav class="bottom pilula vidro" aria-label="Principal" ref={nav}
    onPointerDown={aoTocar} onPointerMove={aoMover} onPointerUp={aoSoltar} onPointerCancel={aoCancelar}
    onClickCapture={(e) => { if (bloqueiaClique.current) { e.preventDefault(); e.stopPropagation(); } }}>
    <span class="lente" ref={lente} aria-hidden="true" data-off={indice < 0 ? "" : undefined} style={{ "--i": Math.max(indice, 0) }} />
    {PILULA.map((d, i) => <a key={d.id} href={`#${d.id}`} aria-current={i === indice ? "page" : undefined} draggable={false}>
      <span class="ic-par"><Icon id={d.icon} cls="ic-out" /><Icon id={d.icon} cls="ic-on" /></span>
      <span class="pil-nm">{d.nm}</span>
    </a>)}
  </nav>;
}
