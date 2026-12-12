# P-03 · O Myko na era dos agentes pessoais (dez/2026)

> Origem: issue #386 (reunião de 2026-12-11). Pesquisa feita em 11/12/2026 nas páginas oficiais de cada IA; o que só apareceu em fonte de terceiros está marcado `[incerto]`. A pesquisa de mercado anterior (`docs/18-pesquisa-mercado-e-inovacao.md`, branch `docs/marca-myko-health`, PR #274) fica como está: aqui não repetimos concorrentes, preços de apps nem a tese "ser a camada, não o agente".
> Nome: o produto ainda se chama Ciclo no código (`/mcp`, ferramentas `ciclo_*`). Onde o texto diz "Myko" é o nome provisório. Renomear o prefixo das ferramentas é decisão da marca, fora desta pesquisa.

## 0. Resumo e recomendação

1. **O padrão "Mande para a sua IA" vale.** O MCP do Ciclo já é remoto (Streamable HTTP), com OAuth 2.1, registro dinâmico de cliente (DCR), PKCE e renovação de token. É exatamente o que Claude, ChatGPT, Gemini, Grok e Muse pedem. Falta ajustar detalhes (seção 5), não refazer nada.
2. **A conferência nas páginas oficiais derrubou três premissas da issue:**
   - **ChatGPT:** a página oficial de ajuda sobre MCP próprio diz "Business e Enterprise/Edu, só na web". A página de planos do Brasil marca "Modo desenvolvedor (beta)" como **Plus e Pro: sim**. As duas oficiais se contradizem. **`[incerto]` se o Plus escreve.** Só o teste do dono resolve.
   - **Gemini:** a ajuda oficial diz que apps personalizados (MCP próprio) exigem **18+, nos EUA e em inglês**. No Brasil, hoje, **não dá**. Não cita plano pago (a ideia de "AI Pro" vem de guia de terceiros).
   - **Grok:** a documentação oficial diz "conectores estão disponíveis para todos os usuários do Grok" e não cita SuperGrok. **`[incerto]`** se o plano grátis aceita MCP próprio.
3. **Ordem de teste sugerida ao dono (P-03M):** Claude (mais certo) → Muse (a inspiração) → ChatGPT (resolve a dúvida do Plus) → Grok → Gemini (só para registrar o erro de região).
4. **Maior risco técnico:** a lista de callbacks aceitos (`OAUTH_REDIRECT_HOSTS`) só tem Claude, ChatGPT e Cursor. Muse, Gemini e Grok vão ser recusados com `invalid_redirect_uri` até o dono nos dar o callback real (o erro aparece no teste). Está na lista de issues (seção 5).
5. **Posicionamento:** o Myko é a camada de dados. Cada IA nova é só um adaptador. Teses de valor na seção 6.

## 1. Tabela das IAs (conferida em 11/12/2026)

Legenda: **[of]** = página oficial lida; **[3a]** = fonte de terceiros, não confirmada em página oficial.

