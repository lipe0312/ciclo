-- Ciclo · #199 Fonte única dos registros do dia (mapa: docs/arquitetura/fonte-unica-dia.md). Por conta e dia; nenhuma linha
-- de registro é apagada. As regras são as de @ciclo/core registros-dia (presencaUnificada, checkoutCardioEntry), testadas
-- com dados antigos duplicados e divergentes em apps/worker/test/fonte-unica-199.test.ts.

-- 1) Presença: attendance é a dona do "foi treinar?". checkout.trained deixa de ser lido e gravado (o Diário deriva da presença).
-- a) Divergentes: vence o updated_at mais recente (empate: a presença), exceto o treino gravado no app ('inicio'/'fim').
--    Compatível = fui ↔ 1; nao_fui ou folga ↔ 0 (folga já é "não treinou").
UPDATE attendance AS a SET status = CASE c.trained WHEN 1 THEN 'fui' ELSE 'nao_fui' END, reason = NULL, source = c.source, updated_at = c.updated_at
FROM checkout AS c
WHERE c.user_id = a.user_id AND c.date = a.date AND c.trained IS NOT NULL
  AND (a.status = 'fui') <> (c.trained = 1)
  AND NOT (a.status = 'fui' AND a.source IN ('inicio', 'fim'))
  AND c.updated_at > a.updated_at;
-- b) Só no checkout: vira presença, com a origem e a hora do checkout.
INSERT INTO attendance (user_id, date, status, source, updated_at)
SELECT user_id, date, CASE trained WHEN 1 THEN 'fui' ELSE 'nao_fui' END, source, updated_at FROM checkout WHERE trained IS NOT NULL
ON CONFLICT(user_id, date) DO NOTHING;
-- c) A cópia sai: a coluna fica (legado, como alcohol_units na 0197), vazia.
UPDATE checkout SET trained = NULL WHERE trained IS NOT NULL;

-- 2) Cardio: cardio_log é o dono de tipo, minutos e intensidade; checkout.cardio_json guarda só os passos.
-- a) Cardio do checkout sem a linha "ck-<data>" (ex.: apagada da lista de cardio, mas visível no Diário): volta a existir.
--    Se a linha já existe, ela vence (é a que Saúde, Hoje, Evolução e MCP já somavam).
INSERT INTO cardio_log (user_id, id, date, type, minutes, intensity, distance_km, created_at)
SELECT user_id, 'ck-' || date, date, cardio_json ->> '$.type', CAST(round(cardio_json ->> '$.minutes') AS INTEGER),
  CASE WHEN cardio_json ->> '$.intensity' IN ('zona2', 'moderado', 'intervalado') THEN cardio_json ->> '$.intensity' ELSE 'moderado' END, NULL, updated_at
FROM checkout
WHERE cardio_json IS NOT NULL AND length(cardio_json ->> '$.type') BETWEEN 1 AND 60
  AND typeof(cardio_json ->> '$.minutes') IN ('integer', 'real') AND round(cardio_json ->> '$.minutes') BETWEEN 1 AND 300
ON CONFLICT(user_id, id) DO NOTHING;
-- b) O checkout fica só com os passos.
UPDATE checkout SET cardio_json = CASE
    WHEN typeof(cardio_json ->> '$.steps') IN ('integer', 'real') AND (cardio_json ->> '$.steps') >= 0 THEN json_object('steps', cardio_json ->> '$.steps')
    ELSE NULL END
WHERE cardio_json IS NOT NULL;
-- c) No máximo um cardio do checkout por conta e dia.
CREATE UNIQUE INDEX cardio_log_checkout_dia ON cardio_log(user_id, date) WHERE id GLOB 'ck-*';
