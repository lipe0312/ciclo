-- #678 (ADR-0023) Índice dos clipes do catálogo de exercícios. Conteúdo do app, igual para todas as contas: não tem dono e nunca guarda
-- dado de pessoa. Só o script do dono (npm run animacoes:publicar) escreve. O CHECK prende a chave ao prefixo catalogo/ do R2.
CREATE TABLE catalogo_midia (
  exercicio TEXT NOT NULL CHECK (length(exercicio) BETWEEN 1 AND 80 AND exercicio NOT GLOB '*[^A-Za-z0-9_-]*'),
  tema TEXT NOT NULL CHECK (tema IN ('escuro', 'claro')),
  formato TEXT NOT NULL CHECK (formato IN ('webm', 'mp4', 'webp')),
  hash TEXT NOT NULL CHECK (length(hash) = 16 AND hash NOT GLOB '*[^0-9a-f]*'),
  r2_key TEXT NOT NULL CHECK (r2_key = 'catalogo/' || exercicio || '/' || tema || '-' || hash || '.' || formato),
  bytes INTEGER NOT NULL CHECK (bytes > 0),
  PRIMARY KEY (exercicio, tema, formato)
) WITHOUT ROWID;
