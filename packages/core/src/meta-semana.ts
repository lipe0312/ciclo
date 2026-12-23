// #667 A META da semana (o que a tela mostra) separada do ALVO (o que a ciência recomenda por músculo).
// - Alvo: weeklyTargets + progressão + deload. Orienta o gerador, a progressão, o "adiantar" e o compensatório. Nada aqui o muda.
// - Meta: o que a semana gerada entrega dentro do alvo (dias × minutos × aparelhos). Só serve para medir progresso: o gerador
//   nunca a lê, então não há círculo (meta menor não encolhe o treino).
// A meta nasce com a semana e fica guardada nela: falta, folga, extra, troca e edição não mexem; só "regenerar" a refaz.
import { MUSCLE_IDS } from "./catalog.ts";
import type { MuscleId } from "./catalog.ts";
import { equipamentoDoDia } from "./equipamentos.ts";
import { candidates, capDeSeries } from "./plan-day.ts";
import { sum } from "./semana-base.ts";
import type { Sets, WeekDay, WeekInput, WeekPlan } from "./semana.ts";

/** O que abre espaço para mais volume, quando a rotina leva menos que o alvo. */
export type AjudaMeta = "tempo" | "minutos" | "dia" | "aparelho";
export interface MetaSemana {
  /** séries por músculo que a semana pede (nunca acima do alvo) */
  series: Record<MuscleId, number>;
  /** a partir de que dia o planejado conta (a 1ª semana da pessoa começa no dia em que ela chegou) */
  desde: string;
  /** null = a rotina leva o recomendado (ou não há o que sugerir) */
  ajuda: AjudaMeta | null;
}
type Entrada = Pick<WeekInput, "weekStart" | "today" | "sets" | "attendance" | "targets" | "profile">;

/** Abaixo desta fração do alvo, a semana diz o que ajuda (acima disso, a diferença é arredondamento). */
export const META_QUASE_ALVO = 0.9;
/** A partir desta fração do tempo ocupada, quem limita é o tempo. */
const TEMPO_CHEIO = 0.9;
const n = (v?: number) => v ?? 0;

/** Feito no dia: séries registradas ou, no "treinei" sem registro, o planejado (a mesma conta da semana). */
const feitoNoDia = (inp: Entrada, d: WeekDay): Sets =>
  sum(inp.sets[d.date]) > 0 ? inp.sets[d.date] : inp.attendance[d.date] === "fui" ? d.plan?.perMuscle ?? {} : {};

/** Cada dia de treino entra com o feito + o que faltou do planejado, sem passar do tamanho do treino (falta não baixa a meta, troca
 *  não a aumenta). Extra e folga não pedem nada. Antes de `desde` só conta o que foi feito. */
function pedidoDaSemana(inp: Entrada, plan: Pick<WeekPlan, "days">, desde: string): Record<MuscleId, number> {
  const out = Object.fromEntries(MUSCLE_IDS.map((m) => [m, 0])) as Record<MuscleId, number>;
  for (const d of plan.days) {
    if (d.kind !== "treino") continue;
    const feito = feitoNoDia(inp, d), previsto: Sets = d.date >= desde ? d.plan?.perMuscle ?? {} : {};
    let cabe = Math.max(0, sum(previsto) - sum(feito));
    for (const m of MUSCLE_IDS) {
      const falta = Math.min(cabe, Math.max(0, n(previsto[m]) - n(feito[m])));
      cabe -= falta;
      out[m] += n(feito[m]) + falta;
    }
  }
  return out;
}

/** A meta de uma semana já montada. O que já foi feito nunca some da conta, então o progresso não cai quando a meta é calculada. */
export function metaDaSemana(inp: Entrada, plan: Pick<WeekPlan, "days">, desde = inp.weekStart): MetaSemana {
  const semana = pedidoDaSemana(inp, plan, inp.weekStart);
  let pedido = desde > inp.weekStart ? pedidoDaSemana(inp, plan, desde) : semana;
  if (!sum(pedido)) pedido = semana; // chegou depois do último treino da semana: mostra a meta da rotina
  const feito: Sets = {};
  for (const d of plan.days) for (const m of MUSCLE_IDS) feito[m] = n(feito[m]) + n(feitoNoDia(inp, d)[m]);
  const series = Object.fromEntries(MUSCLE_IDS.map((m) => [m, Math.min(n(inp.targets[m]), Math.max(pedido[m], n(feito[m])))])) as Record<MuscleId, number>;
  return { series, desde, ajuda: ajudaDe(inp, plan, semana) };
}

function ajudaDe(inp: Entrada, plan: Pick<WeekPlan, "days">, semana: Record<MuscleId, number>): AjudaMeta | null {
  const cabe = MUSCLE_IDS.reduce((a, m) => a + Math.min(n(inp.targets[m]), semana[m]), 0);
  if (!cabe || cabe >= sum(inp.targets) * META_QUASE_ALVO) return null;
  const dias = plan.days.filter((d) => d.kind === "treino"), treinos = dias.length;
  const equipment = [...new Set(dias.flatMap((d) => equipamentoDoDia(inp.profile, d.gymId)))];
  const faltam = MUSCLE_IDS.filter((m) => semana[m] < n(inp.targets[m]));
  const temOpcao = (m: MuscleId) => candidates(m, { equipment, avoid: inp.profile.avoid }).length > 0;
  // o tempo só é o limite se algum músculo que dá para treinar ficou abaixo do alvo por falta dele
  if (sum(semana) >= treinos * capDeSeries(inp.profile.minutes) * TEMPO_CHEIO && faltam.some(temOpcao)) return treinos < 7 ? "tempo" : "minutos";
  if (inp.profile.pains?.length) return null; // com dor marcada, o app não sugere mais volume
  if (faltam.some((m) => !temOpcao(m))) return "aparelho";
  return treinos < 7 ? "dia" : null;
}

/** Guarda a meta na semana nova. Ela nasce uma vez e segue a da versão `antes` (guardada sem meta: a que aquela versão pedia);
 *  `refazer` (regenerar) a calcula de novo.
 *  `primeira`: 1ª semana da pessoa no app; os dias antes de ela chegar não contam como falta. */
export function comMeta(inp: Entrada, plan: WeekPlan, antes?: Pick<WeekPlan, "days" | "meta"> | null, o: { refazer?: boolean; primeira?: boolean } = {}): WeekPlan {
  if (antes && !o.refazer) return { ...plan, meta: antes.meta ?? metaDaSemana(inp, antes) };
  return { ...plan, meta: metaDaSemana(inp, plan, antes?.meta?.desde ?? (o.primeira ? inp.today : inp.weekStart)) };
}

const AJUDA: Record<AjudaMeta, string> = {
  tempo: "ter mais um dia ou mais minutos por treino",
  minutos: "ter mais minutos por treino",
  dia: "ter mais um dia de treino",
  aparelho: "marcar outros aparelhos que você tenha",
};
/** Uma frase, sem culpa: a meta é a que cabe, e o que ajuda se a pessoa quiser mais. null = nada a dizer. */
export function fraseDaMeta(meta: Pick<MetaSemana, "ajuda" | "series"> | null | undefined): string | null {
  const total = sum(meta?.series);
  return meta?.ajuda && total ? `Sua meta de ${total} séries é a que cabe na sua semana; para ir além, ajuda ${AJUDA[meta.ajuda]}.` : null;
}
