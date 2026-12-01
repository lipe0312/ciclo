-- Álcool é uma resposta no checkout. Cada quantidade pertence a um registro da Comida.
ALTER TABLE checkout ADD COLUMN alcohol_yes INTEGER CHECK (alcohol_yes IN (0,1));
ALTER TABLE food_log ADD COLUMN bebida INTEGER NOT NULL DEFAULT 0 CHECK (bebida IN (0,1));
ALTER TABLE food_log ADD COLUMN bebida_ml REAL CHECK (bebida_ml > 0 AND bebida_ml <= 10000);
ALTER TABLE food_log ADD COLUMN bebida_teor REAL CHECK (bebida_teor IS NULL OR (bebida_ml IS NOT NULL AND bebida_teor > 0 AND bebida_teor <= 100));
ALTER TABLE food_log ADD COLUMN bebida_estimada INTEGER NOT NULL DEFAULT 0 CHECK (bebida_estimada IN (0,1));
ALTER TABLE food_log ADD COLUMN bebida_diario INTEGER NOT NULL DEFAULT 0 CHECK (bebida_diario IN (0,1));

UPDATE checkout SET alcohol_yes = (alcohol_units > 0) WHERE alcohol_units IS NOT NULL;
-- A edição manual já substituiu a estimativa: conserva kcal, origem e o registro da pessoa.
UPDATE food_log SET bebida = 1, bebida_estimada = (manual = 0), bebida_diario = (manual = 0) WHERE id GLOB 'bebida-*';

-- Reaproveita o registro legado do recap. Só uma linha por conta/dia recebe a estimativa do checkout.
UPDATE food_log AS f SET bebida_ml = c.alcohol_units * 50, bebida_teor = 40,
  kcal = round(c.alcohol_units * 50 * 0.40 * 0.789 * 7), kcal_est = round(c.alcohol_units * 50 * 0.40 * 0.789 * 7)
FROM checkout AS c WHERE c.user_id = f.user_id AND c.date = f.date AND c.alcohol_units > 0
  AND f.id = (SELECT min(b.id) FROM food_log b WHERE b.user_id = c.user_id AND b.date = c.date AND b.bebida_diario = 1);

INSERT INTO food_log (user_id, id, date, raw_text, kcal, protein, kcal_est, protein_est, source, created_at,
  bebida, bebida_ml, bebida_teor, bebida_estimada, bebida_diario)
SELECT c.user_id, lower(hex(randomblob(16))), c.date, 'Bebida (estimativa do registro antigo)',
  round(c.alcohol_units * 50 * 0.40 * 0.789 * 7), 0, round(c.alcohol_units * 50 * 0.40 * 0.789 * 7), 0, 'local', c.updated_at,
  1, c.alcohol_units * 50, 40, 1, 1 FROM checkout c WHERE c.alcohol_units > 0
  AND NOT EXISTS (SELECT 1 FROM food_log f WHERE f.user_id = c.user_id AND f.date = c.date AND f.bebida = 1);
