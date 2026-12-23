-- #625 Dois itens de operador novos no histórico de aceites: `transferencia_ia_app` (a IA que o app usa por conta dele) e
-- `transferencia_voz` (ditado). O SQLite não altera CHECK: a tabela é refeita (mesmo padrão da 0254), com as linhas copiadas
-- como estão (o id é mantido: o estado de um item é o último evento dele). Nada referencia consent. O código antigo continua
-- entendendo o banco novo. Sem transação explícita (D1).
CREATE TABLE consent_625 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  doc TEXT NOT NULL CHECK (doc IN ('termos', 'privacidade', 'aviso_saude', 'saude_dados', 'transferencia_internacional', 'transferencia_google', 'transferencia_ia', 'transferencia_off', 'transferencia_osm', 'maior18', 'medicao_detalhada', 'relogio', 'relogio_transferencia', 'transferencia_ia_app', 'transferencia_voz')),
  versao TEXT NOT NULL CHECK (length(versao) BETWEEN 1 AND 20),
  aceito_em INTEGER NOT NULL,
  ip_hash TEXT CHECK (ip_hash IS NULL OR length(ip_hash) <= 128),
  hash TEXT CHECK (hash IS NULL OR length(hash) = 64),
  acao TEXT NOT NULL DEFAULT 'aceito' CHECK (acao IN ('aceito', 'revogado')),
  controle TEXT NOT NULL DEFAULT 'cadastro' CHECK (controle IN ('cadastro', 'reaceite', 'privacidade'))
);
INSERT INTO consent_625 (id, user_id, doc, versao, aceito_em, ip_hash, hash, acao, controle)
  SELECT id, user_id, doc, versao, aceito_em, ip_hash, hash, acao, controle FROM consent ORDER BY id;
DROP TABLE consent;
ALTER TABLE consent_625 RENAME TO consent;
CREATE INDEX idx_consent_user_item ON consent (user_id, doc, id);
CREATE TRIGGER consent_so_insercao BEFORE UPDATE ON consent BEGIN SELECT RAISE(ABORT, 'consent é só inserção'); END;
