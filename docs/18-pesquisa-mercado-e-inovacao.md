# Pesquisa de mercado, inovação e nome (dez/2026)

> Origem: conversa de 06 e 07/12/2026 entre [o dono] e o Claude Code. Pesquisa web feita por subagentes em paralelo, mais checagem de domínio por RDAP (consulta pública dos registros) feita na hora.
> **Estado:** o escopo do produto foi decidido. O nome é **Myko Health** (curto: `myko`), escolhido em 07/12/2026 e **aprovado pelo dono em 21/12/2026**. As rodadas de nomes estão registradas abaixo, com o motivo de cada descarte.
> Marcação: `[incerto]` = não confirmado em fonte primária. Os preços e as datas vêm das fontes citadas, nem sempre oficiais.
> Relaciona-se com: `14-piloto-demo-50.md` §6 (marca e layout), `15-piloto-reuniao-e-decisoes.md` Parte 9 (design e marca), `17-ux-algoritmo-e-futuro.md` §5 (integrações e monetização).

---

## 1. A fala do dono, na íntegra

**06/12/2026, pedido inicial**
> faça uma pesquisa utilizando as skills de branding para definirmos um nome melhor pro projeto ou decidir se manteremos. registros da cloudflare e registrobr... me fale tambem coisas relaxionadas ao app mas que englobam mais . e façam alusão ao core do app: treino, dieta, rotina e agenta com mcp e byok para uso inetligente da ia e o máximo de conexão possível... veja o que já foi anotado de branding e da refatoração de layout mas ja vou começar decidindo esse nome. preciso de uma pesquisa de mercado tambem pra ver se ja existem soluções assim e como eu monetizaria. sugira nomes e faça a pesquisa. saia do mesmo masnao fuja do clean. a pegada deve ser bem silicon valley e apple assim, só que pensando pro pt-br ou algo que soe normal na lingua brasileira. Pensar em inovação

**06/12, interrupção**
> interrompa a busca agora e me sugira diversos nomes e escopos. depois voltamos quando eu escolher

**06/12, escolha do escopo e recusa da 1ª rodada de nomes**
> Recomendo o 3 com a cara do 2: a central de dados como motor e "sua rotina, do seu jeito" como promessa. O 4 fica para uma segunda fase. concordo, deve ser bem apple health mesmo. quero um nome em ingles / portugues assim simples de entender. nao gostei de nenhuma sugestão. Use padrões de linguagem assim, esses nomes foram péssimos, fuja desse escopo. Precisamos alocar os goals para a era de personal agents chegando em 2027. ver as expectativas do mercado com o muse chegando e o duet, o proprio grokbot, e se adptar a cada vez + pessoas usando ia... pensar em algo inovador. adote o escopo, pense mais e traga melhores nomes

**06/12, pronomes**
> é isso, adicione um pronome em ingles ou em ptbr nos nomes e sugira mais, gostei de soma por enqunto. Tipo We, Us, my, me... mas foque mais no core, ainda nao achei tão clean. Precisa ser vendível pra agentes também nosso projeto e está como já cresce assim, 100% adaptavel a personal agents e ao futuro da ia. continue a pesquisa

**07/12, funil e oportunidades**
> gostei, soma vai ficar ruim pq ja existe um grupo famoso com esse nome, tente os meos, myo, myos... mais coisas assim bem cleans e artesenais sabe... va afunilando a pesquisa e de mais ops... foco em previsões e o que ja tem sido inovador e tem tendencia de alta la fora que podemos adicionar no escopo do app e que eu nao estou vendo a oportunidade

**07/12, este documento**
> nao gostei dessa nova leva de nomes, volte para algo mais moderno e tech do que abstrato assim. deixe essas ideias e a discussão, fontes e resultados das pesquisas que achei proveittosa onde chegamos anotados em documentação de pesquisa de mercado e inovação muito bem detalhada . Por enquanto traga mais nomes e os principais achados de foco de negócio que o projeto deve ter para a nova era e se adaptar como novidade manutenvel no mercado, ou seja, que evolui junto...

---

## 2. Decisões até aqui

| # | Decisão | Estado |
|---|---|---|
| M1 | **Escopo:** o app é a **central de dados de saúde e rotina** (treino, comida, sono, água, medidas, dor e agenda) **operada pela IA do próprio usuário** (MCP e BYOK). A promessa é "**sua rotina, do seu jeito**". A cara é **Apple Health**. | ✅ decidido (06/12) |
| M2 | **B2B2C** (personal, nutricionista e médico assinando a prescrição) fica para a **2ª fase**. | ✅ decidido (06/12) |
| M3 | O alvo é a **era dos agentes pessoais (2027)**: o app tem de ser **vendível para agentes**, ou seja, descoberto, escolhido e operado por eles, e se adaptar a cada novo agente. | ✅ decidido (06/12) |
| M4 | O nome é **bilíngue (EN/PT)**, simples, **moderno e tech**: não abstrato, não latim, não palavra comum em português. | ✅ critério (07/12) |
| M5 | **"Ciclo" sai** antes do lançamento público. Há apps de calendário menstrual com o nome idêntico e todos os domínios estão registrados. | Recomendado, falta o ok final |
| M6 | **Nome: Myko Health (aprovado em 21/12/2026).** Curto: `myko` (ícone, @ e prefixo das ferramentas MCP). Revisar no PR se o nome casa com a identidade visual **Apple / Liquid Glass** que o dono está pensando | 🟡 provisório (07/12), a revisar |

