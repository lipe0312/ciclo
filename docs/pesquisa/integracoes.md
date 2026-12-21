# Pesquisa P-04 · Integrações: menos digitação e crescer ao lado (issue #389)

Leitura de **2026-12-11**. Zona `integracoes`. Só pesquisa: nada aqui foi implementado, e nenhuma conta, chave ou pagamento foi aberto.

**Como ler as fontes.** Cada afirmação traz a fonte oficial entre colchetes e a seção numerada quando existe. `[incerto]` marca o que não achei em texto oficial ou que só li em blog, busca ou página que não abre sem navegador. Blog serve para localizar a regra, nunca para citá-la como prova. Onde o texto oficial vai ao contrário do que a issue dizia (por ser de blog), está dito.

**Aviso de LGPD.** A seção 4 é pesquisa, não parecer jurídico. A issue pede a revisão do `revisor-lgpd` nesse trecho antes de virar texto de Política.

---

## 1. Resumo e recomendação

| Fonte | Dá para o Ciclo? | Custo | Veredito |
|---|---|---|---|
| **Apple Watch / Saúde** por Atalho do iOS | Sim, pela rota de ingestão no Worker | R$ 0 | **Fazer primeiro.** Resolve o "menos digitação" para quem tem iPhone |
| **Android / Health Connect** | Só com app nativo (a API é no aparelho) | R$ 0 a desenvolver; app e revisão da Play têm custo de trabalho | **Não agora.** Ficar com o digitar até haver app ponte |
| **Strava** | Escrever uma atividade, talvez. Ler e guardar dado do Strava, **não** | Assinatura Strava do dono para criar o app (`[incerto]`, fonte secundária) | **Só "ao lado":** a pessoa liga o MCP oficial do Strava à IA dela. O Ciclo não importa dado do Strava |
| **Hevy** | Há API e OAuth, mas os termos pesam contra importar | Hevy Pro para criar a integração [Developer Terms §4] | **Adiar.** Perguntar à Hevy antes de qualquer código |
| **GymRats** | Sem API pública; exportação só Pro e só do grupo | Pro: US$ 3,99/mês ou US$ 32,99/ano | **Só e-mail de parceria** (modelo na seção 3.5). Sem código |
| **Garmin** | Programa tem trilha pessoal e trilha de negócio | `[incerto]` (preço não publicado) | **Fora do piloto** |
| **Samsung** | Pela Health Connect; SDK próprio exige parceria | `[incerto]` | **Fora do piloto** |
| **Terra / Junction** | Sim, mas é agregador pago | Terra a partir de US$ 399/mês no anual; Junction `[incerto]` | **Fora do piloto** (a issue já excluía) |

**Achado que muda a conversa.** O Ciclo hoje tem Chat com IA (chave da pessoa, ADR-0015) e um servidor MCP (ADR-0013). As políticas novas do Strava e da Hevy proíbem justamente esse desenho com o dado delas (seções 3.3 e 3.4). Então "importar tudo para dentro do Ciclo e a IA lê" é o caminho que **fecha** as portas. O caminho que as mantém abertas é o relógio entrar pela **Saúde do aparelho** (dado do próprio dono, sem contrato de terceiro) e o resto ficar **ao lado**.

**Ordem recomendada das issues de código** (uma zona cada, detalhes na seção 7):
1. ADR da rota de ingestão (aceitar o rascunho `docs/adr/rascunho-389-ingestao.md`) e texto novo de Privacidade com reconsentimento.
2. Migration e rota `POST /api/ingest/saude` com token por pessoa.
3. Tela Conta → "Relógio e Saúde" (gerar, mostrar uma vez, revogar, apagar o que veio).
4. Leitura única (core) que combina manual e relógio, e mostra "do relógio" nas telas que já têm passos e sono.
5. Treinos do relógio (segunda fase, depois da prova).
6. Publicar treino no Strava (só se o dono quiser, depois de ler a revisão de app do Strava).

---

## 2. Rota barata: o que o Ciclo já tem e o que falta

- O app é um PWA. Um PWA no iPhone **não lê o Saúde** (o HealthKit só existe em app nativo); por isso o caminho é o aparelho **empurrar** o dado. O Atalho do iOS faz isso: a ação "Find Health Samples" é uma das ações de busca do Atalhos [Apple, Guia do Atalhos, "Intro to Find and Filter actions"], e "Get Contents of URL" envia uma requisição POST com corpo JSON a um endpoint [Apple, Guia do Atalhos, "Request your first API"].
- Passos, sono e treino já existem no Ciclo, digitados: passos em `checkout.cardio_json`, sono em `checkin.sleep_h`, cardio em `cardio_log` (`docs/arquitetura/fonte-unica-dia.md`). A regra da "fonte única" diz que cada quantidade tem **uma** tabela dona. A ingestão precisa respeitar isso (decisão no ADR rascunho).
- Já existe um precedente de token de um escopo só: `espelho_token` (migration 0249): prefixo próprio, só o SHA-256 no banco, vence em 90 dias, um ativo por conta, revogável, e log de uso sem conteúdo. A rota de ingestão copia esse molde.

---

## 3. Por fonte

### 3.1 Apple Watch e iPhone (Saúde) por Atalho do iOS

**Como funciona.** O relógio grava no app Saúde do iPhone. Um Atalho pessoal lê amostras do Saúde (passos, energia ativa, frequência cardíaca de repouso, sono, treinos), monta um JSON de **totais por dia** e faz POST no Worker com um token da pessoa. Um gatilho "Hora do dia" pode rodar sozinho: o guia da Apple lista "Time of Day" entre as automações pessoais que podem rodar sem pedir confirmação, e o iOS 17 acrescentou "Run Immediately" a outros gatilhos [Apple, Guia do Atalhos, "Add automations"; "What's new in Shortcuts for iOS 17"]. O rótulo exato da opção na tela do iOS de hoje é `[incerto]` (as páginas lidas não mostram a tela): o roteiro da seção 6 manda conferir no aparelho.

