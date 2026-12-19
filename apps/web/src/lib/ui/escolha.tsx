// #481 Escolha (D-06, peça nova): rádio ou caixa em linha, 64 px, título + apoio + ícone opcional e a marca à direita.
// Promove o `Opt` que era local nos Primeiros passos. O estado vai pela forma da marca (círculo × quadrado com ✓) e pela borda,
// nunca só pela cor. Dentro de um <GrupoEscolha> (radiogroup ou group, com rótulo).
//   <GrupoEscolha rotulo="Objetivo"><Escolha on={x === "a"} titulo="A" sub="apoio" onClick={() => …} /></GrupoEscolha>
//   <Escolha tipo="checkbox" icone="gym" on={…} titulo="Academia" sub="máquinas…" onClick={…} />
import type { ComponentChildren } from "preact";
import { Icon } from "./index.tsx";
import "./escolha.css";

export type TipoEscolha = "radio" | "checkbox";

export function Escolha({ tipo = "radio", on, titulo, sub, icone, onClick, cls, children }: {
  tipo?: TipoEscolha; on: boolean; titulo: ComponentChildren; sub?: ComponentChildren;
  /** id do ícone (sprite) ou um desenho próprio (ilustração) */ icone?: string | ComponentChildren;
  onClick: () => void; cls?: string; children?: ComponentChildren;
}) {
  return <button type="button" class={`escolha${icone ? " com-icone" : ""}${cls ? ` ${cls}` : ""}`} role={tipo} aria-checked={on} onClick={onClick}>
    {icone && <span class="esc-ic">{typeof icone === "string" ? <Icon id={icone} /> : icone}</span>}
    <span class="esc-t"><b>{titulo}</b>{sub != null && sub !== false && <span class="sub">{sub}</span>}{children}</span>
    <span class={`esc-marca ${tipo}`} aria-hidden="true">{tipo === "checkbox" && on && <Icon id="check" />}</span>
  </button>;
}

/** A lista de escolhas: `radio` vira radiogroup (uma só), `checkbox` vira group (várias). */
export const GrupoEscolha = ({ tipo = "radio", rotulo, cls, children }: { tipo?: TipoEscolha; rotulo: string; cls?: string; children: ComponentChildren }) =>
  <div class={`escolhas${cls ? ` ${cls}` : ""}`} role={tipo === "radio" ? "radiogroup" : "group"} aria-label={rotulo}>{children}</div>;
