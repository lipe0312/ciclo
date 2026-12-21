// #402 Movimento da folha (dicas 2 e 4 da D-02 §13), fora do pacote inicial: abre crescendo do elemento tocado e volta para ele
// (View Transition, grupo "folha", --mola-abre 800 ms; fecha com --mola-sai 300 ms, M3). Sem suporte, no Econômico, com reduzir
// movimento ou sem elemento de origem visível, troca direto (o CSS faz a subida de 240 ms). Arrastar: para baixo acompanha o dedo e
// fecha a partir de 110 px (ou num puxão rápido); para cima resiste (√dy × 3); solta com --mola-gel. Regras no core (arrastoFolha).
import { arrastoFolha, elasticoBorda } from "@ciclo/core";
import { logDev } from "../aviso/log.ts";

type Doc = Document & { startViewTransition?: (f: () => Promise<void>) => { finished: Promise<void>; ready: Promise<void>; updateCallbackDone: Promise<void>; skipTransition: () => void } };
type Muda = () => void;
const REDUZ = "(prefers-reduced-motion: reduce)";
const raiz = () => document.documentElement;
const nome = (el: Element | null | undefined, v: string) => { (el as HTMLElement | null)?.style?.setProperty("view-transition-name", v || null); };

// de onde a folha nasce: o último elemento tocado (no iPhone o toque não dá foco ao botão)
let toque: { el: Element | null; t: number } = { el: null, t: 0 };
document.addEventListener("pointerdown", (e) => { toque = { el: (e.target as Element | null)?.closest?.("button,a,[role=button],.met,.card") ?? null, t: Date.now() }; }, true);
export const tocado = (): Element | null => (Date.now() - toque.t < 1000 ? toque.el : null);

/** Dá para crescer do elemento? Precisa do navegador, do nível Alto, sem reduzir movimento, com a aba em foco e a origem na tela. */
export function podeCrescer(origem: Element | null): origem is HTMLElement {
  if (!(document as Doc).startViewTransition || matchMedia(REDUZ).matches || raiz().getAttribute("data-graf") === "eco" || !document.hasFocus()) return false;
  if (!origem?.isConnected || origem.closest(".sheet")) return false;
  const r = origem.getBoundingClientRect();
  return r.width > 0 && r.bottom > 0 && r.top < innerHeight;
}

/** O fundo recua a partir do meio do que está na tela (não do meio da página inteira). */
const origemDoRecuo = () => raiz().style.setProperty("--folha-oy", `${(globalThis.scrollY ?? 0) + (globalThis.innerHeight ?? 0) / 2}px`);

/** Cresce `de` até `para` (ou volta) pela View Transition com o grupo `vt` (classes vt-<grupo> e vt-<grupo>-sai no <html>). #417: a
 *  folha usa o grupo "folha"; o cartão → página (lib/dicas, cresceDe) usa "met". */
// #524 cada transição tem um id: a limpeza de uma antiga (Esc no meio da abertura) não pode apagar o nome nem as classes da seguinte.
let idAtual = 0;
/** #523 Pular uma transição rejeita `ready`/`updateCallbackDone` com AbortError (esperado: ignora); outro erro vai para o log de dev (lib/aviso/log.ts). */
const soAborto = (e: unknown) => { if ((e as { name?: string } | null)?.name !== "AbortError") logDev("movimento", e); };
let desfazAnterior: (() => void) | null = null;

export function crescer(vt: string, sai: boolean, de: HTMLElement, para: () => HTMLElement | null, muda: Muda) {
  let feito = false, alvo: HTMLElement | null = null;
  const id = ++idAtual, r = raiz();
  desfazAnterior?.(); // a anterior é pulada pelo navegador ao começar esta: tira já o que ela marcou
  const desfaz = () => { nome(de, ""); nome(alvo, ""); r.classList.remove(`vt-${vt}`, `vt-${vt}-sai`); };
  desfazAnterior = desfaz;
  r.classList.add(`vt-${vt}`); r.classList.toggle(`vt-${vt}-sai`, sai);
  nome(de, vt);
  // rede de segurança: se o navegador não rodar a transição (aba em segundo plano, headless), a troca acontece mesmo assim
  const uma = () => { if (!feito) { feito = true; nome(de, ""); muda(); } };
  const limpar = () => { uma(); if (id !== idAtual) return; desfaz(); desfazAnterior = null; };
  setTimeout(() => { if (!feito) limpar(); }, 500);
  // o Preact desenha num microtask: depois do setTimeout 0 a folha nova já está no DOM.
  // #524 o `.finished.then(limpar)` ficava dentro do comentário: o view-transition-name não saía e a 2ª transição abortava.
  const t = (document as Doc).startViewTransition!(async () => {
    uma(); await new Promise((r) => setTimeout(r, 0));
    if (id !== idAtual) return;
    alvo = para(); nome(alvo, vt);
    // #523 a volta para uma origem que a própria troca de tela desmontou (menu do avatar → Perfil): sem destino, a folha não "cai" para lugar nenhum; pula para o fim
    if (sai && !alvo) t.skipTransition?.();
  });
  t.ready?.catch(soAborto); t.updateCallbackDone?.catch(soAborto);
  // #523 o link do menu fecha a folha e troca a rota na mesma hora: se a rota mudar durante a volta, a origem pode sumir no meio e o grupo
  // "cai" até a tela inteira. Pula para o fim (a tela nova entra com a própria animação de ida).
  if (sai) { const pula = () => t.skipTransition?.(); addEventListener("hashchange", pula, { once: true }); t.finished.then(() => removeEventListener("hashchange", pula), () => removeEventListener("hashchange", pula)); }
  t.finished.then(limpar, limpar);
}