Os 4 escopos que foram comparados:
1. app de treino com IA;
2. rotina inteira em um lugar;
3. **central de dados para a IA da pessoa**;
4. ferramenta para profissionais.

Escolha: **3 com a cara do 2**. O **4** vem depois.

---

## 3. Mercado

### 3.1 Concorrentes e preços
| App | O que faz | Preço | Cobrança |
|---|---|---|---|
| Hevy | Registro de treino; app oficial no ChatGPT; API só no Pro | Pro US$ 2,99/mês, US$ 23,99/ano, US$ 74,99 vitalício | Freemium + vitalício |
| Fitbod | Gera treino adaptativo | US$ 15,99/mês, US$ 95,99/ano | Assinatura |
| JuggernautAI | Periodização avançada | US$ 34,99/mês | Assinatura |
| MacroFactor (+ Workouts) | Dieta adaptativa + treino | Workouts US$ 11,99/mês; pacote US$ 89,99/ano | Assinatura |
| MyFitnessPal | Dieta; conectado ao ChatGPT Health; **comprou o Cal AI** (mar/2026) | `[incerto]` | Freemium |
| Cal AI | Caloria por foto; cerca de 15 mi de downloads e cerca de US$ 30 mi/ano | `[incerto]` | Assinatura |
| Tecnonutri (BR) | Dieta e calorias | R$ 25,90–39,90/mês; R$ 239,90/ano | Assinatura |
| Dieta.ai (BR) | Dieta com IA | R$ 149,90/trimestre; R$ 359,90/ano | Assinatura |
| Mfit Personal (BR, para o profissional) | Plataforma do personal | Grátis com 1 aluno; R$ 10,90–39,90/mês | SaaS para o profissional |
| Rumo (BR) | Saúde, dieta e treino com IA e check-in semanal | `[incerto]` | `[incerto]` |
| Nexo (App Store) | Tarefas, hábitos, treino e dieta "tudo em um" | `[incerto]` | `[incerto]` |

### 3.2 MCP e BYOK: quem já faz
**MCP**
- **Strava:** conector oficial no Claude (jun/2026), **só leitura**, exige o plano pago. Os termos da API do Strava **proíbem** terceiros de servir os dados dele para IA.
- **Hevy:** vários MCPs da comunidade (o chrisdoc/hevy-mcp lê e escreve) e o serviço pago athletedata.health. Exigem o Hevy Pro.
- **Function Health:** conector MCP remoto de saúde (ago/2026) para Claude, ChatGPT e Perplexity. Prova que **"dado de saúde servido por MCP" já é produto**.
- **freddy:** está no diretório de conectores do Claude (Garmin, Polar, Oura, Whoop).
- O registro oficial de MCP, indexado pelo Glama, tinha **cerca de 55,6 mil servidores** em 28/11/2026, com as categorias "Fitness Tracking" e "Health & Wellness".

**BYOK.** Todos são nicho, indie ou código aberto: MyFitnessApp, Intervals Coach, Fit Budy, Fud AI, BYOB-fit (um PWA com chave da Anthropic), GymCoach e Kaizen Fitness (grátis, BYOK ou gerenciado).

**Veredito:** o espaço está **aberto, mas esquentando**. Não achamos produto que seja, ao mesmo tempo, **MCP próprio que lê e escreve com prévia**, junte treino, comida, rotina e agenda, tenha semana flexível e foque no Brasil.

### 3.3 Brasil em números
| Dado | Valor |
|---|---|
| Academias | 41.332 ativas (mai/2025, HFA/ACAD). Outra metodologia (EY) dá cerca de 57–62 mil |
| Alunos | cerca de 13,6 a 15 milhões, de 7 a 8% da população (EUA: cerca de 25%) |
| Setor ampliado | mais de R$ 25 bi |
| Apps em 2025 | Brasil é o **3º em downloads**, o 4º em horas de uso e **só o 11º em receita** (US$ 2,5 bi). A disposição a pagar é baixa |
| Saúde e fitness no mundo (2025) | US$ 4,5 bi em compras no app (+13%), puxado por corrida e por dieta com IA |

### 3.4 Monetização
| Modelo | Faixa em BRL | Prós | Contras |
|---|---|---|---|
| **A. Freemium + Pro** | Pro R$ 14,90–19,90/mês ou R$ 129–169/ano | Custo baixo (a IA é paga pelo usuário); fica abaixo de Fitbod e Tecnonutri | A barreira técnica de conectar a IA reduz o público |
| **B. Vitalício "fundador"** | R$ 199–299, em lote limitado | Caixa e fidelidade no piloto | Não paga o longo prazo |
| C. B2B2C para profissionais | R$ 29–79/mês por profissional | Resolve CONFEF e CFN; receita recorrente | Mfit e Tecnofit já estão lá; exige painel (**2ª fase**, M2) |
| **D. IA gerenciada (créditos)** | R$ 19,90–39,90/mês com franquia | Elimina o atrito de "não tenho chave" | Custo variável; o dado de saúde passa por um provedor sob responsabilidade do app |
| Academias | `[incerto]` | Distribuição | Ciclo de venda longo |

