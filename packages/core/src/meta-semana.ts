// #667 A META da semana (o que a tela mostra) separada do ALVO (o que a ciência recomenda por músculo).
// - Alvo: weeklyTargets + progressão + deload. Orienta o gerador, a progressão, o "adiantar" e o compensatório. Nada aqui o muda.
// - Meta: o que a semana gerada entrega dentro do alvo (dias × minutos × aparelhos). Só serve para medir progresso: o gerador
//   nunca a lê, então não há círculo (meta menor não encolhe o treino).
// A meta sai sempre da semana de agora (dias da rotina × o que cada dia pede), nunca de uma conta sobre a meta de antes: regenerar dá o
// mesmo número qualquer que seja o caminho. Falta, folga e treino extra não mexem na guardada; trocar o CONTEÚDO (outro, gerar, mover,
// empurrar, treino salvo pela IA ou editado), regenerar ou mudar a rotina (dias, minutos, aparelhos, prioridades) a refazem.
import { MUSCULOS_DO_PLANO } from "./catalog.ts";
import type { MuscleId } from "./catalog.ts";
import { equipamentoDoDia } from "./equipamentos.ts";
import { candidates, capDeSeries } from "./plan-day.ts";
import { creditoDoDia, isClosed, sum, trainingDows } from "./semana-base.ts";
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
  /** treinos que a pessoa trocou por folga: seguem na conta, uma vez cada, enquanto a semana tiver menos dias que a rotina */
  folgas?: Sets[];
  /** assinatura da rotina em que a meta foi feita (dias, minutos, aparelhos, prioridades e alvo); mudou, a meta é refeita */
  rotina?: string;
}
type Entrada = Pick<WeekInput, "weekStart" | "today" | "sets" | "attendance" | "targets" | "profile" | "overrides" | "marcouTreinei">;

/** Abaixo desta fração do alvo, a semana diz o que ajuda (acima disso, a diferença é arredondamento). */
export const META_QUASE_ALVO = 0.9;
/** A partir desta fração do tempo ocupada, quem limita é o tempo. */
const TEMPO_CHEIO = 0.9;
const n = (v?: number) => v ?? 0;
/** #692 Só os músculos do plano: série de antebraço não ocupa o lugar de outra na meta. */
const noPlano = (s: Sets | null | undefined): Sets => Object.fromEntries(MUSCULOS_DO_PLANO.filter((m) => n(s?.[m]) > 0).map((m) => [m, s![m]]));

/** Feito no dia: séries registradas ou, no "treinei" sem registro, o planejado; "Treinei" + séries parciais, o maior dos dois por
 *  músculo (#701). A mesma conta da semana (creditoDoDia). */
const feitoNoDia = (inp: Entrada, d: WeekDay): Sets => noPlano(creditoDoDia(inp, d.date, d.plan?.perMuscle));

/** O que o dia pede: o feito + o que faltou do planejado, sem passar do tamanho do treino (falta não baixa a meta, troca não a aumenta).
 *  `perdido`: o dia fechou sem o treino inteiro. */
function pedidoDoDia(inp: Entrada, d: WeekDay): { series: Sets; perdido: boolean } {
  const feito = feitoNoDia(inp, d), previsto = noPlano(d.plan?.perMuscle), series: Sets = {};
  const falta = Math.max(0, sum(previsto) - sum(feito));
  let cabe = falta;
  for (const m of MUSCULOS_DO_PLANO) {
    const x = Math.min(cabe, Math.max(0, n(previsto[m]) - n(feito[m])));
    cabe -= x;
    series[m] = n(feito[m]) + x;
  }
  return { series, perdido: falta > 0 && isClosed(d.date, inp) };
}
const somar = (l: readonly Sets[]) => Object.fromEntries(MUSCULOS_DO_PLANO.map((m) => [m, l.reduce((a, s) => a + n(s[m]), 0)])) as Record<MuscleId, number>;
const treinosDe = (plan: Pick<WeekPlan, "days">) => plan.days.filter((d) => d.kind === "treino"); // extra e folga não pedem nada
/** Quantos treinos a rotina pede a partir de `desde` (quem chega depois do último: 1, se resolver treinar). */
const diasDaRotina = (inp: Entrada, plan: Pick<WeekPlan, "days">, desde: string) => {
  const dows = trainingDows(inp.profile.daysUsual, inp.profile.daysTarget);
  return Math.max(1, plan.days.filter((d) => d.date >= desde && dows.includes(d.dow)).length);
};