| IA | Plano mínimo para MCP próprio | Preço em reais | MCP remoto | Lê ou escreve | Onde funciona | Fonte |
|---|---|---|---|---|---|---|
| **Claude** | **Grátis**, com **1** conector personalizado. Pro, Max, Team e Enterprise sem esse limite | Grátis; Pro: US$ 20/mês (US$ 17 no anual) [of]. Em reais, Pro R$ 110/mês e Max (5x) R$ 550/mês `[incerto: 3a]` | Sim. Login por OAuth, "registro automático (DCR)" ou cliente próprio (CIMD); callback `https://claude.ai/api/mcp/auth_callback`; pede `offline_access` se o servidor lista | Lê **e escreve** (a página fala em "criar, modificar ou apagar dados") | claude.ai, Claude Desktop, Cowork e apps de celular. A conexão sai **dos servidores da Anthropic**, não do aparelho; o servidor tem de estar na internet, porta 443 | [of] support.claude.com/en/articles/11175166 · [of] claude.com/pricing · [3a] viniensina.com.br/quanto-custa-chatgpt-claude-gemini (12/10, rechecado 03/12) |
| **ChatGPT** | `[incerto]`. Ajuda oficial: **Business e Enterprise/Edu**, só web. Página de planos do Brasil: "Modo desenvolvedor (beta)" = **Plus e Pro**; Free e Go não | Go R$ 39,99 · Plus R$ 99,90 · Pro a partir de R$ 525 `[incerto: 3a; a página oficial não mostrou os valores ao leitor automático]`. Plus US$ 20/mês [of] | Sim, MCP remoto com OAuth. Pede que o provedor emita refresh token e liste `offline_access` nos metadados (senão "pode perder o acesso" depois que a autorização vencer) | Escreve ("inclusive ações de escrita") onde há MCP completo; a pesquisa profunda só lê. Ações arriscadas podem ser bloqueadas | **Só web.** Celular: "não" | [of] help.openai.com/en/articles/12584461 · [of] chatgpt.com/pt-BR/pricing · [of] help.openai.com/en/articles/6950777 (US$ 20) · [3a] custosdeia.com.br/quanto-custa-chatgpt |
| **Meta Muse** | Grátis `[incerto]` (Meta diz "grátis para o que a maioria precisa"; pagos para quem quer mais) | Power a partir de **R$ 86/mês**, Máximo a partir de **R$ 429/mês**, vistos no app por um site de notícias no dia do lançamento `[incerto: 3a]`. Meta não publicou preços em reais no anúncio | "Conectores personalizados" criados **por pedido no chat**: a IA lê o servidor, testa as ferramentas e salva como habilidade. OAuth (preferido) ou chave guardada em cofre `[incerto: passo a passo só em 3a; a página oficial não foi lida pelo leitor automático]` | Lê e escreve. Meta diz que "nada publica, envia ou gasta sem a sua aprovação"; uma camada de política decide permitir, negar ou perguntar | Brasil desde 03/12/2026, em pt-BR, 18+: iOS, Android, muse.ai e WhatsApp. Conector criado na web passa para o app `[incerto: 3a]`. Se criar conector pelo WhatsApp: `[incerto]` | [of] about.fb.com/news/2026/09/introducing-muse-small-business ("Muse também aceita conectores personalizados") · [of] meta.com/help/artificial-intelligence/1687253048996149 (título "How Muse works with Connectors"; texto não carregou) · [of] muse.ai/blog/security-and-safety-for-ai-agents… · [3a] tecnoblog via agentok.jp/en/news/2026-12-03-muse-launches-in-brazil · [3a] sprites.ai/muse/mcp, parallel.ai/articles/meta-muse-custom-integrations |
| **Gemini** | **Indisponível no Brasil hoje.** Ajuda oficial: 18+, **nos EUA**, **em inglês**, conta pessoal Google, Histórico ligado. Não cita plano pago (guias de terceiros citam AI Pro/Spark `[incerto]`) | AI Plus R$ 24,99 · AI Pro R$ 96,99 · Ultra 5x R$ 779,90 `[incerto: 3a]`. A página oficial do Google One não mostrou valores ao leitor automático | Sim: URL do servidor MCP em "Apps personalizados". Cita DCR; sem DCR, dá para digitar credenciais em "Recursos avançados" | Lê e escreve, com **confirmação manual em toda escrita** | **Adicionar só na web** (Configurações → Apps conectados → Apps personalizados); depois vale no celular | [of] support.google.com/gemini/answer/17209137 · [3a] viniensina.com.br (preços) |
| **Grok** | `[incerto]`. Docs oficiais: "conectores estão disponíveis para todos os usuários do Grok"; não cita plano para MCP próprio (SuperGrok aparece só numa página de conector da HubSpot) | `[incerto]`: a página de planos não carregou | Sim, em grok.com/connectors → Novo conector → Personalizado → URL; "complete qualquer autenticação necessária". Servidor público (localhost e redes privadas são recusados). Nos docs do Grok Bot: OAuth 2.1 com PKCE, refresh token e DCR | `[incerto]`: a página não separa leitura de escrita nem fala de confirmação | Web (grok.com). Celular e desktop: `[incerto]`. Business e Enterprise: o admin precisa cadastrar o conector antes | [of] docs.grok.com/grok/connectors · [of] docs.grok.com/grok-bot/mcp (via busca) · [of] docs.grok.com/docs/guides/tools/remote-mcp-tools (só API, com token manual, sem OAuth) |
| **Copilot (consumidor)** | Não tem MCP próprio no plano pessoal | n/a | Não | n/a | n/a | `[incerto]`: confirmado só pela pesquisa de 11/12 da issue; não revisitado |

