// #62 LGPD mínima: #privacidade e #termos, abertos sem sessão (o convite linka para cá antes do cadastro). #633 Também #termos/saude e
// #termos/medicao, e `?v=` abre a versão que a pessoa aceitou. Qual texto aparece é regra do core (textos-vigentes): o rascunho de
// docs/legal nunca aparece; publicado, a tela troca sozinha. Os textos também aparecem na etapa de aceite do cadastro (Termos/Privacidade).
import { useEffect, useRef, useState } from "preact/hooks";
import { fonteDoTexto, versaoEmVigor } from "@ciclo/core/textos-vigentes";
import type { DocTextoLegal } from "@ciclo/core/consentimento";
import type { Route } from "../../lib/roteador/index.ts";
import { SERVER, api } from "../../lib/api/index.ts";
import { Icon } from "../../lib/ui/index.tsx";
import "../entrar/entrar.css";
import "./legal.css";
import { Botao } from "../../lib/ui/botao.tsx";
import { Cartao } from "../../lib/ui/cartao.tsx";
import { Simbolo } from "../../lib/marca/index.tsx";
import { Esqueleto, Estado } from "../../lib/aviso/index.tsx";
import { PrivacidadeAntiga, SemAconselhamento, TermosAntigos } from "./antigos.tsx";
import { TextoGerado } from "./gerado.tsx";
import { useControlador, useTextos } from "./textos.ts";
import type { Controlador, EstadoTextos } from "./textos.ts";

const TITULO: Record<DocTextoLegal, string> = { termos: "Termos de uso", privacidade: "Privacidade", saude: "Aviso de saúde", medicao: "Medição e cookies" };
const ROTA: Record<DocTextoLegal, string> = { termos: "#termos", privacidade: "#privacidade", saude: "#termos/saude", medicao: "#termos/medicao" };
const ABA: Record<DocTextoLegal, string> = { termos: "Termos de uso", privacidade: "Privacidade", saude: "Aviso de saúde", medicao: "Medição" };
const fontes = (e: EstadoTextos) => ({ arquivados: e.textos?.arquivados, gerados: e.textos?.gerados });

/** Saúde e Medição sem texto publicado: diz o que vale hoje, sem prévia do rascunho. */
function AindaNao({ doc }: { doc: DocTextoLegal }) {
  if (doc === "medicao") return <div class="legal-txt">
    <p>O texto de Medição e cookies ainda não está em vigor. Hoje o app não mede o uso.</p>
    <p>Há só o cookie de sessão (necessário para você continuar logado) e, no login com Google, um temporário de 10 minutos.</p>
  </div>;
  return <div class="legal-txt">
    <p>O Aviso de saúde como texto próprio ainda não está em vigor. O que vale hoje está nos Termos de uso:</p>
    <p><SemAconselhamento /></p>
    <p><a class="link44 tx" href="#termos">Ver os Termos de uso</a></p>
  </div>;
}

/** O texto de `doc`: sem `versao`, o em vigor. */
function Documento({ doc, versao, controlador, fora, secao, e }: { doc: DocTextoLegal; versao?: string; controlador?: Controlador | null; fora?: boolean; secao?: string; e: EstadoTextos }) {
  const vigente = versaoEmVigor(doc, fontes(e)), alvo = versao ?? vigente;
  const fonte = alvo ? fonteDoTexto(doc, alvo, fontes(e)) : null;
  // #376 o re-aceite e Meus consentimentos abrem a seção do item (?secao=): só ids conhecidos, sem montar seletor com o que veio da URL
  useEffect(() => { if (secao === "dados" || secao === "operadores" || secao === "saude") document.getElementById(`lg-${secao}`)?.scrollIntoView({ block: "start" }); }, [secao, doc, fonte]);
  // o texto antigo está no próprio pacote: aparece na hora, sem esperar os de docs/legal
  if (fonte === "antigo") return doc === "termos" ? <TermosAntigos /> : <PrivacidadeAntiga controlador={controlador} />;
  if (!e.textos) return e.falhou ? <Estado tipo={navigator.onLine ? "erro" : "offline"} acao={{ label: "Tentar de novo", onClick: e.tentar }}>Não deu para abrir o texto.</Estado> : <Esqueleto />;
  const t = fonte && e.textos[fonte === "arquivo" ? "arquivados" : "gerados"].find((x) => x.id === doc && x.versao === alvo);
  if (t) return <TextoGerado t={t} controlador={controlador} fora={fora} />;
  if (versao === undefined && !alvo) return <AindaNao doc={doc} />;
  // versão pedida que o app não tem (ou URL torta): diz isso, sem trocar por outra calada
  return <div class="legal-txt"><p>O texto desta versão não está no app.</p><p><a class="link44 tx" href={ROTA[doc]}>Ver a versão em vigor</a></p></div>;
}