**Recomendação:** **A**, com **D opcional**, mais **B** no piloto. Cobrar **o usuário, por Pix**, e não o agente. Como PWA, evita os 15–30% da App Store.

**Cobrança por agente (x402, MPP da Stripe, MCPize):** existe, mas é imatura. Em 30 dias até 12/08/2026 foram US$ 197 mil em 523 serviços, 86% num só `[incerto]`. Revisitar só se surgir uso de agente sem humano.

---

## 4. A era dos agentes pessoais (2º semestre de 2026)

| Agente | Lançamento | O que importa para nós |
|---|---|---|
| Grok Bot (xAI) | 11/08/2026, beta | Vários bots num computador Linux; Routines agendadas; exige X Premium (US$ 30) |
| **Meta Muse** | 08/09/2026 | VM própria; conectores de **saúde e fitness**, agenda e pagamentos; usa o navegador quando não há API; grátis, US$ 20 e US$ 100. **Instrução para não reter medidas de saúde.** Procuradores dos EUA investigam dado sensível |
| OpenAI dots | 29/09/2026 | VM com memória em arquivo. Relato de lançamento global em 04/12 `[incerto]` |
| Agente do Gemini | 08/10/2026 | — |
| **Claude Duet** | 21/10/2026, prévia | Agente proativo, "pergunta antes de agir"; Opus 5.5 com VM própria; Pro e Max dos EUA |

**Leitura:**
1. **Todos lançaram só nos EUA**, então há uma janela no Brasil em 2027.
2. **Os agentes generalistas fogem de guardar dado de saúde**: eles vão chamar uma camada especializada por MCP.
3. **"Pergunta antes de agir" virou padrão.** A prévia com confirmação que o Ciclo já faz é argumento de venda.

Saúde dentro das IAs:
- O ChatGPT Health (07/01/2026; todos os usuários dos EUA desde 23/07) e o Claude for Healthcare (jan/2026, beta) leem Apple Health, Health Connect e prontuários.
- Ambos são **só leitura e só nos EUA**.

**Previsões para 2027:**
- Gartner: gasto com agentes de consumidor indo de US$ 26,9 mi (2026) para **US$ 17,7 bi (2027)** e US$ 51,8 bi (2030) `[incerto: fonte secundária]`.
- Gartner (jun/2025): **mais de 40% dos projetos de IA agêntica cancelados até o fim de 2027**, por custo, valor incerto e risco. Confiança e governança decidem quem fica.
- Rock Health: US$ 11,1 bi em saúde digital até o 3º tri de 2026 (US$ 14,8 bi projetados). **Obesidade e saúde mental** lideram, e 64% das startups de obesidade vendem direto ao consumidor. A "IA" deixou de ser categoria e virou parte de tudo: o diferencial é **domínio e fluxo de trabalho**.

---

## 5. Oportunidades fora do radar (ranqueadas)

| # | Oportunidade | Evidência | Encaixe no app | Esforço | Risco |
|---|---|---|---|---|---|
| 1 | **Companion de GLP-1 em pt-BR**: proteína por massa magra, treino de força, cintura, registro de dose e efeito colateral | Patente da semaglutida **caiu em 20/03/2026**. Ozivy (EMS) a partir de R$ 452; genéricos EMS (17/08) e Germed (24/08); Ozempic cerca de R$ 975. Lá fora: Noom (grátis desde jun/2026), Bild Health (out/2026), Myo, Phaze, Shotsy | Já tem treino, comida, medidas e dor. Falta a dose e a meta de proteína | M | CFM: **nunca** sugerir ou ajustar dose. CFN: meta como referência. LGPD |
| 2 | **Conector nos diretórios do Claude e do ChatGPT** | A Function já faz; os agentes evitam guardar dado de saúde | Já é MCP com OAuth. Falta: marcar cada ferramenta como leitura ou destrutiva, privacidade, conta de teste | M | Revisão dos diretórios |
| 3 | **Contexto portátil entre IAs** ("leve o seu contexto de saúde para qualquer agente") | O Muse aceita memória de terceiros via MCP | `ciclo_memoria_*` e `ciclo_contexto` existem; falta um perfil exportável | **P** | Sensível, sob controle do dono |
| 4 | **Relatório para o profissional** (PDF para nutricionista, médico e personal) | Rock Health: vantagem no fluxo de trabalho; CONFEF e CFN pedem registro | Dados prontos; falta o gerador | **P** | Baixo (dado, não prescrição) |
| 5 | **Importar exames e o Meu SUS por PDF** | Function e Superpower mostram a demanda. O RNDS **não tem API pública** (Decreto 12.560/2025; 60 mi de usuários, 9,6 mi ativos por mês) | A parte de exames existe; falta o extrator e a série no tempo | M | O resumo não é diagnóstico |
| 6 | **Health Connect (Android)**: sono, passos e peso | O Brasil é Android; o Claude usa o Health Connect nos EUA | Alimenta sono e treino sem digitar | M | Um PWA provavelmente precisa de um app de casca `[incerto]` |
| 7 | **Agente proativo no WhatsApp**: lembrete, "comeu o quê?", voz | A Meta proibiu IA de propósito geral na API (15/01/2026); **o Brasil virou exceção** pela intervenção do CADE. Uma tarefa específica é permitida de qualquer forma | O MCP tem tudo; falta o gatilho e o canal | M | Tarifa por mensagem em disputa; consentimento |
| 8 | **Cobrança por uso de agente** (x402) | Imatura e concentrada | Camada de preço no Worker | G | Cripto e pagamentos. Preferir Pix |

