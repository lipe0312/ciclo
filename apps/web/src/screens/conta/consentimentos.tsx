// #378 Conta → Privacidade: Meus consentimentos (só o que está em vigor) com versão, data e estado, a frase marcada, o texto de cada um
// e como retirar. Medição detalhada = interruptor. Item que bloqueia a conta (saúde, transferência): explica antes e leva a Seus dados
// (exportar e apagar, com o Face ID que o servidor exige). Embaixo, os textos e Seus dados.
import { useEffect, useRef, useState } from "preact/hooks";
import { CONSENT_VERSAO } from "@ciclo/core";
import { textoDeRetirar } from "@ciclo/core/consentimento";
import type { ItemConsent } from "@ciclo/core/consentimento";
import { medicaoPublicada } from "@ciclo/core/medicao-publicada";
import { go } from "../../lib/roteador/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Esqueleto } from "../../lib/aviso/index.tsx";
import { versaoBR } from "./comum.tsx";
import { Grupo } from "./grupo.tsx";
import { FalhaCarga } from "./falha-carga.tsx";
import { MedicaoDetalhada } from "./medicao-detalhada.tsx";
import { aceitoAgora, situacao, useConsentimentos } from "./consentimentos-dados.ts";
import type { Consentimentos as Estados, ItemTela } from "./consentimentos-dados.ts";
import "./privacidade.css";

/** Onde ler o texto de um item (as telas de texto do app). */
export function textoDoItem(i: Pick<ItemTela, "item" | "doc">): string | null {
  if (!i.doc) return null;
  if (i.doc === "medicao") return "#termos/medicao";
  if (i.doc === "saude") return "#termos?secao=saude";
  if (i.doc === "termos") return "#termos";
  if (i.item === "saude_dados") return "#privacidade?secao=dados";
  return i.item.startsWith("transferencia_") ? "#privacidade?secao=operadores" : "#privacidade";
}

/** O app tem o texto da versão que a pessoa aceitou? As telas de texto só mostram a versão atual de Termos e de Privacidade. */
function textoAceitoNoApp(i: ItemTela): boolean {
  if (i.doc === "termos") return aceitoAgora(i);
  if (i.doc === "privacidade") return i.versaoAceita === CONSENT_VERSAO.privacidade;
  return i.doc === "medicao" && aceitoAgora(i) && medicaoPublicada(); // a trava só abre com a tela mostrando o texto
}

