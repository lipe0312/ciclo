-- #234 Conta de administração separada da conta de treino do dono.
-- O papel `owner` passa a ser só administração (convites, pessoas, fases, reset, espelho, log); o Worker recusa treino,
-- MCP e chave de API para ele. Os dados de treino NÃO mudam de lugar: a troca de papel é feita depois do deploy por um
-- convite de uso único (POST /api/account/invites/admin → o dono cria a passkey da conta de administração), que numa
-- transação só cria a conta nova como owner, rebaixa a atual para user e passa os convites para a administração.
-- Roteiro e rollback: docs/05-deploy-gratis.md ("Separar a conta de administração").

-- Marca que só a conta de administração liga e desliga (Face ID recente): esta conta de treino pode ser espelhada.
ALTER TABLE user ADD COLUMN espelho_autorizado INTEGER NOT NULL DEFAULT 0 CHECK (espelho_autorizado IN (0, 1));

-- Convite da conta de administração: papel = 'owner' (NULL = convite comum ou reset de acesso).
ALTER TABLE invites ADD COLUMN papel TEXT CHECK (papel IS NULL OR papel = 'owner');

-- Log de administração (só da conta de administração): ação, id do alvo (conta, convite ou fase) e data.
-- Nunca e-mail nem dado de saúde. Sai no export da própria conta de administração, nunca no de uma conta de treino.
CREATE TABLE admin_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  acao TEXT NOT NULL CHECK (acao IN ('conta_admin_criada', 'convite_criado', 'convite_admin_criado', 'convite_revogado', 'acesso_resetado',
    'fase_criada', 'fase_editada', 'espelho_ligado', 'espelho_desligado')),
  alvo TEXT CHECK (alvo IS NULL OR length(alvo) BETWEEN 1 AND 64),
  created_at INTEGER NOT NULL
);
CREATE INDEX admin_log_user ON admin_log(user_id, created_at);

-- Só um convite de administração pendente por vez (gerar outro apaga o anterior no mesmo batch; corrida não deixa dois links).
CREATE UNIQUE INDEX invites_um_admin_pendente ON invites(papel) WHERE papel = 'owner' AND used_at IS NULL;

-- Como a sessão confirmou a pessoa por último: 'passkey' (login, cadastro ou Face ID de novo), 'recuperacao' ou 'google'.
-- Ação de administração aceita só 'passkey' recente (core/papeis.ts faceIdAdminOk). NULL = sessão de antes da #234.
ALTER TABLE sessions ADD COLUMN reauth_via TEXT CHECK (reauth_via IS NULL OR reauth_via IN ('passkey', 'recuperacao', 'google'));
