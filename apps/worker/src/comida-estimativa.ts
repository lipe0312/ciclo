// #247 Estimativa do app × registro real no banco. A regra é a do core (registrosQueContam / ehEstimativa / ehRegistroReal);
// aqui fica o espelho dela em SQL para as somas que o D1 faz direto e a reconciliação gravada no mesmo lote de toda escrita
// de comida. Só constantes do código entram no SQL; valores sempre com bind e filtrados por user_id. Nada de texto em log.
import { CONF_ESTIMATIVA, CONF_SUBSTITUIDA, TEXTO_NAO_LEMBRO } from "@ciclo/core";
import type { Env } from "./env.ts";

if (/'/.test(TEXTO_NAO_LEMBRO)) throw new Error("TEXTO_NAO_LEMBRO não pode ter aspas"); // vai como literal no SQL
/** Linha `t` é o "Não lembro" do recap (espelho de ehEstimativa). */
const est = (t: string) => `(${t}.confidence IS '${CONF_ESTIMATIVA}' AND ${t}.raw_text = '${TEXTO_NAO_LEMBRO}' AND ${t}.manual = 0 AND ${t}.bebida = 0)`;
/** Linha `r` é registro real da refeição (espelho de ehRegistroReal): nem bebida, nem substituída, nem estimativa do app. */
const REAL_R = `r.bebida = 0 AND r.confidence IS NOT '${CONF_SUBSTITUIDA}' AND NOT ${est("r")}`;
/** A refeição da linha de `food_log` tem registro real no mesmo dia (mesma conta). */
const TEM_REAL = `EXISTS (SELECT 1 FROM food_log r WHERE r.user_id = food_log.user_id AND r.date = food_log.date AND r.meal = food_log.meal AND ${REAL_R})`;
const ESTIMATIVA = `${est("food_log")} AND food_log.meal IS NOT NULL`;

/**
 * Predicado do que entra no total do dia (espelho de registrosQueContam): use como `AND ${CONTA_SQL}` em toda leitura de
 * `food_log` sem alias. Substituída nunca; estimativa só se a refeição não tem registro real.
 */
export const CONTA_SQL = `(food_log.confidence IS NOT '${CONF_SUBSTITUIDA}' AND NOT (${ESTIMATIVA} AND ${TEM_REAL}))`;
/** A refeição `?meal` do dia `?date` da conta `?1` não tem registro real que conte (para o recap não duplicar). */
export const semRealNaRefeicao = (date: string, meal: string) =>
  `NOT EXISTS (SELECT 1 FROM food_log r WHERE r.user_id = ?1 AND r.date = ${date} AND r.meal = ${meal} AND ${REAL_R})`;

/**
 * Reconcilia as estimativas do dia com os registros reais, no MESMO lote da escrita (depois dela):
 * 1) substituída cuja refeição ficou sem registro real (apagou, desfez, mudou de refeição) volta a ser estimativa;
 * 2) estimativa de refeição com registro real vira substituída — kcal/proteína em vigor ficam em kcal_est/protein_est.
 * Idempotente; nunca muda registro real nem edição manual. `dia` = a data, ou o id de um registro (dia dele).
 */
export function reconciliar(env: Env, uid: string, dia: { date: string } | { id: string }) {
  const filtro = "date" in dia ? "date = ?2" : "date = (SELECT d.date FROM food_log d WHERE d.user_id = ?1 AND d.id = ?2)";
  const v = "date" in dia ? dia.date : dia.id;
  return [
    env.DB.prepare(`UPDATE food_log SET kcal = kcal_est, protein = protein_est, confidence = '${CONF_ESTIMATIVA}'
      WHERE user_id = ?1 AND ${filtro} AND confidence = '${CONF_SUBSTITUIDA}' AND NOT ${TEM_REAL}`).bind(uid, v),
    env.DB.prepare(`UPDATE food_log SET kcal_est = kcal, protein_est = protein, kcal = NULL, protein = NULL, confidence = '${CONF_SUBSTITUIDA}'
      WHERE user_id = ?1 AND ${filtro} AND ${ESTIMATIVA} AND ${TEM_REAL}`).bind(uid, v),
  ];
}
