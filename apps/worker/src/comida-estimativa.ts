// #247 Estimativa do app × registro real no banco. A regra é a do core (registrosQueContam / ehEstimativa / ehRegistroReal);
// aqui fica o espelho dela em SQL para as somas que o D1 faz direto e a reconciliação gravada no mesmo lote de toda escrita
// de comida. Só constantes do código entram no SQL; valores sempre com bind e filtrados por user_id. Nada de texto em log.
import { CONF_ESTIMATIVA, CONF_SUBSTITUIDA, LOTE_FORA, TEXTO_NAO_LEMBRO, chaveTrava, mudouDesdeAPrevia } from "@ciclo/core";
import type { Env } from "./env.ts";
import { HttpError } from "./http.ts";
import { sha256Hex } from "./auth.ts";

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
/**
 * #264 vai no WHERE do próprio UPDATE de correção/edição (não só no SELECT de antes): o registro real gravado por outro
 * aparelho entre a leitura e a escrita troca a estimativa, e o UPDATE então não a reativa nem a vira manual sem kcal.
 */
export const NAO_SUBSTITUIDA = ` AND confidence IS NOT '${CONF_SUBSTITUIDA}'`;
/**
 * #367 todo PUT do app (e, #730, todo "corrigir" do Chat) tira a linha do lote: o ciclo_comida_desfazer não descarta o que a
 * pessoa ajustou. #730 o lote fica marcado em vez de apagado, para o desfazer saber qual foi o último envio e não oferecer o
 * anterior quando nada sobrou dele. A foto `antes` sai. Constante do código, sem valor do usuário.
 */
export const SAI_DO_LOTE = `lote = CASE WHEN lote IS NULL OR lote GLOB '${LOTE_FORA}*' THEN lote ELSE '${LOTE_FORA}' || lote END, antes = NULL`;
/**
 * #275/#339 trava otimista de toda escrita que parte de uma linha lida (PUT do app, corrigir e editar do MCP): o UPDATE só
 * vale se a linha ainda é a lida, coluna a coluna (`IS`, que iguala NULL). Nomes de coluna são do código; valores com bind.
 */
export const TRAVA = ["raw_text", "meal", "kcal", "protein", "kcal_est", "protein_est", "source", "confidence", "manual", "bebida", "bebida_ml", "bebida_teor", "bebida_estimada", "bebida_diario", "items", "raw_original", "antes", /* #573 */ "carb", "fat"] as const;
export type LinhaTravada = Record<(typeof TRAVA)[number], unknown>;
/** As colunas da trava, para o SELECT de quem vai escrever. */
export const TRAVA_COLS = TRAVA.join(", ");
/** `AND col IS ?n+1 …` para o WHERE do UPDATE; `n` = último parâmetro já usado. */
export const mesmaLinha = (n: number) => TRAVA.map((c, i) => ` AND ${c} IS ?${n + i + 1}`).join("");
/** Os valores lidos, na ordem de `mesmaLinha`. */
export const lidos = (r: LinhaTravada) => TRAVA.map((c) => r[c] ?? null);
/**
 * #367 a trava da prévia: por id, o SHA-256 dos valores lidos (`lidos`, na ordem da TRAVA). Vai no payload da prévia (o hash
 * cabe no teto do payload; os valores, com texto, itens e foto `antes`, ficam só no banco). Regra da comparação no core.
 */
export type TravaPrevia = Record<string, string>;
export async function travaDaPrevia(rows: readonly (LinhaTravada & { id: string })[]): Promise<TravaPrevia> {
  return Object.fromEntries(await Promise.all(rows.map(async (r) => [r.id, await sha256Hex(chaveTrava(lidos(r)))] as const)));
}
export const PREVIA_VELHA = "o registro mudou desde a prévia (editado no app ou por outra conversa): nada foi gravado. Faça uma prévia nova e mostre à pessoa o que vai mudar agora";
/**
 * #367 o confirmar compara a linha de agora com a lida na prévia: mudou → 409 sem gravar (prévia nova). Devolve o que sumiu
 * (apagado, trocado, saiu do lote) para quem chama decidir. Prévia sem trava (antiga) não trava.
 */
export async function conferirTrava(previa: TravaPrevia | undefined, rows: readonly (LinhaTravada & { id: string })[]) {
  const agora = await travaDaPrevia(rows);
  const r = mudouDesdeAPrevia(previa, rows.map((x) => ({ id: x.id, chave: agora[x.id] })));
  if (r.mudou.length) throw new HttpError(409, PREVIA_VELHA);
  return r;
}
/** O UPDATE do lote mudou a linha (meta.changes do D1); 0 = a condição perdeu a corrida. */
export const alterou = (r: D1Result | undefined) => Number(r?.meta?.changes ?? 0) > 0;
const MUDOU_NO_MEIO = "o registro mudou enquanto eu gravava: leia o dia de novo";
export type PorQue = "apagado" | "trocado" | "manual" | "mudou";
export const MOTIVO: Record<PorQue, string> = {
  apagado: "não encontrado (apagado)", trocado: "a estimativa já foi trocada pelo registro real da refeição: mantive",
  manual: "editado à mão pela pessoa: mantive", mudou: MUDOU_NO_MEIO,
};
/**
 * #264 por que a escrita não pegou estas linhas (o UPDATE com a condição alterou 0): apagada, trocada pelo real, editada à mão
 * ou outra mudança. Só lê; filtrado por user_id, ids com bind (no máximo 50).
 */
export async function porQue(env: Env, uid: string, ids: readonly string[]): Promise<Map<string, PorQue>> {
  const m = new Map<string, PorQue>(ids.map((i) => [i, "apagado"]));
  if (!ids.length) return m;
  const { results } = await env.DB.prepare("SELECT id, confidence, manual FROM food_log WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2)) LIMIT 50")
    .bind(uid, JSON.stringify(ids.slice(0, 50))).all<{ id: string; confidence: string | null; manual: 0 | 1 }>();
  for (const r of results) m.set(r.id, r.confidence === CONF_SUBSTITUIDA ? "trocado" : r.manual ? "manual" : "mudou");
  return m;
}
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
