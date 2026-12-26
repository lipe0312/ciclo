// Sessão à prova de esquecimento:
// - iniciou = foi (presença marcada no "Começar");
// - sem "terminar" → fecha sozinha 2 h depois do início, com o que foi registrado;
// - exercício sem nenhuma série registrada no fechamento = "não registrado" (não "não fiz").

export const MAX_SESSION_MS = 2 * 60 * 60 * 1000;

export type SessionStatus = "nao_iniciado" | "em_andamento" | "concluido" | "fechado_auto";
export interface SessionTimes { startedAt?: number | null; finishedAt?: number | null }
export interface Resolved { status: SessionStatus; attended: boolean; endedAt?: number; remainingMs?: number }

export function resolveSession(s: SessionTimes, now: number, maxMs = MAX_SESSION_MS): Resolved {
  if (!s.startedAt) return { status: "nao_iniciado", attended: false };
  if (s.finishedAt) return { status: "concluido", attended: true, endedAt: Math.min(s.finishedAt, s.startedAt + maxMs) };
  const elapsed = now - s.startedAt;
  if (elapsed >= maxMs) return { status: "fechado_auto", attended: true, endedAt: s.startedAt + maxMs };
  return { status: "em_andamento", attended: true, remainingMs: maxMs - elapsed };
}

export type ExerciseOutcome = "feito" | "parcial" | "nao_fiz" | "nao_registrado";
export function exerciseOutcome(planned: number, logged: number, skipped: boolean): ExerciseOutcome {
  if (skipped) return "nao_fiz";
  if (logged === 0) return "nao_registrado";
  return logged >= planned ? "feito" : "parcial";
}

/** mm:ss ou h:mm:ss para o cronômetro. */
export function fmtClock(ms: number): string {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  const p = (x: number) => String(x).padStart(2, "0");
  return h ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}

// ---------- modo treino: progresso, posição e descanso (puro; o app guarda o estado) ----------
export interface PlanLite { exerciseId: string; sets: number; trocado?: boolean }
type LogLite = { done: boolean };
const doneCount = (l?: LogLite[]) => (l ?? []).filter((x) => x.done).length;
/** #636 De quem foi trocado só contam as feitas: a série desfeita no meio (a posição fica) já foi para o exercício novo. */
const planned = (it: PlanLite, l?: LogLite[]) => (it.trocado ? doneCount(l) : Math.max(it.sets, l?.length ?? 0));

/** "3 de 8 exercícios · 11/24 séries". Pulado ("não fiz") conta como resolvido e sai do total de séries. */
export function sessionProgress(items: PlanLite[], logs: Record<string, LogLite[] | undefined>, skipped: Record<string, unknown>) {
  let exDone = 0, setsDone = 0, setsTotal = 0;
  for (const it of items) {
    const l = logs[it.exerciseId], d = doneCount(l), n = planned(it, l);
    if (skipped[it.exerciseId]) { exDone++; continue; }
    setsDone += d; setsTotal += n;
    if (d >= n && n > 0) exDone++;
  }
  return { exDone, exTotal: items.length, setsDone, setsTotal };
}

/** Próximo exercício com série a fazer, a partir de `from` (com volta ao começo). -1 = tudo resolvido. `after` começa no seguinte. */
export function nextPending(items: PlanLite[], logs: Record<string, LogLite[] | undefined>, skipped: Record<string, unknown>, from: number, after = false): number {
  const n = items.length;
  for (let k = after ? 1 : 0; k < n; k++) {
    const i = (((from + k) % n) + n) % n, it = items[i];
    if (!it || skipped[it.exerciseId]) continue;
    if (doneCount(logs[it.exerciseId]) < planned(it, logs[it.exerciseId])) return i;
  }
  return -1;
}
/** #636 Concluiu a última série do exercício `i`? Então para onde o treino avança sozinho (o próximo pendente, dando a volta).
 *  -1 = fica onde está: ainda falta série nele, ou não sobrou pendente (vale o Terminar). */
