// #522 Treino em segundo plano: minimizar (botão ou arrastar para baixo além de 110 px, com o elástico da folha) leva o modo treino de
// volta para a tela de onde a pessoa veio, sem salvar nem descartar nada; a mini-barra segue com o tempo e o descanso (carimbos no
// core). O modo treino encolhe para a mini-barra (dica 2, View Transition "met"); com reduzir movimento ou no Econômico, troca seca.
import { C, S, commit } from "../../lib/store/index.ts";
import { rotaFora } from "./sessao.ts";

export function minimizar() {
  if (!S.session) return;
  S.session.volta = location.hash; // um toque na mini-barra volta ao mesmo exercício (e o cartão abre na mesma série)
  commit();
  const destino = rotaFora(), muda = () => { location.hash = destino; };
  const modo = document.querySelector<HTMLElement>(".mt-modo");
  void import("../../lib/folha/movimento.ts").then((m) => {
    if (!modo || !m.podeCrescer(modo)) return muda();
    m.crescer("met", true, modo, () => document.querySelector<HTMLElement>(".minibar-in"), muda);
  }).catch(muda);
}

/** Arrastar para baixo pela alça ou pelo cabeçalho (lista e cartão aberto) acompanha o dedo; passou de 110 px (ou puxão rápido):
 *  minimiza. Para cima resiste. Solto antes: volta como gel. Pointer Events (toque e caneta; o mouse também, para o e2e). */
export function ligarArrastoMinimizar(raiz: HTMLElement): () => void {
  let y0 = -1, t0 = 0, dy = 0, id = -1;
  const pos = (y: number) => raiz.style.setProperty("--arr", `${y.toFixed(1)}px`);
  const ini = (e: PointerEvent) => {
    const t = e.target as Element | null;
    if (!t?.closest?.(".mt-alca,.mt-topo,.b-cab") || t.closest("button,a,input,select,textarea")) return;
    y0 = e.clientY; t0 = e.timeStamp; dy = 0; id = e.pointerId;
  };
  const move = (e: PointerEvent) => {
    if (y0 < 0 || e.pointerId !== id) return;
    dy = e.clientY - y0;
    if (Math.abs(dy) < 4) return;
    raiz.classList.add("arrasta"); raiz.classList.remove("solta");
    pos(C.arrastoFolha(dy).y);
  };
  const fim = (e: PointerEvent) => {
    if (y0 < 0 || e.pointerId !== id) return;
    y0 = -1; raiz.classList.remove("arrasta");
    const v = dy / Math.max(1, e.timeStamp - t0);
    if (e.type !== "pointercancel" && dy > 0 && C.arrastoFolha(dy, v).fecha) { minimizar(); return; }
    if (!dy) return;
    raiz.classList.add("solta"); pos(0);
    setTimeout(() => raiz.classList.remove("solta"), 900);
  };
  raiz.addEventListener("pointerdown", ini); addEventListener("pointermove", move); addEventListener("pointerup", fim); addEventListener("pointercancel", fim);
  return () => { raiz.removeEventListener("pointerdown", ini); removeEventListener("pointermove", move); removeEventListener("pointerup", fim); removeEventListener("pointercancel", fim); };
}
