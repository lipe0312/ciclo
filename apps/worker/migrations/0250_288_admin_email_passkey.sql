-- #288 Conta de administração: trocar o e-mail por passkey (sem e-mail) e o log de login, troca de e-mail e passkeys (ADR-0019).
-- Só o CHECK de admin_log.acao cresce (login, email_trocado, passkey_adicionada, passkey_removida). O SQLite não altera um CHECK:
-- a tabela é refeita com as mesmas colunas, as linhas copiadas e o índice recriado (padrão "refazer tabela" da #133/#170).
-- Nada referencia admin_log, então trocar a tabela não perde vínculo; o código antigo continua entendendo o banco novo.
-- Nunca e-mail nem dado de saúde no log: só a ação, o id do alvo e a data. Sem transação explícita (D1).

CREATE TABLE admin_log_288 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  acao TEXT NOT NULL CHECK (acao IN ('conta_admin_criada', 'convite_criado', 'convite_admin_criado', 'convite_revogado', 'acesso_resetado',
    'fase_criada', 'fase_editada', 'espelho_ligado', 'espelho_desligado',
    'login', 'email_trocado', 'passkey_adicionada', 'passkey_removida')),
  alvo TEXT CHECK (alvo IS NULL OR length(alvo) BETWEEN 1 AND 64),
  created_at INTEGER NOT NULL
);
INSERT INTO admin_log_288 (id, user_id, acao, alvo, created_at) SELECT id, user_id, acao, alvo, created_at FROM admin_log;
DROP TABLE admin_log;
ALTER TABLE admin_log_288 RENAME TO admin_log;
CREATE INDEX admin_log_user ON admin_log(user_id, created_at);