export function proximoAoConcluir(items: PlanLite[], logs: Record<string, LogLite[] | undefined>, skipped: Record<string, unknown>, i: number): number {
  const it = items[i];
  if (!it || doneCount(logs[it.exerciseId]) < planned(it, logs[it.exerciseId])) return -1;
  return nextPending(items, logs, skipped, i, true);
}
/** Índice da 1ª série não concluída (-1 = todas feitas; lista inexistente = 0). */
export const nextSetIndex = (l?: LogLite[]) => (l ? l.findIndex((x) => !x.done) : 0);

/** `pausa` (#421): tocar no anel congela o que falta (ms); sem ela o descanso corre até `until`. */
/** `total` (ms): o que o anel mostra cheio; +15 aumenta quando passa do total. */
export interface Rest { until: number; fired: boolean; pausa?: number; total?: number; /** de onde veio: exercício e série (0-based) */ ex?: string; serie?: number; /** #640 o "Vai!" do anel já passou: fica a linha "Descanso acabou" */ visto?: boolean }
/** O anel vale só no exercício de origem; descanso sem origem (outro aparelho) ou de outro exercício fica na faixa. */
export const restDe = (r: Rest | null | undefined, exerciseId: string) => !!r && r.ex === exerciseId;
/** Descanso restaurado sem `total` (outro aparelho, versão antiga): fixa o denominador uma vez, no maior entre o planejado e o que resta agora. */
export const fixarTotal = (r: Rest, now: number, plannedSec: number): Rest => (r.total != null ? r : { ...r, total: Math.max(plannedSec * 1000, restLeftMs(r, now)) });
/** O que o anel mostra cheio: o total registrado, senão o planejado do exercício; nunca menos que o que resta. */
export const restTotalMs = (r: Rest, now: number, plannedSec: number) => Math.max(r.total ?? plannedSec * 1000, restLeftMs(r, now));
/** O que falta do descanso, só pelos carimbos (#522): pausado = congelado; correndo = `until − now`, nunca acima do `total` (relógio
 *  do aparelho que volta não estica o descanso). Minimizar, trocar de tela ou recarregar não mudam a conta. */
export const restLeftMs = (r: Rest | null | undefined, now: number) => (r ? (r.pausa != null ? r.pausa : Math.min(r.total ?? Infinity, Math.max(0, r.until - now))) : 0);
/** #522 Tempo de treino pelo carimbo de início: nunca negativo (relógio que volta); a meia-noite não zera. */
export const tempoDeTreino = (startedAt: number, now: number) => Math.max(0, now - startedAt);
/** #522 O que a mini-barra mostra com o treino em segundo plano: exercício de agora, a série que vem (null = todas feitas), o tempo
 *  e o descanso que falta (null = sem descanso). Tudo dos carimbos, nada de contador acumulado. */
export interface SessaoFundo { startedAt: number; cur?: number; rest?: Rest | null; plan: { items: readonly { exerciseId: string; nm: string; sets: number }[] }; logs: Record<string, readonly { done: boolean }[] | undefined> }
export interface ResumoFundo { exercicio: string; serie: number | null; series: number; tempoMs: number; descansoMs: number | null; descansoAcabou: boolean; pausado: boolean }
export function resumoFundo(s: SessaoFundo, now: number): ResumoFundo {
  const items = s.plan.items, i = Math.min(Math.max(s.cur ?? 0, 0), Math.max(0, items.length - 1)), it = items[i];
  const logs = (it && s.logs[it.exerciseId]) || [], series = Math.max(it?.sets ?? 0, logs.length), feitas = logs.filter((l) => l.done).length;
  const k = logs.length ? logs.findIndex((l) => !l.done) : 0, serie = k < 0 || feitas >= series ? null : (k < 0 ? feitas : k) + 1;
  const r = s.rest ?? null, descansoMs = r ? restLeftMs(r, now) : null, pausado = !!r && r.pausa != null;
  return { exercicio: it?.nm ?? "", serie, series, tempoMs: tempoDeTreino(s.startedAt, now), descansoMs, descansoAcabou: descansoAcabou(r, now), pausado };
}
/** #636 O descanso zerou. O aviso fica até a pessoa registrar a próxima série (começa outro descanso) ou tocar: não vence sozinho. */
export const descansoAcabou = (r: Rest | null | undefined, now: number) => !!r && r.pausa == null && restLeftMs(r, now) <= 0;
/** #743 Como avisar o fim do descanso, por um canal só: o aviso que já está no sistema (o push do servidor chegou com o app fora da tela)
 *  vale pelo resto; fora da tela e com permissão, notificação; senão, o apito. */
