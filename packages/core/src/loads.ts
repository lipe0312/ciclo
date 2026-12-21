// Cargas: e1RM (Epley), carga inicial a partir das "cargas que você lembra" e dupla progressão.
// Leve de propósito: se não lembrar de nada, a 1ª sessão calibra (RIR 3).

import { EXERCISE_BY_ID } from "./catalog.ts";

export const epley = (kg: number, reps: number) => kg * (1 + reps / 30);
export const fromE1rm = (e1rm: number, reps: number) => e1rm / (1 + reps / 30);
export const roundTo = (kg: number, step: number) => (step > 0 ? Math.round(kg / step) * step : Math.round(kg * 2) / 2);

// #414 Recorde de força = maior e1RM, nunca carga bruta. A regra mora aqui; progress.ts, evolucao.ts e o Worker só a chamam.
/** Série que vale para recorde: carga ≥ 2,5 kg, reps inteiro de 1 a 12 (acima o Epley perde precisão), sem tempo. O Worker usa estes limites como bind. */
export const SERIE_RECORDE = { kgMin: 2.5, repsMin: 1, repsMax: 12 } as const;
export const round1 = (n: number) => Math.round(n * 10) / 10;
/** `tempo`/`segundos`: série por tempo (não entra no e1RM). */
export interface SerieRecorde { kg: number; reps: number; tempo?: boolean | number | null; segundos?: number | null }
export function serieValeRecorde(s: SerieRecorde): boolean {
  if (s.tempo || (s.segundos != null && s.segundos > 0)) return false;
  return Number.isFinite(s.kg) && s.kg >= SERIE_RECORDE.kgMin && Number.isInteger(s.reps) && s.reps >= SERIE_RECORDE.repsMin && s.reps <= SERIE_RECORDE.repsMax;
}
/** Maior e1RM (Epley) arredondado a 0,1 kg entre as séries que valem; null sem nenhuma. */
export function maiorE1rmValido(series: readonly SerieRecorde[]): number | null {
  const es = series.filter(serieValeRecorde).map((s) => epley(s.kg, s.reps));
  return es.length ? round1(Math.max(...es)) : null;
}
/** e1RM passa o recorde: os dois arredondados a 0,1 kg, `>` estrito, e só com base (recorde null/NaN = 1ª vez, sem selo). */
export function e1rmBateRecorde(e1rm: number, recorde: number | null | undefined): boolean {
  return recorde != null && Number.isFinite(recorde) && Number.isFinite(e1rm) && round1(e1rm) > round1(recorde);
}
/** Bate o recorde: série que vale, base existente e e1RM arredondado maior. Carga bruta nunca decide. */
export function bateRecorde(serie: SerieRecorde, recorde: number | null | undefined): boolean {
  return serieValeRecorde(serie) && e1rmBateRecorde(epley(serie.kg, serie.reps), recorde);
}
/** #422 Selo ao vivo (D-02 §2.5): a série de agora (fantasma ou mexida) contra o maior e1RM antes dela, o do histórico que vale e
 *  o das outras séries feitas hoje. Sem histórico que valha (`historico` null), a 1ª vez só cria a base: nunca bate. O e1RM sai a 0,1. */
export function seloRecorde(serie: SerieRecorde, historico: number | null | undefined, feitasHoje: readonly SerieRecorde[]): { bate: boolean; e1rm: number; antes: number | null } {
  const hoje = maiorE1rmValido(feitasHoje), antes = historico == null || !Number.isFinite(historico) ? null : round1(Math.max(historico, hoje ?? -Infinity));
  return { bate: bateRecorde(serie, antes), e1rm: round1(epley(serie.kg, serie.reps)), antes };
}

export interface Remembered { exerciseId: string; kg: number; reps: number; confidence: "certeza" | "aproximado" }
export interface StartLoad { kg: number | null; source: "mesmo_exercicio" | "familia" | "calibrar"; note: string }

/** Carga inicial para `targetReps` com folga (RIR ~2–3). */
export function startLoad(exerciseId: string, remembered: Remembered[], targetReps: number): StartLoad {
  const ex = EXERCISE_BY_ID[exerciseId];
  if (!ex) return { kg: null, source: "calibrar", note: "Exercício fora do catálogo: comece leve e anote." };
  const safety = (c: Remembered) => (c.confidence === "certeza" ? 0.9 : 0.82);
  const same = remembered.find((r) => r.exerciseId === exerciseId);
  if (same) {
    const kg = roundTo(fromE1rm(epley(same.kg, same.reps), targetReps) * safety(same), ex.inc);
    return { kg, source: "mesmo_exercicio", note: `Do que você lembrou (${same.kg} kg × ${same.reps}).` };
  }
  if (ex.fam && ex.ratio) {
    const rel = remembered
      .map((r) => ({ r, e: EXERCISE_BY_ID[r.exerciseId] }))
      .find((x) => x.e?.fam === ex.fam && x.e.ratio);
    if (rel) {
      const anchor = epley(rel.r.kg, rel.r.reps) / (rel.e!.ratio as number);
      const kg = roundTo(fromE1rm(anchor * ex.ratio, targetReps) * safety(rel.r) * 0.95, ex.inc);
      return { kg, source: "familia", note: `Estimado a partir de ${rel.e!.nm}. Ajuste na 1ª série.` };
    }
  }
  return { kg: null, source: "calibrar", note: "1ª vez: escolha uma carga em que sobrariam ~3 reps. O app aprende daqui." };
}

