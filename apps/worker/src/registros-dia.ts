// #199 Leitura e escrita únicas dos registros do dia que tinham cópia: presença (attendance é a dona do "Treinou?") e cardio
// (cardio_log é o dono dos minutos; o checkout guarda só os passos). Uma consulta por tabela e intervalo, sempre com bind e
// filtrada pelo user_id da sessão; as regras são do core (registros-dia). Só datas e números: nada de dado pessoal em log.
import { presencaAoResponder, treinouDaPresenca } from "@ciclo/core";
import type { Attendance, CardioEntry } from "@ciclo/core";
import type { Env } from "./env.ts";

export interface LinhaCardio { id: string; date: string; type: string; minutes: number; intensity: CardioEntry["intensity"] }
export interface LinhaPresenca { date: string; status: Attendance; source: string }

/** Todas as linhas de cardio do intervalo (a do checkout "ck-<data>" e as do treino). */
export const consultaCardio = (env: Env, uid: string, from: string, to: string) =>
  env.DB.prepare("SELECT id, date, type, minutes, intensity FROM cardio_log WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 ORDER BY date, created_at LIMIT 3000").bind(uid, from, to);
export const linhasCardio = (r: D1Result) => (r.results ?? []) as LinhaCardio[];
/** A linha do cardio do checkout de cada dia. */
export const cardioDoCheckoutPorDia = (rows: readonly LinhaCardio[]) => new Map(rows.filter((c) => c.id === `ck-${c.date}`).map((c) => [c.date, c]));

export const consultaPresenca = (env: Env, uid: string, from: string, to: string) =>
  env.DB.prepare("SELECT date, status, source FROM attendance WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 LIMIT 800").bind(uid, from, to);
export const presencaPorDia = (r: D1Result) => new Map(((r.results ?? []) as LinhaPresenca[]).map((p) => [p.date, p]));

/** Presença atual dos dias pedidos (uma consulta para a lista toda). */
export async function presencaDosDias(env: Env, uid: string, dias: readonly string[]) {
  if (!dias.length) return new Map<string, LinhaPresenca>();
  const { results } = await env.DB.prepare("SELECT date, status, source FROM attendance WHERE user_id = ?1 AND date IN (SELECT value FROM json_each(?2))")
    .bind(uid, JSON.stringify(dias)).all<LinhaPresenca>();
  return new Map(results.map((p) => [p.date, p]));
}

/**
 * Resposta do "Treinou?" de um dia → a escrita na presença (ou nenhuma) e se o dia fica "treinou" (o motivo da falta some).
 * A regra é do core (presencaAoResponder); a origem é a de quem respondeu.
 */
export function responderTreinou(env: Env, uid: string, d: string, atual: LinhaPresenca | undefined, treinou: boolean | null, source: string, now: number, modo: "substituir" | "completar" = "substituir") {
  const status = presencaAoResponder(atual ?? null, treinou, modo);
  const st = status
    ? [env.DB.prepare("INSERT INTO attendance (user_id, date, status, source, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(user_id, date) DO UPDATE SET status = ?3, reason = NULL, source = ?4, updated_at = ?5")
      .bind(uid, d, status, source, now)]
    : [];
  return { st, treinou: treinouDaPresenca(status ?? atual?.status) };
}
