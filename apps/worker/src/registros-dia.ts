// #199 Leitura e escrita únicas dos registros do dia que tinham cópia: presença (attendance é a dona do "Treinou?") e cardio
// (cardio_log é o dono dos minutos; o checkout guarda só os passos). Uma consulta por tabela e intervalo, sempre com bind e
// filtrada pelo user_id da sessão; as regras são do core (registros-dia). Só datas e números: nada de dado pessoal em log.
import { cardioPorDia, presencaAoResponder, treinosPorDia, treinouDaPresenca } from "@ciclo/core";
import type { Attendance, CardioEntry } from "@ciclo/core";
import type { Env } from "./env.ts";

/** Uma linha por dia: o total de minutos (todas as linhas do dia) e a linha do checkout ("ck-<data>"), se houver. */
export interface CardioDia { date: string; minutes: number; ck_type: string | null; ck_minutes: number | null; ck_intensity: CardioEntry["intensity"] | null }
export interface LinhaPresenca { date: string; status: Attendance; source: string }

/** Agregado por dia no SQL: um intervalo de até 12 meses cabe inteiro (≤ 366 linhas), sem cortar os dias mais recentes. */
export const consultaCardio = (env: Env, uid: string, from: string, to: string) =>
  env.DB.prepare(`SELECT date, SUM(minutes) AS minutes,
      MAX(CASE WHEN id = 'ck-' || date THEN type END) AS ck_type, MAX(CASE WHEN id = 'ck-' || date THEN minutes END) AS ck_minutes,
      MAX(CASE WHEN id = 'ck-' || date THEN intensity END) AS ck_intensity
    FROM cardio_log WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 GROUP BY date ORDER BY date LIMIT 400`).bind(uid, from, to);
export const linhasCardio = (r: D1Result) => (r.results ?? []) as CardioDia[];
/** Minutos por dia pela função do core (a mesma de Saúde, Hoje e Evolução). */
export const cardioDias = (r: D1Result) => cardioPorDia(linhasCardio(r));
/** A linha do cardio do checkout de cada dia. */
export const cardioDoCheckoutPorDia = (rows: readonly CardioDia[]) =>
  new Map(rows.filter((c) => c.ck_type != null && c.ck_minutes != null).map((c) => [c.date, { type: c.ck_type!, minutes: c.ck_minutes!, intensity: c.ck_intensity ?? "moderado" }]));

export const consultaPresenca = (env: Env, uid: string, from: string, to: string) =>
  env.DB.prepare("SELECT date, status, source FROM attendance WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 LIMIT 800").bind(uid, from, to);
export const presencaPorDia = (r: D1Result) => new Map(((r.results ?? []) as LinhaPresenca[]).map((p) => [p.date, p]));
export const consultaSessoes = (env: Env, uid: string, from: string, to: string) =>
  env.DB.prepare("SELECT DISTINCT date FROM session WHERE user_id = ?1 AND date BETWEEN ?2 AND ?3 LIMIT 400").bind(uid, from, to);
/** "Treinou?" e minutos de cardio de cada dia: as mesmas funções de Hoje, da Evolução e do MCP. */
export function registrosDoDia(att: D1Result, ses: D1Result, ca: D1Result) {
  const treinos = treinosPorDia((ses.results as { date: string }[]).map((s) => s.date), [...presencaPorDia(att).values()]);
  const cardio = cardioDias(ca), m = new Map<string, { date: string; treinou: boolean | null; cardioMin: number | null }>();
  for (const t of treinos) m.set(t.date, { date: t.date, treinou: t.treinou, cardioMin: null });
  for (const c of cardio) m.set(c.date, { ...(m.get(c.date) ?? { date: c.date, treinou: null }), cardioMin: c.minutes });
  return [...m.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** Presença atual dos dias pedidos (uma consulta para a lista toda). */
export async function presencaDosDias(env: Env, uid: string, dias: readonly string[]) {
  if (!dias.length) return new Map<string, LinhaPresenca>();
  const { results } = await env.DB.prepare("SELECT date, status, source FROM attendance WHERE user_id = ?1 AND date IN (SELECT value FROM json_each(?2))")
    .bind(uid, JSON.stringify(dias)).all<LinhaPresenca>();
  return new Map(results.map((p) => [p.date, p]));
}

// As guardas do core repetidas no SQL: a presença pode mudar entre a leitura e o lote (ex.: o app termina o treino enquanto o
// Chat registra "não fui"). Treino gravado ('inicio'/'fim') nunca vira "não" nem é desfeito; folga não vira "não fui".
// #701 o "Treinei" da pessoa sobre o treino gravado troca só a origem (o dia passa a valer o maior entre o planejado e o registrado).
const PROTEGIDA = "(attendance.status = 'fui' AND attendance.source IN ('inicio', 'fim'))";

/**
 * Resposta do "Treinou?" de um dia → a escrita na presença (ou nenhuma). A regra é do core (presencaAoResponder); a origem é a de
 * quem respondeu. `quer` é a resposta pedida, para conferir depois do lote se ela valeu (conferirPresenca).
 */
export function responderTreinou(env: Env, uid: string, d: string, atual: LinhaPresenca | undefined, treinou: boolean | null, source: string, now: number,
  modo: "checkout" | "substituir" | "completar" = "substituir") {
  const acao = presencaAoResponder(atual ?? null, treinou, modo);
  const st: D1PreparedStatement[] = [];
  if (acao === "apagar") st.push(env.DB.prepare(`DELETE FROM attendance WHERE user_id = ?1 AND date = ?2 AND NOT ${PROTEGIDA}`).bind(uid, d));
  else if (acao) st.push(env.DB.prepare(`INSERT INTO attendance (user_id, date, status, source, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
    ON CONFLICT(user_id, date) DO ${modo === "completar" ? "NOTHING" : `UPDATE SET status = excluded.status, reason = NULL, source = excluded.source, updated_at = excluded.updated_at
      WHERE (attendance.status <> excluded.status OR (excluded.status = 'fui' AND attendance.source IN ('inicio', 'fim'))) AND NOT (excluded.status = 'nao_fui' AND (attendance.status = 'folga' OR ${PROTEGIDA}))`}`)
    .bind(uid, d, acao, source, now));
  const final = acao === "apagar" ? null : acao ?? atual?.status ?? null;
  return { st, treinou: treinouDaPresenca(final), quer: { date: d, treinou, modo } };
}

/** Depois do lote: dias em que a resposta da pessoa não valeu (treino gravado no app, ou a presença mudou no meio). */
export async function conferirPresenca(env: Env, uid: string, pedidos: readonly { date: string; treinou: boolean | null; modo: string }[]) {
  const alvo = pedidos.filter((p) => p.modo !== "completar" && (p.treinou != null || p.modo === "checkout"));
  if (!alvo.length) return [];
  const agora = await presencaDosDias(env, uid, alvo.map((p) => p.date));
  return alvo.filter((p) => treinouDaPresenca(agora.get(p.date)?.status) !== p.treinou).map((p) => p.date).sort();
}
export const AVISO_PRESENCA = "treino registrado no app: a presença do dia continua 'fui' (corrija pelo treino, não pelo Diário)";
