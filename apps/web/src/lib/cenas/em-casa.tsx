// #654 Cena "Em casa": o lugar escolhido acende e o cartão de um exercício se adapta a ele (nomes e faixas do catálogo).
import { Cartao } from "../ui/cartao.tsx";
import { Dica } from "../ui/dica.tsx";
import { Icon } from "../ui/index.tsx";
import { Cena, em, type PropsCena } from "./cena.tsx";
import { dadosLugar, juntar, TEMPO } from "./dados.ts";

const T = TEMPO.casa;
// traços de public/img/ap/lugar-*.svg, aqui inline para seguirem a cor do tema
const DESENHO = {
  casa: "M24 58L80 14L136 58M36 50V104H124V50M68 104V70H92V104M98 62H112V76H98Z",
  academia: "M30 22V98M14 34V86M14 60H30M130 22V98M146 34V86M130 60H146M30 60H130M12 108H148",
};

function Lugar({ tipo, nome, on }: { tipo: "casa" | "academia"; nome: string; on: boolean }) {
  return <li class={`cn-lugar${on ? " on" : ""}`}>
    {on && <span class="cn-anel cn-a cn-surge" style={em(T.lugar)} />}
    <svg viewBox="0 0 160 120" focusable="false"><path d={DESENHO[tipo]} /></svg>
    <span class="cn-lugar-nm">{nome}{on && <span class="cn-a cn-estala" style={em(T.lugar)}><Icon id="check" /></span>}</span>
  </li>;
}

export function CenaEmCasa({ lugares, equipamentos, onFim, onFrase, onRever }: PropsCena & { lugares?: readonly string[]; equipamentos?: readonly string[] }) {
  const d = dadosLugar(lugares, equipamentos);
  const onde = d.casa ? "em casa" : "na academia";
  const lista = d.mais ? d.itens.join(", ") : juntar(d.itens);
  const com = !d.casa ? "com os aparelhos de lá" : !d.itens.length ? "só com o peso do corpo" : `com ${lista.toLowerCase()}${d.mais ? ` e mais ${d.mais}` : ""}`;
  const resultado = d.mudou ? `${d.antes.toLowerCase()} dá lugar a ${d.depois.toLowerCase()}` : `${d.depois.toLowerCase()} já serve`;
  return <Cena id="em-casa" nome="do lugar de treino" onFim={onFim} onFrase={onFrase} onRever={onRever} frase={`${d.exemplo ? "Exemplo: treino" : "Treino"} ${onde}, ${com}: ${resultado}.`}>
    <p class="kicker">{d.exemplo ? "Exemplo · onde você treina" : "Onde você treina"}</p>
    <div class="cn-grupo">
      <ul class="cn-lugares"><Lugar tipo="casa" nome="Casa" on={d.casa} /><Lugar tipo="academia" nome="Academia" on={d.academia} /></ul>
      <p class="small cn-com cn-a cn-sobe" style={em(T.equipamento)}>
        {!d.casa ? <span class="sub">Com os aparelhos da academia.</span>
          : <><span class="sub">Com o que você tem:</span> {lista || "só o peso do corpo"}{d.mais > 0 && <> <span class="cn-mais">e mais {d.mais}</span></>}</>}
      </p>
      <div class="cn-a cn-surge">
        <Cartao vidro cls={`cn-cartao${d.mudou ? " cn-a cn-aperta" : ""}`} style={em(T.troca)}>
          <div class="cn-cab"><span class="kicker">Peito · {onde}</span><span class="cn-a cn-estala" style={em(T.adaptado)}><Dica estado="feito">{d.mudou ? "Adaptado" : "Já serve"}</Dica></span></div>
          <div class="cn-troca">
            {d.mudou && <b class="cn-velho cn-a cn-sai-cima" style={em(T.troca)}>{d.antes}</b>}
            <b class={d.mudou ? "cn-a cn-de-baixo" : undefined} style={d.mudou ? em(T.troca) : undefined}>{d.depois}</b>
          </div>
          <p class={`small sub num${d.mudou ? " cn-a cn-surge" : ""}`} style={d.mudou ? em(T.troca) : undefined}>3 séries de {d.reps[0]} a {d.reps[1]} repetições</p>
        </Cartao>
      </div>
    </div>
  </Cena>;
}