export function abrir(origem: Element | null, muda: Muda, folha: () => HTMLElement | null) {
  origemDoRecuo();
  if (!podeCrescer(origem)) { muda(); return; }
  crescer("folha", false, origem, folha, muda);
}

export function fechar(origem: Element | null, muda: Muda, folha: () => HTMLElement | null) {
  const f = folha();
  if (!f || !podeCrescer(origem)) { muda(); return; }
  crescer("folha", true, f, () => (origem as HTMLElement).isConnected ? origem as HTMLElement : null, muda);
}

/** Devolve o foco ao elemento que abriu a folha. Se ele não é focável (um cartão), fica com tabindex -1 só até perder o foco. */
export function focar(el: Element | null): boolean {
  const h = el as HTMLElement | null;
  if (!h?.isConnected || !h.focus) return false;
  if (!h.matches("a[href],button,input,select,textarea,summary,[tabindex]")) {
    h.setAttribute("tabindex", "-1");
    h.addEventListener("blur", () => h.removeAttribute("tabindex"), { once: true });
  }
  h.focus({ preventScroll: true });
  return true;
}

/** Pela alça e pelo cabeçalho, sempre. Pelo corpo, só fecha se o puxão começou no topo. */
export function ligarArrasto(folha: HTMLElement, fecharFolha: () => void): () => void {
  let y0 = -1, t0 = 0, dy = 0, alca = false, borda = 0, esticaBordas = false;
  const pos = (y: number) => folha.style.setProperty("--arr", `${y.toFixed(1)}px`);
  const ini = (e: TouchEvent) => {
    alca = !!(e.target as Element | null)?.closest?.(".alca,.sheet-cab") && !(e.target as Element).closest("button,a,input,select,textarea");
    esticaBordas = !alca && !!(e.target as Element | null)?.closest?.("[data-elastico-folha]") && !matchMedia(REDUZ).matches && raiz().getAttribute("data-graf") !== "eco";
    borda = e.touches[0].clientY;
    y0 = alca || folha.scrollTop <= 0 ? e.touches[0].clientY : -1; t0 = e.timeStamp; dy = 0;
  };
  const move = (e: TouchEvent) => {
    const y = e.touches[0].clientY;
    if (esticaBordas && y0 < 0) {
      const fim = folha.scrollHeight > folha.clientHeight && folha.scrollTop + folha.clientHeight >= folha.scrollHeight - 1;
      dy = y > borda && folha.scrollTop <= 0 ? y - borda : fim ? Math.min(0, y - borda) : 0;
      if (!dy) borda = y;
      folha.classList.toggle("arrasta", !!dy);
      pos(elasticoBorda(dy));
      return;
    }
    if (y0 < 0) return;
    dy = y - y0;
    if (dy < 0 && !alca) { y0 = -1; borda = y; dy = 0; folha.classList.remove("arrasta"); pos(0); return; } // para cima pelo corpo é rolagem
    if (alca && e.cancelable) e.preventDefault();
    folha.classList.add("arrasta"); folha.classList.remove("solta");
    pos(arrastoFolha(dy).y);
  };
  const fim = (e: TouchEvent) => {
    if (y0 < 0 && !esticaBordas) return;
    esticaBordas = false;
    const arrastoParaFechar = y0 >= 0 && e.type !== "touchcancel";
    y0 = -1;
    const v = dy / Math.max(1, e.timeStamp - t0);
    folha.classList.remove("arrasta");
    if (arrastoParaFechar && dy > 0 && arrastoFolha(dy, v).fecha) { fecharFolha(); setTimeout(() => pos(0), 400); return; }
    if (!dy) return;
    folha.classList.add("solta"); pos(0); // volta como gel
    setTimeout(() => folha.classList.remove("solta"), 900);
  };
  folha.addEventListener("touchstart", ini, { passive: true });
  folha.addEventListener("touchmove", move, { passive: false });
  folha.addEventListener("touchend", fim); folha.addEventListener("touchcancel", fim);
  return () => {
    folha.removeEventListener("touchstart", ini); folha.removeEventListener("touchmove", move);
    folha.removeEventListener("touchend", fim); folha.removeEventListener("touchcancel", fim);
  };
}
