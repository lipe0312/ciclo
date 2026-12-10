-- Ciclo · #199 Fonte única dos registros do dia (mapa: docs/arquitetura/fonte-unica-dia.md). Por conta e dia. Nada é apagado
-- nem zerado: checkout.trained e o tipo/minutos de checkout.cardio_json ficam como estão (legado, só deixam de ser lidos), o
-- que mantém a migration reversível e o deploy anterior funcionando na janela até o novo. Regras = @ciclo/core registros-dia
-- (presencaUnificada, checkoutCardioEntry), conferidas com dados antigos em apps/worker/test/fonte-unica-199.test.ts.

-- 1) Presença: attendance é a dona do "foi treinar?". Havendo presença no dia, ela vence (o updated_at do checkout é o da
--    linha inteira: mudar só a água o mexe). Sem presença, só o "sim" vira "fui"; um "não" antigo pode ser o "Treinei"
--    desfeito (o dia ficava pendente com trained = 0) e não vira falta.
INSERT INTO attendance (user_id, date, status, source, updated_at)
SELECT user_id, date, 'fui', source, updated_at FROM checkout WHERE trained = 1
ON CONFLICT(user_id, date) DO NOTHING;

-- 2) Cardio: cardio_log é o dono de tipo, minutos e intensidade; o checkout passa a gravar só os passos.
--    Só copia onde o dia não tem a linha do checkout ("ck-<data>") e o checkout ainda tem tipo e minutos válidos: o Diário
--    mostrava esse cardio e, daqui em diante, lê de cardio_log. Se a linha existe, ela vence (Saúde, Hoje, Evolução e MCP já a
--    somavam). Tipos = chaves de CARDIO_BY_ID (a mesma validação de checkoutCardioEntry).
INSERT INTO cardio_log (user_id, id, date, type, minutes, intensity, distance_km, created_at)
SELECT user_id, 'ck-' || date, date, cardio_json ->> '$.type', CAST(round(cardio_json ->> '$.minutes') AS INTEGER),
  CASE WHEN cardio_json ->> '$.intensity' IN ('zona2', 'moderado', 'intervalado') THEN cardio_json ->> '$.intensity' ELSE 'moderado' END, NULL, updated_at
FROM checkout
WHERE cardio_json IS NOT NULL AND json_valid(cardio_json)
  AND cardio_json ->> '$.type' IN ('Running_Treadmill', 'Walking_Treadmill', 'Bicycling_Stationary', 'Recumbent_Bike', 'Elliptical_Trainer',
    'Stairmaster', 'Rowing_Stationary', 'Trail_Running_Walking', 'Rope_Jumping', 'HIIT', 'Running_Outdoor', 'Walking_Outdoor', 'Swimming',
    'Sprints', 'Futsal', 'Futebol', 'Tenis', 'Beach_Tennis', 'Basquete', 'Volei', 'Luta', 'Outro_Esporte')
  AND typeof(cardio_json ->> '$.minutes') IN ('integer', 'real') AND round(cardio_json ->> '$.minutes') BETWEEN 1 AND 300
ON CONFLICT(user_id, id) DO NOTHING;

-- 3) No máximo um cardio do checkout por conta e dia.
CREATE UNIQUE INDEX cardio_log_checkout_dia ON cardio_log(user_id, date) WHERE id GLOB 'ck-*';