**Viabilidade num PWA.** Alta. O Atalho é do sistema, o Ciclo só recebe um POST HTTPS. Não entra dependência nova no front nem no Worker. O Atalho roda no iPhone da pessoa, com o consentimento dela dentro do iOS (o Saúde pede permissão por tipo de dado na primeira execução) `[incerto]`: a tela exata de permissão não foi lida em fonte oficial.

**Custo.** R$ 0. Uma escrita pequena no D1 por pessoa e por dia.

**Termos.** Não há contrato de API com a Apple, porque o Ciclo não usa HealthKit nem portal de desenvolvedor: quem acessa o Saúde é o Atalho do próprio dono do dado. Os termos relevantes são os do próprio iOS entre a pessoa e a Apple. `[incerto]`: não li o contrato de licença do iOS nem o do Atalhos; a conclusão "sem contrato do Ciclo com a Apple" vem do desenho (nenhum cadastro de desenvolvedor, nenhuma chave da Apple), não de um texto.

**Limites conhecidos.**
- Cada tipo de dado pede uma ação "Find Health Samples" própria, e exportação grande exige ligar "Allow Sharing Large Amounts of Data" em Ajustes (relatado em guias de comunidade; `[incerto]` em fonte oficial). Por isso o contrato da rota é de **totais diários**, nada de amostra bruta.
- O Atalho tem de ser montado pela pessoa (ou importado de um link). Não há instalação "um toque" sem um link iCloud do Atalho, que o dono compartilha `[incerto]`: a política da Apple para links de atalho não foi lida.
- Sono: desde o iOS 16.2 o "Find Health Samples" devolve as fases (núcleo, profundo, REM) [Apple, "What's new in Shortcuts"]. O Ciclo guarda só a **duração total**.

**LGPD.** Seção 4. Resumo: é dado de saúde do próprio titular, vindo do aparelho dele para o Ciclo por ato dele; base é consentimento específico e destacado (art. 11, I), **novo** (nova finalidade, novo dado), separado do consentimento do cadastro.

**Crescer ao lado.** O Saúde é o ponto de encontro: quem usa GymRats (que lê Apple Health e Health Connect [GymRats, página de preços]) e Strava já alimenta o Saúde com o mesmo relógio. O Ciclo lê da mesma fonte e **não toca** nesses apps. Opcional a testar na prova: gravar o treino do Ciclo de volta no Saúde por Atalho para que GymRats e Strava o enxerguem `[incerto]`: não li a lista de ações de escrita do Atalhos; tratar como hipótese a verificar, não como promessa.

### 3.2 Android: Health Connect e alternativas

**Fato oficial.** A Health Connect é uma API **do aparelho**: o app Android usa o SDK, que fala com o armazenamento local da Health Connect; do Android 14 em diante ela faz parte do sistema, e no 13 ou menos exige instalar o app da Play [Android Developers, "Get started with Health Connect"]. Não há API de nuvem ou web na página lida. Os tipos têm permissão própria (`READ_STEPS`, `READ_HEART_RATE`, etc.) e o SDK lê, no máximo, 30 dias antes da permissão, salvo a permissão de histórico [mesma página].

**Viabilidade num PWA.** Baixa. Um PWA não chama o SDK. Precisa de um app nativo, mesmo mínimo, que leia a Health Connect e faça o POST na mesma rota. Publicar app que lê Health Connect na Play exige declarar tipos de dado no Play Console, política de privacidade visível e justificativa por permissão [Android Developers, "Publish your health app on Google Play" e Ajuda do Play Console, "Permissions and APIs that Access Sensitive Information"]; os detalhes de revisão não foram lidos a fundo (`[incerto]`).

**Alternativas.**
1. **App ponte de terceiros** que lê a Health Connect e faz POST em webhook: existem, mas não li termos nem política de nenhum. `[incerto]`; o Ciclo não deveria indicar app de terceiro sem ler. Fica como opção só depois de o dono escolher e ler.
2. **App nativo próprio mínimo** (um Kotlin que só lê e envia): custo de manutenção e de revisão da Play; é decisão de produto, não de pesquisa.
3. **Digitar** (como hoje) até haver demanda real de Android no piloto.

**Recomendação.** Manter a rota de ingestão **agnóstica de origem** (campo `fonte`), de modo que Android possa entrar depois sem mudar o Worker. Não gastar issue de Android antes de existir alguém no piloto com Android pedindo.

**Samsung.** O Samsung Health sincroniza com a Health Connect desde a versão 6.22.5 (outubro de 2022); apps leem os dados do Samsung Health pela Health Connect [Samsung Developer, FAQ do Health Data SDK, via busca; texto integral `[incerto]`]. O SDK próprio (Health Data SDK) lê em modo desenvolvedor sem parceria, mas **publicar ou escrever** exige parceria aprovada com o pacote e a assinatura registrados [Samsung Developer, "Health Data SDK" e "App creation process"]. Conclusão: Samsung entra pela Health Connect, nunca pelo SDK deles no piloto.

### 3.3 Strava

**Leitura oficial (texto lido na íntegra pelo site da Strava, vigência 1 de junho de 2026).** O que a issue anotava "de blog" **se confirma no texto oficial**:

