// #424 Evolução por músculo: a conta da lista, do mapa e da página de detalhe. Fica fora do índice do core (o JS inicial está no teto):
// só a tela Evolução importa `@ciclo/core/evolucao-musculo`. Puro, sem dependências além da regra de recorde (#414) e do histórico por academia (#248).
import { epley, e1rmBateRecorde, maiorE1rmValido, round1, serieValeRecorde } from "./loads.ts";
import type { SetLog } from "./loads.ts";
import { escolherHistorico } from "./historico-local.ts";
import type { PersonalizadoAparelho, SessaoLugar } from "./historico-local.ts";

/** Semanas da página de detalhe (colunas empilhadas e linhas). */
export const SEMANAS_MUSCULO = 6;
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

export interface SemanaMusculo { primeira: number; segunda: number; total: number }
export interface ResumoMusculo {
  /** séries da semana em andamento */ total: number; meta: number;
  /** 1ª e 2ª vez na semana em andamento (1ª = total − 2ª) */ primeira: number; segunda: number;
  /** 0 = nada feito, 1 ou 2 vezes na semana; null = cache antigo sem a 2ª vez (não afirma nada) */ vezes: 0 | 1 | 2 | null;
  semanas: SemanaMusculo[];
}

/** Uma linha da lista: as últimas semanas do músculo, sem recuar para antes do 1º registro (`inicio`). */
export function resumoMusculo(o: { volume: readonly number[]; volume2?: readonly number[]; meta: number; inicio?: number }): ResumoMusculo {
  const n = o.volume.length, de = Math.max(n - SEMANAS_MUSCULO, o.inicio ?? 0, 0);
  const semanas: SemanaMusculo[] = [];
  for (let i = de; i < n; i++) {
    const total = finite(o.volume[i]) ? o.volume[i] : 0, segunda = Math.min(total, Math.max(0, finite(o.volume2?.[i]) ? o.volume2![i] : 0));
    semanas.push({ primeira: total - segunda, segunda, total });
  }
  const at = semanas[semanas.length - 1] ?? { primeira: 0, segunda: 0, total: 0 };
  const vezes = !o.volume2 ? null : at.total === 0 ? 0 : at.segunda > 0 ? 2 : 1;
  return { total: at.total, meta: o.meta, primeira: at.primeira, segunda: at.segunda, vezes, semanas };
}

export type TipoTendencia = "subiu" | "caiu" | "igual" | "sem";
export interface TendenciaE1rm { tipo: TipoTendencia; pct: number; texto: string }
/** Do 1º ao último e1RM medido na janela. Abaixo de 1% é "estável"; com menos de 2 medidas, "sem comparação". */
export function tendenciaE1rm(serie: readonly (number | null)[]): TendenciaE1rm {
  const v = serie.filter((x): x is number => finite(x) && x > 0);
  if (v.length < 2) return { tipo: "sem", pct: 0, texto: "sem comparação" };
  const raw = ((v[v.length - 1] - v[0]) / v[0]) * 100;
  if (Math.abs(raw) < 1) return { tipo: "igual", pct: 0, texto: "estável" };
  const pct = Math.round(Math.abs(raw)), tipo = raw > 0 ? "subiu" : "caiu";
  return { tipo, pct, texto: `${tipo} ${pct}%` };
}

/** #587 A tendência só vale com base: sem série na semana atual não aparece nada (o cartão convida a registrar); com menos de 2 medidas vira um rótulo neutro. */
export function tendenciaComBase(t: TendenciaE1rm, totalSemana: number): TendenciaE1rm | null {
  if (!(totalSemana > 0)) return null;
  return t.tipo === "sem" ? { tipo: "sem", pct: 0, texto: "ainda sem base para comparar" } : t;
}

/** Semanas em que o e1RM passou o maior de antes (`e1rmBateRecorde`). O 1º valor só cria a base. */
export function recordesPorSemana(serie: readonly (number | null)[]): boolean[] {
  let base: number | null = null;
  return serie.map((v) => {
    if (!finite(v) || v <= 0) return false;
    const rec = e1rmBateRecorde(v, base);
    if (base == null || v > base) base = v;
    return rec;
  });
}