**Ordem sugerida:**
- **3 e 4** são baratos.
- **2** dá distribuição.
- **1** é o maior mercado.
- **5 e 6** vêm depois.
- **8** só se o mercado provar.

**Descartado:** sensor contínuo de glicose para quem não é diabético. Há hype (Stelo, Lingo), mas uma revisão do JAMA IM de 2026 não achou benefício.

---

## 6. Como ser "agent-native"

**1. O agente escolhe pela descrição, não pela marca.**
- A marca é para gente.
- Cada ferramenta diz verbo + objeto, quando usar e quando **não** usar. O contrato atual do MCP do Ciclo já faz isso ("comi X" → `comida_registrar`).
- O nome vira prefixo das ferramentas (`<marca>_planejar_dia`): curto, minúsculo, sem acento e único numa lista de conectores.

**2. Diretório do Claude.**
- Exige plano pago.
- Pede MCP remoto em Streamable HTTP, OAuth 2.0 com cadastro dinâmico de cliente, `title` e as marcas `readOnlyHint` e `destructiveHint` por ferramenta, URL de privacidade, documentação, suporte, ícone e uma conta de teste com dados.
- Servidores locais (MCPB) deixaram de ser aceitos em nov/2026.

**3. Diretório do ChatGPT (agora "Plugins Directory").**
- Verificação da organização e `/.well-known/openai-apps-challenge`.
- As 3 marcas (leitura, destrutiva, mundo aberto) conferidas contra o comportamento real.
- 5 casos positivos e 3 negativos, vídeo e conta de teste sem MFA.

**4. Registro oficial de MCP** (`server.json`) e um **`llms.txt`**: baratos. A2A fica opcional `[incerto]`. Não achamos diretório documentado para Gemini, Muse e Grok `[incerto]`.

**5. Confiança como produto.** Prévia e confirmação em toda escrita destrutiva, log sem dado pessoal, LGPD art. 11 (consentimento específico e minimização). É isso que separa quem fica dos 40% cancelados.

---

## 7. Foco de negócio para "evoluir junto" (síntese)

1. **Ser a camada, não o agente.**
   - Os agentes mudam a cada trimestre (Muse, Duet, dots, Grok Bot) e vão continuar mudando.
   - O app não compete com eles. É **a fonte confiável de dados e ações do corpo e da rotina** que todos chamam.
   - Cada agente novo é um **adaptador** (MCP hoje; A2A ou outro amanhã), não uma reescrita.
2. **O núcleo é estável e os adaptadores são finos.**
   - A regra de domínio fica no `packages/core`, puro e testado: volume, semana flexível, 2× por músculo, comida.
   - Isso não muda com a IA da moda.
   - O que muda (protocolo, canal, provedor) fica nas bordas: Worker, MCP, WhatsApp, Health Connect.
   - É o que torna o produto **manutenível**.
3. **Um contrato versionado para agentes.** O contrato do MCP já tem versão (v1.6.0). Tratar as descrições das ferramentas como API pública: mudanças compatíveis, testes de "qual ferramenta o agente escolhe" e changelog.
4. **Confiança é o diferencial que não se copia rápido.** Prévia e confirmação, LGPD, nada de prescrição, dado sob controle do dono. A camada MCP se copia; o **histórico acumulado + as regras de domínio + a confiança** não.
5. **Brasil primeiro, com janela de 2027.** pt-BR, Pix, WhatsApp, Android e Health Connect, e GLP-1 genérico. Os agentes dos EUA chegam depois e vão precisar de um conector local.
6. **Distribuição por diretórios.** Entrar no diretório do Claude e no do ChatGPT custa pouco e coloca o app onde os agentes procuram.
7. **Cobrar o humano, de forma simples:** Pro por Pix, IA gerenciada opcional, vitalício só no piloto.

---

## 8. Nome: rodadas, critérios e resultados

### 8.1 Critérios que se firmaram
- Bilíngue (EN/PT) e fácil de falar no Brasil.
- **Moderno e tech** (07/12): não abstrato, não latim, não palavra portuguesa "bonita".
- Clean, Apple/Silicon Valley.
- Serve de prefixo de ferramenta para agentes.
- Sem app de saúde, fitness ou dieta com o mesmo nome.
- Registrável no INPI (classes 9, 41, 42 e 44).
- Domínio viável. O nome e o endereço podem diferir, como linear.app e diabrowser.com.

