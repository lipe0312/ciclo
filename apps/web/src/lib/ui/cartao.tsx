// #504 Cartão: a superfície única de conteúdo (preview d01). Sólido por padrão; `vidro` só na camada de controle (D-02 §11: cartão de
// destaque ou aberto, nunca vidro sobre vidro). Com `href` vira link e com `onClick` vira botão (a mola do toque vem junto).
//   <Cartao>…</Cartao>   <Cartao tag="section" cls="conta-sec">…</Cartao>   <Cartao onClick={abrir} aria-label="…">…</Cartao>
import type { ComponentChildren, JSX, Ref } from "preact";
import { classeCartao } from "./classes.ts";
import { hrefSeguro } from "./href.ts";

type Tag = "div" | "section" | "article" | "nav" | "form" | "li" | "aside";
export type PropsCartao = {
  children?: ComponentChildren; cls?: string;
  /** vidro da camada de controle (D-02 §11) */
  vidro?: boolean;
  /** borda no destaque do tema: o item escolhido ou o de agora */
  marcado?: boolean;
  /** elemento do HTML quando não é toque (padrão div) */
  tag?: Tag;
  href?: string;
  onClick?: (e: JSX.TargetedMouseEvent<HTMLElement>) => void;
  refEl?: Ref<HTMLElement>;
} & Omit<JSX.AllHTMLAttributes<HTMLElement>, "onClick" | "class" | "className" | "ref">;

export function Cartao({ children, cls, vidro, marcado, tag = "div", href, onClick, refEl, ...rest }: PropsCartao) {
  const T = (href != null ? "a" : onClick ? "button" : tag) as "a", botao = (T as string) === "button";
  return <T type={botao ? "button" : undefined} {...(rest as unknown as JSX.HTMLAttributes<HTMLAnchorElement>)} href={hrefSeguro(href)} onClick={onClick as JSX.MouseEventHandler<HTMLAnchorElement>} ref={refEl as Ref<HTMLAnchorElement>}
    class={classeCartao({ vidro, marcado, toque: href != null || !!onClick, cls })}>{children}</T>;
}
