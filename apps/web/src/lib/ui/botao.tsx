// #504 Botão e botão de ícone: a peça única de toque do app (tirada do preview d01). Tela nenhuma cria botão próprio: importa daqui.
//   <Botao v="pri" grande cheio onClick={…}>Começar treino</Botao>      <Botao href="#comida" v="texto">Ver tudo</Botao>
//   <BotaoIcone icone="x" rotulo="Fechar" onClick={…} />                  (sempre redondo, 44 px; aria-label = rotulo)
import type { ComponentChildren, JSX, Ref } from "preact";
import { Icon } from "./index.tsx";
import { toast } from "../aviso/toast.tsx";
import "./ui.css";

import { classeBotao, type BaseBotao } from "./classes.ts";
import { hrefSeguro } from "./href.ts";
export { classeBotao, type BaseBotao, type VarBotao } from "./classes.ts";

type Comum = BaseBotao & {
  children?: ComponentChildren;
  /** para devolver o foco (a folha volta para quem a abriu) */
  refEl?: Ref<HTMLElement>;
  /** grava em andamento: aria-busy, não toca de novo e mostra o pulso */
  carregando?: boolean;
  /** desabilitado com motivo: fica apagado e, ao tocar, explica por que (o toque nunca morre calado) */
  motivo?: string | false | null;
};
type PropsBotao = Comum & (
  | ({ href: string } & Omit<JSX.AllHTMLAttributes<HTMLAnchorElement>, "href" | "class" | "className">)
  | ({ href?: undefined } & Omit<JSX.AllHTMLAttributes<HTMLButtonElement>, "class" | "className">)
); // a classe extra vai em `cls` (class/className não existem aqui: nada some em silêncio)

export function Botao({ v, grande, cheio, cls, carregando, motivo, refEl, children, ...rest }: PropsBotao) {
  const b = rest as JSX.AllHTMLAttributes<HTMLElement>, link = b.href != null, T = (link ? "a" : "button") as unknown as "div";
  const p = { ...b, type: link ? undefined : b.type ?? "button", href: hrefSeguro(b.href as string | undefined), ref: refEl, class: classeBotao({ v, grande, cheio, cls }),
    "aria-busy": carregando || undefined, "aria-disabled": motivo || (link && (carregando || b.disabled)) ? true : b["aria-disabled"], disabled: !motivo && (carregando || b.disabled),
    // link travado não navega: só explica o motivo (o <a> não tem disabled)
    onClick: motivo || carregando || b.disabled ? (e: Event) => { e.preventDefault(); if (motivo) toast(motivo); } : b.onClick };
  return <T {...(p as unknown as JSX.HTMLAttributes<HTMLDivElement>)}>{children}</T>;
}

type PropsIcone = { rotulo: string; icone?: string; pri?: boolean; cls?: string; children?: ComponentChildren; refEl?: Ref<HTMLElement> } & (
  | ({ href: string } & Omit<JSX.AllHTMLAttributes<HTMLAnchorElement>, "href" | "aria-label" | "class" | "className">)
  | ({ href?: undefined } & Omit<JSX.AllHTMLAttributes<HTMLButtonElement>, "aria-label" | "class" | "className">)
);
/** Botão só de ícone: ×, ⋯, voltar, tema, enviar (`pri`). Sempre redondo e com 44 px de alvo; o rótulo vira o nome para o leitor de tela. */
export function BotaoIcone({ rotulo, icone, pri, cls, children, refEl, ...rest }: PropsIcone) {
  const b = rest as JSX.AllHTMLAttributes<HTMLElement>, link = b.href != null, T = (link ? "a" : "button") as unknown as "div";
  const p = { ...b, type: link ? undefined : b.type ?? "button", href: hrefSeguro(b.href as string | undefined), ref: refEl, class: `botao-icone${pri ? " pri" : ""}${cls ? ` ${cls}` : ""}`, "aria-label": rotulo };
  return <T {...(p as unknown as JSX.HTMLAttributes<HTMLDivElement>)}>{children ?? (icone && <Icon id={icone} />)}</T>;
}
