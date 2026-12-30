// #744 Limite de erro em volta de toda tela (ADR-0027, generaliza o da Evolução do #506): exceção ao desenhar ou num efeito mostra o
// erro no lugar da tela, com "Tentar de novo" e o caminho para o início; a navegação continua de pé. Trocar de `chave` (rota) limpa.
import { Component, Fragment } from "preact";
import type { ComponentChildren } from "preact";
import { EstadoLento } from "../aviso/estado-lento.tsx";
import "../aviso/aviso.css"; // o /autorizar não tem a casca do app: os estilos do estado vêm junto
import { logDev } from "../aviso/log.ts";
import { relatarErro } from "./captura.ts";
import { detalheDoErro } from "./detalhe.ts";

// `moldura`: classe do <main> em volta do erro, para a página que não tem a casca do app (/autorizar).
// `folha` (#757): o erro está dentro de uma folha; vem no lugar do cabeçalho dela (com o fechar) e sem o link para o início.
type Props = { chave?: string; frase?: string; tentar?: () => void; moldura?: string; folha?: ComponentChildren; children?: ComponentChildren };
type Estado = { chave?: string; detalhe: string | null; vez: number };
// #757 o Desfazer do "Descartar" repõe o rascunho no aparelho: remontar faz a tela ler de novo (o nome é o de lib/store/aviso-rascunho,
// que não entra no JS inicial)
const VOLTOU = "ciclo:rascunho-voltou";

export class LimiteTela extends Component<Props, Estado> {
  state: Estado = { chave: this.props.chave, detalhe: null, vez: 0 };
  reler = () => this.setState((s) => ({ vez: s.vez + 1, detalhe: null }));
  componentDidMount() { globalThis.addEventListener?.(VOLTOU, this.reler); }
  componentWillUnmount() { globalThis.removeEventListener?.(VOLTOU, this.reler); }
  // pela chave guardada no estado (não por componentDidUpdate): se a própria troca de rota quebrar, o erro fica e não há laço
  static getDerivedStateFromProps(p: Props, s: Estado) { return p.chave === s.chave ? null : { chave: p.chave, detalhe: null }; }
  static getDerivedStateFromError(e: unknown) { return { detalhe: detalheDoErro(e) }; }
  componentDidCatch(e: unknown) { logDev("tela:render", e); relatarErro(e); }
  // o foco vai ao aviso quando ele aparece (função fixa: o Preact só a chama quando o elemento monta)
  focar = (el: HTMLElement | null) => el?.focus();
  render() {
    const d = this.state.detalhe;
    if (d == null) return <Fragment key={this.state.vez}>{this.props.children}</Fragment>;
    const frase = this.props.frase ?? `Não consegui montar esta ${this.props.folha ? "folha" : "tela"}. O que já foi enviado continua guardado.`;
    // um alerta só, com o título e a explicação; o "Tentar de novo" e o início ficam junto
    const erro = <div class="limite-erro" role="alert" tabindex={-1} ref={this.focar}>
      {this.props.folha}
      {/* na folha o título é o do cabeçalho dela: `titulo=""` tira o do Estado */}
      <EstadoLento tipo="erro" semPapel titulo={this.props.folha ? "" : undefined} acao={{ label: "Tentar de novo", onClick: this.props.tentar ?? (() => this.setState({ detalhe: null })) }}>{`${frase} Tente de novo; se repetir, avise: ${d}.`}</EstadoLento>
      {!this.props.folha && !/^#?(hoje)?([/?]|$)/.test(location.hash) && <p class="small estado-x"><a class="link44" href="#hoje" onClick={() => this.setState({ detalhe: null })}>Ir para o início</a></p>}
    </div>;
    return this.props.moldura ? <main class={this.props.moldura}>{erro}</main> : erro;
  }
}