/** Degrau do mapa (0 neutro … 3 destaque) pelo volume da semana contra a meta; sem meta não pinta. */
export function degrauMapa(total: number, meta: number): 0 | 1 | 2 | 3 {
  if (!(meta > 0) || !(total > 0)) return 0;
  const r = total / meta;
  return r >= 1 ? 3 : r >= 0.5 ? 2 : 1;
}

// ---------- mapa do corpo (Esporo, #423): quais porções cada músculo pinta ----------
import { doPlano } from "./catalog.ts";
import type { MuscleId } from "./catalog.ts";
/** O degrau do músculo no mapa. #692 Fora do plano não há meta para comparar: com série, pinta no 1º degrau. */
export const degrauDoMusculo = (m: MuscleId, total: number, meta: number): 0 | 1 | 2 | 3 => (doPlano(m) ? degrauMapa(total, meta) : total > 0 ? 1 : 0);
/** #703 No mapa de um período: com pelo menos uma série, o músculo pinta no mínimo no 1º degrau, ainda que a média semanal arredonde para 0. */
export const degrauNoPeriodo = (m: MuscleId, series: number, media: number, meta: number): 0 | 1 | 2 | 3 => (series > 0 ? degrauDoMusculo(m, media, meta) || 1 : 0);
/** Base do id da região do mapa de dor (sem o lado) → o músculo do treino que ela mostra. Cada região é de um só músculo. */
export const REGIOES_MUSCULO: Record<MuscleId, readonly string[]> = {
  peito: ["peito-superior", "peito-inferior"], costas: ["dorsal", "romboides", "trapezio", "lombar"], ombro: ["deltoide-lateral", "deltoide-anterior"],
  post: ["deltoide-posterior"], biceps: ["biceps"], triceps: ["triceps"], antebraco: ["antebraco"], quad: ["quadriceps"], isquio: ["posterior"], gluteo: ["gluteo", "gluteo-medio"],
  pant: ["panturrilha"], core: ["abdomen", "obliquo"],
};
/** Os ids das porções (esquerda e direita) que o músculo pinta. */
export const regioesDoMusculo = (m: MuscleId): string[] => REGIOES_MUSCULO[m].flatMap((b) => [`${b}-d`, `${b}-e`]);
/** O músculo de uma região tocada; null para articulação ou região que o treino não mede. */
export function musculoDaRegiao(id: string): MuscleId | null {
  const base = id.replace(/-(d|e)$/, "");
  return (Object.keys(REGIOES_MUSCULO) as MuscleId[]).find((m) => REGIOES_MUSCULO[m].includes(base) && id !== base) ?? null;
}

export interface SerieTreino { kg: number; reps: number; e1rm: number | null; /** a melhor série da sessão (maior e1RM válido) */ melhor: boolean; /** a melhor passou o recorde de antes */ recorde: boolean }
export interface TreinoMusculo { dia: string | null; gymId: string | null; sets: SerieTreino[]; melhor: { kg: number; reps: number; e1rm: number | null } | null }
export interface UltimosTreinos { origem: "aqui" | "outra" | "nenhuma"; ultimo: TreinoMusculo | null; anterior: TreinoMusculo | null }