/** A meta de uma semana já montada: os treinos da rotina, dentro do alvo. Dia a mais não sobe a meta (cobre um dia perdido, se houver);
 *  treino trocado por folga (`folgas`) entra no lugar do dia que falta. Antes de `desde` só conta o que foi feito, e o feito nunca some. */
export function metaDaSemana(inp: Entrada, plan: Pick<WeekPlan, "days">, desde = inp.weekStart, folgas: readonly Sets[] = []): MetaSemana {
  const treinos = treinosDe(plan), dias = diasDaRotina(inp, plan, desde);
  const feito = somar(plan.days.map((d) => feitoNoDia(inp, d))), antes = treinos.filter((d) => d.date < desde).map((d) => feitoNoDia(inp, d));
  // um dia perdido vale metade na escolha: treino novo de tamanho parecido o cobre, um bem mais curto não
  const peso = (x: { series: Sets; perdido: boolean }) => sum(x.series) / (x.perdido ? 2 : 1);
  const deAgora = treinos.filter((d) => d.date >= desde).map((d) => pedidoDoDia(inp, d)).sort((a, b) => peso(b) - peso(a));
  const faltam = Math.max(0, dias - deAgora.length), fora = faltam ? folgas.slice(-faltam) : [];
  let pedido = somar([...antes, ...deAgora.slice(0, dias).map((x) => x.series), ...fora]);
  const semana = somar(treinos.map((d) => pedidoDoDia(inp, d).series));
  if (!sum(pedido)) pedido = semana; // chegou depois do último treino da semana: mostra a meta da rotina
  const series = Object.fromEntries(MUSCULOS_DO_PLANO.map((m) => [m, Math.min(n(inp.targets[m]), Math.max(pedido[m], feito[m]))])) as Record<MuscleId, number>;
  return { series, desde, ajuda: ajudaDe(inp, plan, semana), rotina: rotinaDe(inp), ...(fora.length ? { folgas: fora } : {}) };
}

/** Assinatura curta da rotina (FNV-1a): só diz se mudou. Dor não entra: nada de saúde no que é guardado. */
function rotinaDe(inp: Entrada): string {
  const p = inp.profile;
  const t = JSON.stringify([trainingDows(p.daysUsual, p.daysTarget), p.minutes, p.priorities, p.gyms.map((g) => [g.id, [...g.equipment].sort()]), [...(p.equipamentos ?? [])].sort(),
    Object.entries(p.dayGym).sort(), MUSCULOS_DO_PLANO.map((m) => n(inp.targets[m]))]);
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}

const AJUDAS: readonly unknown[] = ["tempo", "minutos", "dia", "aparelho", null];
const ehSeries = (s: unknown, todas: boolean) => !!s && typeof s === "object" && !Array.isArray(s)
  && MUSCULOS_DO_PLANO.every((m) => { const v = (s as Sets)[m] as unknown; return v === undefined ? !todas : typeof v === "number" && Number.isFinite(v) && v >= 0; });
/** A meta guardada, só se estiver inteira (o que vem do banco ou do aparelho pode ser antigo ou quebrado); senão null, e quem chama a refaz. */
export function metaGuardada(x: unknown): MetaSemana | null {
  const m = x as MetaSemana | null | undefined;
  return m && typeof m === "object" && ehSeries(m.series, true) && typeof m.desde === "string" && /^\d{4}-\d{2}-\d{2}$/.test(m.desde) && AJUDAS.includes(m.ajuda)
    && (m.folgas === undefined || (Array.isArray(m.folgas) && m.folgas.every((s) => ehSeries(s, false)))) ? m : null;
}