### 8.2 Rodadas
| Rodada | Nomes | Resultado |
|---|---|---|
| 0, docs/14 | Ciclo, Cicla, Série, Carga, Pulso, Ritmo | Recomendação antiga: manter Ciclo no piloto |
| 1, palavras PT | Prumo, Cerne, Brio, Tono, Fibra, Corre, Compasso, Cadência, Feito, Liga, Rumo, Fôlego, Norte, Nexo, Trama, Eixo, Ritmo, Pulso, Garra, Âmago, Vigor, Hoje, Forma, Rito, Zelo, Tino, Lida, Mova, Siga, Bora, Fio, Dobra, Rotia, Jeito, Atina, Corpia, Feitio, Esteio, Teor | **Recusada** ("péssimos"). Palavra comum tem os domínios registrados |
| 2, bilíngue | **Soma**, Corpus, Bios, Vital, Tandem, Habitat, Kora, Twin, Sou, Ritual | O dono gostou de **Soma**. Descartado: há pelo menos 8 apps de saúde e fitness "Soma" e um "grupo famoso" com o nome |
| 3, pronome | **meOS**, myOS, **Myo**, usoma, wesoma, mysoma, oursoma | O dono gostou de meOS, Myo e myOS. **Todos têm conflito** (8.3) |
| 4, "artesanal" | ipse, selv, mea, selfa, própria, mesmo | **Recusada** ("abstrato"). Pediu algo **mais moderno e tech** |
| 5, tech | seção 8.5 | Em avaliação |

### 8.3 Conflitos encontrados
| Nome | Conflito |
|---|---|
| Ciclo | Pelo menos 3 apps de **calendário menstrual** "Ciclo" no Google Play. .com.br, .app.br, .com e .app estão registrados |
| Rumo | "Rumo: Saúde, Dieta e Treino" (IA + check-in semanal). Rumo S.A. (ferrovia) |
| Nexo | "Nexo – Organização Pessoal" (tarefas, hábitos, treino e dieta) |
| Vigor | Vários apps de treino BR com IA |
| Pulso / Ritmo | "PULSO – Workout Tracker" e outro "Pulso" de treino |
| Corre | "Corre Bem Plus" (corrida e dieta) |
| Soma | "Soma: AI Gym & Calorie Tracker" (4,8★), "Soma Health" (coach de IA com wearables), "Soma Pulse", soma-health.co e mais 4 |
| Rotia | App de flashcards; ROTIA, empresa BR de automação |
| **meOS** | **meos.ai**: "personal AI Operating System" com agentes, US$ 20/mês, BYOK. **Meos Labs** (getmeos.com): memória pessoal com IA |
| **myOS** | **MYOS Training**: "The Operating System for Human Performance" (treino, nutrição e recuperação). myOS: tarefas, hábitos e treinos |
| **Myo** | **App Myo de GLP-1** com composição corporal |
| Sufixo "OS" | Saturado em 2026: JamesOS, MoneyOS, HealthOS, myos.cloud |

### 8.4 Domínios consultados (RDAP, 06–07/12/2026)
Só os **livres** aparecem; o resto estava registrado. Nenhuma palavra simples testada tinha os 4 domínios livres.
- **.app:** dobra, rotia, corpia, ciclia, usecerne, meutono, usedobra, wesoma, usoma, oursoma, eusoma, somaeu, meusoma, ipse, getmeos, usemeos, meoshq
- **.com:** usedobra, meutono, somaeu, meoshq
- **.com.br:** usedobra, meutono, mysoma, usoma, meos, eusoma, somaeu, oursoma, getmeos, usemeos, getmyo, meoshq, selfa
- **.app.br:** cicla, tono, tonus, impeto, tonica, atina, jeito, esteio, feitio, teor, sinto, usedobra, rotia, corpia, ciclia, toneo, tonia, habitia, usecerne, meutono, tandem, somahealth, usesoma, getsoma, corpushealth, meusoma, mysoma, wesoma, usoma, meos, myo, eusoma, somaeu, oursoma, myos, usos, mea, ipse, selv, mybo, mebo, meum, getmeos, usemeos, getmyo, meoshq, propria, ownly, mesmo, selfa
- **Outros:** meos.health, meos.so, myo.so

### 8.5 Rodada 5 (tech)
Padrões testados: **composto em inglês** (corpo/vida + termo de infraestrutura: base, node, port, sync), **verbo sem vogal** (Treinr) e **sufixo de IA** (Rotinai).

| Nome | Ideia | Domínios livres (07/12) | Conflito achado |
|---|---|---|---|
| **Bodynode** | O seu corpo como um "nó" na rede dos agentes | **bodynode.com.br, .app.br, .app** | Nenhum |
| **Treinr** | Treino em formato tech (Tumblr, Flickr) | **treinr.com.br, .app.br, .app** | Não checado. Foca só em treino, mais estreito que o escopo M1 |
| **Rotinai** | Rotina + AI (lê-se "ro-ti-NAI") | rotinai.app, .app.br | Não checado |
| **Routyn** | Routine, em grafia tech | routyn.com.br, .app.br | Não checado |
| Bodyport | A "porta" do corpo para os agentes | .com.br, .app.br, .app | **Bodyport (YC, balança cardíaca com liberação do FDA)**: descartar |
| Bodybase | O banco de dados do seu corpo | .app, .app.br | **BodyBase** (app de reserva do bsport, projeto open source de dados de saúde, app de calistenia): descartar |
| Bodysync, Fitbase, Kinetiq, Lifebase, Vitabase | — | só .app.br | Não checado |
| Kora, Vitalink, Vitasync | — | nenhum | — |

Rodada 5 **recusada** (07/12): o dono quer **poucas letras, abstrato + moderno, no estilo myo e meos**.

### 8.6 Rodada 6: curtos inventados (estilo myo e meos)
Testados 36 nomes de 3 a 5 letras. Domínios livres por nome:

