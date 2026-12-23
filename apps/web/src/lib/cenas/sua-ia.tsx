// #654 Cena "Sua IA": um exemplo de conversa com a IA da própria pessoa e o treino de hoje encolhendo de 60 para 30 min.
// Não diz que há IA conectada nem cita fornecedor; texto sempre por JSX.
import { Cartao } from "../ui/cartao.tsx";
import { Dica } from "../ui/dica.tsx";
import "../conversa/conversa.css";
import { Cena, em, type PropsCena } from "./cena.tsx";
import { TEMPO } from "./dados.ts";

const T = TEMPO.ia;
const PARTES = 6, FICAM = 3;

export function CenaSuaIa({ onFim }: PropsCena) {
  return <Cena id="sua-ia" onFim={onFim}
    frase="Exemplo com a sua própria IA: você escreve que hoje só tem 30 minutos, ela responde e o treino de hoje passa de 60 para 30 minutos, marcado como ajustado.">
    <p class="kicker">Exemplo com a sua IA</p>
    <div class="cn-conversa">
      <div class="cv-eu cn-a cn-sobe" style={em(T.eu)}><div class="cv-eu-b">Hoje só tenho 30 min</div></div>
      <div class="cn-ia">
        <span class="tiny sub cn-a cn-surge" style={em(T.digitando)}>Sua IA</span>
        <div class="cn-resp">
          <span class="cv-balao cn-digitando" style={{ ...em(T.digitando), "--dur": `${T.resposta - T.digitando}ms` }}><i /><i /><i /></span>
          <div class="cv-balao cn-a cn-sobe" style={em(T.resposta)}>Feito, encurtei para 30 min.</div>
        </div>
      </div>
    </div>
    <div class="cn-base cn-a cn-surge">
      <Cartao vidro cls="cn-cartao cn-a cn-aperta" style={em(T.troca)}>
        <div class="cn-cab"><b>Treino de hoje</b><span class="cn-a cn-estala" style={em(T.ajustado)}><Dica estado="feito">Ajustado</Dica></span></div>
        <div class="cn-tempo">
          <span class="cn-rolo big num">
            <span class="cn-velho cn-a cn-sai-cima" style={em(T.troca)}>60</span>
            <span class="cn-a cn-de-baixo" style={em(T.troca)}>30</span>
          </span>
          <span class="cn-un">min</span>
          <span class="tiny sub num cn-antes cn-a cn-surge" style={em(T.ajustado)}>antes, 60 min</span>
        </div>
        <div class="cn-partes">{Array.from({ length: PARTES }, (_, i) => <span key={i} class={i < FICAM ? "fica" : "sai"}>
          {i >= FICAM && <i class="cn-a cn-sai" style={em(T.troca + (PARTES - 1 - i) * 60)} />}</span>)}</div>
        <p class="small sub cn-a cn-surge" style={em(T.ajustado)}>Ficam supino, remada e agachamento.</p>
      </Cartao>
    </div>
  </Cena>;
}
