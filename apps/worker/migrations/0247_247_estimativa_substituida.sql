-- #247 Limpeza: estimativa do app (o "Não lembro (estimativa)" do recap: confiança + texto exatos; o recap com descrição é
-- registro da pessoa e nunca muda) numa refeição do dia que já tem registro real sai da conta.
-- MARCA em vez de apagar (reversível): confidence = 'substituida', kcal/proteína em vigor guardadas em kcal_est/protein_est e
-- kcal/protein = NULL (toda soma do dia já ignora). Voltar: UPDATE food_log SET kcal = kcal_est, protein = protein_est,
-- confidence = 'estimativa' WHERE confidence = 'substituida'. Idempotente: a segunda vez não acha mais nada.
-- Nunca toca registro real, edição manual da pessoa (manual = 1) nem bebida. Mesma regra de comida-estimativa.ts.
UPDATE food_log SET kcal_est = kcal, protein_est = protein, kcal = NULL, protein = NULL, confidence = 'substituida'
WHERE confidence = 'estimativa' AND raw_text = 'Não lembro (estimativa)' AND manual = 0 AND bebida = 0 AND meal IS NOT NULL
  AND EXISTS (SELECT 1 FROM food_log r WHERE r.user_id = food_log.user_id AND r.date = food_log.date AND r.meal = food_log.meal
    AND r.bebida = 0 AND r.confidence IS NOT 'substituida' AND NOT (r.confidence IS 'estimativa' AND r.raw_text = 'Não lembro (estimativa)' AND r.manual = 0));