| Ponto | Texto oficial | Efeito no Ciclo |
|---|---|---|
| IA | API Policy §5.3: não se pode usar "Strava API Materials or Strava Data, directly or indirectly", em desenvolvimento, treino, avaliação ou operação de aplicação de IA; a lista inclui afinamento, embeddings, RAG e carregar dado numa janela de contexto. O parágrafo termina com "This prohibition does not extend to use of the Strava MCP" | O Chat do Ciclo e o MCP do Ciclo **não podem tocar dado do Strava**. Já o MCP oficial da Strava é a exceção |
| Servidor MCP | §5.16: proíbe operar "any MCP Server, agent-mediated interface, or analogous mechanism" que exponha o material da API, e diz que "The Strava MCP is the sole authorized first-party agent-mediated interface" | O Ciclo opera um MCP (ADR-0004, 0013). Dado do Strava ali dentro seria violação direta |
| Combinar dados | §5.4: "You may not combine Strava Data with other customer data for these or any other purposes." | Mesmo sem IA, misturar atividade do Strava com o treino do Ciclo é vedado |
| Exibição | §2.3: o dado só pode ser exibido ao próprio usuário | Nada de ranking, grupo ou feed com dado do Strava |
| Retenção | §6.2: cache de no máximo 7 dias; §6.3: apagamento refletido em até 48 horas; §7.4: apagar em até 30 dias depois de revogação ou pedido | Importar e guardar "para sempre" é incompatível |
| Índice persistente | §5.5: proíbe guardar em "Persistent Index" (vetor, busca) | Mesmo o índice de busca do Ciclo não pode indexar dado do Strava |
| Consentimento | §2.1 e §7.2: o app deve obter o consentimento do usuário, informar tipos de dado, como retirar o consentimento e como pedir apagamento; mudança de escopo exige novo consentimento | Teria de existir tela própria |
| Exceção do MCP | §3.5: assinante do Strava pode trazer a própria IA para os próprios dados pelo MCP da Strava, sem acesso comercial ou de terceiros | É o único caminho de IA com Strava |

[Strava, API Policy, strava.com/legal/api_policy; Strava, API Agreement, strava.com/legal/api (vigência 1 de junho de 2026)]

**MCP oficial.** O conector da Strava é só leitura, restrito à conta da pessoa, só para assinantes, e "não consegue subir nem editar atividades"; disponível no Claude desde junho de 2026 e no Gemini desde outubro de 2026 [Strava, Central de Ajuda, "What is the Strava MCP Connector?" e Strava Press, "Strava launches MCP connector"; lido via resultado de busca, `[incerto]` quanto ao texto integral].

**Escrever atividade (publicar o treino no Strava).** O escopo `activity:write` "cria atividades manuais e uploads e edita atividades visíveis ao app" [Strava Developers, "Authentication"]. A API Policy lida **não menciona** envio ou criação de atividade (§§2.3, 5.x, 6.x não tratam do assunto). Logo, escrever é permitido pelo texto, **mas**:
- A pessoa teria de autorizar o OAuth do Strava (consentimento, §7.2) e o Ciclo guardaria o token dela. Esse token é segredo de terceiro: mesmo cofre em envelope do ADR-0015.
- O token do Strava dá acesso a leitura se o escopo incluir leitura. Pedir **só** `activity:write` e nunca `activity:read` mantém o Ciclo fora das proibições (§5.3, §5.4, §5.16). Só escrever: dado flui do Ciclo para o Strava, nunca o contrário. `[incerto]`: se um app só com `activity:write` consegue conferir duplicidade sem ler, e como o Strava trata a edição "limitada ao nível de leitura" (a página diz que a edição depende do acesso de leitura).
- Para criar um app na API a Strava passou a exigir assinatura Strava do desenvolvedor desde junho de 2026 (fonte secundária: appsforstrava.com; `[incerto]` em texto oficial).
- A capacidade de atletas de um app novo (limite padrão antes de aprovação) não foi lida em texto oficial: `[incerto]`. A Policy §6.1 cita "athlete capacity of 9,999 or less" mas o contexto não foi esclarecido.
- API Agreement: não criar "aplicativos que competem com ou replicam a funcionalidade do Strava" (resumo na própria página). Publicar um treino de musculação não replica o Strava, mas a leitura é de quem aplica a regra: `[incerto]`.

**LGPD.** Se o Ciclo só **escreve**, o dado enviado é o próprio treino do Ciclo (já tratado), e o novo ato é "enviar a terceiro" a pedido da pessoa, que precisa estar na Política (operador/destinatário: Strava). Se um dia **ler**, a Policy §7.4 ainda exige apagar em 30 dias.

**Custo.** US$ 0 para o app, mais a assinatura do dono se for exigida `[incerto]`.

**Crescer ao lado, em uma frase.** A pessoa conecta o MCP oficial do Strava à **mesma IA** que usa com o MCP do Ciclo; a IA cruza os dois **do lado dela**. O Ciclo nunca vê o dado do Strava. Isso pode virar uma página do tutorial de conexão da IA, sem código.

### 3.4 Hevy

**Texto oficial lido.** Os Developer Terms da Hevy estão publicados em `developers.hevy.com` e só renderizam com JavaScript; li o texto no pacote do próprio site (as 15 cláusulas) e a documentação de autenticação e limites por resultados do portal. Os trechos abaixo são das cláusulas numeradas dos **Developer Terms of Service** da Hevy Studios, S.L.