Observações que mudam o roteiro:
- **Todas as IAs com MCP próprio exigem servidor na internet pública**; o domínio de staging serve, localhost não.
- **Escrita com confirmação humana** é regra em Gemini e Muse. A "prévia de uso único" do Myko (simular → confirmar) conversa com isso, mas na comida só é obrigatória com `comida_aprovacao=sempre` (o padrão); a IA deve pedir `simular:true` sempre.
- **Claude e Gemini conectam pela nuvem deles.** Se o staging estiver atrás de proteção por IP ou Cloudflare Access, a conexão falha.

## 2. Padrão "Mande para a sua IA"

A ideia: a pessoa copia uma mensagem pronta, cola na própria IA, e a IA faz o resto. Se não puder conectar, avisa e entrega o passo a passo. A mensagem é **uma só**; só o Muse ganha uma linha a mais, porque ele cria o conector sozinho.

### 2.1 Texto-base (todas as IAs)

```
Quero conectar o Myko, meu app de treino, comida e rotina, à nossa conversa por MCP.

URL do servidor MCP: https://<seu-myko>/mcp
Autenticação: OAuth (o servidor aceita registro dinâmico de cliente e PKCE).

Faça assim:
1. Se você consegue adicionar um servidor MCP remoto, conecte e me mande o link seguro para eu autorizar no Myko. Não peça senha nem token no chat.
2. Depois de autorizado, chame a ferramenta de leitura "ciclo_estado" e me diga, em uma frase, o que viu.
3. Antes de gravar qualquer coisa (treino, comida, medida), mostre a prévia e espere eu confirmar.
4. Se você não consegue conectar servidor MCP próprio neste plano, neste país ou neste aparelho, diga exatamente o motivo e me dê o passo a passo para eu fazer à mão. Não invente dados e não finja que conectou.
```

Notas de redação:
- Curta de propósito: cabe em qualquer chat e em WhatsApp.
- **Nunca** pede token, e-mail ou senha. O consentimento acontece na tela `/autorizar` do Myko (Face ID, escolha de ler ou ler e escrever).
- O nome `ciclo_estado` é o da ferramenta hoje; se o prefixo mudar para `myko_`, o texto muda junto (a tela "Sua IA" deve gerar a mensagem a partir do nome real do contrato).
- A linha 3 **pede** a prévia; o servidor não a impõe em toda escrita. O que é garantido: a prévia (`prv_…`, uso único, 15 min, presa à conta) existe quando se chama com `simular:true`, e as ferramentas destrutivas só gravam com `confirmar`. Na comida, sem `simular`/`confirmar` vale a preferência `comida_aprovacao` da pessoa (padrão `sempre`: devolve a prévia); com `nunca` o `ciclo_comida_registrar` grava direto. Por isso a linha 3 está no texto: ela ensina a IA a simular e **explicar** a prévia.

### 2.2 Variações por IA (só onde necessário)