| Nome | Livres | Conflito (busca rápida) |
|---|---|---|
| **eumy** | .com.br, .app.br, .app | Nenhum |
| **imyo** | .com.br, .app.br, .app | Nenhum |
| **myen** | .com.br, .app.br, .app | Nenhum |
| myko | .com.br, .app.br | Nenhum |
| somy | .com.br, .app.br | Nenhum |
| emyo | .app, .app.br | Não checado |
| usmo, mevu | .com.br, .app.br | Não checado |
| ~~eumo~~ | .com.br, .app.br, .app | App japonês de moeda comunitária (eumo Corp.) |
| ~~amyo~~ | .com.br, .app.br | App de casais (amyo.it) |
| ~~vymo~~ | .com.br, .app.br | Vymo, app empresarial de vendas (mais de 1 mi de downloads) |
| meya, myra, myla, meyo, miyo, movy, myvo, nyo, zyo, lyo, byo, koro, vyda, wemo, omyo, kymo, yumo | só .app.br | — |
| mevo, mivo, ryo, vyo, vyta, meyu, nuvo | nenhum | — |

O dono escolheu o **myko** como o melhor da rodada, mas disse que "perdeu o health e fit". **O myko tem conflito médio:** o app de casa conectada da Kingfisher ("Myko – My Connected Home", mais de 10 mil downloads), o getmyko.com (app de sustentabilidade com categoria saúde), o MYKO (produto de detox) e o MYOKORE (app de fitness da Sutra).

### 8.7 Rodada 7: estrutura do myko + raiz de saúde e fitness
| Nome | Raiz | Livres | Conflito |
|---|---|---|---|
| **mykor** | my + **core** / corpo | **.com.br, .app.br, .app** | Nenhum |
| **myfyt** | my + **fit** | **.com.br, .app.br, .app** | Perto de "mYfit" (agenda de academia) e "Myofit" |
| **myton** | my + **tônus** | **.com.br, .app.br, .app** | MyTonWallet (cripto) |
| **myvit** | my + **vita** | .com.br, .app.br | Nenhum |
| **vitko** | **vita** + ko | .com.br, .app.br | Nenhum |
| **fitko** | **fit** + ko | .com.br, .app.br | Nenhum |
| **welko** | **well** + ko | .com.br, .app.br | Não checado |
| ~~myhale~~ | my + hale | 3 livres | MyHALE (app de táxi, Áustria) |
| fiko, vyko, mykin, myrep, myflex, myvia, korvy | — | só .app.br | — |

### 8.8 Rodada 8: arquitetura "Nome + descritor" (ideia do dono, 07/12)
> "e algo tipo myko wellness ou myo fit myko health que agente use de nome e use só o myko de sub... pense mais assim e traga tanto nomes normais como diferente"

**Modelo:** o nome completo leva um descritor ("Myko Health"). O curto ("myko") vira o ícone do app, o @ das redes e o prefixo das ferramentas para agentes (`myko_planejar_dia`). O descritor também **separa a marca no INPI** (classes 9, 42 e 44) de homônimos de outros setores.

| Nome completo | Curto | .com | .com.br | .app | .app.br | Conflito |
|---|---|---|---|---|---|---|
| **Myko Health** | myko | ocupado | livre | livre | livre | O "MYKO" de café, ervas e roupa fitness está em classes de produto (5, 30, 25), não de software `[incerto, conferir no INPI]` |
| **Myko Fit** | myko | **livre** | livre | livre | livre | MYKO Collective (roupa fitness): mesmo público, outra classe |
| **Myko Wellness** (`mykowell`) | myko | **livre** | livre | livre | livre | idem |
| Myko Labs | myko | ocupado | livre | livre | livre | — |
| **Mykor Health** | mykor | ocupado | livre | livre | livre | Nenhum |
| **Vitko Health** | vitko | **livre** | livre | livre | livre | Nenhum |
| **Eumy Health** | eumy | **livre** | livre | livre | livre | Nenhum |
| ~~Myo Health / Myo Fit~~ | myo | ocupado | livre | livre | livre | **Saturado:** MyO (BR, treino), MyoFit (Trainerize), Myo Workout (IA), MYO Stay Healthy, meetmyo |
| **Prumo Health** | prumo | **livre** | livre | livre | livre | Prumo Logística (outro setor) |
| **Rotina Health** | rotina | **livre** | livre | livre | livre | Palavra comum, marca fraca |
| Cerne Health | cerne | ocupado | livre | livre | livre | Nenhum |
| Eixo Health | eixo | ocupado | livre | livre | livre | Nenhum |
| Ritmo Health | ritmo | ocupado | livre | livre | livre | "Ritmo" de treino já existe |
| Fôlego Fit | folego | **livre** | ocupado | livre | livre | Nenhum |
| Corpo Health | corpo | ocupado | livre | ocupado | livre | — |

### 8.9 Decisão (provisória em 07/12, aprovada em 21/12)
> "myko health por enquuanto, deixe registrado e abra o pr, junro com os docs e a pesquisa. esse deixe ccomo a revisar de pr aberto para decidir o nome mesmo e se vai casar com a identidade visual apple liquid glass que estou pensando..."

