// #654 Cena "Sua semana": as séries sobem em cada dia marcado, da esquerda para a direita; a altura acompanha a duração.
import * as C from "@ciclo/core";
import { Cartao } from "../ui/cartao.tsx";
import { DOW_NM } from "../util.ts";
import { Cena, em, type PropsCena } from "./cena.tsx";
import { dadosSemana, juntar, TEMPO } from "./dados.ts";

const T = TEMPO.semana;

export function CenaSuaSemana({ dias, minutos, onFim, onFrase, onRever }: PropsCena & { dias?: readonly string[]; minutos?: number }) {
  const d = dadosSemana(dias, minutos), n = d.dias.length;
  const titulo = `${n} ${n === 1 ? "treino" : "treinos"} de ${d.minutos} min`;
  const cabeca = d.exemplo ? "Exemplo de semana" : "Sua semana";
  return <Cena id="sua-semana" nome="da semana" onFim={onFim} onFrase={onFrase} onRever={onRever}
    frase={`${cabeca} com ${titulo}: ${juntar(d.dias.map((x) => DOW_NM[C.DOWS.indexOf(x)]))}, com até cerca de ${d.series} séries em cada treino.`}>
    <p class="kicker">{cabeca}</p>
    <p class="cn-titulo num">{titulo}</p>
    <ol class="cn-semana">
      {C.DOWS.map((dow, col) => {
        const ordem = d.dias.indexOf(dow), marcado = ordem >= 0;
        return <li key={dow} class={marcado ? "on" : ""}>
          <span class="cn-pilha">{marcado
            ? Array.from({ length: d.blocos }, (_, i) => <i key={i} class="cn-a cn-empilha" style={em(T.blocos + ordem * T.porColuna + i * T.porBloco)} />)
            : <i class="cn-vago" />}</span>
          <span class="cn-dia">{DOW_NM[col]}{marcado && <i class="cn-marca cn-a cn-estala" style={em(T.dias + ordem * T.porDia)} />}</span>
        </li>;
      })}
    </ol>
    <div class="cn-base cn-a cn-sobe" style={em(T.resumo)}>
      <Cartao vidro cls="cn-cartao">
        <b class="num">Até cerca de {d.series} séries por treino</b>
        <p class="small sub">É o que cabe em {d.minutos} min, com descanso.</p>
      </Cartao>
    </div>
  </Cena>;
}
