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
  if (!modo?.animate || semMola()) return muda();
  // sem View Transition (o snapshot da mini-barra esticava até a folha): a tela encolhe por inteiro, na proporção, para o pé da tela,
  // onde a mini-barra nasce, e some (saída curta, M3); qualquer falha troca seco
  const alvoY = innerHeight - 96, escala = 0.86, dy = alvoY - innerHeight / 2;
  try {
    const a = modo.animate([{ transform: "none", opacity: 1 }, { transform: `translateY(${dy}px) scale(${escala})`, opacity: 0 }], { duration: 260, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" });
    a.finished.then(muda, muda).catch(muda);
  } catch { muda(); }
}
const semMola = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.getAttribute("data-graf") === "eco";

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

/** #636 Teclado aberto no registro (carga, reps ou tempo sendo digitados): o treino passa a ocupar só a área acima dele
 *  (visualViewport; o iOS não encolhe a página) e o CSS guarda o que é só consulta. Tocar num botão não derruba o teclado antes
 *  do toque valer (a tela pularia de baixo do dedo); tirando os −/+, o que foi digitado entra antes da ação do botão. */
export function ligarTeclado(raiz: HTMLElement): () => void {
  const vv = window.visualViewport;
  const campo = () => { const a = document.activeElement as HTMLElement | null; return a?.classList.contains("pv-in") ? a : null; };
  const medir = () => {
    const on = !!campo();
    raiz.toggleAttribute("data-teclado", on);
    if (on && vv) { raiz.style.setProperty("--vv-y", `${vv.offsetTop}px`); raiz.style.setProperty("--vv-h", `${vv.height}px`); }
  };
  const saiu = () => setTimeout(medir, 0); // de um campo para o outro, o foco passa pelo nada
  const segura = (e: Event) => { if (campo() && (e.target as Element).closest("button")) e.preventDefault(); };
  const confirma = (e: Event) => { const b = (e.target as Element).closest("button"); if (b && !b.classList.contains("pb")) campo()?.blur(); };
  raiz.addEventListener("focusin", medir); raiz.addEventListener("focusout", saiu); raiz.addEventListener("mousedown", segura); raiz.addEventListener("click", confirma, true);
  vv?.addEventListener("resize", medir); vv?.addEventListener("scroll", medir);
  medir();
  return () => {
    raiz.removeEventListener("focusin", medir); raiz.removeEventListener("focusout", saiu); raiz.removeEventListener("mousedown", segura); raiz.removeEventListener("click", confirma, true);
    vv?.removeEventListener("resize", medir); vv?.removeEventListener("scroll", medir);
  };
}