| Ponto | O que diz | Efeito no Ciclo |
|---|---|---|
| Quem se aplica | §1: os Termos **não** se aplicam a chaves de API pessoais que só acessam a conta que as gerou | A pessoa usando a **própria** chave Pro fora do Ciclo não passa por esses Termos |
| Pro | §4: "Hevy Pro is required to create an Integration"; usuários da Hevy podem usar uma integração aprovada **sem** Pro | O dono precisaria de Pro para registrar o app |
| Aprovação | §4: antes de oferecer OAuth a outros usuários é preciso "Approval"; até 10 contas antes da revisão (portal, autenticação) | Piloto de 50 contas só com aprovação |
| Importar e espelhar | §5: importar treino para outro tracker e sincronização contínua que espelha treinos "are generally less likely to receive Approval"; §6(a): proíbe isso como função central de um tracker substituto, salvo aprovação expressa | **Importar treino da Hevy no Ciclo é o caso que a Hevy diz que provavelmente nega** |
| Combinar usuários | §6(d): proíbe combinar dados entre usuários para estatística própria, "even if it later aggregates or anonymises" | Nenhuma média ou ranking entre pessoas com dado da Hevy |
| IA | §6(e): proíbe usar o dado para treinar, afinar ou melhorar modelos. §5: em recurso de IA aprovado, usar o dado "only to generate the response or recommendation the user requests", informar quais provedores recebem e por quanto tempo guardam, impedir reuso pelo provedor | O Chat do Ciclo com chave da pessoa exigiria aprovação específica e aviso |
| Proxy | §6(b): proíbe "general-purpose proxy" dando a terceiros acesso por credenciais do desenvolvedor | O MCP do Ciclo não pode ser ponte para a Hevy |
| Dado de saúde | §8: peso e medidas podem revelar saúde; só tratar para recurso aprovado e com base válida do art. 9 do GDPR; consentimento explícito e específico | Alinha com o art. 11, I da LGPD (seção 4) |
| Retenção | §9: guardar só o necessário; apagar do sistema ativo "without undue delay" quando a conexão acaba; backups isolados e apagados no ciclo documentado | Mesmo desenho do apagar do Ciclo |
| Desconexão | §7: a pessoa desconecta em "Apps and AI plugins" no perfil da Hevy; revogação encerra o acesso na hora | Tela do Ciclo deve refletir |
| Marca | §11: pode citar a Hevy para compatibilidade; sem logo da Hevy no logo do app; sem sugerir parceria | Texto "funciona ao lado da Hevy", sem logo |
| Idade | §7: integração para contas de 16 anos ou mais | O Ciclo exige 18 (migration 0252): sem conflito |

**Rotas técnicas.** Chave pessoal no cabeçalho `api-key`, só Hevy Pro; OAuth: código de uso único que vence em 10 minutos, token de acesso de 1 hora, refresh de uso único [Hevy Developers, "Authentication"]. Limites: 1.000 requisições por 5 minutos por IP; 1.000 treinos criados por dia por conta [Hevy Developers, "Rate limits"]. A API cria e atualiza treinos e rotinas e lê medidas; **não** traz frequência cardíaca, e-mail, pagamento ou senha [Developer Terms §7; Central de Ajuda da Hevy, "How to Access and Use the Hevy API", via busca; `[incerto]` quanto ao texto integral, a página devolveu 403 ao leitor automático]. A descrição da API avisa que pode mudar ou ser abandonada: "use it at your own risk" [Hevy API, descrição, via busca].

**Viabilidade.** Técnica: boa (REST + OAuth, cabe no Worker). Contratual: **ruim para importar**, aceitável para **escrever** (o Ciclo publicar o treino na Hevy), porque a restrição lida mira importar e espelhar, e escrever não é tratado nas cláusulas lidas (`[incerto]`: confirmar com a Hevy). Custo: Pro do dono para registrar o app e revisão da Hevy.

**Crescer ao lado.** Duas formas sem código: (1) a pessoa usa a **chave pessoal dela** no MCP da Hevy que ela mesma escolher (a Hevy não tem MCP oficial nos textos lidos; os MCPs que apareceram são de terceiros, `[incerto]`); (2) o Ciclo oferece "enviar este treino para a Hevy" como integração **aprovada**, depois que a Hevy responder à pergunta da seção 3.4.1.

**3.4.1 Perguntas para a Hevy** (por e-mail ao endereço de contato dos Termos; o endereço aparece no §15 e **não** é copiado aqui). Em inglês curto: (a) o Ciclo é um app de planejamento e diário, não um tracker de série a série; enviar o treino concluído para a Hevy (escrita apenas) é elegível? (b) guardar a chave pessoal da pessoa num cofre cifrado e usá-la só para escrever os treinos dela entra em "personal API key" (§1) ou exige Approval? (c) a pessoa poder pedir à IA dela, dentro do Chat com a chave dela, para ler um treino da Hevy conta como "AI feature" do §5?

### 3.5 GymRats

**Texto oficial lido.**
- Preços: o app tem versão grátis com anúncios e Pro por US$ 3,99/mês ou US$ 32,99/ano; **"Group data export"** é recurso **Pro**; a versão grátis inclui "Apple Health integration", "Health Connect integration", "FitBit integration" e "Garmin integration"; a página **não menciona API** [GymRats, `gymrats.app/pricing`].
- Termos: não citam raspagem, API ou engenharia reversa; proíbem cadastro por robô ("Accounts registered by bots or any other automated methods are not permitted") e "reproduce, duplicate, copy, sell, resell or exploit any portion of this Application" sem aprovação; não preveem direito geral de exportar [GymRats, `gymrats.app/terms`].
- Privacidade: o app trata dado de atividade do Apple Health e da Health Connect; para a Health Connect cita os requisitos de "Limited Use"; oferece portabilidade em formato estruturado; tem seção para o Brasil e encarregado para o Brasil [GymRats, `gymrats.app/privacy`; li os primeiros 100 mil caracteres, `[incerto]` sobre o restante].
- Exportação em JSON: no app, a exportação é do grupo, só para admin com Pro; descrita no projeto de comunidade `deandreamatias/gymrats`; **não achei documentação oficial do formato** `[incerto]`.
- Há projetos que usam a API **interna** do app com login por e-mail; um deles avisa que "não é API pública oficial". **Não é caminho**: contraria os termos (explorar sem aprovação) e a regra do Ciclo de não depender de coisa não oficial.

