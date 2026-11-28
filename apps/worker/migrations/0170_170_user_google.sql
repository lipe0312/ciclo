-- Ciclo · #170 Entrar com Google (ADR-0017). A conta fica presa ao `sub` do Google (identificador fixo), nunca ao e-mail.
-- Guarda só o sub e o e-mail do momento do vínculo (para a pessoa reconhecer em Conta). Nada de foto, nome ou perfil do Google.
-- Uma conta tem no máximo um Google, e um Google entra em no máximo uma conta. Entra no apagar e no export da conta (USER_TABLES).
CREATE TABLE user_google (
  user_id TEXT NOT NULL UNIQUE REFERENCES user(id) ON DELETE CASCADE,
  sub TEXT NOT NULL UNIQUE CHECK (length(sub) BETWEEN 1 AND 255),
  email_no_vinculo TEXT NOT NULL CHECK (email_no_vinculo = lower(email_no_vinculo) AND length(email_no_vinculo) BETWEEN 3 AND 254),
  created_at INTEGER NOT NULL,
  last_used_at INTEGER
);

-- O SQLite não altera um CHECK: as duas tabelas abaixo são refeitas com as mesmas colunas e restrições, e só o CHECK muda
-- (padrão "refazer tabela" da #133). Nada referencia sessions nem auth_challenge, então trocar a tabela não perde vínculo.
-- O código antigo continua entendendo o banco novo (os valores antigos seguem válidos). Sem transação explícita (D1).

-- Sessão de login: via ganha 'google'.
CREATE TABLE sessions_170 (
  id_hash TEXT PRIMARY KEY CHECK (length(id_hash) = 64),
  id TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  last_seen_at INTEGER,
  user_agent TEXT CHECK (user_agent IS NULL OR length(user_agent) <= 300),
  via TEXT NOT NULL CHECK (via IN ('passkey', 'recuperacao', 'google')),
  reauth_at INTEGER,
  trava INTEGER NOT NULL DEFAULT 0 CHECK (trava IN (0, 1)),
  aviso_ok INTEGER
);
INSERT INTO sessions_170 (id_hash, id, user_id, created_at, expires_at, last_seen_at, user_agent, via, reauth_at, trava, aviso_ok)
  SELECT id_hash, id, user_id, created_at, expires_at, last_seen_at, user_agent, via, reauth_at, trava, aviso_ok FROM sessions;
DROP TABLE sessions;
ALTER TABLE sessions_170 RENAME TO sessions;
CREATE INDEX sessions_user ON sessions(user_id, created_at);

-- Desafio de uso único: kind ganha 'google' (state de 128 bits, nonce e code_verifier do PKCE; 10 min). Técnica: não exporta.
CREATE TABLE auth_challenge_170 (
  id TEXT PRIMARY KEY,
  challenge TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('login', 'registro', 'google')),
  user_id TEXT REFERENCES user(id) ON DELETE CASCADE,
  data TEXT NOT NULL DEFAULT '{}',
  expires_at INTEGER NOT NULL
);
INSERT INTO auth_challenge_170 (id, challenge, kind, user_id, data, expires_at)
  SELECT id, challenge, kind, user_id, data, expires_at FROM auth_challenge;
DROP TABLE auth_challenge;
ALTER TABLE auth_challenge_170 RENAME TO auth_challenge;
CREATE INDEX auth_challenge_exp ON auth_challenge(expires_at);
