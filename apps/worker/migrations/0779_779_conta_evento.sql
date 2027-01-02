-- #779 Registro de segurança da conta: entradas (certas e sem sucesso), passkeys, Google, códigos novos, saídas, exportação, conectores de IA,
-- reset de acesso, pedidos de exclusão ou bloqueio e troca de e-mail.
-- Tabela própria, e não a admin_log: aquela é só da administração, tem linhas que o app consulta para decidir (separação de contas,
-- espera da troca de e-mail, revisão, pedido pelo contato), não guarda resultado e crescer o CHECK dela exige refazer a tabela.
-- Nunca e-mail, IP, token, user-agent, nome de conector ou texto da pessoa. Guarda e limites: core (eventos-conta.ts); o cron limpa.

-- Uma linha por evento. `dia` preenchido = linha de soma: as entradas sem sucesso (sempre) e os eventos iguais além do teto.
-- `por` = feito pela administração (nunca diz quem). Sem AUTOINCREMENT: com ele, sqlite_sequence seria escrita mesmo no teto.
CREATE TABLE conta_evento (
  id INTEGER PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
  tipo TEXT NOT NULL CHECK (tipo IN ('entrada', 'passkey_criada', 'passkey_removida', 'sessao_encerrada', 'sessoes_encerradas', 'exportacao', 'conector_ligado', 'conector_desligado',
    'google_ligado', 'google_desligado', 'codigos_novos', 'exclusao_pedida', 'bloqueio_pedido', 'email_trocado', 'acesso_resetado')),
  meio TEXT CHECK (meio IN ('passkey', 'google', 'codigo')),
  resultado TEXT NOT NULL CHECK (resultado IN ('ok', 'falha')),
  aparelho TEXT CHECK (aparelho IN ('iPhone', 'iPad', 'Android', 'Mac', 'Windows', 'Linux', 'Outro')),
  por TEXT CHECK (por IN ('administracao')),
  vezes INTEGER NOT NULL DEFAULT 1 CHECK (vezes >= 1),
  created_at INTEGER NOT NULL,
  dia TEXT CHECK (dia GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  CHECK ((tipo = 'entrada') = (meio IS NOT NULL)),
  CHECK (resultado = 'ok' OR dia IS NOT NULL),
  CHECK (resultado = 'ok' OR tipo = 'entrada'),
  CHECK (dia IS NOT NULL OR vezes = 1)
);
CREATE INDEX conta_evento_user ON conta_evento(user_id, created_at);
CREATE INDEX conta_evento_guarda ON conta_evento(created_at);
CREATE UNIQUE INDEX conta_evento_soma ON conta_evento(user_id, tipo, resultado, IFNULL(meio, ''), IFNULL(aparelho, ''), IFNULL(por, ''), dia) WHERE dia IS NOT NULL;

-- Entradas sem sucesso em que não se sabe a conta: só a contagem do dia, no app inteiro. Sem pessoa, sem meio e sem origem.
CREATE TABLE entrada_falha_dia (
  dia TEXT PRIMARY KEY CHECK (dia GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  vezes INTEGER NOT NULL CHECK (vezes >= 1)
) WITHOUT ROWID;
