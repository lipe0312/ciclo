-- #397 Preferência de aparência por conta (D-01 §3.1 e §6): tema, aparência, vidro e gráficos acompanham a pessoa em
-- qualquer aparelho. Mora na ui_pref (#73), que já entra no export e na exclusão da conta. NULL = padrão do core
-- (APARENCIA_PADRAO: reishi, escuro, padrao, auto); conta sem linha também. Só ADD COLUMN, sem texto livre.
-- O tema aceita id curto em minúsculas (a lista fechada fica no core, TEMA_IDS, e a rota recusa o resto): tema novo sem migration.
ALTER TABLE ui_pref ADD COLUMN tema TEXT CHECK (tema IS NULL OR (length(tema) BETWEEN 1 AND 20 AND tema NOT GLOB '*[^a-z]*'));
ALTER TABLE ui_pref ADD COLUMN modo TEXT CHECK (modo IS NULL OR modo IN ('sistema', 'claro', 'escuro'));
ALTER TABLE ui_pref ADD COLUMN vidro TEXT CHECK (vidro IS NULL OR vidro IN ('padrao', 'solido'));
ALTER TABLE ui_pref ADD COLUMN graf TEXT CHECK (graf IS NULL OR graf IN ('auto', 'alto', 'eco'));
