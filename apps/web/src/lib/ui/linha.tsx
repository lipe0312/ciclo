// #504 Linha de lista: ícone, texto (título e linha de apoio), valor e chevron. Com `href` é link; com `onClick`, botão; sem os dois, só leitura.
// Mora dentro de um cartão: <Cartao tag="nav" cls="linhas" aria-label="Conta"><Linha icone="key" titulo="Senha" sub="Trocada há 3 meses" href="#conta/senha" /></Cartao>
import type { ComponentChildren, JSX } from "preact";
import { Icon } from "./index.tsx";
import { hrefSeguro } from "./href.ts";
import "./ui.css";

export function Linha({ icone, titulo, sub, valor, href, onClick, atual, alta, cls, children }: {
  icone?: string | ComponentChildren; titulo: ComponentChildren; sub?: ComponentChildren; valor?: ComponentChildren;
  href?: string; onClick?: (e: JSX.TargetedMouseEvent<HTMLElement>) => void;
  /** a página aberta (aria-current) */ atual?: boolean;
  /** texto de várias linhas: ícone no topo */ alta?: boolean;
  cls?: string; children?: ComponentChildren;
}) {
  const toque = href != null || !!onClick;
  const c = `linha${alta ? " linha-alta" : ""}${cls ? ` ${cls}` : ""}`;
  const dentro = <>{typeof icone === "string" ? <Icon id={icone} cls="lin-ic" /> : icone}<span class="lin-txt"><b>{titulo}</b>{sub != null && sub !== false && <small class="sub">{sub}</small>}{children}</span>
    {valor != null && valor !== false && <span class="lin-valor num">{valor}</span>}{toque && <Icon id="arrow" cls="lin-chv" />}</>;
  if (href != null) return <a class={c} href={hrefSeguro(href)} onClick={onClick} aria-current={atual ? "page" : undefined}>{dentro}</a>;
  if (onClick) return <button type="button" class={c} onClick={onClick}>{dentro}</button>;
  return <div class={c}>{dentro}</div>;
}