function treino(s: SessaoLugar<readonly SetLog[]>, antes: readonly SessaoLugar<readonly SetLog[]>[], completo: boolean): TreinoMusculo {
  const base = completo ? maiorE1rmValido(antes.flatMap((x) => x.sets)) : null; // sem o histórico todo, o recorde é desconhecido: não marca
  const e1rms = s.sets.map((x) => (serieValeRecorde(x) ? round1(epley(x.kg, x.reps)) : null));
  const validas = e1rms.reduce<number>((m, e, i) => (e != null && (m < 0 || e > (e1rms[m] ?? -1)) ? i : m), -1);
  // sem série que vale recorde (ex.: 16 reps), a melhor é a mais pesada: aparece escrita, mas não tem e1RM nem recorde
  const top = validas >= 0 ? validas : s.sets.reduce<number>((m, x, i) => (x.kg > 0 && !(x.segundos && x.segundos > 0) && (m < 0 || x.kg > s.sets[m].kg) ? i : m), -1);
  const sets = s.sets.map((x, i): SerieTreino => ({ kg: x.kg, reps: x.reps, e1rm: e1rms[i], melhor: i === top, recorde: i === top && e1rms[i] != null && e1rmBateRecorde(e1rms[i]!, base) }));
  return { dia: s.dia ?? null, gymId: s.gymId, sets, melhor: top >= 0 ? { kg: s.sets[top].kg, reps: s.sets[top].reps, e1rm: e1rms[top] } : null };
}

/** O último treino do exercício e o anterior, série a série, na academia do recorte (máquina e polia: só a daqui; halter e barra: qualquer uma).
 *  Só o que vale aqui: a carga de outra academia nunca vira "último treino" (a tela avisa pela `origem`). */
export function ultimosTreinos(exerciseId: string, sessoes: readonly SessaoLugar<readonly SetLog[]>[], gymId: string | null | undefined, personalizados?: PersonalizadoAparelho,
  /** `sessoes` traz TODAS as sessões do exercício neste recorte? O boot guarda só as 2 últimas dos halteres e barras: com a lista cortada o recorde não é decidido aqui. */
  historicoCompleto = false): UltimosTreinos {
  const h = escolherHistorico(exerciseId, sessoes, gymId, personalizados), vale = h.sessoes.filter((x) => x.sets.length);
  return {
    origem: h.origem,
    ultimo: vale[0] ? treino(vale[0], vale.slice(1), historicoCompleto) : null,
    anterior: vale[1] ? treino(vale[1], vale.slice(2), historicoCompleto) : null,
  };
}

// ---------- #528 último treino em barras pareadas ----------
export interface BarraSerie { kg: number; reps: number; /** reps × (carga, ou 1 sem carga) */ volume: number; /** % da maior barra dos dois treinos */ pc: number }
export interface ParSerie { n: number; atual: BarraSerie | null; anterior: BarraSerie | null }
export interface SeriesPareadas { linhas: ParSerie[]; totalAtual: number; totalAnterior: number | null; /** do volume total do anterior para o último */ tendencia: TendenciaE1rm }

/** Série a série: o último treino contra o anterior na mesma escala. Barra = reps × (carga, ou 1 sem carga): o peso do corpo e a série com carga convivem na mesma escala. A tendência é a do volume total. */
export function parearSeries(ultimo: TreinoMusculo, anterior: TreinoMusculo | null): SeriesPareadas {
  const treinos = [ultimo, anterior].filter((t): t is TreinoMusculo => !!t);
  const vol = (x: { kg: number; reps: number }) => x.reps * (x.kg > 0 ? x.kg : 1);
  const topo = Math.max(1, ...treinos.flatMap((t) => t.sets.map(vol))), pc = (v: number) => Math.round((v / topo) * 1000) / 10;
  const barra = (x?: { kg: number; reps: number }): BarraSerie | null => (x ? { kg: x.kg, reps: x.reps, volume: vol(x), pc: pc(vol(x)) } : null);
  const n = Math.max(ultimo.sets.length, anterior?.sets.length ?? 0), soma = (t: TreinoMusculo) => t.sets.reduce((a, x) => a + vol(x), 0);
  const totalAtual = soma(ultimo), totalAnterior = anterior ? soma(anterior) : null;
  return {
    linhas: Array.from({ length: n }, (_, i) => ({ n: i + 1, atual: barra(ultimo.sets[i]), anterior: barra(anterior?.sets[i]) })),
    totalAtual, totalAnterior, tendencia: tendenciaE1rm(totalAnterior != null ? [totalAnterior, totalAtual] : []),
  };
}
