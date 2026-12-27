// #744 Limite de erro em volta de toda tela (ADR-0027, generaliza o da Evolução do #506): exceção ao desenhar ou num efeito mostra o
// erro no lugar da tela, com "Tentar de novo" e o caminho para o início; a navegação continua de pé. Trocar de `chave` (rota) limpa.
import { Component } from "preact";
import type { ComponentChildren } from "preact";
import { EstadoLento } from "../aviso/estado-lento.tsx";
import { logDev } from "../aviso/log.ts";
import { relatarErro } from "./captura.ts";
import { detalheDoErro } from "./detalhe.ts";

// `moldura`: classe do <main> em volta do erro, para a página que não tem a casca do app (/autorizar)
type Props = { chave?: string; frase?: string; tentar?: () => void; moldura?: string; children?: ComponentChildren };
type Estado = { chave?: string; detalhe: string | null };

export class LimiteTela extends Component<Props, Estado> {
  state: Estado = { chave: this.props.chave, detalhe: null };
  // pela chave guardada no estado (não por componentDidUpdate): se a própria troca de rota quebrar, o erro fica e não há laço
  static getDerivedStateFromProps(p: Props, s: Estado) { return p.chave === s.chave ? null : { chave: p.chave, detalhe: null }; }
  static getDerivedStateFromError(e: unknown) { return { detalhe: detalheDoErro(e) }; }
  componentDidCatch(e: unknown) { logDev("tela:render", e); relatarErro(e); }
  render() {
    const d = this.state.detalhe;
    if (d == null) return this.props.children;
    const frase = this.props.frase ?? "Não consegui montar esta tela. O que já foi enviado continua guardado.";
    const erro = <>
      <EstadoLento tipo="erro" acao={{ label: "Tentar de novo", onClick: this.props.tentar ?? (() => this.setState({ detalhe: null })) }}>{`${frase} Tente de novo; se repetir, avise: ${d}.`}</EstadoLento>
      {!/^#?(hoje)?([/?]|$)/.test(location.hash) && <p class="small estado-x"><a class="link44" href="#hoje">Ir para o início</a></p>}
    </>;
    return this.props.moldura ? <main class={this.props.moldura}>{erro}</main> : erro;
  }
}
