// #528 Barras pareadas: o último treino contra o anterior, série a série (preview d02 "acomp"). Barra = carga × reps, na mesma escala;
// o último em destaque, o anterior em degrau apagado; o valor escrito ("60×8" sobre "57,5×8") faz da cor um reforço, nunca o único sinal.
// A conta (escala e tendência do volume) é do core: `parearSeries` (@ciclo/core/evolucao-musculo). Aqui só pinta. Todo texto passa pelo JSX.
import type { ComponentChildren } from "preact";
import type { BarraSerie, ParSerie } from "@ciclo/core/evolucao-musculo";
import { fmt } from "../util.ts";
import "./grafico.css";
import "./pareadas.css";

const kgTxt = (n: number) => fmt(n, Number.isInteger(n) ? 0 : 1);
const valor = (b: BarraSerie) => `${kgTxt(b.kg)}×${b.reps}`;
const frase = (b: BarraSerie | null) => (b ? `${kgTxt(b.kg)} kg por ${b.reps}` : "sem série");

export function BarrasPareadas({ linhas, nome, rotuloAtual, rotuloAnterior, cabecalho }: {
  linhas: ParSerie[]; nome: string; rotuloAtual: string; /** sem treino anterior: só o último */ rotuloAnterior?: string; /** à direita da legenda (ex.: a tendência) */ cabecalho?: ComponentChildren;
}) {
  const comAnterior = !!rotuloAnterior;
  return <div class="gr-pa" role="group" aria-label={nome}>
    <p class="gr-pa-tit"><b>Último treino, série a série</b>{cabecalho}</p>
    <p class="gr-leg tiny"><span><i class="gr-lg s1" aria-hidden="true" />{rotuloAtual} (último)</span>{comAnterior && <span><i class="gr-lg s2" aria-hidden="true" />{rotuloAnterior} (anterior)</span>}<span>barra = carga × reps</span></p>
    <ol class="gr-pa-l">{linhas.map((l, i) => <li key={l.n} aria-label={`Série ${l.n}: ${frase(l.atual)}${comAnterior ? `; antes ${frase(l.anterior)}` : ""}`}>
      <span class="gr-pa-n num" aria-hidden="true">{l.n}</span>
      <span class="gr-pa-b" aria-hidden="true">
        {l.atual && <span class="gr-pa-s ult gr-x" style={`--p:${l.atual.pc}%;--d:${i * 40}ms`} />}
        {l.anterior && <span class="gr-pa-s ant gr-x" style={`--p:${l.anterior.pc}%;--d:${i * 40 + 20}ms`} />}</span>
      <span class="gr-pa-v num" aria-hidden="true"><b>{l.atual ? valor(l.atual) : "—"}</b>{comAnterior && <small>{l.anterior ? valor(l.anterior) : "—"}</small>}</span>
    </li>)}</ol>
  </div>;
}
