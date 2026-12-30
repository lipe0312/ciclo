-- Ciclo · #573 Comida com 4 macros: carboidrato e gordura visíveis e grátis (a meta padrão continua só a proteína).
-- Só ADD COLUMN em food_log. carb/fat = gramas do registro, NULL = sem valor (registro antigo, bebida, item sem o dado):
-- a tela mostra "—", nunca um zero falso. Os valores saem da food_item (por 100 g, 0009_43), da base comum e do item
-- informado pelo Chat (carb/fat opcionais). A meta personalizada de cada um fica no perfil (diet.carbMeta/gordMeta, 0 = desligada).
ALTER TABLE food_log ADD COLUMN carb REAL CHECK (carb IS NULL OR carb BETWEEN 0 AND 2500);
ALTER TABLE food_log ADD COLUMN fat REAL CHECK (fat IS NULL OR fat BETWEEN 0 AND 1000);
