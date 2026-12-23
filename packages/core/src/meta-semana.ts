// #667 A META da semana (o que a tela mostra) separada do ALVO (o que a ciência recomenda por músculo).
// - Alvo: weeklyTargets + progressão + deload. Orienta o gerador, a progressão, o "adiantar" e o compensatório. Nada aqui o muda.
// - Meta: o que a semana gerada entrega dentro do alvo (dias × minutos × aparelhos). Só serve para medir progresso: o gerador
//   nunca a lê, então não há círculo (meta menor não encolhe o treino).
// A meta nasce com a semana e fica guardada nela. Falta, folga e treino extra não mexem; trocar o CONTEÚDO (outro, gerar, mover, empurrar,
// treino salvo pela IA ou editado) e regenerar a refazem, para quem cumpre a semana nova chegar a 100%.
import { MUSCLE_IDS } from "./catalog.ts";
import type { MuscleId } from "./catalog.ts";
import { equipamentoDoDia } from "./equipamentos.ts";
import { candidates, capDeSeries } from "./plan-day.ts";
import { isClosed, sum } from "./semana-base.ts";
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

/** O que a semana entrega dentro do alvo: o feito + o planejado dos dias ainda abertos (sem os de `fora`). Extra só conta feito. */
function entrega(inp: Entrada, plan: Pick<WeekPlan, "days">, fora: readonly string[] = []): Record<MuscleId, number> {
  const s: Sets = {};
  for (const d of plan.days) {
    const feito = feitoNoDia(inp, d), previsto: Sets = d.kind === "treino" && !isClosed(d.date, inp) && !fora.includes(d.date) ? d.plan?.perMuscle ?? {} : {};
    for (const m of MUSCLE_IDS) s[m] = n(s[m]) + n(feito[m]) + n(previsto[m]);
  }
  return Object.fromEntries(MUSCLE_IDS.map((m) => [m, Math.min(n(inp.targets[m]), n(s[m]))])) as Record<MuscleId, number>;
}

/** A meta depois de mudar a semana: o tamanho acompanha o que mudou no planejado e a divisão por músculo passa a ser a da semana nova.
 *  O que faltou de dias perdidos continua contando uma vez só. Dia a mais (gerar num dia livre) preenche o que faltava, sem subir a meta;
 *  na rotina nova (regenerar) ele sobe. */
function refazer(inp: Entrada, plan: WeekPlan, antes: Pick<WeekPlan, "days">, meta: Record<MuscleId, number>, mudou: MudancaMeta): Record<MuscleId, number> {
  const treinos = (p: Pick<WeekPlan, "days">) => p.days.filter((d) => d.kind === "treino").map((d) => d.date);
  const de = treinos(antes), para = treinos(plan), novos = para.length > de.length ? para.filter((d) => !de.includes(d)) : [];
  const velha = entrega(inp, antes), nova = entrega(inp, plan), aMais = sum(nova) - sum(entrega(inp, plan, novos));
  // saldo > 0: séries de dias perdidos (ou de folga); < 0: planejado que nunca contou na meta (extra, dia a mais)
  const saldo = sum(meta) - sum(velha), cobre = Math.min(aMais, Math.max(0, saldo));
  // dia novo cobre o perdido; sobra menor que meio treino é diferença de tamanho entre os dois, não outro dia perdido
  const sobra = saldo - cobre, perdido = novos.length && sobra > 0 && sobra < aMais / novos.length / 2 ? 0 : sobra;
  let total = perdido - (mudou === "conteudo" ? aMais - cobre : 0);
  const out = { ...nova }, feito = entrega(inp, { days: plan.days.map((d) => ({ ...d, plan: inp.attendance[d.date] === "fui" ? d.plan : null })) });
  // falta do que já passou: volta nos músculos em que ela estava
  for (const m of MUSCLE_IDS) if (total > 0) { const x = Math.min(total, Math.max(0, meta[m] - velha[m]), n(inp.targets[m]) - out[m]); out[m] += x; total -= x; }
  // planejado maior que a meta (extra, dia a mais): sai de quem mais passou da meta de antes; nunca do que já foi feito
  for (; total < 0; total++) {
    const m = MUSCLE_IDS.filter((x) => out[x] > feito[x]).sort((a, b) => Math.max(0, out[b] - meta[b]) - Math.max(0, out[a] - meta[a]) || out[b] - out[a])[0];
    if (!m) break;
    out[m]--;
  }
  return out;
}

/** `conteudo`: a pessoa (ou a IA, por ela) trocou o treino de um dia · `rotina`: regenerou a semana. */
export type MudancaMeta = "conteudo" | "rotina";
/** Guarda a meta na semana nova: segue a da versão `antes` (guardada sem meta: a que aquela versão pedia) ou, se algo `mudou`, refaz.
 *  `primeira`: 1ª semana da pessoa no app; os dias antes de ela chegar não contam como falta. */
export function comMeta(inp: Entrada, plan: WeekPlan, antes?: Pick<WeekPlan, "days" | "meta"> | null, o: { mudou?: MudancaMeta; primeira?: boolean } = {}): WeekPlan {
  if (!antes) return { ...plan, meta: metaDaSemana(inp, plan, o.primeira ? inp.today : inp.weekStart) };
  const meta = antes.meta ?? metaDaSemana(inp, antes);
  if (!o.mudou) return { ...plan, meta };
  const base = metaDaSemana(inp, plan, meta.desde);
  // chegou depois do último treino da semana: não havia o que cobrar, a meta é a da semana nova
  if (!sum(pedidoDaSemana(inp, antes, meta.desde))) return { ...plan, meta: base };
  return { ...plan, meta: { ...base, series: refazer(inp, plan, antes, meta.series, o.mudou) } };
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
