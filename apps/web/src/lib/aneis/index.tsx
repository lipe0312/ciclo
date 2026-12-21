// #405 Faixa de dias em anéis: o desenho (./faixa.tsx) baixa depois do primeiro desenho, fora do JS inicial (orçamento #64).
// Enquanto baixa, reserva a altura da faixa (sem salto de layout).
import type { FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";
import { getSemana } from "../../screens/semana/estado.ts";
import { Botao } from "../ui/botao.tsx";

let carregada: FunctionComponent | null = null;
export function FaixaAneis() {
  const [F, set] = useState<FunctionComponent | null>(() => carregada);
  const [erro, setErro] = useState(false);
  const baixar = () => { setErro(false); import("./faixa.tsx").then((m) => { carregada = m.FaixaAneis; set(() => m.FaixaAneis); }, () => setErro(true)); };
  useEffect(() => { if (!carregada) baixar(); }, []);
  if (!getSemana()) return null;
  if (F) return <F />;
  return erro ? <div class="fx fx-txt" role="status"><span class="small">Não deu para mostrar os dias da semana.</span><Botao onClick={baixar}>Tentar de novo</Botao></div>
    : <div class="fx fx-esq" aria-hidden="true" />;
}

/** #431 Anel medidor (caixas de métrica e "% do dia" da Hoje): ./medidor.tsx. */
export { AnelMedidor, type PropsMedidor } from "./medidor.tsx";