/** Os textos em vigor, como o cadastro os mostra antes do aceite. */
export function Termos() {
  return <Documento doc="termos" fora e={useTextos()} />;
}
/** Sem `controlador` (o cadastro não passa), busca o configurado em /auth/legal. */
export function Privacidade({ controlador }: { controlador?: Controlador | null }) {
  return <Documento doc="privacidade" controlador={useControlador(controlador)} fora e={useTextos()} />;
}

export default function Legal({ route }: { route: Route }) {
  const e = useTextos();
  const [controlador, setControlador] = useState<Controlador | null>(null);
  useEffect(() => { if (SERVER) api<{ controlador: Controlador }>("GET", "/auth/legal").then((r) => setControlador(r.controlador)).catch(() => setControlador(null)); }, []);
  const { secao, v: versao } = route.query;
  const parte = route.parts[0];
  // ?secao=saude (link antigo): com o Aviso publicado, ele é o texto; antes, é o item dos Termos
  const doc: DocTextoLegal = route.screen !== "termos" ? "privacidade" : parte === "saude" || parte === "medicao" ? parte
    : secao === "saude" && versao === undefined && versaoEmVigor("saude", fontes(e)) ? "saude" : "termos";
  const vigente = versaoEmVigor(doc, fontes(e));
  const antiga = !!versao && !!vigente && versao !== vigente && !!fonteDoTexto(doc, versao, fontes(e));
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titulo.current?.focus({ preventScroll: true }); }, [doc, versao]);
  const abas = (["termos", "privacidade", "saude", "medicao"] as const).filter((d) => versaoEmVigor(d, fontes(e)));
  const voltar = () => { if (history.length > 1) history.back(); else location.hash = "#entrar"; };
  return <div class="entrar legal">
    {/* o nome na marca é o mesmo do texto jurídico ("o Ciclo"): trocar para Myko Health junto com o texto fica pendente (#274, marca provisória) */}
    <div class="brand entrar-brand"><Simbolo px={28} /><span class="wm">Ciclo</span></div>
    <header><p class="kicker">Documentos legais</p><h1 ref={titulo} tabIndex={-1}>{TITULO[doc]}</h1></header>
    {/* links de verdade (abrem em outra aba), com o visual do Seg */}
    <nav class="seg legal-abas" aria-label="Documentos">
      {abas.map((d) => <a href={ROTA[d]} aria-current={doc === d ? "page" : undefined}>{ABA[d]}</a>)}
    </nav>
    {antiga && <div class="note" role="note"><Icon id="info" /><span>Esta não é a versão em vigor. <a class="link44 tx" href={ROTA[doc]}>Ver a versão em vigor</a></span></div>}
    <Cartao tag="article" cls="legal-doc"><Documento key={`${doc}@${versao ?? ""}`} doc={doc} versao={versao} controlador={controlador} secao={secao} e={e} /></Cartao>
    <nav class="legal-nav" aria-label="Voltar">
      <Botao onClick={voltar}><Icon id="back" />Voltar</Botao>
    </nav>
  </div>;
}
