-- #630 Versões do perfil de treino gravadas pelo app enquanto os Primeiros passos estavam pendentes. Só nelas o valor novo de peso,
-- altura e idade substitui o anterior (a resposta era rascunho); as de antes, as do Claude e as de conta concluída nunca mudam.
ALTER TABLE profile_history ADD COLUMN rascunho INTEGER NOT NULL DEFAULT 0 CHECK (rascunho IN (0, 1));
