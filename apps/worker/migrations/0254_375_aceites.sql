-- #375 Prova forte do aceite e consentimentos separados (LGPD art. 8º, § 2º; art. 11, I; art. 33, VIII).
-- A `consent` deixa de ser "uma linha por (conta, doc, versão)" e vira um HISTÓRICO SÓ DE INSERÇÃO: cada aceite ou revogação é uma
-- linha nova (id crescente), com o texto aceito (versao + hash SHA-256), o controle acionado e o HMAC do IP. A coluna `doc` passa a
-- guardar o ITEM do consentimento (termos, privacidade, aviso_saude, saude_dados, transferencia_internacional, as quatro transferências opcionais
-- google/ia/off/osm, maior18, medicao_detalhada, relogio, relogio_transferencia); o estado de um item é o ÚLTIMO evento dele. Revogar = linha 'revogado'.
-- O SQLite não altera CHECK nem PK: a tabela é refeita (padrão "refazer tabela" da #204) e as linhas antigas são copiadas na ordem
-- de gravação (aceito_em, depois rowid: o id novo, crescente, nasce nessa ordem). Linhas antigas ficam como estão: versão que já tinham (2026-11-14), hash NULL (não havia hash), controle 'cadastro',
-- acao 'aceito'. Quando o dono publicar os textos novos (CONSENT_VERSAO muda), conta antiga faz o re-aceite. Nada referencia consent.
-- O código antigo continua entendendo o banco novo (colunas novas têm padrão). Sem transação explícita (D1).

CREATE TABLE consent_375 (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  doc TEXT NOT NULL CHECK (doc IN ('termos', 'privacidade', 'aviso_saude', 'saude_dados', 'transferencia_internacional', 'transferencia_google', 'transferencia_ia', 'transferencia_off', 'transferencia_osm', 'maior18', 'medicao_detalhada', 'relogio', 'relogio_transferencia')),
  versao TEXT NOT NULL CHECK (length(versao) BETWEEN 1 AND 20),
  aceito_em INTEGER NOT NULL,
  ip_hash TEXT CHECK (ip_hash IS NULL OR length(ip_hash) <= 128),
  hash TEXT CHECK (hash IS NULL OR length(hash) = 64),
  acao TEXT NOT NULL DEFAULT 'aceito' CHECK (acao IN ('aceito', 'revogado')),
  controle TEXT NOT NULL DEFAULT 'cadastro' CHECK (controle IN ('cadastro', 'reaceite', 'privacidade'))
);
INSERT INTO consent_375 (user_id, doc, versao, aceito_em, ip_hash) SELECT user_id, doc, versao, aceito_em, ip_hash FROM consent ORDER BY aceito_em, rowid;
DROP TABLE consent;
ALTER TABLE consent_375 RENAME TO consent;
CREATE INDEX idx_consent_user_item ON consent (user_id, doc, id);
-- Só inserção: nenhuma linha muda. Apagar a conta apaga tudo (DELETE por user_id, e o CASCADE); por isso não há trava de DELETE.
CREATE TRIGGER consent_so_insercao BEFORE UPDATE ON consent BEGIN SELECT RAISE(ABORT, 'consent é só inserção'); END;

-- Versões dos textos legais com o hash (a prova do que cada aceite mostrava). Não é dado pessoal (sem user_id); só inserção e
-- sem DELETE: o worker grava com INSERT OR IGNORE na primeira vez que um aceite usa aquela versão publicada.
CREATE TABLE texto_legal (
  doc TEXT NOT NULL CHECK (doc IN ('termos', 'privacidade', 'saude', 'medicao')),
  versao TEXT NOT NULL CHECK (length(versao) BETWEEN 1 AND 20),
  sha256 TEXT NOT NULL CHECK (length(sha256) = 64),
  publicado_em TEXT NOT NULL,
  PRIMARY KEY (doc, versao)
);
CREATE TRIGGER texto_legal_so_insercao BEFORE UPDATE ON texto_legal BEGIN SELECT RAISE(ABORT, 'texto_legal é só inserção'); END;
CREATE TRIGGER texto_legal_sem_apagar BEFORE DELETE ON texto_legal BEGIN SELECT RAISE(ABORT, 'texto_legal é só inserção'); END;
