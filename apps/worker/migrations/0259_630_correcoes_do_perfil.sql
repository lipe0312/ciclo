-- #630 Quantas vezes a pessoa corrigiu um erro (ou apagou cópias) no perfil de treino. Escrita de aparelho que montou os dados antes
-- da última correção (ou de app antigo) não mexe em peso, altura nem idade: o valor errado não volta. Só o número; vive na linha da
-- conta: sai no export (user) e some junto quando a conta é apagada.
ALTER TABLE user ADD COLUMN perfil_correcoes INTEGER NOT NULL DEFAULT 0 CHECK (perfil_correcoes >= 0);