**Viabilidade.** Sem API pública, só a exportação do admin: **não há integração automática possível**. Como o arquivo do grupo traz **outras pessoas**, importar guardaria dado de terceiros que não consentiram no Ciclo. Se algum dia houver importador, só pode ler as linhas **da própria pessoa** e descartar o resto no navegador, antes de enviar (regra para a seção 4).

**Custo.** Pro do admin do grupo, US$ 3,99/mês; para o dono, só se ele for o admin.

**Crescer ao lado.** O ponto de encontro natural é o **Saúde**: GymRats já lê Apple Health e Health Connect de graça, então o relógio da pessoa alimenta os dois sem integração. O Ciclo não precisa conversar com o GymRats para coexistir; um e-mail de parceria só serve para pedir (a) API de leitura da conta da própria pessoa, (b) "publicar treino" como atividade manual do GymRats.

**Modelo de e-mail** (o dono troca os colchetes; o endereço certo está em `gymrats.app/contact`, cujo conteúdo é carregado por script e não pude ler, `[incerto]`):

> Assunto: Parceria técnica: app de treino brasileiro (Ciclo) e GymRats
>
> Olá, equipe GymRats,
>
> Sou [nome] e mantenho o Ciclo, um app de treino e hábitos em piloto fechado no Brasil. Nossa ideia é **ficar ao lado** do GymRats, não competir: quem usa o GymRats para o desafio do grupo usa o Ciclo para montar e acompanhar o treino.
>
> Gostaria de saber se vocês têm, ou pensam em ter:
> 1. uma API (mesmo que fechada ou em beta) para uma pessoa **publicar um treino concluído** no GymRats, com a autorização dela; e
> 2. uma forma de a pessoa **exportar os próprios registros** (só os dela, não os do grupo) para outro app, com a autorização dela.
>
> Não pretendemos importar dado de outros participantes, treinar modelo nem revender nada. Se houver termos de parceria ou um formulário, nos diga por favor.
>
> Obrigado,
> [nome] · [e-mail] · [link do app]

### 3.6 Garmin

[Garmin Connect Developer Program, `developer.garmin.com/gc-developer-program/overview/`; Garmin Connect Developer Program Agreement]

- A página oficial descreve três trilhas: **Pessoal** (acesso aos **próprios** dados, chave pessoal e tokens gerados no Garmin Connect, entrega só por consulta), **Starter** (negócio: entrega só por push, histórico não incluído, capacidade limitada) e **Enterprise** (usuários ilimitados, termos comerciais sob medida). A página não publica preço e não cita pausa de pedidos.
- A busca devolveu que o Starter pede formulário de **negócio** com modelo de receita e lista de operadores, inclusive de IA, e que o contrato de licença é para "uso interno de negócios", sem renda derivada da API sem permissão por escrito, e que a Garmin pode cobrar no futuro [Garmin, Developer Program Agreement, via busca; `[incerto]` quanto à redação exata]. Um relato em fórum afirma que novos pedidos estavam pausados; contradiz o que a página oficial mostra: `[incerto]`.
- A issue dizia "programa reaberto em 10/2026, exige empresa". O texto oficial lido diz que a trilha Business serve também a "individual developers", então **não exige empresa** pela página; o formulário e o contrato apontam para uso de negócio. Registrar a divergência: `[incerto]`.

**Veredito.** Fora do piloto. Quem usa Garmin pode mandar o dado ao Saúde ou à Health Connect (o GymRats já lista Garmin como integração grátis, o que indica que o dado chega ao app de saúde do celular, `[incerto]`), e o Ciclo lê dali.

### 3.7 Agregadores (Terra, Junction)

- **Terra:** a página de preços lista assinatura a partir de **US$ 399/mês** no anual (US$ 499 no mensal), com 100 mil créditos, e **200 créditos por mês** por conexão ativa; sem plano grátis [Terra, `tryterra.co/pricing`, via busca].
- **Junction (ex-Vital):** sem preço público; o único valor achado é US$ 0,50 por usuário/mês com mínimo de US$ 300, de uma página antiga e de um concorrente: `[incerto]`.
- Os dois mudariam o operador de dado de saúde para um terceiro de fora do Brasil (transferência internacional, LGPD art. 33 e seguintes, **não lido** aqui: `[incerto]`) e não resolvem Android sem app.
- **Veredito:** a issue já fecha como fora do escopo. Registro: custo mínimo anual de US$ 4.788 (399 × 12) no Terra, contra "custo zero" do piloto (ADR-0001).

---

## 4. LGPD: dado vindo de terceiro (conservador)

Lei 13.709/2018, texto do Planalto. "Terceiro" aqui tem três sentidos: (a) a **plataforma** (Apple, Strava, Hevy); (b) **outras pessoas** presentes no dado (grupo do GymRats); (c) o **relógio** como fonte. O dado de saúde do Ciclo já está tratado como sensível (`apps/web/src/screens/legal/index.tsx`).

