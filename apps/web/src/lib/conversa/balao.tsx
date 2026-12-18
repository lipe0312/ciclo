// #507 As peças da conversa (Chat e Comida falam a mesma língua): separador de dia, minha bolha com a hora embaixo, a linha do
// assistente (avatar Esporos de 24 px, balão e os cartões dele) e o painel que, no computador, guarda a conversa e o composer.
// Medidas iguais às da Comida (D-03, preview d03). Texto sempre por JSX: nada vira HTML.
import type { ComponentChildren, Ref } from "preact";
import { Simbolo } from "../marca/index.tsx";
import "./conversa.css";

export const DiaConversa = ({ children }: { children: ComponentChildren }) => <p class="cv-dia">{children}</p>;

/** Minha bolha: texto no acento do tema e a hora (ou "Lida") embaixo, fora da bolha. */
export function BalaoEu({ children, hora, estilo }: { children: ComponentChildren; hora?: ComponentChildren; estilo?: string }) {
  return <div class="cv-eu" style={estilo}><div class="cv-eu-b">{children}</div>{hora != null && hora !== false && <span class="cv-hora">{hora}</span>}</div>;
}

/** A linha do assistente: avatar (só na 1ª do grupo), o balão e, abaixo, os cartões que ele trouxe e a hora. */
export function LinhaIa({ avatar = true, larga = false, cls, children, cartoes, hora }: {
  avatar?: boolean; larga?: boolean; cls?: string; children?: ComponentChildren; cartoes?: ComponentChildren; hora?: ComponentChildren;
}) {
  return <div class={`cv-ia${larga ? " larga" : ""}${cartoes ? " com-cartoes" : ""}${cls ? ` ${cls}` : ""}`}>
    <span class="cv-av" aria-hidden="true">{avatar && <Simbolo px={24} />}</span>
    <div class="cv-ia-col">
      {children != null && children !== false && <div class="cv-balao">{children}</div>}
      {cartoes}
      {hora != null && hora !== false && <span class="cv-hora">{hora}</span>}
    </div>
  </div>;
}

/** O painel da conversa: no celular é só a coluna (o composer é fixo); no computador vira o cartão que rola por dentro, com o
 *  composer no pé (como a Comida). `rodape` é o RodapeConversa. */
export function PainelConversa({ children, rodape, refRola, cls }: { children: ComponentChildren; rodape?: ComponentChildren; refRola?: Ref<HTMLDivElement>; cls?: string }) {
  return <div class={`cv-painel${cls ? ` ${cls}` : ""}`}>
    <div class="cv-painel-rola" ref={refRola}>{children}</div>
    {rodape}
  </div>;
}
