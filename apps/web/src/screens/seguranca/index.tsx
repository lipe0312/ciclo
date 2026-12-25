// #171 Página pública #seguranca (sem login, como #termos): as medidas em linguagem simples, uma seção por tema, cada uma com
// "Para quem é técnico" recolhido e links para os ADRs e testes no GitHub. Nada dinâmico de conta (só a versão no ar).
// #seguranca/chave = "Por que é seguro" (a chave de API), aberta de Perfil > Sua IA.
import type { Route } from "../../lib/roteador/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import "../entrar/entrar.css";
import "./seguranca.css";
import { ADVISORY, AUDITORIA, REPO, REPO_ARQUIVO, SECOES, VERSAO_LINKS, VERSAO_TECNICO, VERSAO_TEXTO } from "./textos.ts";
import type { Link } from "./textos.ts";
import { Links } from "./links.tsx";
import { VersaoLinha, useSaude } from "./versao.tsx";
import PorQueESeguro from "./chave.tsx";
import { Marca } from "../../lib/marca/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";

const Tecnico = ({ itens, links }: { itens: string[]; links: Link[] }) =>
  <details class="cad-doc seg-tec"><summary>Para quem é técnico</summary>
    <div><ul>{itens.map((t) => <li key={t}>{t}</li>)}</ul><Links itens={links} /></div></details>;

function Pagina() {
  const { estado, recarregar } = useSaude();
  return <>
    <h1>Segurança</h1>
    <p class="seg-intro sub">O que o Ciclo faz para proteger os seus dados, em linguagem simples. Nenhuma proteção é absoluta: por isso o código é público para auditoria e cada medida abaixo aponta para o arquivo que a sustenta.</p>
    {SECOES.map((s) => <section class="seg-sec" key={s.id} id={s.id} aria-labelledby={`seg-${s.id}`}>
      <h2 id={`seg-${s.id}`}>{s.titulo}</h2>
      {s.simples.map((t) => <p key={t}>{t}</p>)}
      {s.nota && <p class="seg-nota small">{s.nota}</p>}
      {s.id === "chave" && <p><Botao v="texto" cls="seg-acao" href="#seguranca/chave">Ler o texto completo: por que é seguro</Botao></p>}
      <Tecnico itens={s.tecnico} links={s.links} />
    </section>)}
    <section class="seg-sec" id="versao" aria-labelledby="seg-versao">
      <h2 id="seg-versao">Versão no ar</h2>
      <VersaoLinha estado={estado} recarregar={recarregar} />
      <p>{VERSAO_TEXTO}</p>
      <p>O código é público para auditoria: <a class="link44 tx nw" href={REPO} target="_blank" rel="noopener noreferrer">github.com/lipe0312/ciclo</a>.</p>
      <p>O resultado da revisão de segurança feita antes do piloto, com o que foi achado e corrigido, está publicado: <a class="link44 tx" href={REPO_ARQUIVO(AUDITORIA.caminho)} target="_blank" rel="noopener noreferrer">{AUDITORIA.nm}</a>.</p>
      <Tecnico itens={[VERSAO_TECNICO]} links={VERSAO_LINKS} />
    </section>
    <p class="tiny sub">Para avisar uma falha de forma privada: <a class="link44 tx" href={ADVISORY} target="_blank" rel="noopener noreferrer">aviso de segurança no GitHub</a>.</p>
  </>;
}

export default function Seguranca({ route }: { route: Route }) {
  const voltar = () => { if (history.length > 1) history.back(); else location.hash = "#entrar"; };
  const chave = route.parts[0] === "chave";
  return <div class="entrar legal seg-pag">
    <Marca cls="entrar-brand" />
    {chave ? <PorQueESeguro /> : <Pagina />}
    <nav class="legal-nav" aria-label="Segurança">
      <Botao v="texto" href={chave ? "#seguranca" : "#termos"}>{chave ? "Ver a página de segurança" : "Ler os termos"}</Botao>
      <Botao onClick={voltar}><Icon id="back" />Voltar</Botao>
    </nav>
  </div>;
}