function Item({ i, c, dona, aberto, abrir }: { i: ItemTela; c: Estados; dona: boolean; aberto: boolean; abrir: (item: ItemConsent | null) => void }) {
  const texto = textoDoItem(i), bloqueia = i.consequencia?.efeito === "so_le_exporta_apaga";
  const detalhe = i.item === "medicao_detalhada";
  // a conta de administração não retira pelo app (o servidor não deixa): só apagando a conta
  const retiravel = i.revogavel && !dona && i.estado === "aceito";
  const noApp = i.estado === "aceito" && textoAceitoNoApp(i);
  // o foco vai para a confirmação ao abrir e volta ao botão ao cancelar
  const confirma = useRef<HTMLSpanElement>(null), botao = useRef<HTMLElement>(null), estava = useRef(false);
  useEffect(() => {
    if (aberto) confirma.current?.focus(); else if (estava.current) botao.current?.focus();
    estava.current = aberto;
  }, [aberto]);
  const retirar = async () => {
    if (!(await c.retirar(i, bloqueia))) return;
    abrir(null); toast("Consentimento retirado");
    if (bloqueia) go("#conta/dados"); // o fluxo de sempre: exportar e apagar
  };
  return <Linha alta icone={i.estado === "aceito" ? "check" : "info"} titulo={i.rotulo} sub={situacao(i)} cls="priv-item">
    {/* a frase marcada (a da caixa dos Termos traz a de saúde): só a da versão que o app ainda tem */}
    {aceitoAgora(i) && i.caixa && i.caixa !== i.rotulo && <small class="sub">Você marcou: “{i.caixa}”</small>}
    {i.estado === "aceito" && texto && !noApp && <small class="sub">{aceitoAgora(i)
      ? `O texto da versão ${versaoBR(i.versaoAceita ?? "")}, que você aceitou, ainda não está no app: o link abre o que o app mostra hoje.`
      : `A versão ${versaoBR(i.versaoAceita ?? "")}, que você aceitou, não está no app: o link abre a atual.`}</small>}
    {i.estado === "nunca" && i.aoLigar && <small class="sub">É pedido na hora: {i.aoLigar.charAt(0).toLowerCase() + i.aoLigar.slice(1)}.</small>}
    {!i.revogavel && <small class="sub">{textoDeRetirar(i.item)}</small>}
    <span class="priv-acoes">
      {texto && <a class="link44" href={texto} aria-label={`Ler o texto: ${i.rotulo}`}>{noApp ? "Ler o texto aceito" : "Ler o texto atual"}</a>}
      {retiravel && !aberto && (detalhe
        ? <Botao v="texto" disabled={c.ocupado} onClick={() => void c.retirar(i)}>Retirar e apagar os detalhes</Botao>
        : <Botao v="texto" refEl={botao} onClick={() => abrir(i.item)} aria-label={`Retirar aceite: ${i.rotulo}`}>Retirar aceite</Botao>)}
    </span>
    {retiravel && aberto && <span ref={confirma} tabIndex={-1} class="priv-confirma" role="group" aria-label={`Confirmar: retirar ${i.rotulo}`}>
      <span class="note warn"><Icon id="warn" /><span>{bloqueia && "Retirar é parar de usar o app. "}{i.consequencia?.texto}</span></span>
      {bloqueia && <Botao cheio href="#conta/dados"><Icon id="copy" />Exportar e apagar</Botao>}
      <Botao v="perigo" cheio disabled={c.ocupado} onClick={() => void retirar()}>{c.ocupado ? "Retirando…" : "Retirar o consentimento"}</Botao>
      <Botao v="texto" onClick={() => abrir(null)}>Cancelar</Botao>
    </span>}
  </Linha>;
}

export function MeusConsentimentos({ dona = false }: { dona?: boolean }) {
  const c = useConsentimentos();
  const [aberto, abrir] = useState<ItemConsent | null>(null);
  return <div class="aj">
    {c.erroCarga ? <FalhaCarga c={c} erro="Não deu para carregar os seus consentimentos." />
      : !c.itens ? <Esqueleto forma="cartao" linhas={3} />
      : <>
        {c.aviso && <div class="note entrar-erro" role="alert"><Icon id="warn" />{c.aviso}</div>}
        <Grupo titulo="Meus consentimentos" nota="Cada aceite fica registrado com a versão e a data.">
          {c.itens.map((i) => (i.item === "medicao_detalhada" && !dona && medicaoPublicada()
            ? <MedicaoDetalhada key={i.item} i={i} c={c} />
            : <Item key={i.item} i={i} c={c} dona={dona} aberto={aberto === i.item} abrir={abrir} />))}
        </Grupo>
      </>}
    <Grupo titulo="Textos" nav nota="O que o app coleta, para quê, por quanto tempo e os seus direitos (LGPD).">
      <Linha href="#termos" icone="book" titulo="Termos de uso" />
      <Linha href="#privacidade" icone="book" titulo="Privacidade" />
      <Linha href="#conta/medicao" icone="gauge" titulo="Medição e cookies" sub="O que medimos e o que nunca medimos" />
    </Grupo>
    <Grupo titulo="Exportar ou apagar" nav>
      <Linha href="#conta/dados" icone="copy" titulo="Seus dados" sub="Baixar tudo ou apagar a conta" />
    </Grupo>
  </div>;
}