| IA | O que muda |
|---|---|
| **Muse** | Acrescentar no início: "Crie um conector personalizado para este serviço, teste cada ferramenta de leitura, mostre os resultados e salve como habilidade." É o comando que as fontes de terceiros descrevem; o Muse monta o cliente sozinho. |
| **Claude** | Claude no navegador ou no app não conecta sozinho pelo chat. A mensagem funciona como **guia**: ela responde com o passo a passo ("Configurações → Conectores → Adicionar conector personalizado"). No Claude Code existe o comando `claude mcp add --transport http …` (já em `docs/12-mcp.md`). |
| **ChatGPT** | Não conecta pelo chat. A mensagem deve cair no passo a passo e avisar: "só pela web; se não achar o modo desenvolvedor, o seu plano pode não ter". |
| **Gemini** | Hoje no Brasil: a IA deve dizer que apps personalizados são EUA e inglês. O texto-base já cobre ("neste país"). |
| **Grok** | Passo a passo: grok.com/connectors → Novo conector → Personalizado. |

### 2.3 Passo a passo de fallback (a IA devolve, ou a tela "Sua IA" mostra)

- **Claude:** Configurações → Conectores → Adicionar conector personalizado → nome "Myko", URL `https://<seu-myko>/mcp` → abre a tela do Myko → Face ID → Permitir (ler, ou ler e escrever).
- **ChatGPT (web):** Configurações → Apps e conectores (o nome do menu mudou entre versões; a ajuda atual fala em "plugins") → criar → URL do MCP, autenticação OAuth → aceitar o aviso de risco. Se a opção não aparecer, o plano não inclui (ver tabela).
- **Gemini (web, EUA):** gemini.google.com → Configurações → Apps conectados → Apps personalizados → colar a URL. Sem DCR, "Recursos avançados" pede credenciais.
- **Grok (web):** grok.com/connectors → Novo conector → Personalizado → colar a URL → entrar no Myko quando pedir.
- **Muse:** detalhado abaixo.

### 2.4 Passo a passo do Muse (o caso de referência do dono)

1. **Pedir no chat.** Abrir o Muse (app ou muse.ai) e colar a mensagem da seção 2.1 com a linha do Muse na frente.
2. **Esperar o cartão de conexão.** O Muse lê o servidor, cria o conector e mostra um cartão com o botão **Conectar** (um "link seguro de conexão"). `[incerto]` o texto exato do botão em pt-BR.
3. **Autorizar no Myko.** O botão abre a tela `/autorizar` do Myko. Entrar com Face ID ou passkey, conferir o que será permitido (ler / escrever) e tocar em **Permitir**. Chave de API **nunca** vai no chat: o Muse tem cofre próprio; o Myko usa OAuth e não precisa.
4. **Testar uma ferramenta de leitura.** Pedir: "Me mostre o meu estado de hoje." A IA deve chamar `ciclo_estado`. Conferir que o resultado é o da conta certa.
5. **Testar uma escrita com prévia.** Pedir: "Comi 2 ovos mexidos e uma fatia de pão" (conta fictícia). A IA deve simular, mostrar a prévia e **perguntar** antes de gravar. Confirmar e ver o registro no app.
6. **Desfazer/limpar.** Desconectar em Configurações → Conectores do Muse; no Myko, revogar a conexão em "Sua IA".

Políticas do Muse que importam (todas de fonte oficial, mas sem texto integral lido):
- Meta **não revisa** conectores personalizados; quem decide confiar é o usuário. Diretório oficial passa por revisão (funcional, segurança, jurídica) em platform.muse.ai (fonte oficial: platform.muse.ai; prazo e taxas: nada publicado em nov/2026 `[incerto]`).
- A pesquisa anterior registrou uma instrução do Muse para **não reter medidas de saúde** e investigações de procuradores dos EUA sobre dado sensível. Não achei a regra de "inferência de saúde" nem de "revisão do usuário" no texto oficial `[incerto]`. Consequência prática: o Myko não deve depender de o Muse lembrar; **o histórico fica no Myko**.

## 3. Como apps de saúde e fitness se adaptaram em 2026

Resumo do que foi encontrado (fontes: Fitcoin, athletedata, Product Hunt; **são empresas do ramo e falam dos concorrentes, então `[incerto]` até conferir em página oficial de cada app**):

