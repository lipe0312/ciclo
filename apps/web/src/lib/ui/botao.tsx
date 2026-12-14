// #504 Botão e botão de ícone: a peça única de toque do app (tirada do preview d01). Tela nenhuma cria botão próprio: importa daqui.
//   <Botao v="pri" grande cheio onClick={…}>Começar treino</Botao>      <Botao href="#comida" v="texto">Ver tudo</Botao>
//   <BotaoIcone icone="x" rotulo="Fechar" onClick={…} />                  (sempre redondo, 44 px; aria-label = rotulo)
import type { ComponentChildren, JSX, Ref } from "preact";
import { Icon } from "./index.tsx";
import { toast } from "../aviso/toast.tsx";
import "./ui.css";

import { classeBotao, type BaseBotao } from "./classes.ts";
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
  | ({ href: string } & Omit<JSX.AllHTMLAttributes<HTMLAnchorElement>, "href">)
  | ({ href?: undefined } & JSX.AllHTMLAttributes<HTMLButtonElement>)
);

export function Botao({ v, grande, cheio, cls, carregando, motivo, refEl, children, ...rest }: PropsBotao) {
  const b = rest as JSX.AllHTMLAttributes<HTMLButtonElement>, T = (b.href != null ? "a" : "button") as "button";
  return <T type={b.href != null ? undefined : "button"} {...(b as unknown as JSX.HTMLAttributes<HTMLButtonElement>)} ref={refEl as Ref<HTMLButtonElement>}
    class={classeBotao({ v, grande, cheio, cls })} aria-busy={carregando || undefined} aria-disabled={motivo ? true : b["aria-disabled"]}
    disabled={!motivo && (carregando || b.disabled)} onClick={motivo ? () => toast(motivo) : carregando ? undefined : b.onClick}>{children}</T>;
}

type PropsIcone = { rotulo: string; icone?: string; pri?: boolean; cls?: string; children?: ComponentChildren; refEl?: Ref<HTMLElement> } & (
  | ({ href: string } & Omit<JSX.AllHTMLAttributes<HTMLAnchorElement>, "href" | "aria-label">)
  | ({ href?: undefined } & Omit<JSX.AllHTMLAttributes<HTMLButtonElement>, "aria-label">)
);
/** Botão só de ícone: ×, ⋯, voltar, tema, enviar (`pri`). Sempre redondo e com 44 px de alvo; o rótulo vira o nome para o leitor de tela. */
export function BotaoIcone({ rotulo, icone, pri, cls, children, refEl, ...rest }: PropsIcone) {
  const b = rest as JSX.AllHTMLAttributes<HTMLButtonElement>, T = (b.href != null ? "a" : "button") as "button";
  return <T type={b.href != null ? undefined : "button"} {...(b as unknown as JSX.HTMLAttributes<HTMLButtonElement>)} ref={refEl as Ref<HTMLButtonElement>}
    class={`botao-icone${pri ? " pri" : ""}${cls ? ` ${cls}` : ""}`} aria-label={rotulo}>{children ?? (icone && <Icon id={icone} />)}</T>;
}
