// #418 Animação da lateral (D-02 §12.2), baixada à parte depois do primeiro desenho (orçamento de JS #64).
// FLIP só com transform: o vidro em 3 fatias (pontas de 28 px fixas, meio em scaleX, ponta direita desliza) e o conteúdo em translateX,
// 800 ms com --mola-abre (Econômico: 320 ms, sem quique, pela própria variável). Nomes: somem em 120 ms, voltam em 250 ms (+80 ms).
// Com "reduzir movimento", quem chama nem baixa este arquivo: troca seca.
import { NOMES, quadrosFlip } from "./regras.ts";
import type { EstadoLateral } from "./regras.ts";

const css = (nome: string, padrao: string) => getComputedStyle(document.documentElement).getPropertyValue(nome).trim() || padrao;
const ms = (v: string) => (v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000) || 800;

/** Some com os nomes (só ao recolher), antes de a largura mudar. */
export function apagarNomes(side: HTMLElement): Promise<void> {
  const nomes = [...side.querySelectorAll<HTMLElement>(".side-nm")];
  if (!nomes.length) return Promise.resolve();
  return Promise.all(nomes.map((n) => n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: NOMES.some, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" }).finished))
    .then(() => undefined, () => undefined);
}

/** Depois que o novo estado já está no DOM: anima do retângulo de antes até o de agora. */
/** `dxConteudo`: quanto o conteúdo andou de fato (centralizado em tela larga, anda menos que a lateral). */
export function animar(side: HTMLElement, conteudo: HTMLElement | null, de: EstadoLateral, para: EstadoLateral, dxConteudo: number): void {
  const { meio, dx } = quadrosFlip(de, para);
  const opt: KeyframeAnimationOptions = { duration: ms(css("--t-abre", "800ms")), easing: css("--mola-abre", "cubic-bezier(.2,.8,.2,1)") };
  const q = (s: string) => side.querySelector<HTMLElement>(s);
  q(".sv-meio")?.animate([{ transform: `scaleX(${meio})` }, { transform: "none" }], opt);
  q(".sv-dir")?.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], opt);
  if (dxConteudo) conteudo?.animate([{ transform: `translateX(${dxConteudo}px)` }, { transform: "none" }], opt);
  for (const n of side.querySelectorAll<HTMLElement>(".side-nm")) {
    n.getAnimations().forEach((a) => a.cancel());
    if (para === "aberta") n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: NOMES.volta, delay: NOMES.atraso, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" });
  }
}
