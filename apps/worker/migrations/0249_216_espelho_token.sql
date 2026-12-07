-- #216 Cópia semanal da conta de treino do dono para o staging (o staging puxa; a produção só responde).

-- Token "espelho:ler" (produção): só para conta de treino com espelho_autorizado (#234); escopo único (GET /api/espelho/export);
-- guardado só como SHA-256; vence 90 dias depois de criado; revogável em Conta. Um ativo por conta (gerar outro revoga o anterior).
CREATE TABLE espelho_token (
  id TEXT PRIMARY KEY CHECK (length(id) = 16),
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  hash TEXT NOT NULL CHECK (length(hash) = 64),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL CHECK (expires_at > created_at),
  revoked_at INTEGER,
  last_used_at INTEGER
);
CREATE INDEX espelho_token_user ON espelho_token(user_id, created_at);
CREATE UNIQUE INDEX espelho_token_um_ativo ON espelho_token(user_id) WHERE revoked_at IS NULL;

-- Cada uso do token (produção): quando, qual lote e as contagens por tabela. Nunca conteúdo.
CREATE TABLE espelho_uso (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  token_id TEXT NOT NULL CHECK (length(token_id) = 16),
  at INTEGER NOT NULL,
  lote INTEGER NOT NULL CHECK (lote BETWEEN 1 AND 50),
  de INTEGER NOT NULL CHECK (de BETWEEN 1 AND 50),
  contagens TEXT NOT NULL CHECK (length(contagens) <= 2000)
);
CREATE INDEX espelho_uso_user ON espelho_uso(user_id, at);

-- Rodadas do cron do staging: quando, ok|erro, código fixo do erro e as contagens. Sem conta (é do ambiente) e sem dado.
CREATE TABLE espelho_rodada (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ok', 'erro')),
  codigo TEXT CHECK (codigo IS NULL OR length(codigo) BETWEEN 1 AND 20),
  contagens TEXT CHECK (contagens IS NULL OR length(contagens) <= 2000),
  gerado_em TEXT CHECK (gerado_em IS NULL OR length(gerado_em) <= 30),
  avisado_at INTEGER
);
CREATE INDEX espelho_rodada_at ON espelho_rodada(at);

-- Estado do espelho por conta no staging: a última cópia boa que ESTA conta recebeu (a faixa usa esta, não a do ambiente) e o
-- aviso de falha pendente para o push (consumido quando o service worker pergunta o texto; nunca uma janela global).
CREATE TABLE espelho_conta (
  user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
  ok_at INTEGER,
  gerado_em TEXT CHECK (gerado_em IS NULL OR length(gerado_em) <= 30),
  aviso_em INTEGER
);
