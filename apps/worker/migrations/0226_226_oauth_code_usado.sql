-- #226 (ASVS V10.4.2, RFC 6749 §4.1.2): código de autorização já trocado, guardado só como SHA-256 por 10 min e ligado
-- à conexão (mcp_token) que ele emitiu. Reuso dentro do prazo → invalid_grant e a conexão (access + refresh, inclusive
-- os girados, que ficam na mesma linha) é revogada. Técnica: não exporta; sai com a conta; o cron horário limpa os vencidos.
CREATE TABLE oauth_code_usado (
  code_hash TEXT PRIMARY KEY CHECK (length(code_hash) = 64),
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  token_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX oauth_code_usado_exp ON oauth_code_usado(expires_at);
