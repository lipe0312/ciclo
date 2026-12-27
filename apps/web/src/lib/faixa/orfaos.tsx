// #739 A pergunta dos registros que nasceram sem se saber de quem era o aparelho (ADR-0026): só quantidade e tipo, nunca o conteúdo,
// que pode ser de outra pessoa. "Enviar" dá a eles a conta atual; "Descartar" em 2 toques; sem resposta, ficam guardados.
import { useEffect } from "preact/hooks";
import { descartarOrfaos, enviarOrfaos, naoSaoMeus, orfaos } from "../api/index.ts";
import type { Q } from "../api/index.ts";
import { useDoisToques } from "../../screens/conta/dois-toques.tsx";
import { Botao } from "../ui/botao.tsx";
import { Cartao } from "../ui/cartao.tsx";
import { toast } from "../aviso/toast.tsx";
import { tipos } from "./descartar.tsx";
import "./orfaos.css";

const registros = (n: number) => `${n} ${n === 1 ? "registro" : "registros"}`;
/** Só estes têm nome na pergunta: o registro pode ser de outra pessoa, e o tipo do resto já contaria algo da saúde dela. */
const NEUTROS = ["comida", "água", "treino", "cardio", "check-in", "fechamento do dia"];
/** O texto da pergunta (puro). */
export function textoPergunta(qs: readonly Q[]): string {
  const um = qs.length === 1, t = tipos(qs), nomes = t.filter((x) => NEUTROS.includes(x));
  if (nomes.length < t.length) nomes.push("outros registros");
  return `${registros(qs.length)} ${um ? "feito" : "feitos"} neste aparelho antes de entrar (${nomes.join(", ")}). ${um ? "É seu?" : "São seus?"}`;
}

export function Pergunta({ dizer }: { dizer: (t: string) => void }) {
  const d = useDoisToques(), qs = orfaos(), texto = textoPergunta(qs), um = qs.length === 1;
  useEffect(() => { dizer(texto); }, [texto]);
  useEffect(() => { if (d.armado) dizer(`Toque de novo para descartar ${registros(qs.length)}`); }, [d.armado]);
  const enviar = () => {
    const n = enviarOrfaos(); // só se anuncia o que de fato vai
    if (n) dizer(navigator.onLine ? `Enviando ${registros(n)}` : `${registros(n)} ${n === 1 ? "sai" : "saem"} quando a rede voltar`);
  };
  const esconder = () => {
    const desfazer = naoSaoMeus();
    if (desfazer) toast("Pergunta escondida. Nada foi enviado nem apagado.", { tom: "info", acao: { rotulo: "Desfazer", fn: desfazer } });
  };
  return <section class="orfaos" aria-label="Registros esperando a sua resposta">
    <Cartao>
      <p>{texto}</p>
      <p class="small sub">Só envie se foi você que registrou: {um ? "ele entra" : "eles entram"} na sua conta. Descartar apaga de vez.</p>
      <div class="orfaos-acoes">
        <Botao v="pri" onClick={enviar}>Enviar</Botao>
        <Botao onClick={esconder}>{um ? "Não é meu" : "Não são meus"}</Botao>
        <Botao v="texto" cls={d.armado ? "armado" : undefined} onKeyDown={d.semRepeticao} onClick={() => { if (d.toque()) descartarOrfaos(); }}>{d.armado ? "Toque de novo" : "Descartar"}</Botao>
      </div>
    </Cartao>
  </section>;
}
