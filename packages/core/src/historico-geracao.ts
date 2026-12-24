// #604 Camada "histórico" do algoritmo profundo (docs/algoritmo-v2.md). Puro, sem I/O: recebe as linhas cruas que o Worker
// leu (set_log, session, day_plan da IA/editados, exercise_skip, attendance, dores) e devolve o resumo que o gerador usa.
// Nada aqui vai para texto de tela além de números e nomes do catálogo (exercício personalizado e dor nunca viram texto).
import { EXERCISE_BY_ID, MUSCLE_IDS, doPlano } from "./catalog.ts";
import { MUSCLES } from "./catalog.ts";
import type { MuscleId } from "./catalog.ts";
import type { Dow, Split } from "./semana.ts";
import type { Pain } from "./plan-day.ts";
import { MAX_SESSION_MS } from "./session.ts";
import { mondayOf } from "./checkin.ts";

// ---------- constantes (docs/algoritmo-v2.md) ----------
/** Janela do histórico (dias). docs/algoritmo-v2.md#entradas */
export const JANELA_HISTORICO_DIAS = 28;
/** Sem treino há este tanto de dias (mas com treino na janela) = volta de pausa. docs/algoritmo-v2.md#template-volta-de-pausa */
export const PAUSA_DIAS = 14;
/** Volume da semana na volta de pausa (75%; nunca abaixo de 4 séries). docs/algoritmo-v2.md#template-volta-de-pausa */
export const FATOR_PAUSA = 0.75;
/** Peso de cada fonte de base: editado à mão > salvo/revisado pela IA > gerado pelo app. docs/algoritmo-v2.md#camadas */
export const PESO_BASE = { manual: 6, ia: 3, app: 0.5 } as const;
/** Teto (assintótico) do bônus do ranking: RANKING_MAX × s/(s + RANKING_MEIO), sempre crescente e abaixo da base da IA. docs/algoritmo-v2.md#camadas */
export const RANKING_MAX = 3;
/** Séries nas 4 semanas em que o bônus do ranking chega à metade do teto. docs/algoritmo-v2.md#camadas */
export const RANKING_MEIO = 8;
/** Sessão mais curta que entra na duração média (10 min). docs/algoritmo-v2.md#camadas */
export const SESSAO_MIN_MS = 10 * 60 * 1000;
/** Códigos do validador que olham a semana inteira: com a semana em andamento, o já feito cobre esses. docs/algoritmo-v2.md#camadas */
export const CODIGOS_SEMANAIS: readonly string[] = ["volume_min", "frequencia", "fora"];
/** Bônus de um exercício do mesmo padrão de movimento de um exercício da base. docs/algoritmo-v2.md#camadas */
export const PADRAO_BASE = 1.5;
/** Penalidade por pulo (exercise_skip) e o teto. docs/algoritmo-v2.md#camadas */
export const PULO_PESO = { porPulo: 1, max: 3 } as const;
/** Variação da semente entre opções quase empatadas. docs/algoritmo-v2.md#camadas */
export const SEMENTE_JITTER = 0.9;
/** Sessões válidas mínimas para a duração real limitar o dia. docs/algoritmo-v2.md#camadas */
export const SESSOES_MIN_DURACAO = 3;
/** Folga sobre a duração média real (+10%). docs/algoritmo-v2.md#camadas */
export const FOLGA_DURACAO = 0.1;
/** Linhas máximas lidas de cada tabela (o Worker usa o mesmo LIMIT). docs/algoritmo-v2.md#entradas */
export const LIMITE_LINHAS = { series: 5000, sessoes: 200, planos: 60, pulos: 500, presenca: 60 } as const;

export interface SerieCrua { date: string; exercise_id: string; muscle: string; kg?: number | null; reps?: number | null; rir?: number | null; created_at?: number | null }
/** `so_fora` (#692): a sessão só tem série de músculo fora do plano (rosca de punho). */
export interface SessaoCrua { date: string; started_at: number | null; finished_at: number | null; closed_by: string | null; so_fora?: number | boolean }
/** day_plan com source claude ou manual; `plan` é o JSON salvo (texto ou objeto). */
export interface PlanoCru { date: string; source: string; plan: unknown }
export interface PresencaCrua { date: string; status: string }
export interface PuloCru { date: string; exercise_id: string }
export interface DadosHistorico { series?: SerieCrua[]; sessoes?: SessaoCrua[]; planos?: PlanoCru[]; presenca?: PresencaCrua[]; pulos?: PuloCru[] }

