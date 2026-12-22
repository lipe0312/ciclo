// #378 Conta → Privacidade: Meus consentimentos (só o que está em vigor) com versão, data e estado, o texto de cada um e como retirar.
// Medição detalhada = interruptor. Item que bloqueia a conta (saúde, transferência): explica antes e leva a Seus dados (exportar e
// apagar, com o Face ID que o servidor exige). Embaixo, os textos e o caminho de sempre (Privacidade, em dados.tsx).
import { useState } from "preact/hooks";
import { textoDeRetirar } from "@ciclo/core/consentimento";
import type { ItemConsent } from "@ciclo/core/consentimento";
import { go } from "../../lib/roteador/index.ts";
import { Icon, toast } from "../../lib/ui/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Esqueleto, Estado } from "../../lib/aviso/index.tsx";
import { dia } from "./comum.tsx";
import { Privacidade } from "./dados.tsx";
import { Grupo } from "./grupo.tsx";
import { MedicaoDetalhada } from "./medicao-detalhada.tsx";
import { aceitoAgora, useConsentimentos } from "./consentimentos-dados.ts";
import type { Consentimentos as Estados, ItemTela } from "./consentimentos-dados.ts";
import "./privacidade.css";

const versao = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split("-").reverse().join("/") : v);
const data = (iso: string | null) => (iso ? dia(Date.parse(iso)) : "");

/** Onde ler o texto de um item (as telas de texto do app; a medição tem a sua). */
export function textoDoItem(i: Pick<ItemTela, "item" | "doc">): string | null {
  if (!i.doc) return null;
  if (i.doc === "medicao") return "#conta/medicao";
  if (i.doc === "saude") return "#termos?secao=saude";
  if (i.doc === "termos") return "#termos";
  if (i.item === "saude_dados") return "#privacidade?secao=dados";
  return i.item.startsWith("transferencia_") ? "#privacidade?secao=operadores" : "#privacidade";
}

/** "Aceito em 12 de dez. de 2026 · versão 12/12/2026" (ou retirado, ou ainda não). */
export function situacao(i: ItemTela): string {
  if (i.estado === "aceito") return `Aceito em ${data(i.aceitoEm)} · versão ${versao(i.versaoAceita ?? "")}`;
  if (i.estado === "revogado") return `Retirado em ${data(i.revogadoEm)} · você tinha aceitado a versão ${versao(i.versaoAceita ?? "")}`;
  return `Ainda não aceito · versão atual ${versao(i.versaoVigente)}`;
}

function Item({ i, c, dona, aberto, abrir }: { i: ItemTela; c: Estados; dona: boolean; aberto: boolean; abrir: (item: ItemConsent | null) => void }) {
  const texto = textoDoItem(i), bloqueia = i.consequencia?.efeito === "so_le_exporta_apaga";
  // a conta de administração não retira pelo app (o servidor não deixa): só apagando a conta
  const retiravel = i.revogavel && !dona && i.estado === "aceito";
  const retirar = async () => {
    if (!(await c.retirar(i, bloqueia))) return;
    abrir(null); toast("Consentimento retirado");
    if (bloqueia) go("#conta/dados"); // o fluxo de sempre: exportar e apagar
  };
  return <Linha alta icone={i.estado === "aceito" ? "check" : "info"} titulo={i.rotulo} sub={situacao(i)} cls="priv-item">
    {i.estado === "aceito" && !aceitoAgora(i) && <small class="sub">Há uma versão nova: o link abre o texto atual.</small>}
    {i.estado === "nunca" && i.aoLigar && <small class="sub">É pedido na hora: {i.aoLigar.charAt(0).toLowerCase() + i.aoLigar.slice(1)}.</small>}
    {!i.revogavel && <small class="sub">{textoDeRetirar(i.item)}</small>}
    <span class="priv-acoes">
      {texto && <a class="link44" href={texto} aria-label={`Ler o texto: ${i.rotulo}`}>{aceitoAgora(i) ? "Ler o texto aceito" : "Ler o texto atual"}</a>}
      {retiravel && !aberto && <Botao v="texto" onClick={() => abrir(i.item)} aria-label={`Retirar aceite: ${i.rotulo}`}>Retirar aceite</Botao>}
    </span>
    {retiravel && aberto && <span class="priv-confirma" role="group" aria-label={`Confirmar: retirar ${i.rotulo}`}>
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
    {c.erroCarga ? <Estado tipo="erro" acao={{ label: "Tentar de novo", onClick: () => void c.carregar() }}>Não deu para carregar os seus consentimentos.</Estado>
      : !c.itens ? <Esqueleto forma="cartao" linhas={3} />
      : <>
        {c.aviso && <div class="note entrar-erro" role="alert"><Icon id="warn" />{c.aviso}</div>}
        <Grupo titulo="Meus consentimentos" nota="Cada aceite fica registrado com a versão e a data.">
          {c.itens.map((i) => (i.item === "medicao_detalhada" && !dona
            ? <MedicaoDetalhada key={i.item} i={i} c={c} sub={situacao(i)} />
            : <Item key={i.item} i={i} c={c} dona={dona} aberto={aberto === i.item} abrir={abrir} />))}
        </Grupo>
      </>}
    <Grupo titulo="Medição" nav>
      <Linha href="#conta/medicao" icone="gauge" titulo="Medição e cookies" sub="O que medimos e o que nunca medimos" />
    </Grupo>
    <Privacidade />
  </div>;
}
