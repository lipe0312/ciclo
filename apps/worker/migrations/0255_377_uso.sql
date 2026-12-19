-- #377 Medição de uso no servidor (L-07). Nenhuma tabela tem a coluna de conta (por isso ficam fora do USER_TABLES).
-- * uso_agregado (nível A, sempre): por dia de São Paulo, evento e chave (tela, botão, passo, sim/não, origem), quantas PESSOAS
--   distintas (`pessoas`) e quantos eventos (`eventos`). Só números. Escrita só pelo cron, ao fechar o dia, e `pessoas_ativas`,
--   calculada do último acesso que já existe. Leitura: grupo com menos de 5 PESSOAS some. Não é dado pessoal (LGPD art. 5º, III e art. 12).
-- * uso_marca_dia: o dia CORRENTE, para contar pessoas sem guardar quem. `marca` = HMAC(sal do dia, conta), 64 hex, e o sal do dia =
--   HMAC(ANALYTICS_SALT, "dia:" + data) fica FORA do D1 (um despejo do banco sozinho não religa marca a conta). Ao fechar o dia, o cron
--   grava em uso_agregado só os grupos com 5 pessoas ou mais (os menores viram "outros" do evento, também com piso de 5) e apaga as
--   marcas no mesmo lote; apagar a conta apaga as marcas dela do dia.
-- * uso_detalhado (nível B, opt-in): só com o item `medicao_detalhada` em vigor e aceito. Pseudônimo = HMAC(ANALYTICS_SALT, conta),
--   64 hex. Só tela vista (contagem e segundos). 90 dias (o cron apaga); revogar o item ou apagar a conta apaga as linhas na hora.
-- * uso_config: `salt_detalhado` = impressão (HMAC) do ANALYTICS_SALT em uso (se muda, o Worker apaga todo o uso_detalhado: pseudônimos
--   velhos deixariam de ser apagáveis); `fechado_ate` = último dia fechado (lote atrasado para ele é descartado).
-- Nunca: peso, dor, comida, exame, mídia, texto digitado, IP ou user agent. As listas fechadas moram no core (uso.ts); aqui o CHECK
-- só segura o formato (letras minúsculas, dígitos, _ e -).
CREATE TABLE uso_agregado (
  dia TEXT NOT NULL CHECK (dia GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  evento TEXT NOT NULL CHECK (evento IN ('tela_vista', 'acao', 'primeiros_passos', 'ia_conectada', 'semana_gerada', 'pessoas_ativas')),
  chave TEXT NOT NULL CHECK (length(chave) BETWEEN 1 AND 40 AND chave NOT GLOB '*[^-a-z0-9_]*'),
  pessoas INTEGER NOT NULL CHECK (pessoas >= 0),
  eventos INTEGER NOT NULL CHECK (eventos >= 0),
  PRIMARY KEY (dia, evento, chave)
) WITHOUT ROWID;

CREATE TABLE uso_marca_dia (
  dia TEXT NOT NULL CHECK (dia GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  evento TEXT NOT NULL CHECK (evento IN ('tela_vista', 'acao', 'primeiros_passos', 'ia_conectada', 'semana_gerada')),
  chave TEXT NOT NULL CHECK (length(chave) BETWEEN 1 AND 40 AND chave NOT GLOB '*[^-a-z0-9_]*'),
  marca TEXT NOT NULL CHECK (length(marca) = 64 AND marca NOT GLOB '*[^0-9a-f]*'),
  eventos INTEGER NOT NULL CHECK (eventos >= 1),
  PRIMARY KEY (dia, evento, chave, marca)
) WITHOUT ROWID;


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

CREATE TABLE uso_config (
  chave TEXT PRIMARY KEY CHECK (chave IN ('salt_detalhado', 'fechado_ate')),
  valor TEXT NOT NULL CHECK ((chave = 'salt_detalhado' AND length(valor) = 64 AND valor NOT GLOB '*[^0-9a-f]*')
    OR (chave = 'fechado_ate' AND valor GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'))
) WITHOUT ROWID;