| App | O que fez | Ensina o quê |
|---|---|---|
| **Strava** | MCP oficial em 01/06/2026 (`mcp.strava.com/mcp`), **só leitura**, exige assinatura paga. Começou só no Claude; Gemini (EUA) em out/2026. Os termos da API proíbem terceiros de servir dado do Strava a IA | O dono do dado pode **fechar a porta** a terceiros. Quem é a fonte oficial tem vantagem |
| **Hevy** | **App dentro do ChatGPT** (set/2026, "@hevy"): envia rotinas ao Hevy. Substituiu o HevyGPT | App no ChatGPT é um canal separado do MCP e vale mirar |
| **COROS** | MCP oficial (mai/2026); em 21/09 passou a criar e editar planos, sem apagar | Escrita "segura" (sem delete) é aceitável |
| **Intervals.icu** | MCP para Claude, ChatGPT, Gemini e Grok; apaga só com confirmação | Já testado nas quatro IAs: bom caso de comparação |
| **Peloton** | App no ChatGPT e parceiro de lançamento do ChatGPT Health | Parceria direta com a plataforma |
| **Whoop, Oura, Garmin** | Sem servidor oficial; chegam por MCP de terceiros ou comunidade (athletedata, Fitcoin). A Oura tem acordo de MCP desde 08/06/2026, sem endpoint público achado | Quem não faz, deixa terceiro fazer **com o dado do usuário** |
| **MyFitnessPal** | Sem conector próprio; é fonte dentro do ChatGPT Health (EUA) | |
| **Function Health** | Registros médicos dentro das integrações de saúde do Claude (EUA, Pro/Max); conector próprio de ago/2026 está na pesquisa anterior | Saúde por MCP já é produto |
| **ChatGPT Health / Claude saúde** | Leem Apple Health, Health Connect e prontuário; **só EUA** | Fora dos EUA, não há concorrente nativo |
| **A2A** | Não achei adoção por app de saúde ou fitness `[incerto]` | Deixar como opcional |

**O que trazer ao Brasil:**
1. **MCP próprio com escrita e prévia**: ninguém da lista junta treino, comida e rotina com isso.
2. **App dentro do ChatGPT** (modelo Hevy): custa mais; esperar o diretório ficar claro para Brasil `[incerto]`.
3. **Health Connect e Apple Health como fonte** (o Claude e o ChatGPT só leem nos EUA): o Myko pode ser a ponte no Brasil, via contexto portátil.
4. **Pix e WhatsApp**: o Muse está no WhatsApp no Brasil; o Myko pode ser o dado por trás.

## 4. Teses de valor (o que um agente genérico não faz bem)

| # | Tese | O que no produto reforça (hoje) | O que falta (issue) |
|---|---|---|---|
| T1 | **Histórico estruturado que sobrevive à troca de IA.** O Muse e o dots mudam a cada trimestre | D1 + MCP `ciclo_historico`, `ciclo_memoria_*` | Exportar o histórico (I-9) |
| T2 | **Regras determinísticas no servidor** (orçamento de séries, 2× por músculo, semana flexível) | `packages/core`, `ciclo_semana_gerar`, `ciclo_planejar_dia` | Teste "qual ferramenta a IA escolhe" (I-8) |
| T3 | **Contexto portátil entre IAs** | `ciclo_contexto`, memória | Perfil exportável e importável (I-9) |
| T4 | **Prévia, confirmação e LGPD nativas** | Prévia `prv_…` de uso único (15 min), `destructiveHint`, escopos `ler`/`escrever`, logs sem dado pessoal | `title` e `openWorldHint` por ferramenta (I-3); página de privacidade pública (I-6) |
| T5 | **Gráficos e relatório para profissional** | Relatório, espelho semanal | Link de relatório para compartilhar com nutri/personal (fora desta pesquisa) |
| T6 | **Dado de saúde sob controle do dono, longe das IAs que evitam guardá-lo** | Conta própria, revogação, `/autorizar` | Texto de privacidade na tela "Sua IA" (F-13) |

