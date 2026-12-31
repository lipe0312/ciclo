-- #621 Pedido do titular que chega pelo contato (docs/18 §3.4 e §6.3). O bloqueio a pedido vive na linha da conta: vale enquanto
-- `bloqueado_ate` está no futuro e cai sozinho (nenhuma rotina precisa rodar). `bloqueio_aviso` = falta dizer à pessoa que acabou.
ALTER TABLE user ADD COLUMN bloqueado_ate INTEGER;
ALTER TABLE user ADD COLUMN bloqueio_renovado INTEGER NOT NULL DEFAULT 0 CHECK (bloqueio_renovado IN (0, 1));
ALTER TABLE user ADD COLUMN bloqueio_aviso INTEGER NOT NULL DEFAULT 0 CHECK (bloqueio_aviso IN (0, 1));

-- A data que uma exclusão desfeita tinha: outra, pelo contato, não sai antes dela. A rotina limpa quando passa.
ALTER TABLE user ADD COLUMN exclusao_nao_antes INTEGER;

-- `canal` = o pedido foi aberto pela administração, em nome da pessoa: o TIPO da prova (nunca documento ou texto) e o dia em que
-- chegou. Os pedidos que já existem são todos do app. (A 0256 fica como está: pode já ter rodado.)
ALTER TABLE pedido_titular ADD COLUMN origem TEXT NOT NULL DEFAULT 'app' CHECK (origem IN ('app', 'canal'));
ALTER TABLE pedido_titular ADD COLUMN prova TEXT CHECK (prova IN ('segundo_canal', 'procuracao', 'representante_legal'));
ALTER TABLE pedido_titular ADD COLUMN recebido_em INTEGER
  CHECK (origem = 'app' OR (tipo = 'eliminar_conta' AND prova IS NOT NULL AND recebido_em IS NOT NULL));
-- Quando a administração respondeu à pessoa: as 48 h contam daqui, e sem isto a rotina não apaga pedido do contato.
ALTER TABLE pedido_titular ADD COLUMN respondido_em INTEGER CHECK (respondido_em IS NULL OR origem = 'canal');
-- Quem começou a desfazer: se parar no meio, a rotina termina com o registro certo (só o desfazer da pessoa gera espera).
ALTER TABLE pedido_titular ADD COLUMN desfazendo TEXT CHECK (desfazendo IN ('pessoa', 'administracao'));

-- O CHECK de admin_log.acao ganha as ações do contato, e a linha guarda o TIPO da prova (nunca documento nem texto) e
-- o que foi pedido (a espera de um não prende o outro). O SQLite não altera um CHECK: a tabela é refeita, as linhas copiadas e o índice recriado (mesmo padrão da 0250 e da 0257).
CREATE TABLE admin_log_621 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  acao TEXT NOT NULL CHECK (acao IN ('conta_admin_criada', 'convite_criado', 'convite_admin_criado', 'convite_revogado', 'acesso_resetado',
    'fase_criada', 'fase_editada', 'espelho_ligado', 'espelho_desligado',
    'login', 'email_trocado', 'passkey_adicionada', 'passkey_removida',
    'revisao_aberta', 'revisao_liberada', 'revisao_mantida', 'revisao_apagada',
    'canal_exclusao', 'canal_bloqueio', 'canal_renovacao', 'canal_cancelado', 'canal_desfeito', 'canal_encerrado', 'canal_respondido')),
  alvo TEXT CHECK (alvo IS NULL OR length(alvo) BETWEEN 1 AND 64),
  created_at INTEGER NOT NULL,
  prova TEXT CHECK (prova IN ('segundo_canal', 'procuracao', 'representante_legal')),
  pedido TEXT CHECK (pedido IN ('exclusao', 'bloqueio')),
  CHECK ((acao LIKE 'canal%') = (pedido IS NOT NULL))
);
INSERT INTO admin_log_621 (id, user_id, acao, alvo, created_at) SELECT id, user_id, acao, alvo, created_at FROM admin_log;
DROP TABLE admin_log;
ALTER TABLE admin_log_621 RENAME TO admin_log;
CREATE INDEX admin_log_user ON admin_log(user_id, created_at);
CREATE INDEX admin_log_canal ON admin_log(alvo, pedido, id) WHERE pedido IS NOT NULL;
