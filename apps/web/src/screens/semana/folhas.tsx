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
/** Para o preload da casca (app.tsx): as folhas já estão no aparelho antes de o sinal cair. */
export const folhasSemana = { preload: corpo.preload };
/** A folha só abre se a pessoa ainda está onde tocou: o módulo pode chegar depois de ela sair da tela (nada abre por cima de outra). */
const noToque = (abrir: (m: typeof import("./folhas-corpo.tsx")) => void) => { const rota = location.hash; corpo((m) => { if (location.hash === rota) abrir(m); }); };
export const abrirTrocar = (d: Dia, de?: Element) => noToque((m) => m.abrirTrocar(d, de));
export const abrirMover = (d: Dia, de?: Element) => noToque((m) => m.abrirMover(d, de));
export const abrirTrocarDia = (de?: Element) => noToque((m) => m.abrirTrocarDia(de));
export const abrirFalta = (d: Dia, de?: Element, aviso = false) => noToque((m) => m.abrirFalta(d, de, aviso));
export const abrirRegenerar = (de?: Element) => noToque((m) => m.abrirRegenerar(de));
export const abrirEmpurrar = (de?: Element) => noToque((m) => m.abrirEmpurrar(de));
