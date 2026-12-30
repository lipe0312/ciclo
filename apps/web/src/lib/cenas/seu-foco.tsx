// #654 Cena "Seu foco": os músculos acendem no desenho do app e sobem para a lista na ordem das prioridades.
// A lista é a ordem de importância, não a do treino: no planejador (plan-day.ts, prioRank) a ênfase do dia passa na frente.
// A cor nunca é o único sinal: a lista escreve a ordem e os nomes.
import * as C from "@ciclo/core";
import type { PriorityGroupId, SubMuscleId } from "@ciclo/core";
import { Cartao } from "../ui/cartao.tsx";
import { COSTAS, FRENTE, MIRROR, SIL, type Shapes } from "../mapa-musculos/index.tsx";
import { Cena, em, type PropsCena } from "./cena.tsx";
import { dadosFoco, juntar, TEMPO } from "./dados.ts";

const T = TEMPO.foco;
const quando = (i: number) => T.primeiro + i * T.porGrupo;

function Figura({ formas, grupos, nome }: { formas: Shapes; grupos: PriorityGroupId[]; nome: string }) {
  const todas = Object.entries(formas) as [SubMuscleId, string[]][];
  const par = (ds: string[]) => ds.map((d, i) => <g key={i}><path d={d} /><path d={d} transform={MIRROR} /></g>);
  return <div class="cn-fig">
    <svg viewBox="32 8 136 396" focusable="false">
      <circle class="sil" cx="100" cy="30" r="17" /><rect class="sil" x="92" y="44" width="16" height="16" />
      {SIL.map((d, i) => <g key={i}><path class="sil" d={d} /><path class="sil" d={d} transform={MIRROR} /></g>)}
      {todas.map(([id, ds]) => <g key={id} class="mus">{par(ds)}</g>)}
      {grupos.map((g, i) => <g key={g} class="cn-luz cn-a cn-surge" style={em(quando(i))}>
        {todas.filter(([id]) => id !== "antebraco" && C.groupOfSub(id) === g).map(([id, ds]) => <g key={id}>{par(ds)}</g>)}</g>)}
    </svg>
    <span class="tiny sub">{nome}</span>
  </div>;
}

export function CenaSeuFoco({ grupos, objetivo, onFim, onFrase, onRever }: PropsCena & { grupos?: readonly string[]; objetivo?: string }) {
  const { exemplo, grupos: g } = dadosFoco(grupos, objetivo), nomes = juntar(g.map((x) => C.priorityGroups[x].nm.toLowerCase()));
  const frase = exemplo ? `Exemplo de foco: ${nomes} com prioridade no treino, nesta ordem.` : `O que você marcou ganha prioridade no treino: ${nomes}, nesta ordem.`;
  return <Cena id="seu-foco" nome="do foco" onFim={onFim} onFrase={onFrase} onRever={onRever} frase={frase}>
    <p class="kicker">{exemplo ? "Exemplo de foco" : "Seu foco"}</p>
    <div class="cn-foco musmap">
      <Figura formas={FRENTE} grupos={g} nome="Frente" /><Figura formas={COSTAS} grupos={g} nome="Costas" />
      <div class="cn-base cn-a cn-surge">
        <Cartao vidro cls="cn-cartao">
          <b>Prioridade</b>
          <ol class="cn-ordem">{g.map((x, i) => <li key={x} class="cn-a cn-sobe" style={em(quando(i))}><b class="num">{i + 1}</b>{C.priorityGroups[x].nm}</li>)}</ol>
        </Cartao>
      </div>
    </div>
    <p class="small sub cn-legenda cn-a cn-surge" style={em(T.legenda)}>O que você {exemplo ? "marcar" : "marcou"} ganha prioridade no treino.</p>
  </Cena>;
}
