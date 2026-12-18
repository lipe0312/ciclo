-- #377 Medição de uso no servidor (L-07). Duas tabelas, nenhuma com a coluna de conta (por isso ficam fora do USER_TABLES):
-- * uso_agregado (nível A, sempre): contagem por dia de São Paulo, evento e chave (tela, botão, passo, sim/não, origem). Sem
--   identidade nem pseudônimo: o servidor descarta quem mandou antes de gravar. Não é dado pessoal (LGPD art. 5º, III e art. 12).
--   `pessoas_ativas` é só o número do dia, que o cron calcula do último acesso que já existe. Leitura: grupo com menos de 5 some.
-- * uso_detalhado (nível B, opt-in): só com o item `medicao_detalhada` em vigor e aceito. Pseudônimo = HMAC(ANALYTICS_SALT, conta),
--   64 hex. Só tela vista (contagem e segundos). 90 dias (o cron apaga); revogar o item ou apagar a conta apaga as linhas na hora.
-- Nunca: peso, dor, comida, exame, mídia, texto digitado, IP ou user agent. As listas fechadas moram no core (uso.ts); aqui o CHECK
-- só segura o formato (letras minúsculas, dígitos, _ e -).
CREATE TABLE uso_agregado (
  dia TEXT NOT NULL CHECK (dia GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  evento TEXT NOT NULL CHECK (evento IN ('tela_vista', 'acao', 'primeiros_passos', 'ia_conectada', 'semana_gerada', 'pessoas_ativas')),
  chave TEXT NOT NULL CHECK (length(chave) BETWEEN 1 AND 40 AND chave NOT GLOB '*[^-a-z0-9_]*'),
  contagem INTEGER NOT NULL CHECK (contagem >= 0),
  PRIMARY KEY (dia, evento, chave)
);

CREATE TABLE uso_detalhado (
  pseudonimo TEXT NOT NULL CHECK (length(pseudonimo) = 64 AND pseudonimo NOT GLOB '*[^0-9a-f]*'),
  dia TEXT NOT NULL CHECK (dia GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  tela TEXT NOT NULL CHECK (length(tela) BETWEEN 1 AND 40 AND tela NOT GLOB '*[^-a-z]*'),
  contagem INTEGER NOT NULL CHECK (contagem >= 0),
  segundos INTEGER NOT NULL CHECK (segundos BETWEEN 0 AND 86400),
  PRIMARY KEY (pseudonimo, dia, tela)
);
-- o cron apaga por dia (retenção de 90 dias)
CREATE INDEX uso_detalhado_dia ON uso_detalhado(dia);
