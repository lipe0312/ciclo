# Registro das operações de tratamento (modelo simplificado)

> **Documento interno, rascunho v1.** Não é parecer de advogado: nesta fase não há advogado, a revisão é do agente `revisor-lgpd`. Montado a partir do schema real (`apps/worker/migrations/` e `USER_TABLES` em `apps/worker/src/db.ts`, conferido em 2026-12-12). **Não contém dado de ninguém**: só descreve que dado existe, não o dado. Texto ao titular: [Política de privacidade](privacidade.md). Qualquer mudança de dado, finalidade, operador, país ou prazo atualiza este registro **e** a Política no mesmo PR (checklist item 13).

## 1. Controlador, canal e enquadramento

- **Controlador:** pessoa física responsável pelo Myko Health (`{{CONTROLADOR}}`, preenchido pela tela com `/auth/legal`; nome e e-mail do dono não entram no repositório, que é público).
- **Canal do titular:** `{{CONTATO}}`, que vem da configuração `CONTATO_EMAIL` (fora do git). Nunca fixo no código nem neste documento. **Hoje (conferido em 2026-12-12) o endereço só aparece na tela da Política** (`#privacidade`), um passo adiante de Conta > Privacidade e dados, que só tem o link para ela. **Ainda não existe** o endereço em Conta > Privacidade e dados nem a tela "O que o app guarda de mim": é entrega da #218 (e da L-05 para o texto embutido do cadastro). Até lá, o texto legal e este registro descrevem o destino, não o que a tela já faz. Sem a configuração, a tela diz "Fale com quem te convidou", o que **não é canal publicado**: ter `CONTATO_EMAIL` definido é **pré-requisito para abrir o piloto** (README desta pasta, "O que o dono faz depois do merge", passo 1). O agente não cria e-mail.
- **Encarregado (DPO):** não nomeado, com base no regime de **agente de tratamento de pequeno porte** (Res. CD/ANPD 2/2022), que dispensa o encarregado e exige **canal de contato**. O canal acima faz esse papel.
- **Por que o piloto se enquadra como pequeno porte:** pessoa física, até **51 pessoas** (o dono e até 50 convidados), **só por convite pessoal**, sem fim lucrativo no piloto, sem tratamento em larga escala.
- **Isso não é certeza.** Dado **sensível** (saúde) é critério específico de **alto risco** (Res. CD/ANPD 2/2022, art. 4º, II, d; **inciso a conferir** no texto vigente): com larga escala ou impacto significativo, o agente **perde** o regime. Por isso a redação é conservadora: o registro e o RIPD ([ripd.md](ripd.md)) existem mesmo que a dispensa valesse, e a pergunta 3 da lista para o advogado segue aberta (README desta pasta). Não se afirma "estamos dispensados".
- **Base geral:** dado de saúde só com **consentimento específico e destacado** (LGPD, art. 11, I), em aceite separado dos Termos. Texto dos aceites: Política seção 3 e README desta pasta.

## 2. Operadores e países (resumo; detalhe em [operadores.md](operadores.md))

| Operador | Papel | País do tratamento |
|---|---|---|
| Cloudflare (Workers, D1, R2, Turnstile) | hospeda app, banco, arquivos e a verificação contra robôs | fora do Brasil, inclusive EUA; lista muda com o tempo (não se afirma "dados no Brasil") |
| Google (só login; **[advogado]** se a transferência é do controlador ou do Google, pergunta 10 do README) | confirma a identidade de quem escolhe "Continuar com Google" | EUA e outros |
| Provedores de IA (Anthropic, OpenAI, Google, OpenRouter, DeepSeek) | só se a pessoa conectar a IA dela, ou no Chat do app | EUA; DeepSeek na China |
| Open Food Facts (só quando a TACO local não acha o alimento) | recebe o **texto do alimento** digitado, pelo servidor, sem conta (sem filtro de identificadores nesse caminho: risco baixo, não zero) | EUA/França (a conferir); fora do Brasil |
| OpenStreetMap (Nominatim e tiles) | só na busca de academia e no mapa | fora do Brasil |
| Serviço de push do aparelho | só se a pessoa ligar lembretes | do fabricante do navegador |