export type AvisoDoDescanso = "som" | "sistema" | "nada";
export const avisoDoDescanso = (a: { oculta: boolean; podeNotificar: boolean; jaNoSistema: boolean }): AvisoDoDescanso =>
  a.jaNoSistema ? "nada" : a.oculta && a.podeNotificar ? "sistema" : "som";
/** #743 Um descanso = uma hora de término: é o que impede duas abas (ou a volta ao app) de avisar o mesmo fim duas vezes. */
export const chaveDoAviso = (sessaoId: string, until: number) => `${sessaoId}:${until}`;
/** #743 O aviso da bandeja é deste descanso? Só se apareceu quando ele já devia ter acabado (o push atrasado do anterior não conta).
 *  Folga de 5 s entre relógios; sem carimbo não dá para saber, e então não conta (melhor avisar de novo que calar). */
export const avisoEhDoDescanso = (quando: number | null | undefined, until: number) => quando != null && quando >= until - 5000;
/** +15/−15 s. Zerou = null (descanso acabou). Vencido + positivo recomeça de agora. Pausado mexe no que está congelado. */
export function adjustRest(r: Rest, deltaMs: number, now: number): Rest | null {
  if (r.pausa != null) { const pausa = r.pausa + deltaMs; return pausa <= 0 ? null : { ...r, until: now + pausa, fired: false, pausa, total: Math.max(r.total ?? 0, pausa) }; }
  const until = now + restLeftMs(r, now) + deltaMs; // #522 parte do que falta limitado ao total (relógio que volta não estica)
  return until <= now ? null : { ...r, until, fired: false, total: Math.max(r.total ?? 0, until - now) };
}
/** Pausa o descanso que ainda corre; o que já acabou não congela. */
export function pauseRest(r: Rest, now: number): Rest {
  const left = Math.min(r.total ?? Infinity, r.until - now); // #522 o congelado nunca passa do total (relógio que volta)
  return left > 0 && r.pausa == null ? { ...r, fired: false, pausa: left } : r;
}
/** Continua de agora com o que sobrou. */
export function resumeRest(r: Rest, now: number): Rest {
  if (r.pausa == null) return r;
  const { pausa, ...resto } = r;
  return { ...resto, until: now + pausa, fired: false };
}
/** Quanto do anel ainda está cheio (1 = recém começou, 0 = acabou). */
export const restFraction = (leftMs: number, totalMs: number) => (totalMs > 0 ? Math.min(1, Math.max(0, leftMs / totalMs)) : 0);

export interface ServerSet { exerciseId: string; setNo: number; kg: number | null; reps: number | null; segundos?: number | null }
type EditableLog = { kg: string | number; reps: string | number; done: boolean; modo?: "reps" | "tempo"; seg?: string };
/** #106 série por tempo volta como tempo (segundos), igual ao que o app grava. */
const doServidor = (s: ServerSet, done: boolean): EditableLog => s.segundos
  ? { kg: "", reps: "", done, modo: "tempo", seg: String(s.segundos) }
  : { kg: s.kg ?? "", reps: s.reps ?? "", done };
/** Junta as séries gravadas no servidor ao estado local (recarregar/trocar de aparelho). O local ainda não concluído vence. */
export function mergeSessionSets(local: Record<string, EditableLog[]>, server: ServerSet[]): Record<string, EditableLog[]> {
  const out: Record<string, EditableLog[]> = Object.fromEntries(Object.entries(local).map(([k, v]) => [k, v.map((l) => ({ ...l }))]));
  for (const s of server) {
    const arr = (out[s.exerciseId] ??= []);
    while (arr.length < s.setNo) arr.push(doServidor(s, false));
    const cur = arr[s.setNo - 1];
    if (!cur.done && local[s.exerciseId]?.[s.setNo - 1] === undefined) arr[s.setNo - 1] = doServidor(s, true);
  }
  return out;
}
