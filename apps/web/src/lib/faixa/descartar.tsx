// #740 Desistir do que o servidor recusou: em 2 toques, ao lado do "tentar de novo" (./conexao.tsx). Baixa só quando há recusa.
import { descartarRecusados } from "../api/index.ts";
import { useDoisToques } from "../../screens/conta/dois-toques.tsx";

export function Descartar({ n }: { n: number }) {
  const d = useDoisToques();
  return <button type="button" class={`conexao descartar${d.armado ? " armado" : ""}`} aria-label={d.armado ? `Toque de novo para descartar ${n === 1 ? "1 registro recusado" : `${n} registros recusados`}` : "Descartar o que foi recusado"}
    onKeyDown={d.semRepeticao} onClick={() => { if (d.toque()) descartarRecusados(); }}><span aria-live="polite">{d.armado ? "toque de novo" : "descartar"}</span></button>;
}
