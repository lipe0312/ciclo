// #417 Dica 4 fora das folhas: a página (ou um contêiner com overflow:auto, como mestre/detalhe) passa do topo ou do fim com
// resistência √dy × 3 e volta com --mola-gel. Só onde falta: no WebKit de toque (iPhone, iPad, Safari) o nativo já existe e isto nem
// liga (regra no core: precisaElastico). Sem custo na rolagem: ouvintes passive, só a propriedade `translate` muda, nada no JS inicial
// (lib/onda baixa este arquivo depois do primeiro desenho). Folha, pílula, lateral e campos de texto ficam de fora.
import { elasticoBorda } from "@ciclo/core";

const FORA = ".sheet,.pilula,.side,input,textarea,select,[data-sem-elastico]";
const VOLTA_MS = 900;

/** Contêiner que rola na vertical a partir do toque; sem nenhum, a página (e quem anda é o .main). */
function rolagemDe(t: Element | null): { rola: Element; anda: HTMLElement | null } | null {
  if (!t || t.closest?.(FORA)) return null;
  for (let e: Element | null = t; e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
    if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return { rola: e, anda: e as HTMLElement };
  }
  const rola = document.scrollingElement ?? document.documentElement;
  return { rola, anda: document.querySelector<HTMLElement>(".app>.main") };
}

export function ligarElastico(raiz: Document = document): () => void {
  let alvo: { rola: Element; anda: HTMLElement | null } | null = null, y0 = 0, borda = 0, esticado = false;
  let limpeza: ReturnType<typeof setTimeout> | undefined; // a volta de um gesto não pode apagar o puxão do seguinte
  const pos = (y: number) => alvo?.anda?.style.setProperty("--elastico", `${y.toFixed(1)}px`);
  const soltar = () => {
    const a = alvo?.anda; alvo = null;
    if (!a || !esticado) return;
    esticado = false;
    a.classList.add("elastico-solta"); a.classList.remove("elastico"); a.style.setProperty("--elastico", "0px");
    clearTimeout(limpeza);
    limpeza = setTimeout(() => { limpeza = undefined; a.classList.remove("elastico-solta"); a.style.removeProperty("--elastico"); }, VOLTA_MS);
  };
  const ini = (e: Event) => {
    const t = e as TouchEvent;
    if (t.touches.length !== 1) { soltar(); return; }
    alvo = rolagemDe(t.target as Element | null); y0 = t.touches[0].clientY; borda = 0; esticado = false;
  };
  const move = (e: Event) => {
    const t = e as TouchEvent;
    if (!alvo?.anda || t.touches.length !== 1) return;
    const y = t.touches[0].clientY, r = alvo.rola, topo = r.scrollTop <= 0, fim = r.scrollTop + r.clientHeight >= r.scrollHeight - 1;
    const dy = y - y0;
    if ((dy > 0 && topo) || (dy < 0 && fim)) {
      if (!esticado) { esticado = true; clearTimeout(limpeza); limpeza = undefined; alvo.anda.classList.remove("elastico-solta"); alvo.anda.classList.add("elastico"); }
      pos(elasticoBorda(dy - borda)); // conta só o que passou da borda (rolou até ela no mesmo gesto: começa do zero)
    } else {
      borda = dy;
      if (esticado) { esticado = false; alvo.anda.classList.remove("elastico"); pos(0); }
    }
  };
  const evs: [string, (e: Event) => void][] = [["touchstart", ini], ["touchmove", move], ["touchend", soltar], ["touchcancel", soltar]];
  for (const [n, f] of evs) raiz.addEventListener(n, f, { passive: true });
  document.documentElement.classList.add("elastico-on");
  return () => { soltar(); for (const [n, f] of evs) raiz.removeEventListener(n, f); document.documentElement.classList.remove("elastico-on"); };
}
