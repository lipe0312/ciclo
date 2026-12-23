-- #630 Versões do perfil de treino gravadas pelo app enquanto os Primeiros passos estavam pendentes. Só nelas o valor novo de peso,
-- altura e idade substitui o anterior (a resposta era rascunho); as de antes, as do Claude e as de conta concluída nunca mudam.
ALTER TABLE profile_history ADD COLUMN rascunho INTEGER NOT NULL DEFAULT 0 CHECK (rascunho IN (0, 1));
-- Quando peso, altura e idade foram corrigidos pela última vez (JSON campo → ms): a escrita que já esperava na fila antes disso
-- não grava o campo, mesmo com o valor de partida igual ao salvo (90 → 200 → 90).
ALTER TABLE profile ADD COLUMN corrigido TEXT;
