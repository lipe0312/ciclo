// Folhas da Semana, entrada leve (#543). O pacote inicial (Hoje, Treino) só precisa do rótulo do dia e do gancho de gravação; as folhas
// em si (trocar a geração, mover, falta, regenerar, empurrar) ficam em ./folhas-corpo.tsx e baixam no toque (e no ócio, via `folhasSemana`).
import { useEffect, useRef, useState } from "preact/hooks";
import { today } from "../../lib/store/index.ts";
import { closeSheet } from "../../lib/folha/index.tsx";
import { baixarNoToque } from "../../lib/tela-lenta/no-toque.ts";
import { DOW_NM, dowIdx } from "../../lib/util.ts";
import { getSemana } from "./estado.ts";
import type { Dia } from "./estado.ts";

export const diaCurto = (date: string) => `${DOW_NM[dowIdx(date)]} ${Number(date.slice(8, 10))}`;
export const aberto = (d: Dia) => ["hoje", "planejado", "folga", "livre"].includes(d.status) && d.date >= today;

/** Dias abertos para onde este dia pode ir (treino: qualquer outro dia aberto; dia livre: só os que têm treino). */
export function destinosDe(d: Dia): Dia[] {
  const treino = d.kind !== "folga";
  return (getSemana()?.days ?? []).filter((x) => x.date !== d.date && aberto(x) && (treino || x.kind !== "folga"));
}

/** Uma gravação por folha. Uma resposta atrasada nunca fecha a folha aberta em seguida. */
export function useGravarNaFolha() {
  const ativa = useRef(true);
  const emVoo = useRef(false);
  const [gravando, setGravando] = useState(false);
  useEffect(() => () => { ativa.current = false; }, []);
  const salvar = async (acao: () => Promise<boolean>) => {
    if (emVoo.current) return;
    emVoo.current = true; setGravando(true);
    try {
      if (await acao() && ativa.current) closeSheet();
    } finally {
      emVoo.current = false;
      if (ativa.current) setGravando(false);
    }
  };
  return { gravando, salvar };
}

const corpo = baixarNoToque(() => import("./folhas-corpo.tsx"));
/** Para o preload no ócio da casca (app.tsx): as folhas já estão no aparelho antes de o sinal cair. */
export const folhasSemana = { preload: corpo.preload };
export const abrirTrocar = (d: Dia, de?: Element) => corpo((m) => m.abrirTrocar(d, de));
export const abrirMover = (d: Dia, de?: Element) => corpo((m) => m.abrirMover(d, de));
export const abrirTrocarDia = (de?: Element) => corpo((m) => m.abrirTrocarDia(de));
export const abrirFalta = (d: Dia, de?: Element, aviso = false) => corpo((m) => m.abrirFalta(d, de, aviso));
export const abrirRegenerar = (de?: Element) => corpo((m) => m.abrirRegenerar(de));
export const abrirEmpurrar = (de?: Element) => corpo((m) => m.abrirEmpurrar(de));
