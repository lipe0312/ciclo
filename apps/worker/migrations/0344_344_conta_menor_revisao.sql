-- #344 Contas de antes da #565 com idade (perfil de treino) ou nascimento (cadastro) abaixo de 18 vão para revisão, com a mesma
-- marca de marcarRevisao (conta-revisao.ts): em_revisao, sem espelho e a abertura no registro (daí sai o prazo). Só dados; sem
-- nenhuma conta assim, nada muda. A regra é a do core (idadeDeMenor, nascimentoDeMenor; o dia é o de São Paulo, UTC−3).
-- Ficam de fora: a administração, conta apagada, já marcada e a que a administração já liberou.
CREATE TABLE menor_344 AS
SELECT u.id FROM user u
LEFT JOIN profile p ON p.user_id = u.id
WHERE u.role != 'owner' AND u.em_revisao = 0 AND u.deleted_at IS NULL
  AND NOT EXISTS (SELECT 1 FROM admin_log l WHERE l.acao = 'revisao_liberada' AND l.alvo = u.id)
  AND (
    CASE WHEN json_valid(p.data) THEN
      CASE json_type(p.data, '$.age')
        WHEN 'integer' THEN json_extract(p.data, '$.age') > 0 AND json_extract(p.data, '$.age') < 18
        WHEN 'real' THEN json_extract(p.data, '$.age') > 0 AND json_extract(p.data, '$.age') < 18
        WHEN 'text' THEN (json_extract(p.data, '$.age') GLOB '[0-9]' OR json_extract(p.data, '$.age') GLOB '[0-9][0-9]')
          AND CAST(json_extract(p.data, '$.age') AS INTEGER) BETWEEN 1 AND 17
      END
    END
    OR (
      date(u.nascimento, '+0 days') = u.nascimento -- data que existe (o formato o CHECK da coluna já garante)
      AND u.nascimento <= date('now', '-3 hours')
      -- anos completos, como idade() do core
      AND CAST(substr(date('now', '-3 hours'), 1, 4) AS INTEGER) - CAST(substr(u.nascimento, 1, 4) AS INTEGER)
        - (substr(date('now', '-3 hours'), 6) < substr(u.nascimento, 6)) < 18
    )
  );

INSERT INTO admin_log (user_id, acao, alvo, created_at)
SELECT o.id, 'revisao_aberta', m.id, unixepoch() * 1000
FROM menor_344 m, user o WHERE o.role = 'owner'; -- a administração é uma só

UPDATE user SET em_revisao = 1, espelho_autorizado = 0 WHERE id IN (SELECT id FROM menor_344);

DROP TABLE menor_344;
