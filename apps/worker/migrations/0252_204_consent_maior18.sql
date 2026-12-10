-- #204 A confirmação "Tenho 18 anos ou mais" do cadastro passa a ser registrada como um aceite (doc 'maior18', versão do texto
-- e data, com o mesmo HMAC do IP) e sai no export. Só o CHECK de consent.doc cresce. O SQLite não altera um CHECK: a tabela é
-- refeita com as mesmas colunas, PK e FK, e as linhas copiadas (padrão "refazer tabela" da #133/#170/#288). Nada referencia
-- consent e ela não tem índice além da PK. O código antigo continua entendendo o banco novo. Sem transação explícita (D1).

CREATE TABLE consent_204 (
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  doc TEXT NOT NULL CHECK (doc IN ('termos', 'privacidade', 'maior18')),
  versao TEXT NOT NULL CHECK (length(versao) BETWEEN 1 AND 20),
  aceito_em INTEGER NOT NULL,
  ip_hash TEXT CHECK (ip_hash IS NULL OR length(ip_hash) <= 128),
  PRIMARY KEY (user_id, doc, versao)
);
INSERT INTO consent_204 (user_id, doc, versao, aceito_em, ip_hash) SELECT user_id, doc, versao, aceito_em, ip_hash FROM consent;
DROP TABLE consent;
ALTER TABLE consent_204 RENAME TO consent;
