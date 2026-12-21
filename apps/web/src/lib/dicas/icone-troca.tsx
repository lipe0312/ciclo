// #417 Dica 3 · Crossfade de ícone com blur: os dois ícones ficam no DOM e cruzam (200 ms de opacidade e blur de 3 px; escala 0,6 → 1
// com --mola-press em 350 ms). O CSS (.ic-troca) mora em app.css porque a pílula e a lateral usam no primeiro quadro.
import { Icon } from "../ui/index.tsx";

/** `de` aparece com `on` falso; `para`, com `on` verdadeiro. Decorativo: o rótulo vai no botão que o contém. */
export const IconeTroca = ({ de, para, on, cls = "" }: { de: string; para: string; on: boolean; cls?: string }) =>
  <span class={`ic-troca ${cls}`.trim()} data-on={on ? "" : undefined} aria-hidden="true"><Icon id={de} cls="ic-de" /><Icon id={para} cls="ic-para" /></span>;
