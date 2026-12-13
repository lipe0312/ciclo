# ADR (rascunho, sem número) · Rota de ingestão de dados do relógio

**Status:** proposto (rascunho da issue #389; o número e a data entram quando o dono aceitar). Não implementa nada. A pesquisa que o sustenta está em `docs/pesquisa/integracoes.md`.

## Contexto
O dono quer menos digitação: passos, gasto de energia, frequência cardíaca de repouso e sono vindo do relógio. Um PWA não lê o Saúde do iPhone nem a Health Connect do Android, então o aparelho precisa **empurrar** o dado. No iPhone, um Atalho pessoal lê o Saúde e faz POST num endereço (ações "Find Health Samples" e "Get Contents of URL" do Atalhos). Strava e Hevy proíbem, em texto oficial, o desenho "importa para dentro e a IA lê" (API Policy do Strava §5.3, §5.4, §5.16; Developer Terms da Hevy §6), por isso a fonte é o **Saúde do aparelho do próprio titular**, não a API de uma plataforma.

O molde já existe no repo: `espelho_token` (migration 0249): prefixo próprio, só SHA-256 no banco, vence em 90 dias, um ativo por conta, revogável, log de uso sem conteúdo. A "fonte única do dia" (`docs/arquitetura/fonte-unica-dia.md`) exige uma tabela dona por quantidade.

## Opções
1. **Token por pessoa, escopo único, rota nova (proposta).**
2. Reusar o Bearer OAuth do MCP (`ciclo_<id>_<segredo>`). Descartada: o OAuth dá acesso de leitura e escrita ao MCP; o Atalho guarda o segredo em texto no celular, então ele não pode abrir mais do que "enviar números do relógio".
3. Cookie de sessão no Atalho. Descartada: a sessão (`__Host-ciclo`) vale em `/api` inteiro; o Atalho não faz passkey.
4. Agregador (Terra, Junction). Descartada: custo mínimo e operador novo fora do Brasil (pesquisa, seção 3.7). Contratar agregador pago é fora do escopo da #389.

## Decisão proposta
- **Rota:** `POST /api/ingest/saude`. Só método POST; sem CORS (o Atalho não é navegador); sem cookie.
- **Token `csau_`:** formato `csau_<16 hex>_<64 hex>`, mostrado **uma vez** na criação; no banco só o `SHA-256` do segredo (tabela `saude_token`, como `espelho_token`). Um ativo por conta; vence em 90 dias; revogável na Conta; `last_used_at` atualizado no uso. **Escopo único:** autentica só `POST /api/ingest/saude`; não abre sessão, não lê nada, não vale em `/mcp` nem em outra rota (teste de que o mesmo Bearer devolve 401 nas demais). O Bearer vem **no cabeçalho** `Authorization`, nunca na URL.
- **Criação e revogação** só pelas rotas de conta (`/api/account/...`), com Face ID dos últimos 60 s para **criar** (step-up, mesmo `exigirFaceId` do ADR-0015) e sessão normal para **revogar** (assimetria do ADR-0015). A IA (Chat e MCP) **nunca** cria nem revoga token (teste de paridade sobre a lista de ferramentas, como no ADR-0015).
- **Entrada validada com `http.ts`** (`readJson` com teto de **16 KB**, campo a campo; o item 5 do cartão de segurança, 16 a 64 KB; sem exceção de teto). Corpo: `{ "fonte": "apple"|"android"|"outra", "medido_em": int (epoch em segundos, lido no Atalho com "Current Date" **ao coletar**), "dias": [ { "dia": "AAAA-MM-DD", "passos"?: int 0..100000, "kcal_ativas"?: int 0..20000, "fc_repouso"?: int 20..220, "sono_min"?: int 0..1440 } ] }`, com **até 14 dias** por POST. A janela de datas é de **hoje − 14 dias até hoje + 1** em `America/Sao_Paulo` (`hojeSP`, `relogio.ts`); data fora disso recusa o dia, não o corpo todo. **Campo que não está na lista é recusado**, nunca gravado: não existe campo livre, série de FC, GPS nem fases do sono. A regra mora no core (`packages/core/src/saude-relogio.ts`), com teste antes.
- **Tabela diária `saude_dia`:** `PRIMARY KEY (user_id, date, fonte)`, `passos`, `kcal_ativas`, `fc_repouso`, `sono_min`, `medido_em`, `updated_at`; todas as consultas com `bind` e `user_id` do token, nunca do corpo. **Deduplicação e ordem:** o horário de gravação (`updated_at`) **não** diz qual medição é a mais nova (um reenvio antigo chegaria depois e venceria). Quem decide é `medido_em`, o instante da coleta no aparelho: `INSERT ... ON CONFLICT (user_id, date, fonte) DO UPDATE` com `COALESCE(excluded.x, x)` (campo ausente não apaga o que já veio) e **só se `excluded.medido_em > saude_dia.medido_em`**; igual ou mais antigo é descartado (a resposta traz `ignorados: n`, sem erro, para o Atalho não repetir). Reenviar o mesmo pacote não muda nada; um pacote antigo de 4.000 passos nunca sobrescreve a correção de 6.000. `medido_em` é validado (não pode ser mais de 5 min no futuro nem anterior ao dia mais antigo da janela); relógio do iPhone errado é risco aceito, pois o valor só vale para a própria conta. Teste obrigatório: enviar o novo, depois o antigo, e ficar o novo.
- **Dois relógios no mesmo dia (desempate):** a chave por `fonte` guarda cada um, e a leitura única **nunca soma** (somar contaria o mesmo passo duas vezes). Regra: vale a `fonte` com `medido_em` mais recente **por métrica**; empate, a ordem fixa `apple` > `android` > `outra`. Tela de preferência só se a prova mostrar conflito real.
- **Fonte única:** `saude_dia` é a **dona dos números do relógio**; os números digitados continuam nas tabelas atuais (passos em `checkout.cardio_json`, sono em `checkin.sleep_h`). Uma função única do core (em `registros-dia.ts`) devolve "o valor do dia": **o digitado vence o do relógio**, com a origem na resposta (`manual` | `relogio`). Nada copia o número do relógio para as tabelas antigas (a regra do #199). Atualizar `fonte-unica-dia.md` na mesma entrega.
- **Cota e limites:**
  - **Borda (ADR-0018):** `/api/ingest/*` entra em `RL_CONTA` pelo **Bearer de formato válido** (como `/mcp`), não pelo cookie; sem Bearer válido, `RL_IP`. Passa a ser a quinta família de rota do `borda.ts`, com teste e atualização da ADR-0018 por emenda.
  - **Por token:** no D1, até **24 POST por dia** e **2 por minuto**; acima, 429 com `Retry-After`. Um Atalho diário usa 1 por dia.
  - **Escritas no D1:** uma rodada de até 14 linhas por POST num único `batch`. Para 50 contas, ~50 a 100 POST por dia: ordens de grandeza abaixo da cota grátis (ADR-0001). A cota exata deve ser conferida na issue de código.
  - **Falha segura:** erro do D1 devolve 503 sem corpo; resposta de erro nunca ecoa o corpo da entrada.
- **Log sem dado:** `saude_uso` (id do token, nunca o token em claro; hora, quantos dias, quantos campos, código de resultado). Nunca o valor de passos, sono ou FC. `saude_uso` é dado pessoal (liga à conta pelo token); fica no máximo 90 dias e sai junto com `saude_dia` em qualquer apagamento.
- **Tela (Conta → "Relógio e Saúde"):** gerar (aceite próprio antes), mostrar o token uma vez, status ("último envio em..."), revogar, **"Desligar o relógio"** (revoga o token, retira o aceite e apaga `saude_dia` e `saude_uso` num passo só), **"apagar o que veio do relógio"**. Toque ≥ 44 px, 390 px primeiro, `esc()` em todo dado.

## O que muda na Política e no consentimento
- **Aceite próprio e versionado**, no momento de gerar o token (não reaproveita o do cadastro): "Ligar o relógio (opcional). O Ciclo vai receber do Saúde do seu iPhone, por dia, só passos, gasto de energia ativa, frequência cardíaca de repouso e minutos de sono. São dados de saúde e servem só para preencher seu diário e organizar seu treino; o número que você digitar vale mais. Sem envio por 90 dias, são apagados. Em Conta > Relógio e Saúde você desliga quando quiser e apaga o que já veio. [Ligar o relógio] [Agora não]" Em seguida, **segundo aceite separado** (como no cadastro, `docs/15` §6.1 e `integracoes.md` §4): "Esses dados ficam na Cloudflare, nossa operadora, que pode guardá-los em servidores nos Estados Unidos e em outros países. [Concordo com a transferência] [Agora não]". Sem os dois aceites o token não é gerado. Base: consentimento específico e destacado (LGPD art. 11, I; art. 8, §4 e §5). Guardar `user_id`, documento ("relogio"), versão, hash do texto exibido e data/hora do aceite e da revogação, na tabela de aceites.
- **Política (privacidade):** nova versão (`CONSENT_VERSAO.privacidade`) nas linhas Saúde, Finalidade e Retenção; quem já tem conta vê o aviso (`consentPendente`). Redação final do `revisor-lgpd`.
- **Retenção:** enquanto a conta existir e o relógio estiver ligado. **Revogar o token** só para o recebimento, mas a tela de revogar pergunta **no mesmo passo** o que fazer com o que já veio: "Revogar e apagar o que veio do relógio" (padrão destacado, remove `saude_dia` e `saude_uso` da conta no mesmo `batch`) ou "Só pausar: o aceite continua e o que veio fica; sem envio por 90 dias, é apagado". **Desligar o relógio** (revogar o aceite, art. 8, §5) **sempre apaga** (art. 15, III e art. 18, VI). Dado de relógio sem envio por 90 dias (com ou sem token ativo; gerar token novo não reinicia o prazo) é apagado por rotina diária que roda até o dia 89, e também ao abrir a tela, de modo que nada passa de 90 dias após o último envio; as cópias de segurança somem no prazo de backup da Política (hoje 7 dias, `docs/legal/privacidade.md` §8). Há também o botão avulso "apagar o que veio do relógio"; apagar a conta apaga tudo (`DELETE /api/account`, `GET /api/account/export` incluem `saude_dia`, `saude_token`, `saude_uso`: o teste que lê o schema obriga).
- **Operadores:** a Cloudflare continua a única; nenhuma plataforma de terceiro entra por esta rota.

## Consequências
- O Atalho é o teste mais barato com o relógio do dono; Android entra pelo mesmo contrato (`fonte`) quando houver app ponte, sem mudar o Worker.
- A rota é uma escrita autenticada só por Bearer, fora do MCP e do espelho (que é só no staging): exige teste de isolamento entre contas (token de A nunca grava em B, o `user_id` vem do token) e teste de que o token não vale em outra rota.
- O segredo mora em texto no Atalho do celular. Risco aceito e mitigado por escopo único, validade de 90 dias, revogação imediata e teto de volume; perder o iPhone é revogar na Conta.
- Reenvio de um dia **sobrescreve** valor do mesmo dia e fonte: se o Saúde corrigir um número, o servidor acompanha.
- Fora do desenho, de propósito: nenhuma leitura de API do Strava, da Hevy ou do GymRats; nenhum importador; nenhum dado de outra pessoa.

## Não decidido (para o dono)
- Prazo do token (90 dias seguindo o espelho, ou mais longo por conforto do Atalho).
- Se o prazo de 90 dias sem envio para apagar o dado parado é aceito, ou se prefere outro.
- Se o treino do relógio (`saude_treino`, deduplicado por início, tipo e duração) entra na primeira entrega ou numa segunda.
- Se o app exibe o dado do relógio como sugestão ("usar este valor?") ou direto no lugar do manual vazio.

## Alternativas descartadas
- Guardar o JSON bruto do Saúde (maior que o teto, mais dado do que a finalidade, mais risco de LGPD).
- Fila ou Durable Object para a ingestão (classe e migração a mais; a escrita é pequena e idempotente).
- Token no corpo ou na URL (vaza em log e histórico).