**Classificação.** Passos, energia ativa, sono, frequência cardíaca de repouso, treinos e peso são dado referente à saúde: dado pessoal **sensível** (art. 5, II).

**Base legal.** **Consentimento específico e destacado, para finalidades específicas** (art. 11, I), a mesma da Política atual; **sem** "legítimo interesse" para dado sensível de relógio (o art. 7, IX não é a base escolhida; recomendação conservadora). O consentimento "deverá referir-se a finalidades determinadas" e autorização genérica é nula (art. 8, §4); pode ser **revogado a qualquer momento**, mediante manifestação expressa, por procedimento gratuito e facilitado (art. 8º, §5º).

**Por que é consentimento novo, não reaproveitado.** O consentimento do cadastro cobre "peso, medidas, dores, exames, alimentação e treinos" digitados. Ler automaticamente passos, sono e frequência cardíaca do relógio é **dado novo** e **finalidade nova** ("montar o treino e o diário com o que o seu relógio registra"). Conservadoramente: pedir um **aceite próprio**, no momento de gerar o token, guardando `user_id`, documento ("relogio"), versão, hash do texto exibido e data/hora do aceite e da revogação, na tabela de aceites (padrão do `consentimento`/`CONSENT_VERSAO` em `packages/core/src/cadastro.ts`), e **subir a versão da Privacidade** para quem já tem conta ver o aviso (a lógica `consentPendente` já existe). Dizer na tela: quais dados, de onde, para quê, por quanto tempo, como revogar.

**Minimização (art. 6, III, na Lei, "necessidade"; princípio, não lido aqui no texto).** Guardar **um número por dia por métrica** (passos, kcal ativas, FC de repouso, minutos de sono) e, depois, o resumo do treino (tipo, início, duração, kcal). **Não** guardar série de FC, GPS, rota, fases do sono, nem o JSON bruto. Recusar no servidor qualquer campo que não esteja na lista.

**Retenção e término (arts. 15 e 16).** O tratamento termina quando a finalidade é cumprida, o período acaba, o titular revoga o consentimento (arts. 15, III) ou a autoridade determina; depois "os dados pessoais serão eliminados" (art. 16), salvo exceções legais. Proposta conservadora: dado do relógio vive **enquanto a conta e o token existirem**; **revogar o token** para a ingestão e oferecer "apagar também o que já veio" (botão próprio); **apagar a conta** apaga tudo (a regra de `docs/03-seguranca.md`: toda tabela com `user_id` é apagada e exportada, com teste). Revogar o **token** pergunta, no mesmo passo, se apaga o que veio (padrão: apagar); **desligar o relógio** (revogar o consentimento) sempre apaga; dado sem envio por 90 dias (com token ativo, pausado ou revogado; "Só pausar" mantém o dado até esse prazo; token novo não reinicia o prazo) é apagado quando completa 90 dias do último envio: a rotina diária apaga tudo que completou 90 dias, e abrir a tela também apaga na hora (atraso máximo de 1 dia da rotina, dito na Política); as cópias de segurança somem no prazo de backup da Política (hoje 7 dias, `docs/legal/privacidade.md` §8). Isso evita ficar guardado para sempre depois de um "só parar". O prazo de 90 dias é proposta a validar com o `revisor-lgpd`.

**Direitos (art. 18).** O que entra deve sair: exportar (`GET /api/account/export`) e apagar (`DELETE /api/account`) já cobrem toda tabela com `user_id`; a tabela nova entra por esse teste. Corrigir: o dado do relógio não se edita (é medida); a pessoa pode **sobrescrever com o valor manual** do dia, que vence.

**Segurança (art. 46).** Token de escopo único, só o hash no banco, revogável, vence em 90 dias, limite por conta e por token, log só com contagem (precedente: espelho). O token não abre sessão nem lê nada.

**Operadores e transferência.** O operador continua a Cloudflare (Política atual). Apple/Atalhos faz parte do aparelho da pessoa. **Nova plataforma de terceiro (Strava, Hevy, GymRats, agregador) = novo destinatário ou operador** e muda a lista de "Operadores" da Política, com aviso antes de ligar. O ponto da transferência internacional da Cloudflare já está aberto em `docs/arquitetura/futura.md` ("validar com o jurídico antes do lançamento"). Proposta: mesmo mecanismo do cadastro, consentimento específico e em destaque (art. 33, VIII; docs/15 §6.1). **Continua pendente de validação jurídica** [advogado].

**Dado de outras pessoas.** Arquivo de grupo do GymRats, ou qualquer export que traga terceiros: processar **no aparelho**, descartar tudo que não for da própria pessoa antes de enviar; nunca guardar nem logar nome de outro participante. Regra única: o **servidor** do Ciclo nunca recebe arquivo de grupo nem export com dado de outras pessoas; o filtro no aparelho é o único ponto que lê o arquivo, e esse tratamento local também é tratamento (art. 5º, X) [advogado].

**O que muda no texto da Política.** (1) Linha "Saúde" passa a citar "passos, gasto de energia, frequência cardíaca de repouso e sono do seu relógio, se você ligar o envio pelo Atalho do iPhone"; (2) Finalidade; (3) Retenção (revogar o token e apagar o que veio); (4) Operadores, só se um dia houver plataforma nova; (5) data da versão sobe. O texto final é do `revisor-lgpd`.

**Termos das plataformas que se somam à LGPD.** Strava exige apagar em até 30 dias e limita o cache a 7 dias [API Policy §6.2, §7.4]; Hevy exige apagar "without undue delay" e proíbe combinar usuários e treinar modelo [Developer Terms §6, §9]. Quem **não** integra com a plataforma não herda nenhuma dessas obrigações: outro motivo para a rota ser pela Saúde.