/** #106 série por tempo: `segundos` (1–3600) com reps 0; não entra no kg × reps nem no e1RM. */
/** `n`: número real da série (de 1) quando vem do servidor; o fantasma usa para não deslocar séries após uma lacuna. */
export interface SetLog { n?: number; kg: number; reps: number; rir?: number; segundos?: number | null }
/** #249 Treinos seguidos no topo da faixa, na mesma carga e no mesmo local, para sugerir mais carga. Trocar o número é trocar esta linha.
 *  Por quê: uma sessão boa pode ser sorte ou RIR mal julgado (a autoavaliação erra 1–2 reps mesmo em quem treina, Steele 2017);
 *  N=2 confirma em ~1 semana com cada músculo 2×/semana. docs/09-base-cientifica.md#sugerir-mais-carga-só-com-o-topo-confirmado */
export const SESSOES_PARA_SUBIR = 2;
/** Uma sessão passada do exercício (a lista vem da mais recente para trás). `deload`: foi numa semana de deload. */
export interface SessaoCarga { sets: SetLog[]; deload?: boolean }
const cargaDe = (sets: readonly SetLog[]) => (sets.length ? Math.max(...sets.map((s) => s.kg)) : null);

/** #249 Sessão "no topo": na carga de trabalho (a maior), todas as séries no topo da faixa (uma pode ficar a 1 rep) e RIR de 1 a 2.
 *  Série até a falha (RIR 0) não conta como estável; RIR 3+ é sinal de que sobrou. Sem RIR anotado vale 1: o app ainda NÃO captura
 *  RIR (grava null), então hoje a regra vale pelas reps; quando o RIR passar a ser anotado, o RIR 0 entra sozinho.
 *  Série de trabalho por tempo (com segundos) fica fora da progressão por reps: a sessão com ela não é topo. Série com 0 reps (sem segundos) é
 *  abaixo do fundo. A tolerância de 1 rep nunca fica abaixo do fundo da faixa: com meta fixa (fundo = topo) não há tolerância. */
export function sessaoNoTopo(sets: readonly SetLog[], range: readonly [number, number]): boolean {
  const kg = cargaDe(sets);
  if (kg == null) return false;
  const work = sets.filter((s) => s.kg === kg); // só as séries de trabalho: aquecimento (mais leve) não zera
  if (work.some((s) => (s.segundos ?? 0) > 0 || !(s.reps >= range[0]))) return false;
  if (work.some((s) => { const r = s.rir ?? 1; return r < 1 || r > 2; })) return false;
  const noTopo = work.filter((s) => s.reps >= range[1]).length, quase = work.filter((s) => s.reps === range[1] - 1 && s.reps >= range[0]).length;
  return noTopo >= 1 && noTopo + Math.min(quase, 1) === work.length;
}
/** #249 A sessão tem série por tempo (segundos): não entra na progressão por reps. 0 reps sem segundos NÃO é por tempo (é abaixo do fundo);
 *  o exercício por tempo do catálogo (medidaDe) quem chama trata antes. */
export const sessaoPorTempo = (sets: readonly SetLog[]) => sets.some((s) => (s.segundos ?? 0) > 0);

/** #249 Dupla progressão com confirmação. `sessoes`: da mais recente para trás, já do local certo (escolherHistorico). A carga só
 *  sobe com `paraSubir` sessões seguidas no topo, na mesma carga; deload ou sessão fora do topo zera; carga diferente reinicia.
 *  Antes disso mantém a carga, sugere o topo/+1 rep e diz quantas faltam. */
export function nextTarget(sessoes: readonly SessaoCarga[], range: readonly [number, number], inc: number, paraSubir = SESSOES_PARA_SUBIR): { kg: number; reps: number; reason: string } | null {
  const last = sessoes[0]?.sets ?? [];
  const kg = cargaDe(last);
  // por tempo: sem progressão de reps · sem carga de trabalho (kg em branco vira 0): nem conta nem sugere subir, salvo peso do corpo (passo 0)
  if (kg == null || sessaoPorTempo(last) || (inc > 0 && !(kg > 0))) return null;
  let n = 0;
  for (const s of sessoes) { if (s.deload || cargaDe(s.sets) !== kg || !sessaoNoTopo(s.sets, range)) break; n++; }
  if (n >= paraSubir) {
    return { kg: inc > 0 ? kg + inc : kg, reps: range[0], reason: inc > 0 ? `Bateu ${range[1]} em ${n} treinos seguidos: +${inc} kg.` : "Bateu o topo: tente mais reps ou uma variação mais difícil." };
  }
  const minReps = Math.min(...last.filter((s) => s.kg === kg).map((s) => s.reps));
  return { kg, reps: Math.min(range[1], minReps + 1), reason: n > 0 ? `Topo ${n} de ${paraSubir}: repita a carga para confirmar` : "Mesma carga, +1 rep na série mais fraca." };
}

/** Estagnação: e1RM não melhorou nas últimas `n` sessões. */
export function stalled(bestE1rmPerSession: number[], n = 3): boolean {
  if (bestE1rmPerSession.length < n + 1) return false;
  const before = Math.max(...bestE1rmPerSession.slice(0, -n));
  return bestE1rmPerSession.slice(-n).every((v) => v <= before * 1.005);
}
