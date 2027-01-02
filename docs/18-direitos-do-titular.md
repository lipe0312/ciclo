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
| Backup | Time Travel do D1: **N dias, o do plano real** (7 no grátis é premissa de `docs/15` §6.6). **A conferir pelo dono** (manual); a Política usa esse N |

Regra de ouro: **tudo que apaga passa por pedido com estado, tem prova sem dado pessoal e só vira irreversível num ponto marcado e dito à pessoa.** O que não apaga (ver, baixar, corrigir, desconectar) é imediato e não precisa de pedido.

## 2. Como é hoje (conferido no código em 2026-12-12)

- **Exportar:** `GET /api/account/export` devolve JSON `ciclo-export-1` com as linhas de todas as tabelas da conta (`exportAccount`, `apps/worker/src/db.ts`). Das mídias saem só os dados, não o arquivo. Segredos nunca saem (nem hash).
- **Apagar a conta:** `DELETE /api/account` com `{confirm:"APAGAR"}` + Face ID dos últimos 5 min (`exigirFaceIdDoPapel`). `deleteAccount` apaga o R2 (prefixo da conta e marcadores de órfão) e depois todas as linhas num **único `batch` do D1** (atômico). É **imediato e sem volta**. A dona não sai enquanto houver outras contas (#54).
- **Corrigir:** perfil editável (`PUT/PATCH /api/profile`); diário, medidas e treino têm edição própria. O `profile_history` guarda cópias antigas.
- **Revogar:** na tela, "revogar" leva a exportar e apagar a conta. Não há revogação parcial.
- **Não existe:** apagar por categoria, carência, "desfazer", registro do pedido, bloqueio da conta, resumo do que o app guarda, lista de quem recebe os dados, e-mail ao concluir (**não há provedor de e-mail** no Worker; um novo seria operador novo, checklist 13).
- A coluna `user.deleted_at` existe ("reservado, carência futura") e `CONTAS_VAGA` **já a exclui da conta de vagas**. **Não reutilizar para a carência**: a vaga voltaria ao convite durante os 7 dias e o "desfazer" estouraria o teto. A carência usa o estado do pedido (seção 4). O `DELETE /api/account` imediato **deixa de existir**: este plano o substitui (issue 2 cria a rota nova; a issue 3 remove ou redireciona a antiga).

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
- **O que vai (#622):** toda tabela e coluna da conta tem decisão (`EXPORT_TABELAS`, `docs/export.md`): inclui os aceites (documento, versão, hash) e a medição, sem o pseudônimo. Segredos de entrada ficam de fora. **Falta:** os **pedidos do titular** (seção 4), que entram com a #616. Mídias: só dados; **os arquivos saem pelo canal do titular em até 15 dias** até a issue 10 (zip). Lacuna declarada na Política.
- **Falha:** export é uma leitura em lote; falhou, nada mudou.

### 3.3 Correção (art. 18, III)
- **Caminho:** editar na própria tela: Perfil (nome, sobrenome, sexo, nascimento, altura, peso, objetivo), medidas, diário, treino, comida; ou pedir à IA conectada (`ciclo_perfil_atualizar`, `ciclo_treino_corrigir`…).
- **Confirmação:** nenhuma para editar. A exceção é o que mexe em registro antigo (#622): a folha avisa que não dá para desfazer. Troca do e-mail da administração segue o fluxo próprio (#288).
- **Prazo:** imediato. Pelo canal: 15 dias.
- **Desfazer:** a edição é reversível editando de novo; a troca no histórico, não. **Era um erro? (#622):** ao mudar peso, altura ou nascimento, a tela (Conta, ao salvar; Dados básicos, uma vez ao sair do bloco) e a IA conectada (`eraErro`, com prévia e confirmação) perguntam, campo a campo; se sim, o valor errado também é trocado no `profile_history` e no perfil de treino (senão a cópia antiga continua guardando dado inexato). Ao apagar do cadastro, a tela oferece apagar também as cópias. Se foi só atualização natural, o histórico fica (é a evolução da pessoa). **Limites:** troca só o trecho contíguo mais recente com o valor errado; outro aparelho aberto e desatualizado pode gravar o valor antigo de novo (issue à parte).
- **Efeito em cadeia:** plano já gerado não muda sozinho; a tela oferece "refazer a semana". Quem corrigiu fica sabendo o que ficou desatualizado.
- **Art. 18, §6º (**conferir**):** o controlador informa, **imediatamente**, quem recebeu o dado, para que repita a **correção, eliminação, anonimização ou bloqueio**. Quem recebe: Cloudflare (operador, já guarda a versão nova) e, se a pessoa os ligou, Google, provedor de IA e serviço de push (3.7). Os dois últimos são relação direta da pessoa, e o app **não** consegue mandar o provedor apagar o que já recebeu: a tela diz isso. Quando não se comunica, o motivo é registrado no pedido ("destinatário é relação direta da pessoa" ou "comunicação impossível"). `[advogado]`

### 3.4 Anonimização, bloqueio ou eliminação de dado desnecessário, excessivo ou tratado em desconformidade (art. 18, IV)
- **Anonimização:** o Ciclo **não oferece**. O que o projeto usa (`HMAC(sal, user_id)`) é pseudônimo e continua dado pessoal (art. 5º, III e art. 12; checklist 10). Pedido de anonimização é atendido **como eliminação** (mais protetora), e a resposta diz isso.
- **Bloqueio** (art. 5º, XIII, **conferir**: suspender o tratamento guardando o dado): a **carência** da seção 4 já é um bloqueio, **só de conta inteira**. **Bloqueio por categoria não entra na v1**: exigiria filtrar a categoria em todas as telas, no MCP e nos cálculos (mesmo custo da escolha 1). Pedido de bloqueio pelo canal: o dono atende com o bloqueio da conta (423) por **até 30 dias, renovável uma vez a pedido**; passado o prazo, o bloqueio **cai sozinho** (conta liberada) e a pessoa é avisada no próximo acesso. Botão de "pausar sem apagar": a definir quando houver o primeiro pedido. **Como ficou (#621):** a administração abre em Pessoas → Pedido pelo contato; 423 `conta_bloqueada`, com as mesmas rotas livres da carência mais `POST /api/titular/bloqueio/liberar`. O prazo é uma data na conta (`user.bloqueado_ate`): acabou, libera sozinho, sem rotina. A própria pessoa libera antes, com passkey, código de recuperação ou entrando de novo com o Google (4.3). Depois que um bloqueio acaba pela data ou é desfeito pela pessoa, o contato só abre outro em 30 dias, com qualquer prova (6.3): no máximo 30 dias e uma renovação. O dia em que o pedido de bloqueio chegou **não é guardado**: o prazo não depende dele. Conta em revisão por idade ou em exclusão não recebe bloqueio.
- **Eliminação por categoria:** ver 3.6.
- **Oposição** (art. 18, §2, **conferir**) à **medição operacional** (`docs/15` §6.5, base ainda `[advogado]`): atendida pelo canal, apagando o pseudônimo da pessoa. A medição detalhada é opt-in e se revoga na tela (3.9).

### 3.5 Portabilidade (art. 18, V)
- **Caminho:** o mesmo botão do acesso. O JSON é aberto, com `formato: "ciclo-export-1"` e um nome de campo por coluna. **Documentar o esquema** (issue 8 da seção 10) para outro serviço conseguir ler.
- **Regulamento:** a lei remete à regulamentação da ANPD (**conferir** se já existe); até lá, o JSON aberto é o melhor esforço. A Política diz "melhor esforço" e **não afirma** haver regulamento nem formato de terceiros.
- **Confirmação, prazo, desfazer:** como o acesso (3.2).

### 3.6 Eliminação de dado tratado com consentimento (art. 18, VI) e eliminação da conta
Dois caminhos, mesma máquina de estados (seção 4), regras diferentes:

| | **Eliminar uma categoria** | **Eliminar a conta** |
|---|---|---|
| Onde | Conta > Privacidade > Apagar dados > escolhe a categoria | Conta > Privacidade > Apagar minha conta |
| Antes | Tela mostra o que sai (contagens), oferece **Exportar antes** e avisa o efeito (ex.: "Treinos: zera cargas e gráficos") | Idem, e avisa que **a conta fica bloqueada por 7 dias** e o que será apagado (dados, mídias, chaves do Chat, aparelhos, passkeys) |
| Confirmação | **Passkey (Face ID) dos últimos 60 s** + digitar **apagar**; Google e código de recuperação **não** confirmam (4.3) | Idem (inclusive a administração, #288) |
| Carência | **Nenhuma** (escolha 1, seção 9): o ponto sem volta é o "Apagar" final | **7 dias**, conta bloqueada, **desfazer** a qualquer hora |
| Ponto sem volta | Ao tocar em "Apagar" depois da confirmação | Quando a carência termina e o estado vira `executando` (nada de "desfazer" depois) |
| Prazo | Na hora | 7 dias + execução na hora seguinte (cron horário) |
| Rollback | `batch` do D1 atômico: falhou, nada some. **D1 primeiro, R2 depois** | Idem; os arquivos viram **marcadores de órfão** no mesmo batch e o R2 é limpo logo depois (refaz até terminar). Nunca fica linha apontando para arquivo apagado |
| Prova | Pedido `comprovado` com contagens, na lista "Meus pedidos" | Pedido `comprovado` com **código público** (seção 4.4), sem dado pessoal |
| Exceção | — | A **dona** não sai enquanto houver outras contas (#54): a regra vale na criação, na confirmação e dentro do lote da execução |

**Art. 16** (o que a lei deixa guardar): o piloto **não guarda nada** da pessoa depois da eliminação, só o registro do pedido sem identificador (4.4). Obrigação legal de guarda de log (Marco Civil, art. 15) é de pessoa jurídica com fins econômicos; **não se aplica ao piloto** e o projeto não guarda dado pessoal em log (checklist 20 e 28). **Aberto `[advogado]`:** guardar a **prova do aceite** depois da conta apagada (art. 8º, §2º) para se defender em processo. **Recomendação:** não guardar na v1, apagar junto (menos dado, menos risco); a Política **diz isso** e o advogado decide depois (escolha 3).

### 3.7 Informação sobre compartilhamento (art. 18, VII)
- **Caminho:** Conta > Privacidade > **"Quem recebe seus dados"**. Lista **por conta**, só do que a pessoa ligou:
  - **Cloudflare** (hospedagem, banco D1 e arquivos R2): sempre; servidores fora do Brasil (transferência internacional, art. 33; aceite próprio, `docs/15` §6.4 item 4).
  - **Google**: só se entrou com o Google (`user_google`).
  - **Provedor de IA** (Anthropic, OpenAI, Google/Gemini, OpenRouter ou DeepSeek, os de `PROVEDORES_IA`): só se a pessoa cadastrou chave própria; relação direta dela com o provedor. Provedor novo na lista = esta tela e a Política no mesmo PR.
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
- **Quando não dá para atender na hora** (identidade não confirmada, dona com outras contas #54, pedido `falhou`): resposta com as **razões de fato ou de direito** (art. 18, §4º, **conferir**), dentro do prazo.
- Pode-se reclamar também aos **órgãos de defesa do consumidor** (art. 18, §8º, **conferir**): dito na Política.
- **Art. 20** (revisar decisão tomada só por tratamento automatizado, ex.: semana gerada pelo algoritmo; **conferir**, fora da checklist): `[follow-up]`, não entra nesta fase. A Política já diz que as sugestões são reorganizadas pela pessoa e pela IA que ela conectar.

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
                          | marcadores de órfão, batch do D1, depois R2
                          v
                       executado
                          | verificação: zero linhas e zero objetos
                          v
                      comprovado (fim)

   executando/executado com sobra ou falha repetida ---> falhou (alerta; a rotina tenta 1x por dia)
   falhou ---> executado ---> comprovado (quando a verificação passa)
```

### 4.2 Tabela de transições

| De → Para | Gatilho | O que o app faz | O que falha e como volta (rollback) | Prova guardada | Teste previsto |
|---|---|---|---|---|---|
| (nada) → `aguardando_confirmacao` | Pessoa toca em "Apagar…" | Cria o pedido (id interno, tipo, categoria, `user_id`, prazo de 10 min). **Não muda nenhum dado da conta.** Mostra o resumo. | Falha de rede: nada criado. Já existe pedido ativo de conta: devolve o existente (no máximo 1 por pessoa); dona com outras contas: 409 (`dona_com_contas`) | Datas em dia | Cria 1; segundo pedido devolve o 1º; dona com outras → 409; outro `user_id` não vê o pedido |
| `aguardando_confirmacao` → `expirado` | 10 min sem confirmar, ou a pessoa fecha | Marca expirado; nada mudou na conta | Rotina horária limpa; reabrir é criar outro | Estado e dia | Expira em 10 min; confirmar depois de expirado → 410 |
| `aguardando_confirmacao` → `em_carencia` (conta) | Face ID ≤ 60 s **e** a palavra "apagar" | `UPDATE … WHERE id = ? AND user_id = <da sessão> AND estado='aguardando_confirmacao' AND expira_em > agora` (atômico). Grava `confirmado_em` e `executar_em = confirmado_em + 7 dias`. **A conta passa a bloqueada** (seção 4.3) e **todas as sessões são revogadas**. Mostra o comprovante (código, data e hora) e a pessoa sai. | Sem Face ID recente: 403 `reauth`, continua aguardando. Palavra errada: o botão nem habilita. Duas abas confirmando: a 2ª vê 409 | Datas em dia | Sem Face ID → 403; palavra errada → 400; duplo toque → só uma transição |
| `em_carencia` → `cancelado` | "Desfazer" (login é permitido na carência) | `UPDATE … WHERE id = ? AND user_id = <da sessão> AND estado='em_carencia'`; **exige passkey (Face ID) recente ou sessão aberta por código de recuperação** (exceção do Google em 4.3); a data que valia fica na conta até passar (`user.exclusao_nao_antes`, 6.3); tira o bloqueio na hora e grava no **diário externo** (6.2). **Sem o diário gravado não se desfaz** (503 `tente_de_novo`, nada muda); uma reserva curta segura o executor enquanto ele é escrito. A vaga do convite nunca saiu Vale **enquanto o estado for `em_carencia`**, mesmo com a data já vencida (executor atrasado ou desligado): quem decide a corrida com o executor é o `UPDATE` atômico. | Perdeu a corrida para o executor: 409 "a exclusão já começou, sem volta" | Estado e dia | Desfazer restaura tudo, inclusive com o prazo vencido; sem passkey nem código → 403; depois de reivindicado → 409; pedido de outro `user_id` → 404; desfazer × cron simultâneos: só um vence |
| `aguardando_confirmacao` → `executando` (categoria) | Mesma confirmação, sem carência | Mesma `UPDATE` condicionada; vai direto ao executor. **Executor desligado (também para a conta) ou restaurando: a confirmação é recusada** (503 "não dá para apagar agora, nada foi apagado", com o canal) e o pedido segue aguardando | O lote falhou: a rotina retoma de hora em hora. **Só sai o que já existia na confirmação** | Datas em dia | Categoria apaga só o que é dela, só o anterior à confirmação e nada de outra pessoa |
| `executando`/`falhou` → `expirado` (categoria) | Nunca rodou (nenhum lote concluído) e passaram **2 h** da confirmação | Expira: a pessoa confirma de novo. Sai sempre `titular_falhou <id>` no log, mesmo sem nenhuma tentativa, e o pedido fica **7 dias** em `pedidosAtrasados` | Nada foi apagado | Estado e dia | Não apaga o que veio depois; o diário não o ressuscita |
| `em_carencia` → `executando` | Rotina horária: `executar_em ≤ agora` | **Reivindica** (`UPDATE … SET estado='executando' WHERE estado='em_carencia' AND executar_em<=agora`): quem ganhar, executa. **Ponto sem volta.** Grava no **diário externo** (6.2) antes de apagar. Com o executor desligado (6.2), não reivindica. | Duas execuções ao mesmo tempo: só uma reivindica | Dia | Reivindicação única; fora do prazo, não executa |
| `executando` → `executado` | Executor | 1) grava os **marcadores de órfão** dos arquivos no R2 (#350, idempotente; gravados em partes, pulando os já marcados); 2) **um `batch` do D1**: apaga as linhas da conta/categoria **e** marca `executado` + contagens, na mesma transação; 3) só então apaga os objetos do R2 (lotes de 1000; se o processo morrer, a limpeza de órfãos termina o serviço). **D1 primeiro:** nunca fica linha apontando para arquivo perdido | **D1 falhou:** o batch inteiro volta, nada some; a rotina tenta de novo na hora seguinte. **R2 falhou depois do D1:** os marcadores seguem valendo e a rotina repete **só a limpeza de arquivos** (não refaz o lote). Passou de **5 tentativas** ou de **24 h** depois do prazo: vai a `falhou` e avisa o dono (sem dado pessoal) | Contagem de linhas por tabela, nº de objetos, dia | Batch atômico (injetar falha no meio → nada apagado e **nenhum arquivo apagado**); R2 refeito; nunca marca `executado` sem apagar; diário externo gravado |
| `executado` → `comprovado` | Verificação logo após | **Categoria:** zero linhas **só das tabelas daquela categoria** (e zero objetos de mídia, se for a de fotos e vídeos), nunca da conta inteira. **Conta:** zero linhas por `user_id` em **todas** as tabelas (`USER_TABLES`), mais as colunas indiretas (`invites.created_by` e `used_by`, `admin_log.alvo`), e zero objetos no prefixo da conta no R2; **zera o `alvo` no `admin_log`** e, só agora, o `user_id` do pedido. | Sobrou algo: `falhou`, alerta, refaz. Se o processo morreu entre os dois passos, o cron repete a verificação | Resultado (ok/sobrou), dia | Detecta sobra de propósito (inclusive convite e `admin_log`); categoria não reprova por dado de outra categoria; tabela nova em `USER_TABLES` sem categoria quebra o teste |
| `executando`/`executado` → `falhou` | Sobra na verificação, 5 tentativas (inclusive as que morrem antes de anotar a falha) ou 24 h após o prazo | Alerta **uma vez** por pedido: `titular_falhou <id>` no log do Worker. A lista de pessoas da administração mostra `pedidosAtrasados` (todo pedido vencido há mais de 2 h e não terminado, em qualquer estado, mesmo com o executor desligado, mais a categoria confirmada que venceu sem apagar, por 7 dias) e os dias de atraso do mais antigo, sem dizer de quem. A conta continua bloqueada. **O prazo de 15 dias continua correndo** | A rotina refaz **de hora em hora nas 5 primeiras tentativas e depois 1x por dia** até a verificação passar; não há rota manual. **Sobra no banco:** a nova tentativa só apaga o que é anterior à confirmação; o que não tem data (peso e altura da conta) não é apagado de novo e o pedido segue `falhou`. Categoria `falhou` não impede um pedido novo, que apaga com a data nova; quando o novo é comprovado, o `falhou` antigo da mesma categoria é encerrado como `comprovado`. O 1º lote é sinalizado por quem confirma: só nele se zera o que não tem data (peso e altura do cadastro); numa retomada, o que foi digitado de novo fica e conta como sobra. A cópia no histórico do perfil conta como sobra mesmo sendo nova. **A verificação não usa o mesmo corte:** linha que ficou e pode ter conteúdo de antes (tabela em que a data muda na edição, sessão ou conversa antiga com item novo, perfil) conta como sobra, e o pedido nunca vira `comprovado` por cima dela; só fica de fora o que é novo com certeza (`condicaoDeSobra`, no core). No 1º lote, no próprio pedido de confirmação, só fica o que é datado entre a confirmação e o lote, medido pelo relógio do banco dentro do próprio lote (outro aparelho salvando no meio); data mais à frente é relógio errado e não faz linha escapar. O lote deixa `sobrou` marcado até a conferência terminar: se o Worker parar no meio, a retomada confere o D1 de novo | Resultado (`sobrou`), nº de tentativas e a primeira contagem | Alerta uma vez; volta a `comprovado` quando a causa sai |
| `falhou` → `executado` → `comprovado` | Rotina diária e a verificação passa | Mesmos passos do executor | Continua `falhou` | Datas em dia | Sobra proposital e retomada |
| `em_carencia`/`executando`/`falhou` → `cancelado` (dona) | No prazo, a dona passou a ter outras contas e **nada foi apagado** | Cancela o pedido e solta a conta (dona com outras contas não sai) | O pedido pode ser feito de novo | Estado e dia | Nada apagado, conta liberada |

Notas:
- **Quem executa nunca confia só no estado:** todo `DELETE` do lote leva `user_id = ?` por `bind` e a mesma condição da dona (`DONA_COM_OUTRAS`) já usada em `deleteAccount`.
- **O pedido não tem chave estrangeira para `user`:** apagar o usuário não pode ser barrado (nem apagar o pedido junto) pelo próprio banco.
- O R2 vem **depois** do D1 porque apagar objeto **não tem rollback**: se o D1 falha, nenhum arquivo foi perdido.
- **Confirmar e desfazer sempre amarram o pedido à sessão** (`id` do pedido **e** `user_id` da sessão no mesmo `UPDATE`): pedido de outra pessoa nunca muda.

### 4.3 O que "conta bloqueada" significa (carência)
- **Entrar continua permitido** (a pessoa precisa ver o aviso e poder desfazer). Tudo o mais responde **423 `conta_em_carencia`**, com a data da execução. O texto do 423 diz a situação real: prazo correndo (com a data), prazo vencido e ainda não começado (dá para desfazer), exclusão já começada (sem volta) ou exclusão que não terminou (fale pelo canal).
- **Passa (lista fechada no core, `ROTAS_LIVRES_CARENCIA`):** `GET /api/account`, lista e desfazer do pedido, **exportar** (acesso é direito, 3.2), **ver e revogar o consentimento** (`GET /api/account/consents`, `POST /api/account/consent/revogar`; aceitar não), sair de todos os aparelhos e as rotas de entrada e saída (`/auth/*`). Rota nova nasce barrada.
- **Barra:** escrita e leitura do app, **MCP e OAuth** (a IA conectada não lê nem escreve), rotinas do Chat, lembretes push, espelho, chaves de IA (as chaves **não** são revogadas: o desfazer as devolve). Também não se cadastra passkey nova nem se vincula o Google (senão uma sessão sem passkey ganharia o poder de desfazer).
- A tela mostra faixa fixa **"Sua conta será apagada em dd/mm às hh:mm. Desfazer"** e a opção de exportar.
- Ao entrar em carência **todas as sessões são revogadas**; passkeys e códigos de recuperação **não**. Entrar de novo é permitido, e **desfazer exige passkey recente ou sessão aberta por código de recuperação** (vale também para a administração que perdeu a passkey: nessa sessão ela só lista e desfaz). **Só o Google não basta** para desfazer o que a própria pessoa confirmou no app (conferido na #617): quem não tem passkey nem código de recuperação usa o canal (6.3). **Exceção (#621): o que chegou pelo contato** (exclusão ou bloqueio) também se desfaz **entrando de novo com o Google**, na sessão que nasceu dessa volta há no máximo 5 min, com ou sem passkey na conta: senão quem perdeu a passkey ficaria preso a um pedido falso. Vale a hora em que a sessão nasceu porque o Google nem sempre informa quando a pessoa se autenticou (`auth_time`); nos outros usos do `auth_time` nada muda.
- **Confirmar um pedido que apaga (conta ou categoria) exige a passkey dos últimos 60 s, para todos**: a escolha mais protetora. Sessão do Google ou de código de recuperação recebe 403 com o que fazer (cadastrar uma passkey ou usar o canal). Sessão roubada: o ladrão precisaria da passkey para confirmar, e a pessoa real entra e desfaz.
- **Passkey nova vinda do Google não confirma eliminação (de conta ou de categoria) por 24 h.** A passkey criada numa sessão do Google guarda o prazo; a sessão aberta por ela o copia; passkeys e códigos de recuperação criados nessa sessão o herdam. A resposta é 403 `passkey_nova`, diz a partir de quando e indica o canal (na categoria, diz que o canal só devolve o acesso). A passkey criada no cadastro da conta não é afetada; o desfazer também não. Vale para a categoria porque ela não tem carência nem volta (padrão protetor; o dono confirma).
- **Conta em revisão por idade (#565) é outra trava, independente.** Cada rota, MCP, OAuth, push, Chat, rotina e espelho confere as duas; com as duas, vale a mais restrita (e a resposta é a da exclusão). Ver a conta, exportar, desfazer, ver e retirar consentimento e sair continuam.
- **Em revisão, do titular só a eliminação da CONTA:** pedir, confirmar, consultar e desfazer. A de categoria responde 423 `conta_revisao`.
- **A administração que apaga uma conta em revisão** (depois dos 7 dias) usa esta mesma execução, sem carência: pedido registrado, D1 e R2, verificação. Se a pessoa já tinha pedido, é o pedido dela. Exige o executor ligado (503 `exclusao_indisponivel`). Se há um pedido **do contato** em aberto, espera as 48 h dele, contadas da resposta à pessoa (409 `canal_48h`; sem resposta marcada, não apaga): apagar pela revisão não encurta o tempo de a pessoa ver e desfazer.

### 4.4 Prova **sem dado pessoal**
Tabela própria `pedido_titular`. Guarda **só**: id interno aleatório, **código público** (só no pedido de eliminação de conta; **≥ 128 bits**, aleatório), tipo, categoria, estado, datas, contagens por tabela (só números), resultado da verificação, nº de tentativas. **Nunca**: e-mail, nome, IP, user-agent, texto digitado, valores. O `user_id` fica **só enquanto o pedido está ativo** (e, no de categoria, enquanto a conta existe, para a lista "Meus pedidos"); é zerado em `comprovado` da conta. Datas com hora só enquanto ativo; depois de encerrado, só o dia.

Encerramentos (escolhas da #616):
- **Cancelado** (desfazer): sai da pessoa na hora (`user_id` vazio) e **não aparece** em "Meus pedidos". A resposta do desfazer devolve o estado e o código para a tela mostrar ali. Toque repetido em até 60 s recebe o mesmo sucesso (marca curta no `auth_challenge`, que não é parte do registro).
- **Expirado** de conta: também sai da pessoa; o de categoria fica na lista. `encerrado_em` é o dia do **vencimento**, não o dia em que alguém voltou.
- **Conta apagada** com pedido de categoria em aberto: o que não foi confirmado vira `expirado`; o confirmado vira `comprovado` (a conta inteira sai no mesmo lote), sem verificação própria.

Isso é **identificador indireto** de baixo risco, não anonimização garantida (art. 12; checklist 10): dito como "registro do pedido, sem seus dados" e nunca como "anônimo".

- **Consulta do código sem login** (`#pedido`): **POST** (o código não vai na URL), sem cookie. Responde **só o estado e o dia**, nunca tipo nem categoria ("em carência desde dd/mm", "cancelado em dd/mm", "comprovado em dd/mm"). **Mesma resposta** para código inexistente, expirado ou nunca confirmado. Limite de tentativas por **HMAC do IP** com janela curta (ex.: 1 h; o hash some com a janela; é pseudônimo, art. 12). O código só responde depois de confirmado. **Na tela (#620):** o código vai só no corpo do POST; se alguém o colar no endereço, ele sai da URL e do histórico e não é usado; não vai para o título nem para o armazenamento.
- **Aviso de conclusão sem e-mail:** o item 3 da issue pedia "e-mail/aviso no app ao concluir". Na eliminação da conta **não há aviso ativo**: a pessoa não tem mais conta nem e-mail no sistema. **O aviso é ela consultar o código** (guardado no comprovante, seção 7). Isso é **limitação declarada** na Política. E-mail ao concluir fica como **issue futura opcional** (provedor novo = operador novo, ADR e Política antes). Pedido de categoria avisa no app (conta ativa).
- **Retenção do registro (a definir `[advogado]`):** recomendação, a linha do pedido fica **90 dias** depois de `comprovado` (para "Meus pedidos" e a consulta do código); depois some e resta **só o total agregado por mês e tipo** (sem código, sem pessoa). Finalidade e prazo escritos na Política (seção 8).

## 5. Categorias para apagar (proposta)

Mapeamento a partir de `USER_TABLES` (`apps/worker/src/db.ts`). A fonte que o código usa é `packages/core/src/titular.ts` (tabelas, campos, cópias e avisos), com testes que falham se uma tabela ou um campo do perfil ficar sem decisão. **Cópias derivadas:** `busca`, `mcp_previa`, `inbox`, `conversa_msg` e `chat_proposta` saem pelas linhas **ligadas** à categoria (ação do pedido, tipo da prévia, ferramenta da proposta, fonte da busca), nessa ordem. O que não dá para ligar com certeza (`claude_memory`, mensagens livres do Chat, pedidos que misturam assuntos) é **avisado na tela antes de confirmar** ("apague também Conversas e memória da IA").

**Rascunhos no aparelho (#739, #757):** apagar uma categoria também tira, do aparelho onde foi confirmado, os rascunhos de tela que podem conter o dado (`RASCUNHOS` em `titular.ts`): a mensagem do Chat não enviada sai com as Conversas e com qualquer categoria de texto; a nota de dor, com Dores. Conta parada não vê nem grava rascunho; só apaga o que já foi enviado. Ao apagar uma categoria ou a conta, os rascunhos de **outros aparelhos** ficam até 48 h desde a última mudança (o vencido sai na abertura seguinte do app). O texto do formulário de exame nunca é guardado no aparelho.

| Categoria (nome na tela) | Tabelas | Observação |
|---|---|---|
| Treinos | `session`, `set_log`, `exercise_skip`, `week_plan`, `day_plan`, `day_override`, `plan_edit`, `attendance`, `cardio_log`, `rest_timer`, `exercicio_personalizado` | Zera cargas, gráficos e a semana. Cópias: linhas de treino em `busca` e `mcp_previa` |
| Comida | `food_log`, `food_item`, `meal_template`, `food_nao_comi`, `porcao_pessoal`, `porcao_cache`, `porcao_sombra`, `diet_target_history` | Dado de saúde. Cópias: linhas de comida em `busca`, `mcp_previa` e `inbox` |
| Dores e condições de saúde | `pain` + no perfil, `saude` (gestação, pós-parto, RED-S) e `mobility`; motivo "dor" de exercício pulado vira "outro"; entrada antiga do gerador em `day_plan.input`; resposta de dor articular do fim do treino (`session.feedback.joint`) | Dado de saúde. Cópias: `inbox`, `busca` de dor, `conversa_msg` ligada. **Avisa:** treinos salvos, dor muscular do check-in e notas do Diário |
| Exames | `health_exam` + objetos do R2 de exames, se houver | Dado de saúde; é o mais sensível. Cópias: `busca`, `mcp_previa`, `inbox` |
| Medidas | `measurement` + **campos**: peso e altura em `user`; `heightCm`, `weightKg`, `bodyType`, `fatWhere` no perfil e em cada cópia do `profile_history` (só esses campos; o resto do histórico fica); `checkin.weight_kg`; tendência de peso, gasto e frase em `diet_target_history` | Peso e medidas |
| Diário | `checkin`, `checkout`, `reminder_state` | Humor, sono, nota livre |
| Fotos e vídeos | `media` + objetos do R2 | Só mídia da própria pessoa |
| Conversas e memória da IA | `conversa`, `conversa_msg`, `chat_proposta`, `rotina_chat`, `claude_memory`, `claude_heartbeat`, `inbox`, `busca`, `mcp_previa` | As chaves de IA **não** entram: têm "Desconectar" (3.9) |
| Academias e locais | `gym`, `gym_weekday` | Tem endereço e coordenadas |
| **Só com a conta** | `user`, `profile`, `profile_history`, `sessions`, `passkeys`, `recovery_codes`, `consent`, `ui_pref`, `conta_versao`, `envio_unico`, `categoria_corte`, `invites`, `admin_log`, `conta_evento`, `rate_limit`, `auth_challenge`, `mcp_token`, `oauth_code*`, `push_subscription`, `user_google`, `chave_ia*`, `espelho_*` | Sem eles a conta não entra; sai na eliminação da conta. `conta_evento` (registro de segurança) sai antes, em 180 dias. `envio_unico` (controle de reenvio) sai antes, 30 dias depois de cada envio, e não com o registro apagado: fica só o código calculado, o id e a hora. `categoria_corte` (#646) guarda só a categoria e a hora exata em que foi apagada: uma escrita feita antes dela, parada na fila de outro aparelho, é recusada (409 `categoria_apagada`) |

**Campos do perfil por categoria** (além de Medidas e Dores): Comida leva `diet`; Treinos leva `remembered`, `treinoAtual`, `prefs`, `pinned`, `avoid`, `divisaoEscolha`; Academias leva `dayGym`, `equipamentos`; Diário leva `barreira` e `acompanhar` (respostas de saúde dos Primeiros passos, por consentimento), no perfil e em cada cópia do histórico, com a hora marcada em `corrigido` para a fila antiga não os trazer de volta. A prévia de perfil do conector (`mcp_previa`, #781) guarda o que a pessoa pediu para mudar: sai junto com Treinos, Comida, Dores, Diário, Medidas e Academias. O resto do perfil só sai com a conta. **A idade não sai com Medidas** (confirma os 18 anos e ajusta o treino): a tela diz isso e o caminho, apagar o nascimento em Conta › Nome e dados com as cópias.

## 6. Prazos, canal e backup

### 6.1 Tabela de prazos
| O quê | Prazo | De onde vem |
|---|---|---|
| Confirmar um pedido que apaga | 10 min | Decisão deste documento |
| Carência da eliminação da conta | **7 dias** exatos a contar da confirmação | **Decisão do dono (B)** |
| Execução depois da carência | até 1 h (cron horário); falha vai a alerta em 24 h | Deste documento |
| Resposta a pedido pelo canal do titular | **15 dias** | Plano do projeto (`docs/15` §6.3). A lei remete prazos a regulamento (art. 18, §5º) e dá 15 dias à declaração completa (art. 19, II): **conferir**; os 15 dias do projeto cobrem os dois |
| Dado em backup (Time Travel; a cópia cifrada da #780 ainda não vale para dado real, 6.2) | até **N dias** depois da execução | N é o do **plano real do D1** (7 no grátis, premissa de `docs/15` §6.6). **A conferir pelo dono** |

**Um só número total** para a Política: eliminação da conta = **7 dias de carência + 1 h + N de backup** (com N = 7, até 14 dias e 1 h; a Política arredonda para cima, 15). Não escrever "30 dias" sem base: a Política usa o total real e **muda junto** se o plano mudar. **Separado disso**, o prazo de **resposta** ao pedido é 15 dias (art. 19, II vale para acesso e confirmação, não para eliminar).

### 6.2 Backup, Time Travel e restauração
- O Time Travel guarda o estado do D1 por N dias (plano real). **Não dá para apagar uma linha só dele:** o dado eliminado some do backup quando a janela passa. A Política diz isso.
- **Cópia manual proibida, com uma exceção (#780):** nenhum dump do banco de produção em disco, nuvem ou e-mail. A exceção prevista é o backup **cifrado** do `npm run backup`, só do dono, guardado por **até 7 dias**. Ela está **proibida em dado real até a decisão do dono e os textos legais atualizados**, e o script recusa produção e staging até lá (o staging recebe o espelho da conta do dono). A restauração por ele reaplica o diário antes de abrir o acesso, não devolve acessos abertos nem consentimento opcional e é recusada depois dos 7 dias (`docs/runbook-backup.md`). Qualquer outra cópia (acidente) entra no mesmo prazo.
- **Restaurar o banco é último recurso** (desastre), porque restaurar **ressuscita** contas já eliminadas e **desfaz** cancelamentos. Por isso existe um **diário externo mínimo**, **fora do D1**: um objeto **vazio** no R2 por pedido que entrou em `executando` **ou** em `cancelado`, com tudo no nome (`titular-diario/<dia>.<estado>.<tipo>.<categoria ou ->.<id>`). Sem pessoa. Guardado por 14 dias (N = 7, mais 7) e apagado pela rotina. Na rodada, o diário é aplicado **antes** de expirar o que não foi confirmado, e em `restauracao` nada expira (o pedido sem a pessoa não teria como ser reaplicado). Sem o binding de arquivos (`MEDIA`) o executor se recusa a rodar, em qualquer modo, e a rotina alerta `titular_sem_media`. A limpeza por prazo e o complemento dos `cancelado` que faltarem rodam **em todos os modos**, inclusive desligado; na restauração, só depois de reconciliar. Com `executando` e `cancelado` do mesmo pedido, `cancelado` vence. A flag `TITULAR_EXECUTOR` tem três valores: `1` executa; `restauracao` só reconcilia o banco com o diário (não apaga); qualquer outro desliga. Sem valor, só local e teste executam; **produção e staging ficam desligados** até o dono ligar. Desligado, a confirmação é recusada (503 `exclusao_indisponivel`), da categoria e **da conta**: aceitar deixaria a conta travada sem nunca ser apagada. Em `restauracao`, só a da categoria (o modo é passageiro e a conta vence em 7 dias). Procedimento ao restaurar:
  1. **Desligar o executor** (`TITULAR_EXECUTOR=0`) antes de restaurar. Terminada a restauração, pôr `restauracao` e esperar uma rodada da rotina horária (passos 2 e 3, automáticos); depois voltar a `1`. Mais de 24 h em `restauracao` gera o alerta `titular_restauracao_ha_mais_de_24h`.
  2. Para cada pedido do diário: `executando` → **reexecutar já** (o pedido restaurado ainda tem o `user_id`); `cancelado` → marcar cancelado (respeita o "desfazer" feito depois do ponto restaurado).
  3. Pedidos restaurados em `em_carencia` que **não** estão no diário e foram confirmados antes da restauração: `executar_em` = primeira rodada em `restauracao` + 7 dias, **uma vez só** (a marca fica no R2 e sai quando o modo sai).
  4. Pedidos feitos **depois** do ponto restaurado não existem mais: o dono avisa as pessoas pelo canal e elas refazem; vale a data do pedido original para o prazo de 15 dias. Entradas do diário sem pedido no banco são contadas e alertadas (`titular_diario_sem_pedido <n>`).
  Testes na issue 4 (reaplicar a partir do diário, cancelado respeitado, executor desligado não executa) e na 9 (o roteiro roda em ambiente de teste).
- **Cópia da conta de treino no staging (espelho semanal):** o staging apaga a cópia quando a produção responde **410 `espelho_conta_apagada`** (o hash do token de uma conta apagada fica 30 dias, sem a pessoa) ou **403 `espelho_nao_autorizado`**, e também depois de **14 dias sem rodada `ok`**. O espelho vale **só para a conta de treino do dono** (`OWNER_EMAIL`), também com marca antiga: a produção responde 403 `espelho_nao_autorizado` e o staging só copia para a conta dele. O staging precisa do secret `OWNER_EMAIL`. Token trocado (401), erro 5xx, limite (429), falha de rede e conta em carência (423) **não** apagam.
- Log do Worker **sem dado pessoal** (checklist 28), então não há o que apagar ali.

### 6.3 Canal do titular (quem não consegue entrar no app)
- Contato publicado na Política (o e-mail do controlador vem do servidor, `OWNER_EMAIL`, nunca do repositório). Resposta em **até 15 dias**, sem custo.
- **O canal não pula a confirmação do titular.** Prova **forte** antes de abrir qualquer pedido: **passkey** ou **código de recuperação** (a pessoa entra e pede pelo app, caminho preferido); se perdeu os dois, um **procedimento de identidade** definido pelo dono (e-mail do cadastro **mais** um segundo canal que o dono já tenha com a pessoa; **`[advogado]`**, manual do dono). Só e-mail **não basta**. **Representante** (art. 18, §3º): só com **procuração**, ou como **representante legal** (curatela, herdeiro ou inventariante), conferida pelo dono.
- **Eliminação por esse canal:** com a prova feita, o dono abre o pedido **em nome da pessoa** (`origem = canal`). A **carência de 7 dias conta do recebimento do e-mail** (data registrada no pedido), não da abertura. A pessoa pode desfazer ao entrar (4.2). Cada ação vai para `admin_log` (ação e alvo, sem texto). **Nunca por SQL direto em produção.**
- **Como ficou (#621):** `POST /api/account/people/:id/pedido` com `{tipo, prova, email, recebidoEm}`, só a administração com passkey dos últimos 5 min. `prova` é só o tipo (`segundo_canal`, `procuracao` ou `representante_legal`); campo a mais é recusado, então não há onde escrever sobre a pessoa nem anexar documento. Vai para o pedido (`origem`, `prova`, `recebido_em`, só o dia e só na exclusão) e para o `admin_log` (ação, assunto, conta, data e tipo da prova).
- **A conta certa:** o dono digita o e-mail do cadastro e o servidor confere com a conta escolhida. Não bate: 400 `email_nao_confere`, sem dizer qual é o certo; o digitado não é gravado nem vai para log. Isso confere a **conta**; não vale como prova de identidade. Conta sem e-mail real (criada só com passkey): 400 `sem_email`, e o caminho é "Resetar acesso". A tela mostra a criação e o último acesso, e avisa quando há nome repetido.
- **Resposta:** depois de abrir, a tela traz o texto pronto (data, código, como desfazer) para mandar ao **e-mail do cadastro**, também quando quem pediu foi um representante. O dono marca "Já respondi" (`.../pedido/respondido`): **na exclusão, as 48 h contam daí** (`respondido_em`), a data passa a ser a maior entre a marcada ao abrir e a resposta + 48 h, e só então ela existe para a pessoa. **Sem resposta marcada a rotina não apaga** pedido do contato, por mais antigo que seja: ele fica em destaque em Pessoas e, passada a data mais cedo possível, entra no alerta de atrasados. Até lá a tela da pessoa, o 423 e a resposta pronta não prometem data (só "nunca antes de"). O código sai da lista depois da resposta. Restaurado um ponto anterior à resposta, o pedido volta a pedi-la.
- **Contra o e-mail falso:** nunca menos de **48 h** entre responder à pessoa e apagar, mesmo com e-mail antigo (decisão do dono); dia do recebimento no futuro, anterior à criação da conta ou com mais de 15 dias é recusado (vale o dia da nova resposta da pessoa, e a resposta explica o atraso do primeiro pedido); a pessoa vê o aviso ao entrar, com a origem e o dia, e desfaz com a passkey, um código ou entrando de novo com o Google (4.3). Quem não consegue entrar, ou só tem o Google e confirmou no app, desfaz pelo contato, com a mesma prova (`.../pedido/desfazer`).
- **O dono não encurta prazo:** a data de uma exclusão desfeita (pela pessoa, por ele ou pela rotina) fica na conta (`exclusao_nao_antes`) até passar, e outra aberta pelo contato não sai antes dela. Se a data final passar dos 15 dias do recebimento, a tela avisa antes de confirmar e o texto da resposta traz o lugar para explicar o atraso.
- **Contra a repetição:** pedido em andamento não muda de data (nem o que a pessoa fez no app). Depois que a **pessoa** desfaz (ou que a rotina conclui um desfazer dela que parou no meio), ou que um bloqueio acaba pela data, o contato espera **30 dias** para abrir outro **do mesmo assunto, com qualquer prova**: a espera da exclusão não prende o bloqueio, nem o contrário. **O que o dono desfaz não gera espera**: um engano dele não prende o herdeiro nem o curador, e a data já não encurta. Ela segue entrando e pode pedir no app; quem perdeu o acesso volta por "Resetar acesso". O que impede cada pedido só aparece depois de o e-mail do cadastro conferir (`POST .../pedido/conferir`; o e-mail vai no corpo, nunca no endereço).
- **Os 30 dias mais uma renovação valem por bloqueio, não como teto total.** A administração pode liberar e bloquear de novo; isso exige Face ID recente e o e-mail do cadastro, fica no `admin_log`, e a pessoa pode se liberar a qualquer momento.
- **Curatela `[advogado]`:** se a pessoa sob curatela entra e desfaz, o curador espera 30 dias a cada vez. No app não há saída que passe por cima dela; o caminho é o contato avaliar o caso fora do app.
- **Prazo de 15 dias:** conta do fim do dia em que o pedido chegou até sair a última cópia (Time Travel, 7 dias) e a rotina (1 h). Passou, a tela avisa antes de confirmar e a resposta explica.
- **Categoria não abre pelo canal:** apaga na hora, sem carência nem volta. O contato devolve o acesso, e a pessoa apaga a categoria no app.
- **Dois prazos, ditos separados na Política:** resposta ao pedido, **15 dias**; eliminação, **7 dias de carência** + execução + backup (6.1).
- Sem provedor de e-mail no app, a resposta é do e-mail do dono, fora do sistema (registrada por ele).

### 6.4 Runbook do dono (vai para um documento próprio; resumo)
1. Pedido por canal: aplicar a **prova forte** (6.3), abrir em Pessoas → Pedido pelo contato (e-mail do cadastro, tipo da prova e dia em que chegou), mandar o texto pronto ao **e-mail do cadastro** e marcar **Já respondi**: sem isso a conta não é apagada. Alerta de atrasado pode ser só a resposta que falta.
2. Alerta de pedido `falhou` ou atrasado: **não há rota manual**; a rotina refaz sozinha (4.2). Conferir se o executor está ligado e a causa no log; se não resolver em um dia, abrir issue com o id do pedido (sem pessoa). Pedido de categoria que segue `falhou`: a pessoa pode pedir de novo.
3. Restauração do banco: seção 6.2 (executor desligado, diário externo); pela cópia cifrada, `docs/runbook-backup.md`.
4. **Conferir o plano real do D1** e o N do Time Travel; avisar para atualizar a Política se mudar.

## 7. Confirmações e avisos

| Ato | Confirmação | Aviso a quem pediu |
|---|---|---|
| Ver, baixar, corrigir | Sessão (administração: passkey para exportar) | Nenhum |
| Desconectar IA ou medição | Face ID para IA (já é regra); medição, um toque | Toast na tela |
| Apagar categoria | Face ID ≤ 60 s + "apagar" | Tela de resultado com contagens + item em "Meus pedidos" |
| Apagar conta | Face ID ≤ 60 s + "apagar" | **Comprovante na tela** (código, data e hora da execução, "desfazer até lá", "guarde este código") + **faixa permanente** na carência |
| Conclusão da eliminação da conta | — | **Sem aviso ativo na v1** (escolha 2): a pessoa consulta o **código** em `#pedido` (4.4). Limitação declarada na Política. E-mail só com provedor novo (operador novo, ADR, Política e registro antes de ir ao ar; checklist 13) |

Janela de Face ID de **60 s** para apagar usa o parâmetro `janelaMs` que já existe (#138); os 5 min de hoje continuam para as demais ações sensíveis.

## 8. Texto para a Política de privacidade (alimenta a #373)

> **Seus direitos.** Você pode, a qualquer hora e sem custo (LGPD, art. 18): saber se tratamos seus dados e ver o que guardamos (Conta > Privacidade); baixar tudo em um arquivo aberto (JSON); corrigir seus dados na própria tela; ver com quem eles são compartilhados; apagar uma categoria (treinos, comida, dores, exames, medidas, diário, fotos e vídeos, conversas e memória da IA, academias); e desfazer o que for opcional, como a medição de uso e a IA conectada.
>
> **Apagar a conta.** Você confirma com Face ID e digitando "apagar". A conta fica **bloqueada por 7 dias**: você ainda entra, baixa seus dados e pode **desfazer**. Passados os 7 dias, apagamos tudo (dados, fotos e vídeos, chaves, aparelhos e passkeys) e **não há volta**. Você recebe um **código do pedido** para consultar o andamento sem precisar de conta.
>
> **Cópias de segurança.** O banco tem uma cópia de segurança que guarda os últimos **[N]** dias (**N do plano real**). Depois da eliminação, o dado some dessa cópia sozinho. No total, a eliminação da conta termina em até **[7 + N + 1 dia]** dias, inclusive cópias. Esse prazo é **diferente** do de resposta ao seu pedido (15 dias).
>
> **O que guardamos depois.** Só o registro do pedido (um código aleatório, o tipo, as datas e contagens), sem seu nome, e-mail ou conteúdo, por **[90 dias, a definir `[advogado]`]**, para provar que cumprimos o pedido e para você consultar; depois, só um total por mês, sem ligação com você. Se você apagar a conta, **também apagamos os registros de que você aceitou os termos** (como provar o aceite depois disso é ponto para o advogado, `[advogado]`). Quando a conta é apagada **não avisamos por e-mail**: guarde o código do pedido e consulte-o em `#pedido`.
>
> **Quem recebe seus dados.** Cloudflare (hospedagem, no exterior) sempre; Google só se você entrou com ele; um provedor de IA (Anthropic, OpenAI, Google, OpenRouter ou DeepSeek) só se você conectou sua chave; o serviço de notificação do seu aparelho só se você ligou lembretes. Em Conta > Privacidade você vê a lista da sua conta.
>
> **Se você recusar.** Sem o consentimento para dados de saúde o app não funciona, porque é para isso que ele existe. Recusar a medição de uso ou a IA conectada **não tira nenhuma função**.
>
> **Pelo canal.** Se não consegue entrar, escreva para o contato abaixo, do e-mail do seu cadastro. Para sua segurança pedimos uma prova de que é você (não basta o e-mail). Respondemos em até **15 dias**; a carência de 7 dias da eliminação conta do dia em que recebemos o seu pedido. Se não pudermos atender na hora, dizemos o motivo. Outra pessoa só pede por você com procuração.
>
> **Reclamações.** Você pode reclamar à ANPD e aos órgãos de defesa do consumidor (art. 18, §1º e §8º).

Os **Termos do piloto** (`docs/15` §6.3, "exportação e exclusão") repetem a carência de 7 dias e o bloqueio da conta.

## 9. Escolhas feitas aqui (revisáveis)

1. **Apagar categoria sem carência.** A carência exigiria esconder a categoria em todas as telas, no MCP e nos cálculos durante os 7 dias (cortes em dezenas de pontos). O ponto sem volta é o "Apagar" final, com Face ID e palavra; **Exportar antes** fica à mão. Alternativa: carência de 24 h por categoria, mais cara de fazer e testar. **Recomendado:** sem carência na v1.
2. **Sem e-mail ao concluir na v1.** Não há provedor no Worker; adicionar é operador novo. O comprovante é o **código consultável**. Reabrir quando houver domínio e provedor.
3. **Prova do aceite não sobrevive à conta.** Apagamos junto e a Política diz isso. O advogado decide depois se vale guardar para defesa em processo (art. 8º, §2º). `[advogado]`
4. **Registro do pedido 90 dias** (depois, só total mensal), bloqueio pedido pelo canal por 30 dias e Face ID de **60 s** para apagar: valores deste documento, não da lei. `[advogado]`

## 10. Issues de implementação (uma zona cada, para a próxima reunião)

Ordem sugerida. Cada estado da seção 4.2 tem o teste previsto na própria tabela e vai na issue indicada. Dependem do texto v1 (#373) e do registro das operações (#374) apenas para a seção 3.1 e 3.7.

| # | Issue | Zona | Depende | Modelo |
|---|---|---|---|---|
| 1 | **Núcleo da máquina de estados:** `packages/core` com estados, transições permitidas, prazos (10 min, 7 dias, 24 h), mapa de categorias e a regra "tabela sem categoria falha o teste". Funções puras, teste antes | `core-titular` (nova) | — | opus high |
| 2 | **Banco e rotas:** migration `pedido_titular` (sem FK para `user`), `POST /api/titular/pedidos`, `…/:id/confirmar`, `…/:id/desfazer`, `GET` lista, status público por código; Face ID ≤ 60 s, 1 pedido de conta ativo, dona com outras → 409, `user_id` em todo SQL, `UPDATE` por `id` + `user_id` da sessão, revoga sessões ao entrar em carência, desfazer só com passkey ou código de recuperação; **troca o `DELETE /api/account` imediato** (remove ou redireciona a rota antiga) | `worker-db` | 1 | opus high |
| 3 | **Bloqueio da carência:** 423 `conta_em_carencia` em sessão, MCP e OAuth, com lista do que passa; rotinas (cron, push, espelho, chat) pulam conta bloqueada; sem reutilizar `deleted_at`; bloqueio pedido pelo canal com prazo de 30 dias e liberação automática; confirma se login só com Google consegue desfazer | `conta` | 2 | opus high |
| 4 | **Executor e verificação:** cron horário (reivindicação atômica, marcadores de órfão → `batch` do D1 → R2, verificação por categoria ou por conta (com `invites` e `admin_log`), `falhou` e alerta, zera `user_id` e `alvo` em `comprovado`), **diário externo no R2**, flag que desliga o executor e reconciliação pós-restauração; testes de falha injetada e de restauração | `worker-db` | 2, 3 | opus high (revisão `guarda-seguranca-deep`) |
| 5 | **Telas do titular:** "O que o app guarda de mim", "Quem recebe seus dados", Apagar por categoria, Apagar conta com carência, comprovante, "Meus pedidos", faixa de carência com Desfazer | `web-conta` | 2 | opus high (390 px primeiro) |
| 6 | **Entrada em conta bloqueada e consulta por código:** o login mostra a carência e o Desfazer; página pública `#pedido` (POST, só estado e dia, mesma resposta para código inexistente ou expirado, limite por HMAC do IP, sem cookie); sem cookie novo | `web-entrar` | 2, 3 | sonnet high |
| 7 | **Pedido pelo canal:** rota de administração que abre o pedido em nome da pessoa (`origem=canal`), carência a partir do recebimento do e-mail, prova forte registrada, registro em `admin_log`, só passkey | `conta` | 2, 3 | opus high |
| 8 | **Correção "era um erro?"** (peso, altura, nascimento também no `profile_history`) e export com pedidos e aceites; esquema do export documentado | `worker-db` | — | sonnet high |
| 9 | **Runbook do dono** (canal e prova de identidade, pedido `falhou`, restauração do D1 com teste do roteiro, conferir o plano e o N do Time Travel) e texto da seção 8 levado à #373 e aos Termos | `docs` | 4 | sonnet |
| 10 | *Depois do piloto:* baixar os arquivos das mídias (zip); até lá, pelo canal em até 15 dias | `worker-db` | 8 | sonnet |
| 11 | *Opcional, depois:* e-mail ao concluir a eliminação (provedor novo = operador novo: ADR, Política e registro das operações antes) | `conta` | 4 | sonnet |

## 11. Critérios da #218

- [x] Cada direito do art. 18 tem caminho, confirmação, prazo e desfazer (seção 3).
- [x] Carência registrada: B, 7 dias (seção 1 e 3.6).
- [x] Issues de implementação listadas, uma zona cada (seção 10).
- Pontos **conferir** (para o `revisor-lgpd`; sem fonte primária consultada aqui): art. 5º XIII e XIV, art. 18 §§1º a 6º e §8º, art. 19 I e II, art. 20, N do Time Travel no plano contratado (**a conferir pelo dono**).
- Pontos `[advogado]`: retenção do registro do pedido, prova do aceite apagada com a conta, procedimento de identidade do canal, não comunicar destinatário (art. 18, §6º).
