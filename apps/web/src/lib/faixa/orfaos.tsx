// #739 A pergunta dos registros que nasceram sem se saber de quem era o aparelho (ADR-0026): só quantidade e tipo, nunca o conteúdo,
// que pode ser de outra pessoa. "Enviar" dá a eles a conta atual; "Descartar" em 2 toques; sem resposta, ficam guardados.
import { useEffect } from "preact/hooks";
import { descartarOrfaos, enviarOrfaos, orfaos } from "../api/index.ts";
import type { Q } from "../api/index.ts";
import { useDoisToques } from "../../screens/conta/dois-toques.tsx";
import { Botao } from "../ui/botao.tsx";
import { Cartao } from "../ui/cartao.tsx";
import { tipos } from "./descartar.tsx";
import "./orfaos.css";

const registros = (n: number) => `${n} ${n === 1 ? "registro" : "registros"}`;
/** O texto da pergunta (puro). */
export function textoPergunta(qs: readonly Q[]): string {
  const um = qs.length === 1;
  return `${registros(qs.length)} ${um ? "feito" : "feitos"} neste aparelho antes de entrar (${tipos(qs).join(", ")}). ${um ? "É seu?" : "São seus?"}`;
}

export function Pergunta({ dizer }: { dizer: (t: string) => void }) {
  const d = useDoisToques(), qs = orfaos(), texto = textoPergunta(qs);
  useEffect(() => { dizer(texto); }, [texto]);
  useEffect(() => { if (d.armado) dizer(`Toque de novo para descartar ${registros(qs.length)}`); }, [d.armado]);
  return <section class="orfaos" aria-label="Registros esperando a sua resposta">
    <Cartao>
      <p>{texto}</p>
      <div class="orfaos-acoes">
        <Botao v="pri" onClick={() => { dizer(`Enviando ${registros(qs.length)}`); enviarOrfaos(); }}>Enviar</Botao>
        <Botao cls={d.armado ? "armado" : undefined} onKeyDown={d.semRepeticao} onClick={() => { if (d.toque()) descartarOrfaos(); }}>{d.armado ? "Toque de novo" : "Descartar"}</Botao>
      </div>
    </Cartao>
  </section>;
}
