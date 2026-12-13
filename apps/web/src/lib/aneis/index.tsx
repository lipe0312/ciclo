// #405 Faixa de dias em anéis: o desenho (./faixa.tsx) baixa depois do primeiro desenho, fora do JS inicial (orçamento #64).
// Enquanto baixa, reserva a altura da faixa (sem salto de layout).
import type { FunctionComponent } from "preact";
import { useEffect, useState } from "preact/hooks";
import { getSemana } from "../../screens/semana/estado.ts";

let carregada: FunctionComponent | null = null;
export function FaixaAneis() {
  const [F, set] = useState<FunctionComponent | null>(() => carregada);
  useEffect(() => { if (!carregada) import("./faixa.tsx").then((m) => { carregada = m.FaixaAneis; set(() => m.FaixaAneis); }, () => {}); }, []);
  if (!getSemana()) return null;
  return F ? <F /> : <div class="fx fx-esq" aria-hidden="true" />;
}
