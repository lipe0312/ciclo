// #558 Grupo de ajustes (D-06): kicker em caixa normal + Cartao de vidro com as Linhas dentro (cls "linhas"), e uma nota curta
// embaixo. É a mesma composição em Mais, Perfil, Conta, Segurança, Privacidade e Seus dados: um lugar só, sem peça nova em lib/ui.
//   <Grupo titulo="Acesso"><Linha icone="key" titulo="Segurança" href="#conta/seguranca" /></Grupo>
import type { ComponentChildren } from "preact";
import { Cartao } from "../../lib/ui/cartao.tsx";
import "./linhas.css";

export function Grupo({ titulo, rotulo, nota, nav = false, cls = "", children }: {
  /** kicker visível; sem ele, `rotulo` dá o nome do grupo para o leitor de tela */ titulo?: string; rotulo?: string;
  nota?: ComponentChildren; /** grupo de navegação (só links) */ nav?: boolean; cls?: string; children: ComponentChildren;
}) {
  const nome = titulo ?? rotulo;
  return <section class={`grupo-aj ${cls}`.trim()} aria-label={nome}>
    {titulo && <p class="kicker">{titulo}</p>}
    <Cartao vidro tag={nav ? "nav" : "div"} cls="linhas" aria-label={nav ? nome : undefined}>{children}</Cartao>
    {nota && <p class="small sub grupo-aj-nota">{nota}</p>}
  </section>;
}
