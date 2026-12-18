// #248 Histórico de carga por academia. O peso de uma máquina ou polia muda de uma academia para outra (alavanca, placa,
// polia); o de halter, barra, peso do corpo e elástico não. A regra mora aqui; o Worker filtra e o app escolhe com ela.
import { EXERCISE_BY_ID } from "./catalog.ts";
import { epley, maiorE1rmValido, startLoad } from "./loads.ts";
import type { SetLog, StartLoad } from "./loads.ts";
import { tipoPersonalizado } from "./exercicio-personalizado.ts";

export const AVISO_OUTRA_ACADEMIA = "Carga de outra academia: confira na 1ª série";

/** Exercício personalizado da conta: só o aparelho escolhido importa (sem aparelho = peso do corpo). */
export type PersonalizadoAparelho = Record<string, { aparelho: string | null }>;

/** Máquina e polia → o histórico é separado por academia. Halter, barra, peso do corpo, elástico e id desconhecido → um só. */
export function historicoPorLocal(exerciseId: string, personalizados?: PersonalizadoAparelho): boolean {
  const cat = EXERCISE_BY_ID[exerciseId];
  const kind = cat ? cat.kind : personalizados && Object.hasOwn(personalizados, exerciseId) ? tipoPersonalizado(personalizados[exerciseId].aparelho) : null;
  return kind === "maquina" || kind === "cabo";
}

/** Uma sessão passada de um exercício, com o lugar onde foi feita (null = sem academia). */
/** `deload` (#249): a sessão foi numa semana de deload; zera a contagem de topos seguidos.
 *  `dia` (#249): a data do treino (YYYY-MM-DD). Lançamento retroativo tem `startedAt` novo e dia antigo: a ordem vale pelo dia. */
export interface SessaoLugar<T = SetLog[]> { gymId: string | null; startedAt: number; sets: T; deload?: boolean; dia?: string }
/** Ordem "mais recente primeiro": pelo dia do treino quando as duas têm, depois pelo começo. */
export const maisRecente = (a: { startedAt: number; dia?: string }, b: { startedAt: number; dia?: string }) =>
  a.dia && b.dia && a.dia !== b.dia ? (a.dia < b.dia ? 1 : -1) : b.startedAt - a.startedAt;
export interface HistoricoEscolhido<T> {
  /** "aqui": o histórico vale para esta academia · "outra": só há de outra academia (estimativa) · "nenhuma": nunca feito. */
  origem: "aqui" | "outra" | "nenhuma";
  /** As sessões que valem aqui, da mais recente para trás (as de outras academias ficam de fora nos aparelhos). */
  sessoes: SessaoLugar<T>[];
  ultima: SessaoLugar<T> | null;
  /** A mais recente de outra academia, só quando não há nenhuma aqui (nunca entra em média, recorde ou "última vez"). */
  outra: SessaoLugar<T> | null;
}

/** Escolhe o histórico que vale na academia `gymId` (undefined e null = sem academia). */
export function escolherHistorico<T>(exerciseId: string, sessoes: readonly SessaoLugar<T>[], gymId: string | null | undefined, personalizados?: PersonalizadoAparelho): HistoricoEscolhido<T> {
  const todas = [...sessoes].sort(maisRecente);
  if (!historicoPorLocal(exerciseId, personalizados)) return todas.length ? { origem: "aqui", sessoes: todas, ultima: todas[0], outra: null } : { origem: "nenhuma", sessoes: [], ultima: null, outra: null };
  const lugar = gymId ?? null;
  const aqui = todas.filter((x) => x.gymId === lugar);
  if (aqui.length) return { origem: "aqui", sessoes: aqui, ultima: aqui[0], outra: null };
  const outra = todas[0] ?? null; // nenhuma é daqui: a mais recente é de outro lugar
  return outra ? { origem: "outra", sessoes: [], ultima: null, outra } : { origem: "nenhuma", sessoes: [], ultima: null, outra: null };
}

/** Carga estimada a partir da última sessão em OUTRA academia: o mesmo cálculo da carga inicial, com o aviso para conferir na 1ª série.
 *  Null quando a sessão de lá não tem carga (série por tempo, vazia). */
export function sugerirDeOutraAcademia(exerciseId: string, sets: readonly SetLog[], targetReps: number): StartLoad | null {
  const top = sets.filter((x) => x.kg > 0 && x.reps > 0 && !x.segundos).sort((a, b) => epley(b.kg, b.reps) - epley(a.kg, a.reps))[0];
  if (!top) return null;
  const sl = startLoad(exerciseId, [{ exerciseId, kg: top.kg, reps: top.reps, confidence: "aproximado" }], targetReps);
  return sl.kg == null ? null : { kg: sl.kg, source: "familia", note: AVISO_OUTRA_ACADEMIA };
}

/** Recorte do recorde: o exercício, a academia do treino e (se houver) os personalizados da conta. */
export interface RecorteRecorde { exerciseId: string; gymId: string | null | undefined; personalizados?: PersonalizadoAparelho }
/** #414 Recorde de e1RM: maior e1RM (Epley, 0,1 kg) entre as séries que valem (`serieValeRecorde`) das sessões que valem aqui
 *  (máquina e polia: mesma academia; o resto: qualquer uma). null = sem base (1ª vez ou só séries que não valem). */
export function recordeE1rm(sessoes: readonly SessaoLugar<readonly SetLog[]>[], recorte: RecorteRecorde): number | null {
  const h = escolherHistorico(recorte.exerciseId, sessoes, recorte.gymId, recorte.personalizados);
  return maiorE1rmValido(h.sessoes.flatMap((x) => x.sets));
}

/** #422 Recorde do selo ao vivo: as sessões que o aparelho tem (`lista`, com a academia de cada uma) e as que o servidor mandou para a
 *  sessão (`past`, já no recorte da academia do treino), no recorte do #414: barra, halter e peso do corpo de qualquer academia; máquina
 *  e polia só desta. null = sem série que valha (a 1ª vez só cria a base). */
export function recordeDoTreino(lista: readonly SessaoLugar<readonly SetLog[]>[] | undefined, past: readonly (readonly SetLog[])[], recorte: RecorteRecorde): number | null {
  const doServidor = past.filter((x) => x.length).map((sets, i): SessaoLugar<readonly SetLog[]> => ({ gymId: recorte.gymId ?? null, startedAt: -1 - i, sets }));
  return recordeE1rm([...(lista ?? []), ...doServidor], recorte);
}
