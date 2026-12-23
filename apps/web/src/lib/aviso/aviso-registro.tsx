// #668 Aviso leve de registro: algo que a pessoa talvez só não tenha anotado (dia planejado sem registro, lembretes do Diário). Cartão comum,
// ícone solto em tom neutro (sem alerta), título curto, uma linha de apoio e as respostas em texto, alinhadas à coluna do texto.
// Entra, sai e respeita "reduzir movimento" como a faixa (faixa-aviso.css). Aviso que importa (dor, IA expirada, sem rede) não usa isto.
// Resposta que devolve uma Promise grava no servidor: as respostas travam até ela voltar (false = não gravou, reabilita na hora).
//   <AvisoRegistro icone="cal" titulo="Ontem era Superior. Não deu?" apoio="…" respostas={[…]} dispensar={{ rotulo: "Dispensar", fn }} />
import { useRef, useState } from "preact/hooks";
import { Icon } from "../ui/index.tsx";
import { Botao, BotaoIcone } from "../ui/botao.tsx";
import { Cartao } from "../ui/cartao.tsx";
import { useDispensa, type AcaoFaixa } from "./faixa-aviso.tsx";
import "./aviso-registro.css";

/** Depois de gravar, o cartão troca de dia (ou outro aparece) com o botão no mesmo lugar: por este tempo, toque nenhum responde. */
export const ARMAR_MS = 500;
let gravouEm = 0;

export interface PropsAvisoRegistro {
  /** id do <Icon> (Lucide): cal, book, dumb… */ icone: string;
  titulo: string; apoio: string;
  /** de que registro o cartão fala (o dia, o link): toque que começou noutro não vale. Padrão: o título. */ chave?: string;
  /** as respostas, na ordem; da 3ª em diante vira texto secundário */ respostas: (Omit<AcaoFaixa, "onClick"> & { onClick?: () => unknown })[];
  /** o ×: `rotulo` é o nome acessível; `fn` grava a dispensa no toque. Sem ele o aviso fica até ser respondido. */ dispensar?: { rotulo: string; fn: () => void };
  cls?: string;
}

export function AvisoRegistro({ icone, titulo, apoio, chave = titulo, respostas, dispensar, cls }: PropsAvisoRegistro) {
  const [raiz, fechar] = useDispensa(dispensar?.fn);
  const [gravando, setGravando] = useState<string | null>(null);
  const emVoo = useRef(false), tocouEm = useRef<string | null>(null);
  const tocar = async (e: Event, a: PropsAvisoRegistro["respostas"][number]) => {
    const inicio = tocouEm.current; tocouEm.current = null;
    if (emVoo.current || Date.now() - gravouEm < ARMAR_MS || (inicio != null && inicio !== chave)) return e.preventDefault();
    const r = a.onClick?.() as PromiseLike<unknown> | undefined;
    if (typeof r?.then !== "function") return;
    emVoo.current = true; setGravando(a.rotulo);
    let gravou: unknown = false;
    try { gravou = await r; } finally {
      if (gravou !== false) gravouEm = Date.now();
      emVoo.current = false; setGravando(null);
    }
  };
  return <div class="fav-w" ref={raiz}>
    <div class="fav-c"><Cartao cls={`avr${dispensar ? " avr-fecha" : ""}${cls ? ` ${cls}` : ""}`} role="status">
      <Icon id={icone} cls="avr-i" />
      <div class="avr-t"><p class="avr-tit">{titulo}</p>
        <p class={`avr-sub${gravando ? " avr-ocupado" : ""}`}><span>{apoio}</span>{gravando && <span class="avr-grav">Gravando…</span>}</p></div>
      <div class="avr-a">{respostas.map((a, i) => <Botao key={a.rotulo} v="texto" cls={i >= 2 ? "avr-sec" : undefined} href={a.href}
        carregando={gravando === a.rotulo} disabled={!!gravando} onPointerDown={() => { tocouEm.current = chave; }} onClick={(e: Event) => void tocar(e, a)}>{a.rotulo}</Botao>)}</div>
      {dispensar && <BotaoIcone icone="x" cls="avr-x" rotulo={dispensar.rotulo} onClick={fechar} />}
    </Cartao></div>
  </div>;
}
