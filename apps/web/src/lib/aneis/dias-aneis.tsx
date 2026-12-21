// #481 DiasAneis (D-06, peça nova, opção 2 aprovada): a faixa de anéis do Hoje em modo escolha, num cartão sólido com a
// contagem "N dias por semana". Mesmo `Anel` (raio 15, traço 5) e legenda única: escolhido = anel cheio no destaque com ✓,
// livre = anel vazio. Cada dia é um botão de 44 px ou mais com aria-pressed e o nome no aria-label. Serve aos Primeiros
// passos e ao Perfil · Sua semana.
//   <DiasAneis dias={["seg", "qua"]} onAlternar={(d) => …} falta={tentouSemDia} />
import * as C from "@ciclo/core";
import { Anel } from "./faixa.tsx";
import { Cartao } from "../ui/cartao.tsx";
import "./dias-aneis.css";

const NOMES: Record<string, [string, string]> = { seg: ["Segunda", "S"], ter: ["Terça", "T"], qua: ["Quarta", "Q"], qui: ["Quinta", "Q"], sex: ["Sexta", "S"], sab: ["Sábado", "S"], dom: ["Domingo", "D"] };

/** "4 dias por semana" / "1 dia por semana" / "Nenhum dia marcado". */
export const contaDias = (n: number) => (n ? `${n} ${n === 1 ? "dia" : "dias"} por semana` : "Nenhum dia marcado");

export function DiasAneis({ dias, onAlternar, falta, rotulo = "Dias que você costuma ir", ordem = C.DOWS }: {
  dias: readonly string[]; onAlternar: (dia: string) => void;
  /** tentou seguir sem nenhum dia: o cartão ganha o contorno de atenção */ falta?: boolean;
  rotulo?: string; ordem?: readonly string[];
}) {
  const n = ordem.filter((d) => dias.includes(d)).length;
  return <fieldset class={`dias-an${falta ? " falta" : ""}`}>
    <legend class="dias-an-rot">{rotulo}</legend>
    <Cartao cls="dias-an-c">
      <div class="dias-an-top"><span class="num dias-an-conta" aria-live="polite">{contaDias(n)}</span>
        <p class="fx-leg" aria-hidden="true"><span><Anel forma="cheio" tom="neutro" pct={100} cls="an-mini" />vou treinar</span><span><Anel forma="vazio" tom="neutro" pct={0} cls="an-mini" />livre</span></p></div>
      <div class="fx dias-an-fx" role="group" aria-label={rotulo}>{ordem.map((d) => {
        const on = dias.includes(d), [nm, ini] = NOMES[d] ?? [d, d.slice(0, 1).toUpperCase()];
        return <button type="button" key={d} class={`fx-d fx-esc${on ? " on" : ""}`} aria-pressed={on} aria-label={nm} onClick={() => onAlternar(d)}>
          <Anel forma={on ? "cheio" : "vazio"} tom="neutro" pct={on ? 100 : 0} /><span class="fx-l" aria-hidden="true">{ini}</span></button>;
      })}</div>
    </Cartao>
  </fieldset>;
}
