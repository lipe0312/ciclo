// #757 A lista do que não foi salvo: qual registro, quando e por quê (./nomes.ts, sem o conteúdo). Abre pelo "ver quais" ao lado do
// "tentar de novo"; baixa só quando há falha. Só o que é desta conta.
import { useEffect, useState } from "preact/hooks";
import * as C from "@ciclo/core";
import { destaConta, onQueue, parado, queue, tentarDeNovo } from "../api/index.ts";
import type { Q } from "../api/index.ts";
import { S } from "../store/index.ts";
import { closeSheet, openSheet, SheetHead } from "../folha/index.tsx";
import { toast } from "../aviso/toast.tsx";
import { Botao } from "../ui/botao.tsx";
import { Dica } from "../ui/dica.tsx";
import { motivoDaFalha, nomeDoRegistro, quandoFoi, serieDe, textoSerieRecusada } from "./nomes.ts";
import "./lista.css";

const exercicio = (id: string) => S.session?.plan?.items?.find((i: { exerciseId: string }) => i.exerciseId === id)?.nm ?? C.EXERCISE_BY_ID[id]?.nm;
const falhados = () => queue.filter((q) => (q.falha || parado(q)) && destaConta(q));

function Lista() {
  const [, set] = useState(0);
  useEffect(() => { const sai = onQueue(() => set((n) => n + 1)); return () => { sai(); }; }, []);
  const qs = falhados();
  return <>
    <SheetHead kicker="Envio" title="O que não foi salvo" />
    {qs.length ? <>
      <ul class="falhas">{qs.map((q, i) => <li key={q.chave ?? i}>
        <p class="falhas-nm"><b>{nomeDoRegistro(q, exercicio)}</b> <span class="small sub num">{quandoFoi(q.em)}</span></p>
        <Dica estado="atencao" texto>{motivoDaFalha(q, exercicio)}</Dica></li>)}</ul>
      <Botao v="pri" cheio onClick={() => { closeSheet(); void tentarDeNovo(); }}>Tentar de novo</Botao>
    </> : <Dica estado="feito" texto role="status">Nada ficou para trás.</Dica>}
  </>;
}
export const abrirLista = (de?: Element | null) => openSheet(() => <Lista />, undefined, { de });

/** Série que acabou de ser recusada pela fila: o aviso diz qual, no lugar da frase geral. `ditas` guarda as já avisadas. */
export function avisarSeries(ditas: Set<Q>) {
  for (const q of falhados()) {
    const s = q.falha && q.method === "POST" ? serieDe(q, exercicio) : null;
    if (s && !ditas.has(q)) { ditas.add(q); toast(textoSerieRecusada(s, q.falha), "erro"); }
  }
}