## 3. Uma linha por dado

Legenda: **C** = consentimento específico (art. 11, I); **Ct** = execução do contrato dos Termos (art. 7º, V); **LI** = legítimo interesse na segurança (art. 7º, IX), com registro; **Cs** = consentimento comum (art. 7º, I). Operador padrão: **Cloudflare (D1)**. Retenção padrão: **enquanto a conta existir**; ao apagar, tudo sai como na Política seção 8 (carência de 7 dias, cópia de segurança de até mais 7 dias, total até 15 dias; hoje o app ainda apaga na hora, a #218 entrega a carência). Medida padrão: isolamento por `user_id` em toda consulta, `ON DELETE CASCADE`, HTTPS, CSP estrita, limite de uso por conta.

| Dado (tabelas) | Finalidade | Base | Operador / país | Retenção | Medidas específicas |
|---|---|---|---|---|---|
| **Cadastro e conta:** e-mail, nome, sexo, nascimento (`user`, `profile`, `profile_history`, `conta_versao`) | criar e manter a conta, confirmar 18+, calcular o treino | Ct | Cloudflare D1 / fora do BR | conta | e-mail único em minúsculas; histórico do perfil só do titular |
| **Convites:** hash do código, **nome e e-mail do convidado**, datas, quem convidou, fase (`invites`) | convite pessoal (porta única de entrada) | Ct | Cloudflare D1 | convite não usado: até a expiração **mais 30 dias** (limpeza automática); convite usado: enquanto a conta existir | o código vira hash (**pseudônimo**); nome e e-mail do convidado **são dado pessoal** e saem com a conta |
| **Acesso:** passkeys (chave pública), códigos de recuperação, desafios, sessões, aparelhos, tokens do Claude (`passkeys`, `recovery_codes`, `auth_challenge`, `sessions`, `mcp_token`, `oauth_code`, `oauth_code_usado`) | entrar com segurança | Ct, LI | Cloudflare D1 | conta (sessão: 30 dias deslizante, teto de 180; desafio e código de uso único, curtos) | só hash e chave pública (hash **continua dado pessoal**); biometria nunca sai do aparelho; Face ID de novo em ato sensível |
| **Login Google:** identificador do Google (`sub`) e e-mail do vínculo (`user_google`) | entrar com Google | Ct | Cloudflare D1; Google / EUA | conta | conta presa ao `sub`, não ao e-mail; nada de foto nem perfil |
| **Prova do aceite:** documento, versão, data/hora, hash do IP (`consent`) | provar o consentimento (art. 8º, § 2º) | obrigação de provar o aceite | Cloudflare D1 | conta (hoje some junto; pergunta 13 ao advogado) | hash do IP **continua sendo dado pessoal**; a L-05 grava também o hash do texto |
| **Treino:** plano da semana e do dia, sessões, séries e cargas, presença, pulos, edições, cardio, descanso, exercícios criados (`week_plan`, `day_plan`, `day_override`, `session`, `set_log`, `attendance`, `exercise_skip`, `plan_edit`, `cardio_log`, `rest_timer`, `exercicio_personalizado`) | montar, ajustar e acompanhar o treino | **C** (saúde) | Cloudflare D1 | conta | filtro por `user_id`; sem texto livre sem validação |
| **Diário de saúde:** check-in e fechamento do dia (humor, sono, água, álcool, fumo, notas), **dores** (`checkin`, `checkout`, `pain`) | ajustar o treino e a revisão semanal | **C** (saúde) | Cloudflare D1 | conta | filtro de identificadores nas notas (core `pii.ts`) |
| **Comida e medidas:** refeições, itens, modelos, metas, porções, "não comi", peso e medidas (`food_log`, `food_item`, `meal_template`, `diet_target_history`, `porcao_pessoal`, `porcao_cache`, `porcao_sombra`, `food_nao_comi`, `measurement`) | acompanhar alimentação e corpo | **C** (saúde) | Cloudflare D1; trecho de comida vai ao provedor de IA só se a pessoa usar a IA | conta | cache de porção sem identificar a pessoa |
| **Exames:** resumo estruturado e, até a análise, o texto reduzido do laudo (`health_exam`) | resumo de exame **informativo**, não diagnóstico | **C** (saúde) | Cloudflare D1 | texto do laudo: até a análise ou **7 dias** (cron); resumo: conta | PDF lido **no aparelho**, pelo desenho atual o arquivo não vai ao servidor; lista de permitidos (só analito, valor, unidade, referência, data); dado pessoal reconhecido é removido ou o envio é recusado (422) |
| **Academias e locais:** nome, localização informada, dias (`gym`, `gym_weekday`) | sugerir treino com os aparelhos | Ct | Cloudflare D1; OpenStreetMap só se usar busca/mapa | conta | **sem endereço residencial pedido**; a pessoa escolhe o que escrever |
| **Fotos e vídeos** que a pessoa envia (`media` + arquivo no R2) | mostrar o exercício dela | **C** | Cloudflare R2 + D1 | conta | tipo pelo conteúdo, teto de tamanho, cota de bytes por pessoa; chave do arquivo com prefixo da conta |
| **IA conectada:** chave de API cifrada, uso, eventos, chamadas (`chave_ia`, `chave_ia_uso`, `chave_ia_evento`, `chave_ia_chamada`) | usar a IA que a pessoa ligou | Cs, C | Cloudflare D1; provedor escolhido pela pessoa | conta, ou até a pessoa remover a chave | cifra em envelope AES-256-GCM (DEK por chave, KEK no secret), chave nunca volta inteira ao navegador (ADR-0015) |
| **Conversa e memória da IA:** chat, propostas, pedidos, memória, pré-visualizações, busca no histórico, sinal de vida (`conversa`, `conversa_msg`, `chat_proposta`, `rotina_chat`, `inbox`, `claude_memory`, `claude_heartbeat`, `mcp_previa`, `busca`) | Chat do app e assistente de IA da pessoa | Cs, **C** (pode conter saúde) | Cloudflare D1; provedor de IA (EUA, China para DeepSeek) | conta (a prévia é de uso único e expira) | filtro de identificadores em nota, pedido e memória; texto de IA tratado como dado, nunca instrução |
| **Lembretes (opcional):** endpoint de push e estado (`push_subscription`, `reminder_state`) | enviar o lembrete pedido | Cs | Cloudflare D1; serviço de push do navegador | até desligar ou apagar a conta | endereço de notificação protegido por chaves do navegador; ligar é opcional |
| **Preferências da tela** (`ui_pref`) | lembrar tema e ajustes | Ct | Cloudflare D1 | conta | só preferências, sem dado de saúde |
| **Medição detalhada (opcional, #377):** tela vista, vezes e segundos por dia (`uso_detalhado`) | melhorar o app | Cs (opt-in, retirável) | Cloudflare D1 | **90 dias** por pessoa (cron); revogar, apagar a conta ou trocar o `ANALYTICS_SALT` apaga na hora | pseudônimo HMAC(`ANALYTICS_SALT`, conta) (**não é anônimo**); telas e passos de saúde (Comida, Corpo, Diário, dores, como você se vê) não são medidos; relatórios sem grupo com menos de 5 pessoas |
| **Medição padrão (#377):** contagem por dia de pessoas e vezes por tela, botão, passo, IA conectada e origem da semana (`uso_agregado`); marca do dia = HMAC(HMAC(`ANALYTICS_SALT`, dia), conta) (`uso_marca_dia`) | saber se o app funciona e o que a turma usa | LI (art. 7º, IX), com este registro; LIA `[advogado]` | Cloudflare D1 | marcas: até o fechamento do dia (cron, até cerca de 25 h) e apagadas ao apagar a conta; agregado: sem limite (só números); as cópias de segurança seguem a seção 8 da Política | **piso de 5 pessoas na escrita** (grupo menor vira "outros" ou some; `pessoas_ativas` também); sal do dia fora do banco; telas e passos de saúde (Comida, Corpo, Diário, dores, como você se vê) não são medidos; sem IP, user agent nem texto |
| **Limites contra abuso:** contadores por conta, tentativas de login por chave (`rate_limit`, `auth_falhas`) | conter abuso e força bruta | LI | Cloudflare D1 | janela curta (minutos a horas) | HMAC com pepper para IP; **continua dado pessoal** |
| **Administração:** log das ações de quem administra (`admin_log`) | prestar contas do que o admin fez | LI | Cloudflare D1 | conta de quem agiu | registra ação e alvo, nunca conteúdo |
| **Espelho do staging (opcional, só com a marca da conta):** `espelho_conta`, `espelho_token`, `espelho_uso` | ensaiar o app com números reais **pseudonimizado** (sem nome nem e-mail; `user_id` e valores seguem sendo dado pessoal, com os mesmos direitos e prazo da conta) | Cs (marca explícita da conta) | Cloudflare D1 (ambiente de staging) | conta; cópia no staging sem nome nem e-mail | allowlist do core, texto livre fora, teto de 2 MB por POST (ADR-0020) |
| **Contadores globais, sem pessoa:** `uso_dia`, `cerebro_gasto`, `geocode_gate`, `alimento_externo` | cota do plano grátis, custo do Chat, ritmo do Nominatim, cache de alimento | não é dado pessoal | Cloudflare D1 | rotativo | sem coluna de pessoa |
| **Registro do pedido de apagar (#218, ainda não existe):** código aleatório, tipo, datas e contagens, **sem nome, e-mail nem conteúdo** | provar que o pedido foi cumprido | exercício regular de direitos (pergunta 16 ao advogado) | Cloudflare D1 | **90 dias**; depois só total mensal | **prática do projeto**, não exigência de lei |
| **Registro de incidentes:** ver [plano-de-incidente.md](plano-de-incidente.md) | cumprir a Res. CD/ANPD 15/2024 | obrigação legal | fora do banco do app (documento interno do dono) | **5 anos** | sem dado de saúde no registro, só descrição e contagem |
| **Log do Worker (Cloudflare)** | operar e achar erro | LI | Cloudflare / fora do BR | **a definir** (README, "Antes de publicar") | regra do projeto: **nenhum dado pessoal no log**; o log diz só o NOME do secret, nunca o valor |

**O que o app não coleta:** CPF, RG, CNS (cartão do SUS), endereço residencial, geolocalização contínua, biometria, dado de menor de 18 anos de propósito.

## 4. Direitos do titular

Cada direito do art. 18 tem caminho no app ou no canal, com prazo de **15 dias** (plano do projeto; a lei fala em "imediato" ou 15 dias conforme o caso): ver `docs/18-direitos-do-titular.md`. A tela "O que o app guarda de mim" (issue de implementação do #218) lê **este registro**, não um texto solto.

## 5. Como manter vivo

1. Tabela nova com `user_id` entra em `USER_TABLES` (exportar e apagar) **e** aqui, no mesmo PR. O teste da exportação já cobre a primeira metade.
2. Operador novo, país novo ou prazo novo: Política (versão nova, novo aceite) e este registro no mesmo PR; pedir `revisor-lgpd` em modo documento.
3. Revisão a cada marco do piloto e antes de abrir para mais gente: refazer a conta do enquadramento (quantas pessoas, que escala).

## Histórico
- 2026-12-12: primeira versão (#374).
