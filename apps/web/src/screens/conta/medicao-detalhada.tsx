// #378 O interruptor da medição detalhada (Privacidade e Medição e cookies). Só aparece com o item em vigor e os textos publicados;
// nasce desligado. Antes de ligar, diz o que registra, que é ligado a um código da conta, por quanto tempo e onde está o texto. Quem
// aceitou uma versão anterior retira e apaga sem precisar aceitar a nova.
import { Liga } from "../../lib/ui/liga.tsx";
import { Linha } from "../../lib/ui/linha.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import { aceitoAgora, situacao } from "./consentimentos-dados.ts";
import { FraseAceita } from "./frase-aceita.tsx";
import { textoAceito } from "./texto-aceito.tsx";
import { useTextos } from "../legal/textos.ts";
import type { Consentimentos, ItemTela } from "./consentimentos-dados.ts";

export function MedicaoDetalhada({ i, c }: { i: ItemTela; c: Consentimentos }) {
  const ligada = aceitoAgora(i), antiga = i.estado === "aceito" && !ligada;
  const texto = textoAceito(i, useTextos()); // #633 quem aceitou lê o que aceitou; o atual fica à parte enquanto não ligar nele
  return <Linha alta icone="gauge" titulo={i.rotulo} sub={situacao(i)} cls="priv-item"
    valor={<Liga ligado={ligada} rotulo={i.rotulo} ocupado={c.ocupado} onMuda={(novo) => void (novo ? c.ligarDetalhada(i) : c.retirar(i))} />}>
    <FraseAceita i={i} />
    <small class="sub">Se ligar, o app registra, por dia e ligado a um código da sua conta, quais telas você abriu, quantas vezes e quantos segundos ficou. Telas de saúde ficam de fora.</small>
    <small class="sub">O código identifica a sua conta, então é dado pessoal. Dura 90 dias; desligar apaga na hora.</small>
    {antiga && <small class="sub">Há uma versão nova: enquanto você não ligar de novo, nada detalhado é registrado.</small>}
    {texto?.nota}
    <span class="priv-acoes">
      {texto?.aceito && <a class="link44" href={texto.href}>Ler o texto aceito</a>}
      {(!ligada || !texto?.aceito) && <a class="link44" href="#termos/medicao">Ler o texto da medição</a>}
      {antiga && <Botao v="texto" disabled={c.ocupado} onClick={() => void c.retirar(i)}>Retirar e apagar os detalhes</Botao>}
    </span>
  </Linha>;
}