**Myko Health**:
- **Nome completo:** Myko Health.
- **Nome curto:** `myko`, usado no ícone, no @ e no prefixo das ferramentas MCP (`myko_*`).
- **Domínios sugeridos:** mykohealth.app (principal) e mykohealth.com.br (Brasil), ambos livres em 07/12. Defesa: mykofit.com, livre. O mykohealth.com está registrado.
- **Submarcas possíveis:** Myko Fit, Myko Food, Myko Pro (fase B2B2C).
- **Aprovado em 21/12/2026** ("o nome está aprovado"). Ainda conferir antes de comprar domínio:
  - INPI;
  - lojas;
  - redes;
  - se casa com o Liquid Glass (no `14-piloto-demo-50.md` §6.1, o vidro fica **só** na barra de navegação e no topo do sheet, nunca no conteúdo).
- **Nada no código muda agora:** o app continua "Ciclo" até a decisão final.

---

## 9. Registradores
| Item | Resultado |
|---|---|
| Cloudflare Registrar | Mais de 430 TLDs, preço de custo. Preços via sites de terceiros `[incerto]`: **.com US$ 11,17**; **.app US$ 8,20 no 1º ano e US$ 14,20 depois**; .dev US$ 8,20 e 12,20; .co US$ 30; .io US$ 32 e 50; .ai US$ 80/ano com mínimo de 2 anos |
| Cloudflare e .br | **Não vende .com.br nem .app.br.** Caminho: registrar no Registro.br e apontar o DNS para a Cloudflare (a zona precisa estar ativa antes, senão dá "Pesquisa recusada") |
| Registro.br .com.br | **R$ 40/ano** (R$ 76 por 2 anos). CPF ou CNPJ |
| Registro.br .app.br | **Existe** (categoria Aplicativos, cerca de 41 mil domínios em set/2026). Provavelmente R$ 40 `[incerto]` |
| RDAP | `https://rdap.registro.br/domain/<nome>`: 404 = livre. Para .com, `rdap.verisign.com`; para .app, `pubapi.registry.google/rdap` |
| .app | O TLD está na lista de **HSTS preload** (só HTTPS). Sem problema na Cloudflare |
| INPI | **Não consultado** (exige sessão). A busca de anterioridade nas classes 9, 41, 42 e 44 é **obrigatória antes de registrar** |

---

## 10. Riscos regulatórios
- **CONFEF:** a prescrição de treino é de profissional com CREF. A IA é a ferramenta **do próprio usuário**, com aviso de que não é prescrição. O B2B2C leva o profissional para dentro (2ª fase). Resolução 402/2022 `[incerto]`.
- **CFN:** o plano alimentar é ato de nutricionista. Posicionar como **registro e estimativa**.
- **CFM e GLP-1:** nunca prescrever nem ajustar dose.
- **LGPD:** dado de saúde é sensível (art. 5º II e art. 11). Consentimento específico, minimização, direitos do titular e encarregado. No BYOK e no MCP, o dado vai para a IA que **o próprio usuário** autorizou.
- **Termos de API:** o Strava proíbe repassar os dados dele para IA. Conferir os termos do Gemini, da OpenAI e da Anthropic para BYOK no cliente (há uma pergunta aberta no fórum do Google).

---

## 11. Em aberto
1. **Confirmar Myko Health** (§8.9). Falta:
   - busca nas lojas, uma a uma;
   - INPI nas classes 9, 41, 42 e 44;
   - @ nas redes;
   - teste com a identidade visual Apple / Liquid Glass: logo e ícone em vidro, wordmark "myko" na fonte do sistema, claro e escuro.
2. Quais oportunidades da seção 5 entram no roadmap. Sugestão: 3, 4 e 2 logo depois do piloto; 1 como frente própria.
3. Plano de submissão aos diretórios do Claude e do ChatGPT (o que falta no MCP atual).
4. Atualizar `14-piloto-demo-50.md` §6.2 quando o nome for decidido.

---

## 12. Fontes
**Mercado e preços**
- https://www.sensai.fit/blog/fitness-app-pricing-free-tier-comparison
- https://www.sensai.fit/blog/hevy-review-2026
- https://gymgod.app/blog/macrofactor-workouts-review
- https://alphaprogression.com/en/blog/best-strength-training-apps
- https://contacal.com/comparacao
- https://apps.apple.com/br/app/tecnonutri-encontre-sua-dieta/id574794938
- https://welltrainer.com.br/tecnofit-personal-ou-mfit-qual-escolher/
- https://www.treinoai.com.br/academy/blog/melhor-app-para-personal-trainer-2026

**MCP e BYOK**
- https://appsforstrava.com/mcp
- https://github.com/chrisdoc/hevy-mcp
- https://www.athletedata.health/guides/hevy-mcp-server
- https://aim-journal.com/guides/en/connect-workout-tracker-mcp/
- https://glama.ai/mcp/categories/fitness-tracking
- https://glama.ai/mcp/categories/health-and-wellness
- https://www.fitcoin.co/articles/fitness-apps-with-mcp
- https://github.com/byob-fit/BYOB-fit
- https://kaizenfit.app/pricing
- https://discuss.ai.google.dev/t/clarification-on-gemini-api-additional-terms-for-an-18-client-side-byok-fitness-app/207210