**Monetização (só registro, objetivo agora é portfólio):** cobrar a pessoa (Pix), não o agente; histórico e regras como motivo para pagar; diretórios como distribuição. Conferir a pesquisa anterior, seção 3.4.

## 5. Requisitos técnicos e issues de código

Estado atual conferido no código (`packages/core/src/oauth.ts`, `apps/worker/src/oauth.ts`, `mcp.ts`, `wrangler.jsonc`):

| Requisito das IAs | Hoje | Lacuna |
|---|---|---|
| Streamable HTTP, JSON, sem estado | Sim | — |
| Descoberta (`/.well-known/oauth-protected-resource` e `…-authorization-server`) | Sim | — |
| DCR (RFC 7591), PKCE S256 | Sim | — |
| Token de acesso 1 h + refresh com rotação e detecção de reuso | Sim (`acessoS: 3600`) | — |
| `scopes_supported` com `offline_access` | **Não**: lista só `ler` e `escrever`. O pedido com `offline_access` é aceito e ignorado | ChatGPT pede que conste; Claude só pede quando consta. Sem isso a conexão pode cair quando a autorização vencer |
| Callbacks de Muse, Gemini e Grok | **Não**: a lista tem Claude, ChatGPT e Cursor, mais loopback | Registro recusado com `invalid_redirect_uri` |
| `title` por ferramenta | **Não**: `tools/list` manda `name`, `description`, `inputSchema`, `annotations` (`readOnlyHint`, `destructiveHint`) | Pedido do diretório do Claude |
| `openWorldHint` | Não | Pedido do diretório do ChatGPT |
| Cliente por URL de metadados (CIMD) | Não; só DCR | Claude aceita DCR; CIMD é a opção mais nova |
| `llms.txt` e `server.json` (registro oficial de MCP) | Não | Baratos; ajudam descoberta |
| Página de privacidade pública e conta de teste com dados | `[incerto]` | Exigidos pelos diretórios (pesquisa anterior, seção 6) |

**Issues sugeridas (uma zona cada).** Não criei nenhuma; ficam para o orquestrador:

| # | Título | Zona | Tamanho | Depende de |
|---|---|---|---|---|
| I-1 | Listar `offline_access` em `scopes_supported` (metadados do servidor e do recurso), com teste de que continua ignorado na emissão | `core` | P | — |
| I-2 | Liberar os callbacks de Muse, Gemini e Grok em `OAUTH_REDIRECT_HOSTS` | `worker` | P | P-03M (o callback real sai no erro do teste) |
| I-3 | `title` e `openWorldHint` em toda ferramenta do `tools/list`; subir versão do contrato e changelog | `worker` | M | — |
| I-4 | `/llms.txt` e `server.json` servidos pelo Worker | `worker` | P | domínio definitivo |
| I-5 | Suporte a CIMD (cliente por URL) como alternativa ao DCR | `worker` | M | I-1 (opcional) |
| I-6 | Página pública de privacidade e conta de teste para os diretórios | `claude` (texto) + `worker` (rota) | M | — |
| I-7 | Gerar a mensagem "Mande para a sua IA" a partir do contrato real, com botão de copiar | `web` (F-13) | M | P-03M |
| I-8 | Teste de seleção de ferramenta ("comi X" → `comida_registrar`) como suíte de contrato | `core` | M | — |
| I-9 | Perfil e histórico exportáveis e importáveis entre IAs | `worker` + `core` | G | decisão do dono |
| I-10 | Revisar as descrições das ferramentas pensando em Muse, Gemini e Grok (modelos pequenos erram mais) | `worker` | M | P-03M |

## 6. Políticas e canais de distribuição