---

## 5. O que é "crescer ao lado" (regra proposta para o produto)

1. **Publicar, não importar.** O Ciclo manda o treino concluído para onde a pessoa já tem comunidade (Strava, Hevy, GymRats), quando houver permissão; não traz o histórico de lá para dentro.
2. **A IA da pessoa liga os dois lados.** O Strava oferece o MCP oficial para a IA da pessoa; a Hevy tem API pessoal; o Ciclo tem o MCP dele. A pessoa conecta o que quiser à IA dela; o Ciclo **não** se põe no meio do dado da plataforma (Strava §5.16; Hevy §6(b)).
3. **O relógio é o ponto de encontro.** Saúde do iPhone e Health Connect são do usuário, e todos os apps já leem de lá.
4. **Sem logo, sem alegar parceria** (Hevy §11; Strava API Agreement §8.1).
5. **Perguntar antes** quando a regra for ambígua (e-mail da seção 3.5, perguntas da seção 3.4.1).

---

## 6. Roteiro de prova com o relógio do dono (Atalho)

Objetivo: provar que o Atalho lê o Saúde e que o POST chega, **antes** de qualquer código. Só com **dados do próprio dono**, num ambiente de teste.

**Pré-requisitos.** iPhone com iOS atual, Apple Watch pareado, app Atalhos instalado; um receptor **local** (um `wrangler dev` do próprio repo, na rede da casa, ou um staging próprio) que **só responde 200 e conta os campos, sem gravar nem logar o corpo** (conferir que o log do receptor não imprime o corpo). **Não** mandar dado de saúde para serviço público de teste (webhook online, pipedream e similares). Rode primeiro com **valores sintéticos** (números inventados digitados no Atalho, sem ler o Saúde) para provar o POST, e só depois com os dados reais, e apague tudo do receptor ao fim. **Não** usar a conta de produção nem colar o token em chat ou captura de tela.

1. **Permissão do Saúde.** No Atalhos, crie um atalho novo. Adicione "Find Health Samples", tipo "Passos", início "ontem". Ao rodar, o iOS pede permissão de leitura do Saúde: **anote o que o iOS pediu e a tela** (é `[incerto]` aqui).
2. **Somar no aparelho.** Adicione "Calculate Statistics" (Soma) sobre as amostras. Confirme que o total bate com o que o app Saúde mostra para o dia.
3. **Mais tipos.** Repita para "Energia ativa" (soma), "Frequência cardíaca de repouso" (último valor) e "Sono" (soma das durações; anote se o resultado vem em horas ou minutos e se contém fases).
4. **Montar o corpo.** Com "Dictionary" ou "Text", monte o JSON final de **um dia**:
   `{"medido_em":<agora, em segundos>,"dia":"AAAA-MM-DD","passos":N,"kcal_ativas":N,"fc_repouso":N,"sono_min":N}` (o `medido_em` é o que impede um reenvio antigo de sobrescrever um valor corrigido; ver o ADR).
5. **Enviar.** "Get Contents of URL": método POST, corpo JSON, cabeçalho `Authorization: Bearer <token de teste>` e `Content-Type: application/json`. Use o token **no cabeçalho**, nunca na URL.
6. **Rodar três vezes** o mesmo dia e conferir que o receptor veria o mesmo dia (a idempotência é regra do servidor, não do Atalho). Depois reenvie um pacote com `medido_em` mais antigo e valor diferente: o servidor futuro deve ignorá-lo.
7. **Automatizar.** Aba Automação, "Hora do dia", todo dia (ex.: 09:00), executar o atalho. Procure a opção de rodar sem pedir confirmação ("Run Immediately" no iOS 17 ou superior; o nome pode variar) e a de notificar ao rodar. Anote se rodou com o iPhone bloqueado.
8. **Falha.** Desligue a rede e rode: o que o Atalho mostra? Depois religue e rode: o dia foi reenviado?
9. **Fuso.** Rode logo depois da meia-noite e confira se "ontem" é o dia certo (America/Sao_Paulo).
10. **Treinos (opcional).** "Find Health Samples", tipo "Treinos", últimos 7 dias, limite 20: anote que campos existem (tipo, início, duração, kcal).
11. **Revogar.** Apague o atalho e, no iPhone, revise em Ajustes se a permissão do Saúde ficou concedida; anote como a pessoa desliga.

**O que registrar (vira critério da issue de código):** campos que o Atalho de fato devolve; tamanho do corpo; tempo total; se a automação roda sozinha com o aparelho bloqueado; se o token no cabeçalho funciona; quantos toques a pessoa precisa para instalar.

**Aprovado se:** os quatro números chegam por 3 dias seguidos sem o dono abrir o Atalho. **Reprovado se:** a automação sempre pede confirmação (aí o ganho de "menos digitação" cai e o ADR precisa rever o tipo de gatilho) ou o corpo passa do teto da rota.

---

## 7. Issues de código sugeridas, em ordem (uma zona cada)

Todas dependem de decisão do dono: aceitar o ADR (rascunho em `docs/adr/rascunho-389-ingestao.md`).