**Brasil**
- https://www.bloomberglinea.com.br/negocios/panobianco-supera-smart-fit-em-novas-academias-e-avanca-em-cidades-menores-diz-citi/
- https://blog.sistemapacto.com.br/mercado-fitness-latino-americano-brasil-2026/
- https://macmagazine.com.br/post/2026/01/22/sensor-tower-mercado-de-apps-mobile-cresceu-e-bateu-recorde-em-2025/
- https://sahha.ai/blog/health-fitness-app-market-2026/
- https://jornaldebrasilia.com.br/noticias/saude/anvisa-aprova-primeiro-generico-de-semaglutida-do-pais/
- https://exame.com/tecnologia/faltam-10-dias-para-o-fim-da-patente-do-ozempic-conheca-os-genericos-e-quanto-vao-custar/
- https://www.conass.org.br/wp-content/uploads/2026/02/Mesa-02-Federalizacao-da-RNDS-Acesso-Estrategico-aos-Dados-em-Saude-Ana-Estela-Haddad.pdf
- https://techcrunch.com/2026/01/15/after-italy-whatsapp-excludes-brazil-from-rival-chatbot-ban
- https://www.pymnts.com/cpi-posts/brazils-cade-halts-whatsapp-ai-policy-and-opens-antitrust-probe/

**Agentes e saúde nas IAs**
- https://about.fb.com/news/2026/09/introducing-muse-personal-ai-agent/
- https://techcrunch.com/2026/09/08/meta-debuts-its-muse-ai-agent-will-consumers-trust-it/
- https://www.socialmediatoday.com/news/metas-muse-ai-collects-private-user-data/832084/
- https://techcrunch.com/2026/09/29/openai-launches-dots-its-bubbly-agentic-avatar/
- https://tokenrip.com/blog/personal-ai-agents-compared
- https://wetheflywheel.com/en/ai-assistants/
- https://excellentprompts.substack.com/p/which-ai-agent-do-you-need
- https://www.spikeapi.com/blog/chatgpt-health-claude-healthcare-2026
- https://www.macrumors.com/2026/01/07/openai-chatgpt-health-apple-health-integration/
- https://hitconsultant.net/2026/08/18/function-launches-secure-health-data-connector-chatgpt-claude-perplexity/

**Tendências e previsões**
- https://hitconsultant.net/2026/10/12/rock-health-q3-2026-market-update-fifteen-years-digital-health-venture-funding-deployable-value/
- https://techcrunch.com/2026/03/02/myfitnesspal-has-acquired-cal-ai-the-viral-calorie-app-built-by-teens/
- https://sacra.com/c/oura/
- https://www.fiercehealthcare.com/health-tech/function-health-lands-450m-growth-financing-scale-tech-enabled-preventive-health
- https://www.globenewswire.com/news-release/2026/06/24/3316992/0/en/noom-launches-free-version-of-its-powerful-glp-1-companion-empowering-providers-with-a-research-backed-tool-to-support-weight-loss-that-lasts.html
- https://www.prnewswire.com/news-releases/bild-health-launches-app-to-help-people-on-glp-1s-keep-and-build-muscle-while-they-lose-weight-302919612.html
- https://sahha.ai/blog/otc-cgm-stelo-vs-lingo/
- https://softwarestrategiesblog.com/2026/08/05/gartner-5-95-trillion-ai-forecast-chatbot-era-2027-deadline/
- https://www.gartner.com/en/newsroom/press-releases/2025-06-25-gartner-predicts-over-40-percent-of-agentic-ai-projects-will-be-canceled-by-end-of-2027
- https://www.himssconference.com/blog/healthtech-investment-trends-for-2027-bigger-checks-a-divided-market/

**Diretórios e cobrança por agente**
- https://sunpeak.ai/blogs/claude-connector-directory-submission/
- https://invokary.com/platforms/chatgpt
- https://systemprompt.io/guides/monetize-mcp-server-x402
- https://mcpize.com/blog/x402-pay-per-call-live

**Conflitos de nome**
- https://play.google.com/store/apps/details?id=com.cicloapp.saude
- https://play.google.com/store/apps/details?id=com.br.ciclomenstrualbr
- https://play.google.com/store/apps/details?id=com.bussoladigital.rumo
- https://apps.apple.com/pt/app/nexo-organiza%C3%A7%C3%A3o-pessoal/id6826490235
- https://play.google.com/store/apps/details?id=com.ecosistema.pulso
- https://play.google.com/store/apps/details?id=com.cleverson.vigorapp
- https://correbem.com.br/
- https://play.google.com/store/apps/details?id=com.krisroberts.soma&hl=en_US
- https://apps.apple.com/us/app/soma-health/id6793243073
- https://www.soma-health.co/
- https://play.google.com/store/apps/details?id=com.chalkbox.rotia&hl=pt
- https://meos.ai/
- https://bsky.app/profile/getmeos.com
- https://play.google.com/store/apps/details?id=com.trainmyos&hl=en_US
- https://play.google.com/store/apps/details?id=com.ganganikhil.myos
- https://apps.apple.com/cz/app/mesos/id6757556492

**Registradores**
- https://www.cloudflare.com/products/registrar/
- https://tld-list.com/registrars/cloudflare
- https://community.cloudflare.com/t/support-com-br-tld/741785
- https://www.nic.br/noticia/na-midia/setor-de-tecnologia-e-profissionais-liberais-ganham-novas-extensoes-de-dominio-br/
- https://www.registry.google/domains/app/
