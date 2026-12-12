# 18. Direitos do titular (LGPD, art. 18): caminho, confirmação, prazo e desfazer

> **Só documento** (issue #218, fase 10, épico #148). Nada aqui foi implementado: as issues de implementação estão no fim (seção 10). Não é parecer jurídico: nesta fase não há advogado, a revisão é do subagente `revisor-lgpd` (#372) e os itens `[advogado]` seguem abertos (`docs/15` §6). Artigos da LGPD conferidos na checklist `docs/agentes/revisor-lgpd-checklist.md` (2026-12-11); os que **não** estão nela (art. 5º XIII e XIV, art. 19, art. 20) ficam marcados **conferir**. Lei: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm
>
> Alimenta a **Política de privacidade** (#373, L-03): o texto pronto está na seção 8. Dados de exemplo são fictícios.

## 1. Em uma tela

| Decidido (dono, 2/12) | Valor |
|---|---|
| Eliminação da conta | **B: carência de 7 dias com "desfazer"**, conta **bloqueada** no período, depois eliminação definitiva |
| Resposta a pedido pelo canal do titular | **15 dias** (plano do projeto, `docs/15` §6.3; ver seção 6.1 sobre o que a lei diz) |
| Confirmação de ato sem volta | **Face ID recente + digitar "apagar"** (já existe para a conta) |
| Backup | Time Travel do D1: **7 dias** no plano grátis (premissa de `docs/15` §6.6; **conferir** no plano contratado) |

Regra de ouro: **tudo que apaga passa por pedido com estado, tem prova sem dado pessoal e só vira irreversível num ponto marcado e dito à pessoa.** O que não apaga (ver, baixar, corrigir, desconectar) é imediato e não precisa de pedido.

## 2. Como é hoje (conferido no código em 2026-12-12)

- **Exportar:** `GET /api/account/export` devolve JSON `ciclo-export-1` com as linhas de todas as tabelas da conta (`exportAccount`, `apps/worker/src/db.ts`). Das mídias saem só os dados, não o arquivo. Segredos nunca saem (nem hash).
- **Apagar a conta:** `DELETE /api/account` com `{confirm:"APAGAR"}` + Face ID dos últimos 5 min (`exigirFaceIdDoPapel`). `deleteAccount` apaga o R2 (prefixo da conta e marcadores de órfão) e depois todas as linhas num **único `batch` do D1** (atômico). É **imediato e sem volta**. A dona não sai enquanto houver outras contas (#54).
- **Corrigir:** perfil editável (`PUT/PATCH /api/profile`); diário, medidas e treino têm edição própria. O `profile_history` guarda cópias antigas.
- **Revogar:** na tela, "revogar" leva a exportar e apagar a conta. Não há revogação parcial.
- **Não existe:** apagar por categoria, carência, "desfazer", registro do pedido, bloqueio da conta, resumo do que o app guarda, lista de quem recebe os dados, e-mail ao concluir (**não há provedor de e-mail** no Worker; um novo seria operador novo, checklist 13).
- A coluna `user.deleted_at` existe ("reservado, carência futura") e `CONTAS_VAGA` **já a exclui da conta de vagas**. **Não reutilizar para a carência**: a vaga voltaria ao convite durante os 7 dias e o "desfazer" estouraria o teto. A carência usa o estado do pedido (seção 4).

## 3. Um bloco por direito (art. 18)

Legenda de "desfazer": **ponto sem volta** = o momento em que o app deixa de poder voltar atrás e **avisa isso na tela**.

### 3.1 Confirmação de tratamento (art. 18, I)
- **Caminho:** Conta > Privacidade > **"O que o app guarda de mim"**: resposta "Sim, tratamos dados seus" + lista por categoria (seção 5) com contagem (ex.: "Comida: 214 registros") e, para cada uma, finalidade, base legal, operador e prazo. Vem do registro das operações (#374), não é texto solto.
- **Confirmação:** nenhuma (só leitura); sessão válida.
- **Prazo:** imediato (art. 19, I, **conferir**).
- **Desfazer:** não se aplica (não muda nada).
- **Falha:** erro de rede mostra "não consegui carregar", nunca zeros. Contagem é calculada na hora, filtrada por `user_id`.

### 3.2 Acesso (art. 18, II)
- **Caminho:** botão **Exportar meus dados** (JSON, já existe) + "O que o app guarda de mim" (3.1). A "declaração clara e completa" (origem, critérios, finalidade; art. 19, II, **conferir**) sai da tela 3.1 mais o export; quem quiser mais pergunta pelo canal do titular e recebe em **até 15 dias**.
- **Confirmação:** sessão válida; conta de administração pede Face ID (passkey) por trazer convites e log (#234). O download amarra a conta da tela (`?conta=`, #360).
- **Prazo:** imediato (é gerado na hora).
- **Desfazer:** não se aplica. Aviso na tela: o arquivo baixado fica no aparelho da pessoa, fora do app.
- **A melhorar:** o export deve passar a incluir os **pedidos do titular** (seção 4) e os **aceites** (documento, versão, hash). Mídias: só dados, sem os arquivos. Isso é **lacuna declarada** (a Política diz); baixar os arquivos (zip) é issue de depois do piloto.
- **Falha:** export é uma leitura em lote; falhou, nada mudou.

### 3.3 Correção (art. 18, III)
- **Caminho:** editar na própria tela: Perfil (nome, sobrenome, sexo, nascimento, altura, peso, objetivo), medidas, diário, treino, comida; ou pedir à IA conectada (`ciclo_perfil_atualizar`, `ciclo_treino_corrigir`…).
- **Confirmação:** nenhuma para editar. Troca do e-mail da administração segue o fluxo próprio (#288).
- **Prazo:** imediato. Pelo canal: 15 dias.
- **Desfazer:** a edição é reversível editando de novo. **Novo:** ao corrigir peso, altura ou nascimento, a tela pergunta **"era um erro?"**; se sim, o valor errado também é trocado no `profile_history` (senão a cópia antiga continua guardando dado inexato). Se for só atualização natural, o histórico fica (é a evolução da pessoa).
- **Efeito em cadeia:** plano já gerado não muda sozinho; a tela oferece "refazer a semana". Quem corrigiu fica sabendo o que ficou desatualizado.
- **Art. 18, §6:** informar os que receberam o dado. Aqui só há operador (Cloudflare) que guarda a versão corrigida; provedor de IA conectado pela pessoa é relação direta dela. Nada a notificar.

### 3.4 Anonimização, bloqueio ou eliminação de dado desnecessário, excessivo ou tratado em desconformidade (art. 18, IV)
- **Anonimização:** o Ciclo **não oferece**. O que o projeto usa (`HMAC(sal, user_id)`) é pseudônimo e continua dado pessoal (art. 5º, III e art. 12; checklist 10). Pedido de anonimização é atendido **como eliminação** (mais protetora), e a resposta diz isso.
- **Bloqueio** (art. 5º, XIII, **conferir**: suspender o tratamento guardando o dado): a **carência** da seção 4 já é um bloqueio. Botão próprio de "pausar sem apagar" **não entra no piloto**; se alguém pedir pelo canal, o dono atende reaproveitando o mesmo bloqueio (423) sem data de execução. **A definir** quando houver o primeiro pedido.
- **Eliminação por categoria:** ver 3.6.
- **Oposição** (art. 18, §2, **conferir**) à **medição operacional** (`docs/15` §6.5, base ainda `[advogado]`): atendida pelo canal, apagando o pseudônimo da pessoa. A medição detalhada é opt-in e se revoga na tela (3.9).

### 3.5 Portabilidade (art. 18, V)
- **Caminho:** o mesmo botão do acesso. O JSON é aberto, com `formato: "ciclo-export-1"` e um nome de campo por coluna. **Documentar o esquema** (issue 8 da seção 10) para outro serviço conseguir ler.
- **Regulamento:** a lei remete à regulamentação da ANPD (**conferir** se já existe); até lá, o JSON aberto é o melhor esforço. A Política diz isso sem prometer formato de terceiros.
- **Confirmação, prazo, desfazer:** como o acesso (3.2).

### 3.6 Eliminação de dado tratado com consentimento (art. 18, VI) e eliminação da conta
Dois caminhos, mesma máquina de estados (seção 4), regras diferentes:

| | **Eliminar uma categoria** | **Eliminar a conta** |
|---|---|---|
| Onde | Conta > Privacidade > Apagar dados > escolhe a categoria | Conta > Privacidade > Apagar minha conta |
| Antes | Tela mostra o que sai (contagens), oferece **Exportar antes** e avisa o efeito (ex.: "Treinos: zera cargas e gráficos") | Idem, e avisa que **a conta fica bloqueada por 7 dias** e o que será apagado (dados, mídias, chaves do Chat, aparelhos, passkeys) |
| Confirmação | **Face ID dos últimos 60 s** + digitar **apagar** | **Face ID dos últimos 60 s** + digitar **apagar** (administração: só passkey, #288) |
| Carência | **Nenhuma** (escolha 1, seção 9): o ponto sem volta é o "Apagar" final | **7 dias**, conta bloqueada, **desfazer** a qualquer hora |
| Ponto sem volta | Ao tocar em "Apagar" depois da confirmação | Quando a carência termina e o estado vira `executando` (nada de "desfazer" depois) |
| Prazo | Na hora | 7 dias + execução na hora seguinte (cron horário) |
| Rollback | `batch` do D1 atômico: falhou, nada some | Idem; o R2 é apagado **depois** do ponto sem volta e a rotina refaz até terminar |
| Prova | Pedido `comprovado` com contagens, na lista "Meus pedidos" | Pedido `comprovado` com **código público** (seção 4.4), sem dado pessoal |
| Exceção | — | A **dona** não sai enquanto houver outras contas (#54): a regra vale na criação, na confirmação e dentro do lote da execução |

**Art. 16** (o que a lei deixa guardar): o piloto **não guarda nada** da pessoa depois da eliminação, só o registro do pedido sem identificador (4.4). Obrigação legal de guarda de log (Marco Civil, art. 15) é de pessoa jurídica com fins econômicos; **não se aplica ao piloto** e o projeto não guarda dado pessoal em log (checklist 20 e 28). **Aberto, a definir:** guardar a **prova do aceite** depois da conta apagada (art. 8º, §2º) para se defender em processo. **Recomendação:** não guardar na v1, apagar junto (menos dado, menos risco); levar ao advogado quando houver (escolha 3).

### 3.7 Informação sobre compartilhamento (art. 18, VII)
- **Caminho:** Conta > Privacidade > **"Quem recebe seus dados"**. Lista **por conta**, só do que a pessoa ligou:
  - **Cloudflare** (hospedagem, banco D1 e arquivos R2): sempre; servidores fora do Brasil (transferência internacional, art. 33; aceite próprio, `docs/15` §6.4 item 4).
  - **Google**: só se entrou com o Google (`user_google`).
  - **Provedor de IA** (Anthropic, OpenAI ou Google): só se a pessoa cadastrou chave própria; relação direta dela com o provedor.
  - **Claude/Chat conectado por MCP**: só se há chave ativa; o que a IA lê passa pelo provedor dela.
  - **Serviço de notificação do aparelho** (Apple, Google ou Mozilla): só se ativou lembretes (`push_subscription`).
  - **Órgãos públicos:** nenhum, salvo ordem legal (a Política diz).
- **Confirmação:** nenhuma. **Prazo:** imediato. **Desfazer:** não se aplica; cada item tem "Desconectar" (3.9).
- **Gancho de manutenção:** operador novo = esta tela, a Política e o registro mudam no mesmo PR (checklist 13 e 29).

### 3.8 Informação sobre não consentir e consequências (art. 18, VIII)
- **Caminho:** no aceite (cada item diz o que acontece se recusar) e na Política. Sem o consentimento de dado de saúde o app não funciona (finalidade é a base); recusar **medição detalhada** ou **IA conectada** não tira nenhuma função (sem "cookie wall", checklist 17).
- **Prazo/confirmação/desfazer:** texto fixo; versão nova = novo hash = novo aceite (checklist 3 e 30).

### 3.9 Revogação do consentimento (art. 18, IX; art. 8º, §5º)
Revogar tem de ser **tão fácil quanto aceitar** e gratuito. Por item de `docs/15` §6.4:

| Consentimento | Como revogar | Efeito | Confirmação | Desfazer |
|---|---|---|---|---|
| Medição detalhada (opt-in) | Conta > Privacidade > Medição, um toque | **Apaga os detalhes da pessoa na hora** (`docs/15` §6.5) | Nenhuma | Pode aceitar de novo; o que foi apagado não volta (aviso na tela) |
| IA conectada (chave própria, MCP, Google) | "Desconectar" no item | Apaga a chave cifrada e revoga tokens; o provedor guarda o que já recebeu segundo a política dele (a tela diz) | Face ID (já é regra da #62) | Reconectar cria chave nova |
| Dado de saúde, Termos, transferência internacional (Cloudflare) | **Eliminar a conta** (3.6), com a carência | O app **não funciona** sem eles; revogar = fim da relação (art. 16) | Face ID + "apagar" | **7 dias de desfazer** |
| Aviso de saúde, maior de 18 | Não são revogáveis (são declarações) | — | — | — |

A tela de revogar mostra isso numa linha por item e explica a consequência **antes** de pedir a confirmação.

### 3.10 Petição à ANPD, representante e custo (art. 18, §1º, §3º, §5º)
- Direito de **peticionar à ANPD** e de agir por **representante**: ditos na Política. Representante pelo canal: dono confere identidade (seção 6.3) e registra.
- **Sem custo** em todos os pedidos (art. 18, §5º, **conferir**).

## 4. Máquina de estados do pedido

Vale para os pedidos que **apagam** (`eliminar_conta` e `eliminar_categoria`). O que só lê, baixa, corrige ou desconecta é imediato e não vira pedido; só conta uma medida por tipo/dia (sem pessoa) para o painel do dono.

### 4.1 Estados e caminhos

```
                       10 min sem confirmar
   [pedido] ---> aguardando_confirmacao ---------------> expirado (fim)
                       |  confirmou (Face ID <= 60 s + "apagar")
          eliminar_conta |                 | eliminar_categoria
                         v                 |
                    em_carencia            |
         desfazer (fim)<-+ 7 dias          |
         cancelado        | passou o prazo |
                          v                v
                       executando  <-------+     (PONTO SEM VOLTA)
                          | R2 apagado + batch do D1 ok
                          v
                       executado
                          | verificação: zero linhas e zero objetos
                          v
                      comprovado (fim)

   executando/executado com falha repetida ---> falhou (alerta ao dono; refaz à mão)
```

### 4.2 Tabela de transições

| De → Para | Gatilho | O que o app faz | O que falha e como volta (rollback) | Prova guardada | Teste previsto |
|---|---|---|---|---|---|
| (nada) → `aguardando_confirmacao` | Pessoa toca em "Apagar…" | Cria o pedido (id interno, **código público** aleatório, tipo, categoria, `user_id`, prazo de 10 min). **Não muda nenhum dado da conta.** Mostra o resumo. | Falha de rede: nada criado. Já existe pedido ativo de conta: devolve o existente (no máximo 1 por pessoa); dona com outras contas: 409 (`dona_com_contas`) | Datas em dia | Cria 1; segundo pedido devolve o 1º; dona com outras → 409; outro `user_id` não vê o pedido |
| `aguardando_confirmacao` → `expirado` | 10 min sem confirmar, ou a pessoa fecha | Marca expirado; nada mudou na conta | Rotina horária limpa; reabrir é criar outro | Estado e dia | Expira em 10 min; confirmar depois de expirado → 410 |
| `aguardando_confirmacao` → `em_carencia` (conta) | Face ID ≤ 60 s **e** a palavra "apagar" | `UPDATE … WHERE estado='aguardando_confirmacao' AND expira_em > agora` (atômico). Grava `confirmado_em` e `executar_em = confirmado_em + 7 dias`. **A conta passa a bloqueada** (seção 4.3). Mostra o comprovante (código, data e hora). | Sem Face ID recente: 403 `reauth`, continua aguardando. Palavra errada: o botão nem habilita. Duas abas confirmando: a 2ª vê 409 | Datas em dia | Sem Face ID → 403; palavra errada → 400; duplo toque → só uma transição |
| `em_carencia` → `cancelado` | "Desfazer" (login é permitido na carência) | `UPDATE … WHERE estado='em_carencia' AND executar_em > agora`; tira o bloqueio na hora; mostra "conta de volta". **Sem Face ID** (voltar ao normal não pode travar quem perdeu o aparelho). A vaga do convite nunca saiu | Perdeu a corrida para o cron: 409 "já foi executado, sem volta" | Estado e dia | Desfazer antes do prazo restaura tudo; depois do prazo → 409; desfazer × cron simultâneos: só um vence |
| `aguardando_confirmacao` → `executando` (categoria) | Mesma confirmação, sem carência | Mesma `UPDATE` condicionada; vai direto ao executor | Idem | Datas em dia | Categoria apaga só o que é dela e nada de outra pessoa |
| `em_carencia` → `executando` | Rotina horária: `executar_em ≤ agora` | **Reivindica** (`UPDATE … SET estado='executando' WHERE estado='em_carencia' AND executar_em<=agora`): quem ganhar, executa. **Ponto sem volta.** | Duas execuções ao mesmo tempo: só uma reivindica | Dia | Reivindicação única; fora do prazo, não executa |
| `executando` → `executado` | Executor | 1) apaga os objetos do R2 (idempotente, por lotes de 1000); 2) **um `batch` do D1**: apaga as linhas de todas as tabelas da conta/categoria **e** marca `executado` + contagens, na mesma transação | **D1 falhou:** o batch inteiro volta, nada some; a rotina tenta de novo na hora seguinte. **R2 falhou no meio:** estado fica `executando`, refaz (apagar de novo é seguro). Passou de **5 tentativas** ou de **24 h** depois do prazo: vai a `falhou` e avisa o dono (sem dado pessoal) | Contagem de linhas por tabela, nº de objetos, dia | Batch atômico (injetar falha no meio → nada apagado); R2 refeito; nunca marca `executado` sem apagar |
| `executado` → `comprovado` | Verificação logo após | Confere **zero linhas** por `user_id` em **todas** as tabelas do código (`USER_TABLES`) e **zero objetos** no prefixo da conta no R2; grava o resultado. Na eliminação da conta, **só agora** zera o `user_id` do pedido. | Sobrou algo: `falhou`, alerta, refaz. Se o processo morreu entre os dois passos, o cron repete a verificação | Resultado (ok/sobrou), dia | Detecta sobra de propósito; tabela nova em `USER_TABLES` sem categoria quebra o teste |
| `executando`/`executado` → `falhou` | Falha repetida | Alerta ao dono (id do pedido, sem pessoa). **O prazo de 15 dias continua correndo** | O dono refaz pelo runbook (seção 6.4) | Dia e causa curta (sem texto livre) | Dispara o alerta e não repete para sempre |

Notas:
- **Quem executa nunca confia só no estado:** todo `DELETE` do lote leva `user_id = ?` por `bind` e a mesma condição da dona (`DONA_COM_OUTRAS`) já usada em `deleteAccount`.
- **O pedido não tem chave estrangeira para `user`:** apagar o usuário não pode ser barrado (nem apagar o pedido junto) pelo próprio banco.
- O R2 vem **depois** do ponto sem volta justamente porque apagar objeto **não tem rollback**.

### 4.3 O que "conta bloqueada" significa (carência)
- **Entrar continua permitido** (a pessoa precisa ver o aviso e poder desfazer). Tudo o mais responde **423 `conta_em_carencia`**, com a data da execução.
- **Passa:** `GET /api/account`, lista e desfazer do pedido, **exportar** (acesso é direito, 3.2), sair, rotas de entrada.
- **Barra:** escrita e leitura do app, **MCP e OAuth** (a IA conectada não lê nem escreve), rotinas do Chat, lembretes push, espelho, chaves de IA (as chaves **não** são revogadas: o desfazer as devolve).
- A tela mostra faixa fixa **"Sua conta será apagada em dd/mm às hh:mm. Desfazer"** e a opção de exportar.
- Sessões e passkeys **não** são revogadas na carência (quem perdeu o aparelho entra por outro e desfaz). Sessão roubada: quem pede a eliminação ainda precisa do Face ID, e a pessoa real entra por outro aparelho e desfaz.

### 4.4 Prova **sem dado pessoal**
Tabela própria `pedido_titular`, mantida depois da eliminação. Guarda **só**: id interno aleatório, **código público** aleatório (≥ 64 bits), tipo, categoria, estado, datas **em dia** (sem hora), contagens por tabela (só números), resultado da verificação, nº de tentativas. **Nunca**: e-mail, nome, IP, user-agent, texto digitado, valores. O `user_id` fica **só enquanto o pedido está ativo** e é zerado em `comprovado` (conta eliminada); em pedido de categoria, a lista "Meus pedidos" precisa dele e ele é zerado quando a conta for eliminada.

Isso é **identificador indireto** de baixo risco, não anonimização garantida (art. 12; checklist 10): dito como "registro do pedido, sem seus dados" e nunca como "anônimo".

- **Quem tem o código consulta o estado** sem entrar: página `#pedido` mostra "Pedido <código>: em carência / executado / comprovado" e as datas. É o jeito de provar para quem já não tem conta. Limite de tentativas por IP.
- **Retenção do registro:** **a definir**. Recomendação: **5 anos**, o mesmo prazo do registro de incidentes (Res. CD/ANPD 15/2024, checklist 11), por servir de prova de boa-fé (art. 50 e art. 52, §1º) e não ter dado pessoal.

## 5. Categorias para apagar (proposta)

Mapeamento a partir de `USER_TABLES` (`apps/worker/src/db.ts`). **A issue 2 confirma tabela a tabela**, com teste que falha se uma tabela nova ficar sem categoria.

| Categoria (nome na tela) | Tabelas | Observação |
|---|---|---|
| Treinos | `session`, `set_log`, `exercise_skip`, `week_plan`, `day_plan`, `day_override`, `plan_edit`, `attendance`, `cardio_log`, `rest_timer`, `exercicio_personalizado` | Zera cargas, gráficos e a semana |
| Comida | `food_log`, `food_item`, `meal_template`, `food_nao_comi`, `porcao_pessoal`, `porcao_cache`, `porcao_sombra`, `diet_target_history` | Dado de saúde |
| Dores | `pain` | Dado de saúde |
| Exames | `health_exam` | Dado de saúde; é o mais sensível |
| Medidas | `measurement`, `profile_history` | Peso e medidas |
| Diário | `checkin`, `checkout`, `reminder_state` | Humor, sono, nota livre |
| Fotos e vídeos | `media` + objetos do R2 | Só mídia da própria pessoa |
| Conversas e memória da IA | `conversa`, `conversa_msg`, `chat_proposta`, `rotina_chat`, `claude_memory`, `claude_heartbeat`, `inbox`, `busca`, `mcp_previa` | As chaves de IA **não** entram: têm "Desconectar" (3.9) |
| Academias e locais | `gym`, `gym_weekday` | Tem endereço e coordenadas |
| **Só com a conta** | `user`, `profile`, `sessions`, `passkeys`, `recovery_codes`, `consent`, `ui_pref`, `conta_versao`, `invites`, `admin_log`, `rate_limit`, `auth_challenge`, `mcp_token`, `oauth_code*`, `push_subscription`, `user_google`, `chave_ia*`, `espelho_*` | Sem eles a conta não entra; sai na eliminação da conta |

## 6. Prazos, canal e backup

### 6.1 Tabela de prazos
| O quê | Prazo | De onde vem |
|---|---|---|
| Confirmar um pedido que apaga | 10 min | Decisão deste documento |
| Carência da eliminação da conta | **7 dias** exatos a contar da confirmação | **Decisão do dono (B)** |
| Execução depois da carência | até 1 h (cron horário); falha vai a alerta em 24 h | Deste documento |
| Resposta a pedido pelo canal do titular | **15 dias** | Plano do projeto (`docs/15` §6.3). A lei remete prazos a regulamento (art. 18, §5º) e dá 15 dias à declaração completa (art. 19, II): **conferir**; os 15 dias do projeto cobrem os dois |
| Dado em backup (Time Travel) | até **7 dias** depois da execução | Premissa de `docs/15` §6.6 (**conferir** o plano do D1) |
| Texto na Política | "até 30 dias, inclusive backups" | Mantém o texto atual da tela legal; **a conta real fecha em 14 dias** (7 + 7) |

Prazo máximo total da eliminação da conta, do pedido ao último backup: **7 + 1 h + 7 = até 14 dias e 1 h**, dentro dos 15 dias do projeto.

### 6.2 Backup, Time Travel e restauração
- O Time Travel guarda o estado do D1 por 7 dias. **Não dá para apagar uma linha só dele:** o dado eliminado some do backup quando a janela passa. A Política diz isso.
- **Cópia manual proibida:** nenhum dump do banco de produção em disco, nuvem ou e-mail. Se existir (acidente), conta como cópia e entra no mesmo prazo.
- **Restaurar o banco é último recurso** (desastre), porque restaurar **ressuscita** contas já eliminadas. Se acontecer: (1) pedidos que estavam em `em_carencia` no ponto restaurado voltam com `executar_em` vencido e a rotina os executa de novo, sozinha; (2) pedidos **feitos depois** do ponto restaurado se perdem: o dono avisa as pessoas (canal) e elas refazem, valendo a data do pedido original para o prazo de 15 dias. Isso entra no runbook (seção 6.4).
- Log do Worker **sem dado pessoal** (checklist 28), então não há o que apagar ali.

### 6.3 Canal do titular (quem não consegue entrar no app)
- Contato publicado na Política (o e-mail do controlador vem do servidor, `OWNER_EMAIL`, nunca do repositório). Resposta em **até 15 dias**, sem custo.
- **Conferir quem pede:** o pedido tem de chegar do e-mail cadastrado; na dúvida, o dono pergunta algo que só a pessoa sabe (data do convite, aparelho). Primeiro caminho sugerido: **código de recuperação** para entrar e pedir pelo app.
- **Eliminação por esse canal:** o dono abre o pedido **em nome da pessoa**, com `origem = canal`, que cai em `em_carencia` normalmente (7 dias, desfazer por quem entrar). Cada ação vai para `admin_log` (ação e alvo, sem texto). **Nunca por SQL direto em produção.**
- Sem provedor de e-mail no app, a resposta é do e-mail do dono, fora do sistema (registrada por ele).

### 6.4 Runbook do dono (vai para um documento próprio; resumo)
1. Pedido por canal: conferir quem é, abrir o pedido (issue 7), responder com o **código**.
2. Alerta de pedido `falhou`: rodar o executor de novo pela rota de administração; se falhar duas vezes, abrir issue com o id do pedido (sem pessoa).
3. Restauração do banco: seção 6.2.

## 7. Confirmações e avisos

| Ato | Confirmação | Aviso a quem pediu |
|---|---|---|
| Ver, baixar, corrigir | Sessão (administração: passkey para exportar) | Nenhum |
| Desconectar IA ou medição | Face ID para IA (já é regra); medição, um toque | Toast na tela |
| Apagar categoria | Face ID ≤ 60 s + "apagar" | Tela de resultado com contagens + item em "Meus pedidos" |
| Apagar conta | Face ID ≤ 60 s + "apagar" | **Comprovante na tela** (código, data e hora da execução, "desfazer até lá") + **faixa permanente** na carência |
| Conclusão da eliminação da conta | — | **Sem e-mail na v1** (escolha 2): a pessoa não tem mais conta, então o aviso é o **código** consultável em `#pedido`. E-mail só com provedor novo, e provedor novo é operador novo (Política e registro antes de ir ao ar; checklist 13) |

Janela de Face ID de **60 s** para apagar usa o parâmetro `janelaMs` que já existe (#138); os 5 min de hoje continuam para as demais ações sensíveis.

## 8. Texto para a Política de privacidade (alimenta a #373)

> **Seus direitos.** Você pode, a qualquer hora e sem custo (LGPD, art. 18): saber se tratamos seus dados e ver o que guardamos (Conta > Privacidade); baixar tudo em um arquivo aberto (JSON); corrigir seus dados na própria tela; ver com quem eles são compartilhados; apagar uma categoria (treinos, comida, dores, exames, medidas, diário, fotos e vídeos, conversas e memória da IA, academias); e desfazer o que for opcional, como a medição de uso e a IA conectada.
>
> **Apagar a conta.** Você confirma com Face ID e digitando "apagar". A conta fica **bloqueada por 7 dias**: você ainda entra, baixa seus dados e pode **desfazer**. Passados os 7 dias, apagamos tudo (dados, fotos e vídeos, chaves, aparelhos e passkeys) e **não há volta**. Você recebe um **código do pedido** para consultar o andamento sem precisar de conta.
>
> **Cópias de segurança.** O banco tem uma cópia de segurança que guarda os últimos 7 dias. Depois da eliminação, o dado some dessa cópia sozinho, em até 7 dias. No total, a eliminação termina em até 30 dias, inclusive cópias.
>
> **O que guardamos depois.** Só o registro do pedido (um código aleatório, o tipo, as datas e contagens), sem seu nome, e-mail ou conteúdo. Guardamos por **[a definir: 5 anos]** para provar que cumprimos o pedido.
>
> **Quem recebe seus dados.** Cloudflare (hospedagem, no exterior) sempre; Google só se você entrou com ele; um provedor de IA só se você conectou sua chave; o serviço de notificação do seu aparelho só se você ligou lembretes. Em Conta > Privacidade você vê a lista da sua conta.
>
> **Se você recusar.** Sem o consentimento para dados de saúde o app não funciona, porque é para isso que ele existe. Recusar a medição de uso ou a IA conectada **não tira nenhuma função**.
>
> **Pelo canal.** Se não consegue entrar, escreva para o contato abaixo, do e-mail do seu cadastro: respondemos em até **15 dias**. Você também pode reclamar à ANPD (art. 18, §1º).

## 9. Escolhas feitas aqui (revisáveis)

1. **Apagar categoria sem carência.** A carência exigiria esconder a categoria em todas as telas, no MCP e nos cálculos durante os 7 dias (cortes em dezenas de pontos). O ponto sem volta é o "Apagar" final, com Face ID e palavra; **Exportar antes** fica à mão. Alternativa: carência de 24 h por categoria, mais cara de fazer e testar. **Recomendado:** sem carência na v1.
2. **Sem e-mail ao concluir na v1.** Não há provedor no Worker; adicionar é operador novo. O comprovante é o **código consultável**. Reabrir quando houver domínio e provedor.
3. **Prova do aceite não sobrevive à conta.** Apagamos junto. O advogado decide depois se vale guardar para defesa em processo (art. 8º, §2º). `[advogado]`
4. **Registro do pedido por 5 anos** e janela de Face ID de **60 s** para apagar: valores deste documento, não da lei.

## 10. Issues de implementação (uma zona cada, para a próxima reunião)

Ordem sugerida. Cada estado da seção 4.2 tem o teste previsto na própria tabela e vai na issue indicada. Dependem do texto v1 (#373) e do registro das operações (#374) apenas para a seção 3.1 e 3.7.

| # | Issue | Zona | Depende | Modelo |
|---|---|---|---|---|
| 1 | **Núcleo da máquina de estados:** `packages/core` com estados, transições permitidas, prazos (10 min, 7 dias, 24 h), mapa de categorias e a regra "tabela sem categoria falha o teste". Funções puras, teste antes | `core-titular` (nova) | — | opus high |
| 2 | **Banco e rotas:** migration `pedido_titular` (sem FK para `user`), `POST /api/titular/pedidos`, `…/:id/confirmar`, `…/:id/desfazer`, `GET` lista, status público por código; Face ID ≤ 60 s, 1 pedido de conta ativo, dona com outras → 409, `user_id` em todo SQL | `worker-db` | 1 | opus high |
| 3 | **Bloqueio da carência:** 423 `conta_em_carencia` em sessão, MCP e OAuth, com lista do que passa; rotinas (cron, push, espelho, chat) pulam conta bloqueada; sem reutilizar `deleted_at` | `conta` | 2 | opus high |
| 4 | **Executor e verificação:** cron horário (reivindicação atômica, R2 depois do ponto sem volta, `batch` do D1, verificação em `USER_TABLES` e R2, `falhou` e alerta, zera `user_id` em `comprovado`); testes de falha injetada | `worker-db` | 2, 3 | opus high (revisão `guarda-seguranca-deep`) |
| 5 | **Telas do titular:** "O que o app guarda de mim", "Quem recebe seus dados", Apagar por categoria, Apagar conta com carência, comprovante, "Meus pedidos", faixa de carência com Desfazer | `web-conta` | 2 | opus high (390 px primeiro) |
| 6 | **Entrada em conta bloqueada e consulta por código:** o login mostra a carência e o Desfazer; página pública `#pedido`; sem cookie novo | `web-entrar` | 2, 3 | sonnet high |
| 7 | **Pedido pelo canal:** rota de administração que abre o pedido em nome da pessoa (`origem=canal`), registro em `admin_log`, só passkey | `conta` | 2, 3 | opus high |
| 8 | **Correção "era um erro?"** (peso, altura, nascimento também no `profile_history`) e export com pedidos e aceites; esquema do export documentado | `worker-db` | — | sonnet high |
| 9 | **Runbook do dono** (canal do titular, pedido `falhou`, restauração do D1) e texto da seção 8 levado à #373 | `docs` | 4 | sonnet |
| 10 | *Depois do piloto:* baixar os arquivos das mídias (zip) | `worker-db` | 8 | sonnet |

## 11. Critérios da #218

- [x] Cada direito do art. 18 tem caminho, confirmação, prazo e desfazer (seção 3).
- [x] Carência registrada: B, 7 dias (seção 1 e 3.6).
- [x] Issues de implementação listadas, uma zona cada (seção 10).
- Pontos **conferir** (para o `revisor-lgpd`): art. 5º XIII e XIV, art. 18 §§1º a 6º, art. 19 I e II, prazo de retenção do D1 no plano contratado.
