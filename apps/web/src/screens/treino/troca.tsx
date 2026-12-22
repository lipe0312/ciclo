// #74 Folha Trocar: só a mesma subparte; "outra parte do músculo" com aviso (a semana repõe).
// #125 a lista é a do banco fixo (C.alternativas), a mesma do Detalhe e do ciclo_treino_trocar, com o motivo de cada troca.
import { useState } from "preact/hooks";
import { C, S, commit } from "../../lib/store/index.ts";
import { EXB, activePlan, dayInput, gymById, mName, profileChanged } from "../../lib/store/regras.ts";
import { SheetHead, closeSheet } from "../../lib/folha/index.tsx";
import { Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { SemFoto } from "../../lib/sem-foto/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import "./folhas.css";

/** #74 `outra`: troca para outra parte do músculo. Só vale hoje (não fixa "sempre"); a semana repõe a parte que saiu. */
function pickSwap(idx: number, to: string, scope: "hoje" | "sempre", outra = false) {
  const plan = activePlan(), it = plan.items[idx], ex = EXB[to];
  if (scope === "sempre" && !outra) { S.profile.pinned[it.muscle] = to; profileChanged(); }
  const troca = () => { plan.items[idx] = { ...it, exerciseId: to, nm: ex.nm, kind: ex.kind, reps: ex.r, rest: ex.rest, alts: it.alts.filter((x) => x !== to).concat(it.exerciseId) }; };
  if (S.session && !S.session.finishedAt) troca();
  else if (outra) { troca(); S.ui.locked = true; S.ui.planSource = "manual"; } // outro músculo: o "fixar por músculo" não serve
  else { S.ui.swapsToday[it.muscle] = to; S.ui.locked = false; }
  closeSheet(); commit(); toast(scope === "sempre" ? "Trocado no plano (sempre)" : outra ? "Trocado só hoje · a semana repõe a parte que saiu" : "Trocado só hoje");
}
/** Bolinhas de eficiência (●●○) com o número escrito para leitor de tela. */
export const Bolinhas = ({ n }: { n: number }) => <span class="ef-dots" role="img" aria-label={`eficiência ${n} de 3`}>{[1, 2, 3].map((k) => <i key={k} class={k <= n ? "on" : ""} />)}</span>;
/** #429 Uma linha por alternativa e um só botão: "Hoje" ou "Sempre" vem do segmentado do topo. Bloqueio por dor vira dica e o botão explica ao toque. */
function AltItem({ a, idx, escopo, outra }: { a: C.Alternativa; idx: number; escopo: "hoje" | "sempre"; outra?: boolean }) {
  const e = a.ex, parte = C.partePrincipal(e);
  return <div class="alt" style={a.blockedByPain ? "opacity:.5" : ""}>
    <SemFoto />
    <div><h3>{e.nm}</h3><p class="tiny sub">{a.motivo}</p>
      <p class="tiny sub alt-meta">{a.familiar && <Dica estado="feito" as="span">você já faz</Dica>}{a.blockedByPain && <Dica estado="atencao" as="span">força região com dor</Dica>}<Bolinhas n={a.nota} />{parte ? <span>{C.parteCurta(parte)}</span> : null}<span>{e.r.join("–")} reps</span>{S.media[e.id] ? <span>você tem vídeo</span> : null}</p></div>
    <Botao v="pri" motivo={a.blockedByPain && "Há dor registrada nessa região: o Chat evita este exercício por enquanto."} data-uso="trocar_exercicio" onClick={() => pickSwap(idx, e.id, C.escopoDaTroca(escopo, !!outra), outra)}>Trocar</Botao>
  </div>;
}
export function Swap({ idx }: { idx: number }) {
  const [outra, setOutra] = useState(false), [escopo, setEscopo] = useState<"hoje" | "sempre">("hoje");
  const plan = activePlan(), it = plan.items[idx];
  if (!it) return null;
  const gym = gymById(S.session?.gymId ?? S.ui.gymId), nomeLugar = gym?.name ?? "peso corporal"; // #79 sem academia
  const alt = C.alternativas(it.exerciseId, dayInput());
  const parteNm = alt.parte ? C.SUB_MUSCLES[alt.parte].nm : mName(it.muscle);
  return <><SheetHead kicker={`Trocar · ${parteNm}`} title={it.nm} />
    {!outra && <><Seg cls="troca-escopo" label="Vale para" opts={[["hoje", "Só hoje"], ["sempre", "Sempre"]] as ["hoje" | "sempre", string][]} value={escopo} onPick={setEscopo} />
      <Dica estado="info" texto cls="dica-bloco">{escopo === "hoje" ? "Só neste treino: no próximo volta o de sempre." : `Vira o seu exercício de ${mName(it.muscle).toLowerCase()} nos próximos treinos.`}</Dica></>}
    <p class="small sub" style="margin:8px 0 6px">Mesma parte do músculo ({parteNm.toLowerCase()}), da melhor troca para baixo; o que você já faz sobe. Só aparelho de {nomeLugar}; dor e "nunca" já contam.</p>
    {alt.mesmaParte.length ? alt.mesmaParte.map((a) => <AltItem key={a.ex.id} a={a} idx={idx} escopo={escopo} />) : <p class="small" style="margin:10px 0">Sem outra opção para {parteNm.toLowerCase()} com os aparelhos de {nomeLugar}.</p>}
    {alt.outraParte.length > 0 && (!outra
      ? <button type="button" class="link44 alt-outra" aria-expanded={false} onClick={() => setOutra(true)}>Trocar por outra parte do músculo</button>
      : <><Dica estado="atencao" texto role="note" cls="dica-bloco">Isso não trabalha {parteNm.toLowerCase()}. A semana vai repor essa parte em outro dia, e a troca vale só hoje.</Dica>
        {alt.outraParte.map((a) => <AltItem key={a.ex.id} a={a} idx={idx} escopo="hoje" outra />)}</>)}
    {alt.semAparelho.length > 0 && <><Dica estado="atencao" cls="dica-bloco alt-sec">Sem aparelho em {nomeLugar}</Dica><ul class="small sub alt-falta">{alt.semAparelho.map((e) => <li key={e.id}>{e.nm}</li>)}</ul></>}</>;
}
