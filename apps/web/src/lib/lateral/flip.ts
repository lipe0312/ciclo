// #418 Animação da lateral (D-02 §12.2), baixada à parte depois do primeiro desenho (orçamento de JS #64).
// FLIP só com transform: o vidro em 3 fatias (pontas de 28 px fixas, meio em scaleX, ponta direita desliza) e o conteúdo em translateX,
// 800 ms com --mola-abre (Econômico: 320 ms no total, sem quique, nomes em paralelo). Nomes: somem em 120 ms, voltam em 250 ms (+80 ms).
// O "antes" é medido na tela (com a animação em curso): inverter no meio parte de onde o vidro está, sem salto.
// Com "reduzir movimento", quem chama nem baixa este arquivo: troca seca.
import { NOMES } from "./regras.ts";

export interface Retrato { meio: number; dir: number; conteudo: number }
const css = (nome: string, padrao: string) => getComputedStyle(document.documentElement).getPropertyValue(nome).trim() || padrao;
const ms = (v: string) => (v.endsWith("ms") ? parseFloat(v) : parseFloat(v) * 1000) || 800;
const eco = () => document.documentElement.dataset.graf === "eco";
const q = (side: HTMLElement, s: string) => side.querySelector<HTMLElement>(s);
const pecas = (side: HTMLElement, c: HTMLElement | null) => [q(side, ".sv-meio"), q(side, ".sv-dir"), c, ...side.querySelectorAll<HTMLElement>(".side-nm")];

/** Onde as peças estão agora, com a transformação em curso (getBoundingClientRect inclui o transform). */
export function retratar(side: HTMLElement, c: HTMLElement | null): Retrato {
  return { meio: q(side, ".sv-meio")?.getBoundingClientRect().width ?? 0, dir: q(side, ".sv-dir")?.getBoundingClientRect().left ?? 0, conteudo: c?.getBoundingClientRect().left ?? 0 };
}

/** Some com os nomes (só ao recolher), antes de a largura mudar. No Econômico não espera: o total fica em ≤ 320 ms. */
export function apagarNomes(side: HTMLElement): Promise<void> {
  const nomes = [...side.querySelectorAll<HTMLElement>(".side-nm")];
  if (!nomes.length || eco()) return Promise.resolve();
  return Promise.all(nomes.map((n) => n.animate([{ opacity: 1 }, { opacity: 0 }], { duration: NOMES.some, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" }).finished))
    .then(() => undefined, () => undefined);
}

/** Depois que o novo estado já está no DOM: cancela o que estava andando, mede o fim e anima do retrato de antes até ele. */
export function animar(side: HTMLElement, c: HTMLElement | null, antes: Retrato, abrindo: boolean): void {
  for (const p of pecas(side, c)) p?.getAnimations().forEach((a) => a.cancel());
  const fim = retratar(side, c);
  const opt: KeyframeAnimationOptions = { duration: ms(css("--t-abre", "800ms")), easing: css("--mola-abre", "cubic-bezier(.2,.8,.2,1)") };
  if (fim.meio > 0) q(side, ".sv-meio")?.animate([{ transform: `scaleX(${antes.meio / fim.meio})` }, { transform: "none" }], opt);
  q(side, ".sv-dir")?.animate([{ transform: `translateX(${antes.dir - fim.dir}px)` }, { transform: "none" }], opt);
  if (antes.conteudo !== fim.conteudo) c?.animate([{ transform: `translateX(${antes.conteudo - fim.conteudo}px)` }, { transform: "none" }], opt);
  if (!abrindo) return;
  const e = eco();
  for (const n of side.querySelectorAll<HTMLElement>(".side-nm")) {
    n.animate([{ opacity: 0 }, { opacity: 1 }], { duration: e ? 200 : NOMES.volta, delay: e ? 0 : NOMES.atraso, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" });
  }
}
