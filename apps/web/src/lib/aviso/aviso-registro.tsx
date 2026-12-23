// #668 Aviso leve de registro: algo que a pessoa talvez só não tenha anotado (dia planejado sem registro, lembretes do Diário). Cartão comum,
// ícone solto em tom neutro (sem alerta), título curto, uma linha de apoio e as respostas em texto, alinhadas à coluna do texto.
// Entra, sai e respeita "reduzir movimento" como a faixa (faixa-aviso.css). Aviso que importa (dor, IA expirada, sem rede) não usa isto.
//   <AvisoRegistro icone="cal" titulo="Ontem era Superior. Não deu?" apoio="…" respostas={[…]} dispensar={{ rotulo: "Dispensar", fn }} />
import { Icon } from "../ui/index.tsx";
import { Botao, BotaoIcone } from "../ui/botao.tsx";
import { Cartao } from "../ui/cartao.tsx";
import { useDispensa, type AcaoFaixa } from "./faixa-aviso.tsx";
import "./aviso-registro.css";

export interface PropsAvisoRegistro {
  /** id do <Icon> (Lucide): cal, book, dumb… */ icone: string;
  titulo: string; apoio: string;
  /** as respostas, na ordem; da 3ª em diante vira texto secundário */ respostas: AcaoFaixa[];
  /** o ×: `rotulo` é o nome acessível; `fn` grava a dispensa no toque. Sem ele o aviso fica até ser respondido. */ dispensar?: { rotulo: string; fn: () => void };
  cls?: string;
}

export function AvisoRegistro({ icone, titulo, apoio, respostas, dispensar, cls }: PropsAvisoRegistro) {
  const [raiz, fechar] = useDispensa(dispensar?.fn);
  return <div class="fav-w" ref={raiz}>
    <div class="fav-c"><Cartao cls={`avr${dispensar ? " avr-fecha" : ""}${cls ? ` ${cls}` : ""}`} role="status">
      <Icon id={icone} cls="avr-i" />
      <div class="avr-t"><p class="avr-tit">{titulo}</p><p class="avr-sub">{apoio}</p></div>
      <div class="avr-a">{respostas.map((a, i) => <Botao key={a.rotulo} v="texto" cls={i >= 2 ? "avr-sec" : undefined} href={a.href} onClick={a.onClick}>{a.rotulo}</Botao>)}</div>
      {dispensar && <BotaoIcone icone="x" cls="avr-x" rotulo={dispensar.rotulo} onClick={fechar} />}
    </Cartao></div>
  </div>;
}
