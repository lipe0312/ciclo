-- #565 Conta em revisão: alguém declarou idade abaixo de 18 na conta. Só o booleano; a idade informada não é guardada em lugar
-- nenhum. Vive na linha da conta: sai no export (user) e some junto quando a conta é apagada.
ALTER TABLE user ADD COLUMN em_revisao INTEGER NOT NULL DEFAULT 0 CHECK (em_revisao IN (0, 1));

-- A administração libera ou mantém: o CHECK de admin_log.acao ganha as duas ações. O SQLite não altera um CHECK: a tabela é
-- refeita com as mesmas colunas, as linhas copiadas e o índice recriado (mesmo padrão da 0250). Nada referencia admin_log.
CREATE TABLE admin_log_565 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  acao TEXT NOT NULL CHECK (acao IN ('conta_admin_criada', 'convite_criado', 'convite_admin_criado', 'convite_revogado', 'acesso_resetado',
    'fase_criada', 'fase_editada', 'espelho_ligado', 'espelho_desligado',
    'login', 'email_trocado', 'passkey_adicionada', 'passkey_removida',
    'revisao_aberta','revisao_liberada', 'revisao_mantida','revisao_apagada')),
  alvo TEXT CHECK (alvo IS NULL OR length(alvo) BETWEEN 1 AND 64),
  created_at INTEGER NOT NULL
);
INSERT INTO admin_log_565 (id, user_id, acao, alvo, created_at) SELECT id, user_id, acao, alvo, created_at FROM admin_log;
DROP TABLE admin_log;
ALTER TABLE admin_log_565 RENAME TO admin_log;
CREATE INDEX admin_log_user ON admin_log(user_id, created_at);