export interface ExercicioFeito { id: string; series7d: number; series28d: number }
export interface UltimaCarga { kg: number | null; reps: number | null; rir: number | null; date: string }
/** Quantas vezes o exercício apareceu nos treinos da janela, por fonte. */
export interface PesoBase { manual: number; ia: number; app: number }
/** Divisão de um treino da base (IA ou à mão) num dia da semana. */
export interface DivisaoBase { split: Split; fonte: "manual" | "ia"; date: string }
export interface HistoricoGeracao {
  hoje: string;
  /** séries por músculo nos últimos 7 dias (hoje e os 6 anteriores) */
  series7d: Partial<Record<MuscleId, number>>;
  /** média semanal das últimas 4 semanas */
  mediaSemanal: Partial<Record<MuscleId, number>>;
  /** primeiro dia que ainda vem na semana do plano (o desconto vale dele em diante) */
  inicio: string;
  /** semana do plano (segunda do dia gerado) até antes de `inicio`: séries e sessões por músculo, para o desconto */
  semanaFeito: Partial<Record<MuscleId, number>>;
  semanaFreq: Partial<Record<MuscleId, number>>;
  /** exercícios do catálogo mais feitos (séries nas 4 semanas, depois na última) */
  ranking: ExercicioFeito[];
  ultimo: Record<string, UltimaCarga>;
  /** duração média real (min) das sessões terminadas; as fechadas sozinhas no teto ficam fora */
  duracaoMin: number | null;
  /** sessões que entraram na média de duração */
  sessoesValidas: number;
  treinos7d: number;
  /** dias treinados por semana (média das 4 semanas) */
  diasPorSemana: number;
  ultimoTreino: string | null;
  pausa: boolean;
  /** exercícios dos treinos da IA e editados à mão (e os gerados pelo app, com peso baixo) */
  base: Record<string, PesoBase>;
  baseDias: number;
  /** grupos dos treinos da base por dia da semana (manual > IA; o mais recente desempata) */
  divisaoBase: Partial<Record<Dow, DivisaoBase>>;
  pulados: Record<string, number>;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const addDias = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const doCatalogo = (id: unknown): id is string => typeof id === "string" && Object.hasOwn(EXERCISE_BY_ID, id) && !EXERCISE_BY_ID[id].planOff;
const ehMusculo = (m: unknown): m is MuscleId => typeof m === "string" && (MUSCLE_IDS as readonly string[]).includes(m);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const soma = (o: Partial<Record<MuscleId, number>>, m: MuscleId, n = 1) => { o[m] = (o[m] ?? 0) + n; };
const parsePlano = (p: unknown): { items?: unknown; revisao?: unknown } | null => {
  if (p && typeof p === "object") return p as { items?: unknown };
  if (typeof p !== "string" || p.length > 64 * 1024) return null;
  try { const v = JSON.parse(p); return v && typeof v === "object" ? v : null; } catch { return null; }
};

const DOWS_ISO: readonly Dow[] = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"];
const dowDe = (d: string) => DOWS_ISO[(new Date(d + "T12:00:00Z").getUTCDay() + 6) % 7];

/** Resumo do histórico das últimas 4 semanas até `hoje` (inclusive). `dia` = dia gerado: a semana do plano é a dele e o
 *  desconto conta o feito até antes do primeiro dia que ainda vem. Linhas fora da janela ou malformadas são ignoradas. */
export function historicoGeracao(dados: DadosHistorico, hoje: string, dia: string = hoje): HistoricoGeracao {
  const desde = addDias(hoje, -(JANELA_HISTORICO_DIAS - 1)), d7 = addDias(hoje, -6), seg = mondayOf(dia);
  const inicio = dia <= hoje ? dia : addDias(hoje, 1);
  const naJanela = (d: unknown): d is string => typeof d === "string" && ISO.test(d) && d >= desde && d <= hoje;
  const series7d: Partial<Record<MuscleId, number>> = {}, total28: Partial<Record<MuscleId, number>> = {};
  const semanaFeito: Partial<Record<MuscleId, number>> = {}, semanaFreq: Partial<Record<MuscleId, number>> = {};
  const porEx = new Map<string, ExercicioFeito>();
  const ultimo: Record<string, UltimaCarga> = {};
  const ultimoAt: Record<string, number> = {};
  const diasTreino = new Set<string>(), diasSerie = new Set<string>(), diasPlano = new Set<string>();
  const sessaoMusculo = new Set<string>();

  for (const s of (dados.series ?? []).slice(0, LIMITE_LINHAS.series)) {
    if (!naJanela(s?.date) || !ehMusculo(s.muscle)) continue;
    diasTreino.add(s.date); diasSerie.add(s.date); if (doPlano(s.muscle)) diasPlano.add(s.date);
    soma(total28, s.muscle);
    if (s.date >= d7) soma(series7d, s.muscle);
    if (s.date >= seg && s.date < inicio) {
      soma(semanaFeito, s.muscle);
      const k = `${s.date}|${s.muscle}`;
      if (!sessaoMusculo.has(k)) { sessaoMusculo.add(k); soma(semanaFreq, s.muscle); }
    }
    if (!doCatalogo(s.exercise_id)) continue; // exercício personalizado: conta no volume, nunca vira texto nem preferência
    const e = porEx.get(s.exercise_id) ?? { id: s.exercise_id, series7d: 0, series28d: 0 };
    e.series28d++; if (s.date >= d7) e.series7d++;
    porEx.set(s.exercise_id, e);
    const at = num(s.created_at) ?? Date.parse(s.date + "T12:00:00Z");
    if (!(at < (ultimoAt[s.exercise_id] ?? -Infinity))) { ultimoAt[s.exercise_id] = at; ultimo[s.exercise_id] = { kg: num(s.kg), reps: num(s.reps), rir: num(s.rir), date: s.date }; }
  }
  for (const a of (dados.presenca ?? []).slice(0, LIMITE_LINHAS.presenca)) if (naJanela(a?.date) && a.status === "fui") diasTreino.add(a.date);

  // #692 dia só de antebraço é dia treinado, mas não encerra a pausa dos músculos do plano (e a sessão só dele não entra na duração média, abaixo)
  const soFora = (d: string) => diasSerie.has(d) && !diasPlano.has(d);
  const duracoes: number[] = [];
  for (const s of (dados.sessoes ?? []).slice(0, LIMITE_LINHAS.sessoes)) {
    if (!naJanela(s?.date)) continue;
    const ini = num(s.started_at), fim = num(s.finished_at);
    if (ini == null || fim == null || fim <= ini) continue;
    const dur = fim - ini;
    diasTreino.add(s.date); // iniciou = foi
    if (s.closed_by === "auto" && dur >= MAX_SESSION_MS) continue; // esquecida aberta: o tempo não é real
    if (dur < SESSAO_MIN_MS) continue; // aberta e fechada sem treinar: não é a duração real
    if (!s.so_fora) duracoes.push(Math.min(dur, MAX_SESSION_MS));
  }

  const base: Record<string, PesoBase> = {};
  const divisaoBase: Partial<Record<Dow, DivisaoBase>> = {};
  const diasBase = new Set<string>();
  for (const p of (dados.planos ?? []).slice(0, LIMITE_LINHAS.planos)) {
    // a janela vai até o fim da semana: treino salvo pelo Chat para um dia que ainda vem também é escolha da IA
    if (!(typeof p?.date === "string" && ISO.test(p.date) && p.date >= desde && p.date <= addDias(seg, 6))) continue;
    const plano = parsePlano(p.plan);
    if (!plano || !Array.isArray(plano.items)) continue;
    // source claude sem revisão = salvo pelo Chat; "revisada" = a IA revisou; "pendente"/"mantida" = gerado pelo app
    const fonte: keyof PesoBase = p.source === "manual" ? "manual" : plano.revisao === "pendente" || plano.revisao === "mantida" ? "app" : "ia";
    let algum = false;
    const grupos = new Set<string>();
    for (const it of plano.items.slice(0, 40) as { exerciseId?: unknown; sets?: unknown; prehab?: unknown }[]) {
      if (!it || it.prehab || !doCatalogo(it.exerciseId) || !(Number(it.sets) > 0)) continue;
      (base[it.exerciseId] ??= { manual: 0, ia: 0, app: 0 })[fonte]++;
      grupos.add(MUSCLES[EXERCISE_BY_ID[it.exerciseId].m].group);
      algum = true;
    }
    if (algum) diasBase.add(p.date);
    if (algum && fonte !== "app") {
      const dow = dowDe(p.date), atual = divisaoBase[dow];
      const split: Split = grupos.size > 1 ? "full" : (grupos.values().next().value as Split);
      const ganha = !atual || (fonte === "manual" && atual.fonte === "ia") || (fonte === atual.fonte && p.date > atual.date);
      if (ganha) divisaoBase[dow] = { split, fonte, date: p.date };
    }
  }

  const pulados: Record<string, number> = {};
  for (const k of (dados.pulos ?? []).slice(0, LIMITE_LINHAS.pulos)) if (naJanela(k?.date) && doCatalogo(k.exercise_id)) pulados[k.exercise_id] = (pulados[k.exercise_id] ?? 0) + 1;

  const mediaSemanal: Partial<Record<MuscleId, number>> = {};
  for (const m of Object.keys(total28) as MuscleId[]) mediaSemanal[m] = Math.round((total28[m]! / 4) * 10) / 10;
  const dias = [...diasTreino].sort();
  const ultimoTreino = dias.length ? dias[dias.length - 1] : null;
  const ultimoDoPlano = dias.filter((d) => !soFora(d)).pop() ?? null;
  return {
    hoje, inicio, series7d, mediaSemanal, semanaFeito, semanaFreq,
    ranking: [...porEx.values()].sort((a, b) => b.series28d - a.series28d || b.series7d - a.series7d || a.id.localeCompare(b.id)).slice(0, 30),
    ultimo,
    duracaoMin: duracoes.length ? Math.round(duracoes.reduce((a, b) => a + b, 0) / duracoes.length / 60e3) : null,
    sessoesValidas: duracoes.length,
    treinos7d: dias.filter((d) => d >= d7).length,
    diasPorSemana: Math.round((dias.length / 4) * 100) / 100,
    ultimoTreino,
    pausa: !!ultimoDoPlano && ultimoDoPlano < addDias(hoje, -(PAUSA_DIAS - 1)),
    base, baseDias: diasBase.size, divisaoBase, pulados,
  };
}

/** FNV-1a 32 bits: semente estável e barata (sem dependência). */
export function hash32(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** Semente do treino: (usuário, semana ISO pela segunda-feira, dia da semana). A mesma semana repete; a próxima varia. */
export function sementeDe(usuario: string, dia: string): string {
  const dow = (new Date(dia + "T12:00:00Z").getUTCDay() + 6) % 7;
  return `${hash32(String(usuario))}|${mondayOf(dia)}|${dow}`;
}

/** Bônus do histórico para um exercício válido (o filtro de aparelho, dor e evitar vem antes e não muda). */
export function bonusHistorico(id: string, padrao: string, h: HistoricoGeracao | undefined, padroesBase: ReadonlySet<string>, semente?: string): number {
  let b = 0;
  if (h) {
    const pb = h.base[id];
    if (pb?.manual) b += PESO_BASE.manual + Math.min(2, pb.manual * 0.5);
    else if (pb?.ia) b += PESO_BASE.ia + Math.min(1.5, pb.ia * 0.5);
    else if (pb?.app) b += Math.min(1, pb.app * PESO_BASE.app);
    else if (padroesBase.has(padrao)) b += PADRAO_BASE;
    const r = h.ranking.find((x) => x.id === id);
    if (r) b += (RANKING_MAX * r.series28d) / (r.series28d + RANKING_MEIO); // cresce sempre, nunca chega à base da IA
    const pul = h.pulados[id];
    if (pul) b -= Math.min(PULO_PESO.max, pul * PULO_PESO.porPulo);
  }
  if (semente) b += (hash32(`${semente}|${id}`) / 4294967296) * SEMENTE_JITTER;
  return b;
}
