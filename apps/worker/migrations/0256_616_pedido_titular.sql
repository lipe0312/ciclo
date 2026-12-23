-- #616 Direitos do titular (docs/18 §4.4): o registro do pedido que apaga. Sem FK para user (a prova fica depois da conta) e sem
-- dado pessoal: nunca e-mail, nome, IP, user-agent ou texto digitado. user_id é zerado quando o vínculo deixa de ser preciso.
CREATE TABLE pedido_titular (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  codigo TEXT UNIQUE, -- público (128 bits), só na eliminação de conta já confirmada
  tipo TEXT NOT NULL CHECK (tipo IN ('eliminar_conta', 'eliminar_categoria')),
  categoria TEXT CHECK (categoria IN ('treinos', 'comida', 'dores', 'exames', 'medidas', 'diario', 'midia', 'conversas_ia', 'academias')),
  estado TEXT NOT NULL CHECK (estado IN ('aguardando_confirmacao', 'expirado', 'em_carencia', 'cancelado', 'executando', 'executado', 'comprovado', 'falhou')),
  criado_em INTEGER NOT NULL,
  expira_em INTEGER NOT NULL,
  confirmado_em INTEGER,
  executar_em INTEGER,
  encerrado_em INTEGER, -- quando terminou (expirado, cancelado ou comprovado)
  contagens TEXT, -- JSON {tabela: número}
  verificacao TEXT CHECK (verificacao IN ('ok', 'sobrou')),
  tentativas INTEGER NOT NULL DEFAULT 0,
  reservado_ate INTEGER, -- #618 reserva do executor (dois crons não fazem o mesmo) e espera até a próxima tentativa
  -- #621 `canal` = aberto pela administração, em nome da pessoa: o TIPO da prova (nunca documento ou texto) e o dia em que chegou
  origem TEXT NOT NULL DEFAULT 'app' CHECK (origem IN ('app', 'canal')),
  prova TEXT CHECK (prova IN ('segundo_canal', 'procuracao')),
  recebido_em INTEGER,
  CHECK (origem = 'app' OR (tipo = 'eliminar_conta' AND prova IS NOT NULL AND recebido_em IS NOT NULL)),
  CHECK ((tipo = 'eliminar_categoria') = (categoria IS NOT NULL)),
  CHECK (codigo IS NULL OR tipo = 'eliminar_conta')
);
CREATE INDEX pedido_titular_user ON pedido_titular (user_id);
CREATE INDEX pedido_titular_fila ON pedido_titular (estado, executar_em);
CREATE UNIQUE INDEX pedido_titular_conta_ativa ON pedido_titular (user_id) WHERE tipo = 'eliminar_conta' AND estado NOT IN ('expirado', 'cancelado', 'comprovado');

-- #618 §4.4 depois de 90 dias o registro some e fica só o número de eliminações feitas por mês e tipo (sem código, sem pessoa).
CREATE TABLE pedido_titular_total (
  mes TEXT NOT NULL,
  tipo TEXT NOT NULL CHECK (tipo IN ('eliminar_conta', 'eliminar_categoria')),
  total INTEGER NOT NULL,
  PRIMARY KEY (mes, tipo)
);

-- #617 §4.3 credencial criada numa sessão do Google não confirma a eliminação da conta por 24 h (NULL = confirma). A passkey nova
-- guarda o prazo, a sessão aberta por ela o copia, e o que for criado nessa sessão o herda (inclusive código de recuperação).
ALTER TABLE passkeys ADD COLUMN apagar_apos INTEGER;
ALTER TABLE sessions ADD COLUMN apagar_apos INTEGER;
ALTER TABLE recovery_codes ADD COLUMN apagar_apos INTEGER;

-- #618 o token do espelho de uma conta apagada: só o hash (de um segredo aleatório, sem ligação com a pessoa), 30 dias. É como a
-- produção diz ao staging "a conta não existe mais" sem confundir com token trocado.
CREATE TABLE espelho_token_apagado (
  hash TEXT PRIMARY KEY CHECK (length(hash) = 64),
  apagado_em INTEGER NOT NULL
);