| # | Issue | Zona | Entrega | Depende de |
|---|---|---|---|---|
| 1 | ADR numerado e texto da Privacidade v2 | docs/legal | ADR aceito; texto do `revisor-lgpd`; versão nova da Privacidade | prova da seção 6 |
| 2 | Core: contrato e validação do pacote do relógio | core | `packages/core/src/saude-relogio.ts` com limites por campo, janela de datas, teste antes | 1 |
| 3 | Worker: migration `saude_token` e `saude_dia`, rota `POST /api/ingest/saude`, borda e cota | worker | token `csau_`, hash, Bearer, upsert idempotente, `ratelimits` por Bearer, teste de isolamento entre contas | 2 |
| 4 | Conta → "Relógio e Saúde": gerar, mostrar uma vez, revogar, apagar o que veio, aceite próprio | web/conta | tela em 390 px, aceite com versão, "apagar o que veio" | 3 |
| 5 | Leitura única: manual vence relógio, rótulo "do relógio" em Hoje, Diário, Evolução e MCP | core + worker | `registros-dia.ts` combina fonte; atualizar `fonte-unica-dia.md` | 3 |
| 6 | Atalho pronto e passo a passo no app | web/ajuda | tutorial com prints (padrão do tutorial de conexão da IA, `docs/17` §3) | 4 e a prova |
| 7 | Treinos do relógio (`saude_treino`, deduplicação por início, tipo e duração) | core + worker | segunda fase | 5 |
| 8 | Tutorial: ligar o MCP oficial do Strava à mesma IA | web/ajuda | só texto e prints, sem código novo de integração | — |
| 9 | Publicar treino no Strava (OAuth só `activity:write`, token no cofre) | worker + web | só depois de decisão do dono e da leitura da revisão de app do Strava | 5 e parecer |
| 10 | Android: app ponte ou nada | produto | decisão, não código | demanda no piloto |

**Não abrir:** importador do Strava, importador da Hevy, importador do GymRats, qualquer agregador pago, qualquer leitura da API interna do GymRats.

---

## 8. Lacunas, o que fica em `[incerto]` e o que o dono precisa decidir

- Termos do **Atalhos/iOS** e rótulos exatos da automação: confirmar na prova (seção 6).
- **Strava:** app novo, capacidade de atletas e exigência de assinatura do desenvolvedor em texto oficial; se `activity:write` sem leitura é aceito na prática.
- **Hevy:** resposta às perguntas da seção 3.4.1; se escrever na Hevy precisa de Approval.
- **GymRats:** contato oficial e formato da exportação.
- **Garmin:** se o formulário aceita pessoa física e se os pedidos estão abertos.
- **Samsung e Terra/Junction:** valores e prazos de resposta.
- **Transferência internacional (LGPD, arts. 33 e seguintes):** não lidos aqui; vale ao `revisor-lgpd`.
- **Recomendações do revisor-lgpd (decisão pendente do dono):**
  - Retenção de 90 dias: aceitar, com rotina diária real, aviso cerca de 15 dias antes, prazo dito no aceite e na Política, incluindo `saude_uso`.
  - Mín/máx de kcal da foto: não guardar por ora.
  - As 260 imagens do free-exercise-db: tirar da produção, corrigir o `THIRD_PARTY.md` e substituir por fonte CC BY-SA; reescrever o histórico do git só com advogado (detalhe em `animacao-exercicio.md` §8).
- **Decisão do dono:** (1) ir ou não com Apple/Atalho primeiro e Android depois; (2) quer mandar o e-mail do GymRats e as perguntas da Hevy; (3) vale a assinatura do Strava só para publicar treino.

---

## 9. Fontes

**Oficiais lidas**
- Strava, API Policy (vigência 1 jun 2026): https://www.strava.com/legal/api_policy
- Strava, API Agreement (vigência 1 jun 2026): https://www.strava.com/legal/api
- Strava Developers, Authentication (escopos): https://developers.strava.com/docs/authentication/
- Strava Press, "Updates to Strava's API Agreement" (nov 2024): https://press.strava.com/articles/updates-to-stravas-api-agreement
- Hevy Developers, Developer Terms of Service (texto no pacote do site), autenticação e limites: https://developers.hevy.com/
- GymRats, preços, termos e privacidade: https://www.gymrats.app/pricing , https://www.gymrats.app/terms , https://www.gymrats.app/privacy
- Garmin, programa de desenvolvedores: https://developer.garmin.com/gc-developer-program/overview/
- Android Developers, Health Connect (começar e publicar): https://developer.android.com/health-and-fitness/health-connect/get-started
- Samsung Developer, Health Data SDK: https://developer.samsung.com/health/data
- Apple Suporte, Guia do Atalhos: https://support.apple.com/guide/shortcuts/request-your-first-api-apd58d46713f/ios , https://support.apple.com/guide/shortcuts/intro-to-find-and-filter-actions-apd3c845e881/ios , https://support.apple.com/guide/shortcuts/create-a-new-personal-automation-apdfbdbd7123/ios , https://support.apple.com/en-us/101583
- Planalto, Lei 13.709/2018 (LGPD): https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm
- Terra, preços: https://tryterra.co/pricing

**Só resultado de busca (texto integral não lido, `[incerto]`)**
- Strava, Central de Ajuda, MCP Connector: https://support.strava.com/en-us/articles/15401531-what-is-the-strava-mcp-connector
- Hevy, Central de Ajuda, "How to Access and Use the Hevy API" (403 ao leitor): https://help.hevyapp.com/hc/en-us/articles/44834585028375-How-to-Access-and-Use-the-Hevy-API
- Garmin, Developer Program Agreement (PDF): https://developerportal.garmin.com/sites/default/files/Garmin%20Connect%20Developer%20Program%20Agreement.pdf
- Samsung, FAQ do Health Data SDK: https://developer.samsung.com/health/data/faq.html

**Blogs e comunidade (só para localizar, nunca como prova)**: appsforstrava.com, sahha.ai, vorplabs.com, dev.to (pipeline Atalho + Worker), GitHub `deandreamatias/gymrats`.
