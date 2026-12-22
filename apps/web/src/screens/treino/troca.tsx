// #74 Folha Trocar: só a mesma subparte; "outra parte do músculo" com aviso (a semana repõe).
// #125 a lista é a do banco fixo (C.alternativas), a mesma do Detalhe e do ciclo_treino_trocar, com o motivo de cada troca.
// #636 vale também com o treino rodando (regra no core: `trocarNaSessao`), com o que a pessoa já fez primeiro.
import { useState } from "preact/hooks";
import { trocarNaSessao } from "@ciclo/core/sessao-dia";
import { C, S, commit } from "../../lib/store/index.ts";
import { EXB, activePlan, dayInput, gymById, jaFeitos, mName, profileChanged } from "../../lib/store/regras.ts";
import { send } from "../../lib/api/index.ts";
import { SheetHead, closeSheet } from "../../lib/folha/index.tsx";
import { Icon, Seg, toast } from "../../lib/ui/index.tsx";
import { Dica } from "../../lib/ui/dica.tsx";
import { SemFoto } from "../../lib/sem-foto/index.tsx";
import { Botao } from "../../lib/ui/botao.tsx";
import "./folhas.css";
import { goEx, loadRefs, running } from "./sessao.ts";
import { desfazerNaoFiz } from "./sessao-tirar.ts";

/** #636 A troca na sessão aberta: aplica a regra do core, leva para o exercício novo e guarda o plano no servidor. */
function trocarNoTreino(idx: number, novo: C.PlanItem): boolean {
  const s = S.session, velho = s.plan.items[idx].exerciseId;
  s.plan.doDia ??= S.ui.treinoVisto ?? C.assinaturaTreino(s.plan); // #122 sem isto o treino do dia desfaria a troca
  const r = trocarNaSessao(s, idx, novo);
  if (!r) return false;
  if (s.skipped[velho]) desfazerNaoFiz(velho);
  S.session = r.sessao;
  if (location.hash.startsWith("#treino/ativo/")) goEx(r.idx);
  void send("PUT", `/api/sessions/${encodeURIComponent(s.id)}/plan`, { plan: r.sessao.plan })
    .catch(() => toast("A troca não foi salva no servidor: vale só neste aparelho", "erro"));
  void loadRefs(); // o "último treino" do exercício novo
  return true;
}
/** #74 `outra`: troca para outra parte do músculo. Só vale hoje (não fixa "sempre"); a semana repõe a parte que saiu. */
function pickSwap(idx: number, to: string, scope: "hoje" | "sempre", outra = false) {
  const plan = activePlan(), it = plan.items[idx], ex = EXB[to];
  const { personalizado: _p, manual: _m, ...base } = it;
  const novo: C.PlanItem = { ...base, exerciseId: to, nm: ex.nm, muscle: ex.m, kind: ex.kind, reps: ex.r, rest: ex.rest, alts: it.alts?.filter((x) => x !== to).concat(it.exerciseId) ?? [it.exerciseId] };
  const troca = () => { plan.items[idx] = novo; };
  if (running() && !trocarNoTreino(idx, novo)) return toast("Este exercício já está completo");
  if (scope === "sempre" && !outra) { S.profile.pinned[it.muscle] = to; profileChanged(); } // #636 só fixa o que valeu
  if (!running()) {
    if (outra) { troca(); S.ui.locked = true; S.ui.planSource = "manual"; } // outro músculo: o "fixar por músculo" não serve
    else { S.ui.swapsToday[it.muscle] = to; S.ui.locked = false; }
  }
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
  const logs = running() ? S.session.logs[it.exerciseId] ?? [] : [];
  if (running() && (it as C.PlanItem & { trocado?: boolean }).trocado || logs.length >= it.sets && logs.every((l: { done: boolean }) => l.done))
    return <><SheetHead kicker="Trocar" title={it.nm} /><Dica estado="feito" texto role="status" cls="dica-bloco">Este exercício já está completo hoje.</Dica></>;
  const gym = gymById(S.session?.gymId ?? S.ui.gymId), nomeLugar = gym?.name ?? "peso corporal"; // #79 sem academia
  const alt = C.opcoesDeTroca(it, { noPlano: plan.items.map((x) => x.exerciseId), feitos: jaFeitos() }, dayInput({ ...S.ui, gymId: (running() ? S.session.gymId : null) ?? S.ui.gymId }));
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
