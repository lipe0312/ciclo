// #506 Limite de erro da Evolução: exceção ao desenhar (ex.: formatação de data que lança no Safari) mostra o estado de erro interno
// (classe do erro + ponto no bundle, nunca a mensagem) com "Tentar de novo", em vez de derrubar a tela inteira.
import { Component } from "preact";
import type { ComponentChildren } from "preact";
import { Estado } from "../../lib/aviso/index.tsx";
import { logDev } from "../../lib/aviso/log.ts";
import { detalheDoErro } from "./falha.ts";

export class LimiteErro extends Component<{ children?: ComponentChildren }, { detalhe: string | null }> {
  state = { detalhe: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { detalhe: detalheDoErro(e) }; }
  componentDidCatch(e: unknown) { logDev("evolucao:render", e); }
  render() {
    const d = this.state.detalhe;
    if (d == null) return this.props.children;
    return <Estado tipo="erro" acao={{ label: "Tentar de novo", onClick: () => this.setState({ detalhe: null }) }}>
      {`Não consegui montar a Evolução. Seus registros estão salvos. Tente de novo; se repetir, avise: ${d}.`}</Estado>;
  }
}
