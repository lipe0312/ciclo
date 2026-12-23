// #378 Conta → Privacidade: Meus consentimentos (só o que está em vigor) com versão, data e estado, a frase marcada, o texto de cada um
// e como retirar. Medição detalhada = interruptor. Item que bloqueia a conta (saúde, transferência): explica antes e leva a Seus dados
// (exportar e apagar, com o Face ID que o servidor exige). Embaixo, os textos e Seus dados.
import { useEffect, useRef, useState } from "preact/hooks";
import { textoDeRetirar } from "@ciclo/core/consentimento";
import type { DocTextoLegal, ItemConsent } from "@ciclo/core/consentimento";
import { fonteDoTexto } from "@ciclo/core/textos-vigentes";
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
import { FraseAceita } from "./frase-aceita.tsx";
import { useTextos } from "../legal/textos.ts";
import type { Textos } from "../legal/textos.ts";
import { aceitoAgora, situacao, useConsentimentos } from "./consentimentos-dados.ts";
import type { Consentimentos as Estados, ItemTela } from "./consentimentos-dados.ts";
import "./privacidade.css";

/** Onde ler o texto de um item (as telas de texto do app); com `versao`, o daquela versão. */
export function textoDoItem(i: Pick<ItemTela, "item" | "doc">, versao?: string | null): string | null {
  if (!i.doc) return null;
  const rota = i.doc === "medicao" ? "#termos/medicao" : i.doc === "saude" ? "#termos/saude" : i.doc === "termos" ? "#termos" : "#privacidade";
  const secao = i.item === "saude_dados" ? "secao=dados" : i.item.startsWith("transferencia_") ? "secao=operadores" : "";
  const q = [secao, versao ? `v=${versao}` : ""].filter(Boolean).join("&");
  return q ? `${rota}?${q}` : rota;
}

/** O app tem o texto que aquele aceite mostrava? (regra do core: antigo, arquivado ou publicado) */
function textoAceitoNoApp(i: ItemTela, t: Textos | null): boolean {
  return i.estado === "aceito" && !!i.doc && !!i.versaoDoTexto
    && !!fonteDoTexto(i.doc as DocTextoLegal, i.versaoDoTexto, { arquivados: t?.arquivados, gerados: t?.gerados });
}

function Item({ i, c, dona, aberto, abrir, textos }: { i: ItemTela; c: Estados; dona: boolean; aberto: boolean; abrir: (item: ItemConsent | null) => void; textos: Textos | null }) {
  const noApp = textoAceitoNoApp(i, textos), texto = textoDoItem(i, noApp ? i.versaoDoTexto : null), bloqueia = i.consequencia?.efeito === "so_le_exporta_apaga";
  const detalhe = i.item === "medicao_detalhada";
  // a conta de administração não retira pelo app (o servidor não deixa): só apagando a conta
  const retiravel = i.revogavel && !dona && i.estado === "aceito";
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
    <FraseAceita i={i} />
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
  const { textos } = useTextos();
  return <div class="aj">
    {c.erroCarga ? <FalhaCarga c={c} erro="Não deu para carregar os seus consentimentos." />
      : !c.itens ? <Esqueleto forma="cartao" linhas={3} />
      : <>
        {c.aviso && <div class="note entrar-erro" role="alert"><Icon id="warn" />{c.aviso}</div>}
        <Grupo titulo="Meus consentimentos" nota="Cada aceite fica registrado com a versão e a data.">
          {c.itens.map((i) => (i.item === "medicao_detalhada" && !dona && medicaoPublicada()
            ? <MedicaoDetalhada key={i.item} i={i} c={c} />
            : <Item key={i.item} i={i} c={c} dona={dona} aberto={aberto === i.item} abrir={abrir} textos={textos} />))}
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