function ajudaDe(inp: Entrada, plan: Pick<WeekPlan, "days">, semana: Record<MuscleId, number>): AjudaMeta | null {
  const cabe = MUSCULOS_DO_PLANO.reduce((a, m) => a + Math.min(n(inp.targets[m]), semana[m]), 0);
  if (!cabe || cabe >= sum(inp.targets) * META_QUASE_ALVO) return null;
  if (inp.profile.pains?.length) return null; // com dor marcada, o app não sugere mais volume
  const dias = plan.days.filter((d) => d.kind === "treino"), treinos = dias.length;
  const equipment = [...new Set(dias.flatMap((d) => equipamentoDoDia(inp.profile, d.gymId)))];
  const faltam = MUSCULOS_DO_PLANO.filter((m) => semana[m] < n(inp.targets[m]));
  const temOpcao = (m: MuscleId) => candidates(m, { equipment, avoid: inp.profile.avoid }).length > 0;
  // o tempo só é o limite se algum músculo que dá para treinar ficou abaixo do alvo por falta dele
  if (sum(semana) >= treinos * capDeSeries(inp.profile.minutes) * TEMPO_CHEIO && faltam.some(temOpcao)) return treinos < 7 ? "tempo" : "minutos";
  if (faltam.some((m) => !temOpcao(m))) return "aparelho";
  return treinos < 7 ? "dia" : null;
}

/** O treino que virou folga, no tamanho que cabe na rotina de agora. */
function caberNoDia(dia: Sets, minutos: number): Sets {
  const s = noPlano(dia);
  const f = Math.min(1, capDeSeries(minutos) / Math.max(1, sum(s)));
  return Object.fromEntries(MUSCULOS_DO_PLANO.filter((m) => n(s[m]) > 0).map((m) => [m, Math.floor(n(s[m]) * f)]));
}

/** Guarda a meta na semana nova. Falta, folga e extra seguem a da versão `antes`; `mudou` (a pessoa, ou a IA por ela, trocou o conteúdo ou
 *  regenerou) e rotina nova a refazem. `primeira`: 1ª semana da pessoa no app; os dias antes de ela chegar não contam como falta. */
export function comMeta(inp: Entrada, plan: WeekPlan, antes?: Pick<WeekPlan, "days" | "meta"> | null, o: { mudou?: boolean; primeira?: boolean } = {}): WeekPlan {
  if (!antes) return { ...plan, meta: metaDaSemana(inp, plan, o.primeira ? inp.today : inp.weekStart) };
  const velha = metaGuardada(antes.meta), desde = velha?.desde ?? inp.weekStart;
  // mover e empurrar também deixam folga para trás, mas são `mudou`: ali o treino só andou, não foi dispensado
  const novas = o.mudou ? [] : plan.days.filter((d) => d.kind === "folga" && inp.overrides?.[d.date]?.kind === "folga")
    .flatMap((d) => { const x = antes.days.find((y) => y.date === d.date); return x?.kind === "treino" && x.plan ? [x.plan.perMuscle] : []; });
  const nova = metaDaSemana(inp, plan, desde, [...(velha?.folgas ?? []), ...novas].map((x) => caberNoDia(x, inp.profile.minutes)));
  if (o.mudou || !velha || velha.rotina !== nova.rotina) return { ...plan, meta: nova };
  // sem nada perdido, a guardada só segue se a semana ainda chega nela (ex.: uma dor marcada tira um músculo do que falta)
  const treinos = treinosDe(plan), entrega = somar(treinos.map((d) => pedidoDoDia(inp, d).series));
  const perdeu = !!nova.folgas || treinos.some((d) => d.date >= desde && pedidoDoDia(inp, d).perdido);
  if (!perdeu && MUSCULOS_DO_PLANO.some((m) => velha.series[m] > entrega[m])) return { ...plan, meta: nova };
  const { folgas: _f, ...resto } = velha;
  return { ...plan, meta: { ...resto, ...(nova.folgas ? { folgas: nova.folgas } : {}) } };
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
