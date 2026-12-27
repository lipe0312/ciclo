-- #740 Envio único (ADR-0026): as chaves de escrita já gravadas, por conta. Um reenvio com a mesma chave não grava de novo.
-- Sem o corpo e sem a chave do aparelho: `chave` é o SHA-256 de conta + chave, `impressao` o SHA-256 de chave crua (não gravada) + rota + corpo (ou bytes
-- do arquivo) e `ref` o id do registro criado, quando há. Continua dado pessoal. O cron apaga depois de 30 dias.
CREATE TABLE envio_unico (
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  chave TEXT NOT NULL CHECK (length(chave) = 64),
  impressao TEXT NOT NULL CHECK (length(impressao) = 64),
  ref TEXT CHECK (ref IS NULL OR length(ref) <= 64),
  criado_em INTEGER NOT NULL,
  PRIMARY KEY (user_id, chave)
) WITHOUT ROWID;
CREATE INDEX envio_unico_criado ON envio_unico(criado_em);