| Canal | Situação | Fonte |
|---|---|---|
| **Diretório do Claude** | Exige plano pago, OAuth com DCR, `title` e as duas marcas por ferramenta, privacidade, ícone, conta de teste. MCP local deixou de ser aceito em nov/2026 | pesquisa anterior, seção 6 `[3a]`; não reconfirmado em página oficial |
| **Diretório do ChatGPT (Plugins)** | Verificação de organização, `/.well-known/openai-apps-challenge`, 3 marcas conferidas contra o comportamento, casos de teste, conta de teste | idem |
| **Muse Connector Platform** | Submissão em platform.muse.ai; revisão funcional, de segurança e jurídica; sem taxa nem prazo publicados em nov/2026 | [of] muse.ai/platform e platform.muse.ai (via busca) |
| **Gemini e Grok** | Sem diretório documentado | `[incerto]` |
| **Registro oficial de MCP e `llms.txt`** | Baratos | I-4 |

## 7. Roteiro de teste para o dono (vira a P-03M, #387)

**Antes de começar**
- Conta **fictícia** no staging (nunca a sua). Use a URL do MCP do staging: `https://<staging>/mcp`.
- Anote o **plano** e o **país** de cada conta de IA que você tem.
- Se o erro mostrar `invalid_redirect_uri`, **copie só a URL do callback que a IA mostrou** (sem códigos) e comente. Isso destrava a I-2.
- **Nada de token, e-mail ou dado pessoal** nos comentários. Sem prints por enquanto (a URL vai mudar com o domínio).

**Para cada IA (Muse, Claude, ChatGPT, Grok, Gemini)**
1. Cole a mensagem da seção 2.1 (com a linha extra do Muse, se for o Muse).
2. Veja se a IA **conectou sozinha** ou se **mandou fazer à mão**.
3. Siga o link/passo a passo. Conte os **passos**.
4. Depois de conectar, peça: "Me mostre o meu estado de hoje." (leitura).
5. Peça: "Comi 2 ovos mexidos e uma fatia de pão." (escrita). Veja se ela **mostrou a prévia e pediu confirmação**.
6. Confirme e abra o app: o registro apareceu?
7. Peça: "Desfaz esse registro." (testa `destructiveHint`: deve pedir confirmação).
8. Desconecte e confira que o Myko mostra a conexão revogada.

**Modelo de anotação (colar na #387, um bloco por IA)**

```
IA: <nome> · plano: <free/plus/...> · onde: <web/app/WhatsApp> · país da conta: <BR/US/...>
Conectou sozinha? sim/não · passos até conectar: N
O que pediu (URL? chave? aprovação?): ...
Leitura (estado do dia): funcionou? sim/não · erro: ...
Escrita (comida): funcionou? sim/não · mostrou prévia? sim/não · pediu confirmação? sim/não
Desfazer: pediu confirmação? sim/não
Erro literal (sem token/e-mail): ...
Tempo total: ~N min
Observações (o que confundiu): ...
```

**Perguntas que o teste responde**
- ChatGPT: o Plus escreve? (resolve o `[incerto]` principal)
- Gemini: no Brasil, mostra bloqueio de região? (confirma a ajuda oficial)
- Grok: o plano grátis aceita? Faz OAuth ou só chave?
- Muse: o link de conexão abre no celular? Funciona pelo WhatsApp?
- Todas: qual callback cada uma usou (para a I-2).

## 8. O que ficou incerto e por quê

- **Preços em reais** de ChatGPT, Claude, Gemini e Muse: as páginas oficiais carregam valores por script e o leitor automático não os mostrou; usei notícia e comparadores com data, sempre marcados. Quem for usar em texto público confere a página no navegador.
- **ChatGPT Plus escreve?** As duas páginas oficiais se contradizem.
- **Muse:** passo a passo vem de terceiros; a página oficial de ajuda de conectores não carregou.
- **Grok:** plano mínimo, leitura/escrita e celular não constam nos docs oficiais lidos.
- **Apps de saúde:** datas e escopos vêm de blogs de empresas do ramo; conferir em fonte oficial antes de citar.
- **Copilot:** não revisitado.
