// #247 Estimativa do app × registro real no banco. A regra é a do core (registrosQueContam / ehRegistroReal); aqui fica o
// espelho dela em SQL para as somas que o D1 faz direto e a marcação "substituida" gravada no mesmo lote do registro real.
// Só constantes do código entram no SQL; valores sempre com bind e filtrados por user_id. Nada de texto de comida em log.
import { CONF_ESTIMATIVA, CONF_SUBSTITUIDA } from "@ciclo/core";
import type { Env } from "./env.ts";

/** Linha `r` é registro real da refeição (espelho de ehRegistroReal): nem bebida, nem substituída, nem estimativa do app. */
const REAL_R = `r.bebida = 0 AND r.confidence IS NOT '${CONF_SUBSTITUIDA}' AND NOT (r.confidence IS '${CONF_ESTIMATIVA}' AND r.manual = 0)`;
/** A refeição da linha de `food_log` tem registro real no mesmo dia (mesma conta). */
const TEM_REAL = `EXISTS (SELECT 1 FROM food_log r WHERE r.user_id = food_log.user_id AND r.date = food_log.date AND r.meal = food_log.meal AND ${REAL_R})`;
const ESTIMATIVA = `food_log.confidence IS '${CONF_ESTIMATIVA}' AND food_log.manual = 0 AND food_log.bebida = 0 AND food_log.meal IS NOT NULL`;

/**
 * Predicado do que entra no total do dia (espelho de registrosQueContam): use como `AND ${CONTA_SQL}` em toda leitura de
 * `food_log` sem alias. Substituída nunca; estimativa só se a refeição não tem registro real.
 */
export const CONTA_SQL = `(food_log.confidence IS NOT '${CONF_SUBSTITUIDA}' AND NOT (${ESTIMATIVA} AND ${TEM_REAL}))`;

/**
 * Marca como substituídas as estimativas das refeições do dia que já têm registro real. Vai no MESMO lote, depois da
 * gravação do real. Reversível: kcal/proteína em vigor ficam em kcal_est/protein_est (voltar = confidence 'estimativa'
 * e kcal = kcal_est). Idempotente: rodar de novo não acha mais nada. Edição manual e registro real nunca mudam.
 */
export const marcarSubstituidas = (env: Env, uid: string, date: string) =>
  env.DB.prepare(`UPDATE food_log SET kcal_est = kcal, protein_est = protein, kcal = NULL, protein = NULL, confidence = '${CONF_SUBSTITUIDA}'
    WHERE user_id = ?1 AND date = ?2 AND ${ESTIMATIVA} AND ${TEM_REAL}`).bind(uid, date);
/** O mesmo, no dia do registro `id` (quando a data não está à mão). */
export const marcarSubstituidasDoRegistro = (env: Env, uid: string, fid: string) =>
  env.DB.prepare(`UPDATE food_log SET kcal_est = kcal, protein_est = protein, kcal = NULL, protein = NULL, confidence = '${CONF_SUBSTITUIDA}'
    WHERE user_id = ?1 AND date = (SELECT d.date FROM food_log d WHERE d.user_id = ?1 AND d.id = ?2) AND ${ESTIMATIVA} AND ${TEM_REAL}`).bind(uid, fid);
