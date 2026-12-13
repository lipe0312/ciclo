# D-04 · Diário: check-in, checkout, recap, calendário e exames

> Issue #453 · zona `design` · Status: **rodada 1, aguardando o dono (4 pontos em §2)**. Este PR só tem documento e prints. O preview interativo fica fora do repositório (`myko-design-preview/d04-diario/`, arquivo único em `publicar/index.html`), publicado como artifact privado: https://claude.ai/artifact/PDb45UGgJ9LQ5jUwAWk41V. Todos os dados do preview são fictícios. O desenho daqui vence os padrões listados na #434.

## Padrões herdados

D-01 (Reishi padrão, pílula, vidro só na camada de controle, `data-destaque` no claro), D-02 (Padrões aprovados, §3.1 Sono, §3.2 Sólido arredondado, §11, §12.1, §13), D-03 (§2.6 Desfazer por 5 s, §3 campo de 16 px e ≤ 3 sugestões, §5 linha "Diário"). Erro, vazio, carregando e offline no padrão da #452 (`lib/aviso`). **Antes da #452 entrar:** a #434 reutiliza o padrão que já existe (`apps/web/src/lib/estado`) com o visual novo e lista no PR o que migra para `lib/aviso` depois; não cria padrão próprio.

## 1. O que muda

| Parte | Hoje | Novo |
|---|---|---|
| 1.1 Cabeçalho | título + botões Evolução e Exames | título, ícone do calendário (abre a sheet de 30 dias) e ícone de Evolução; Exames vira linha no cartão de saúde |
| 1.2 Check-in | `Seg` antigos, peso e nota | 5 segmentados de 44 px com ícone Lucide no rótulo (sono, energia, **dor muscular 0/1/2**, estresse, comida ontem), "Ver a conversa de ontem" sob "Comida ontem", peso (campo 16 px), nota com microfone; progresso "3 de 5"; "Falta: …" como Dica de atenção; Salvar 56 px |
| 1.3 Check-in salvo | cartão continua aberto | ver §2.2; ícone de estado troca tracejado → check (crossfade) |
| 1.4 Checkout | lista longa | 3 grupos (Corpo, Hábitos, Como foi); cardio numa linha que abre sheet (6 tipos, stepper de minutos, passos); água em stepper de 0,25 L com "Usar a média" **e digitação direta** (tocar no valor abre o campo decimal de 16 px, ex.: 1,3 L; 0 a 10 L, como hoje); álcool sim/não e "Registrar quantidade" abre a sheet de bebida que grava na Comida; fumo com stepper "Quantos?"; humor em 5; "Preenchido pelo Chat · confira" como alerta |
| 1.5 Recap | telas próprias | faixa no topo do Diário ("Recap do fim de semana · 2 dias em branco", Fazer, Mais tarde) que cresce até a tela do recap; 4 passos com barra de progresso, cada passo entra por máscara; **Comida que faltou** é lista (mídia + título + descrição + ação) e "Contar" abre a **conversa daquele dia na Comida** (ontem por padrão) com o texto começado; "Não comi" e "Não lembro" na própria linha; "Voltar ao recap" aparece depois do registro e a linha fica marcada |
| 1.6 Calendário | cartão de 7/30 dias | ver §2.1; mesmas 2 marcas por dia, tracejado = em branco, "C" = Chat |
| 1.7 Saúde | 6 números | gráfico de sono Sólido (7 colunas, meta 8 h, rótulo só na maior noite, média no título, balão ao tocar, tabela alternativa) + linhas de hábitos + alerta de manutenção + linha Exames |
| 1.8 Exames | lista e formulário | linhas com estado (analisado · aguardando o Chat); detalhe numa sheet que cresce da linha (marcadores com dentro/fora, "O que muda no plano", "não é diagnóstico", Apagar com 2º toque em 3 s); estado **"texto apagado"** quando passam 7 dias sem análise, com a explicação ("7 dias sem análise: o texto foi apagado e nada foi analisado") e a ação "Enviar de novo" que abre o Novo exame; "Novo exame" (único `.pri`) abre sheet: colar ou PDF, leitura no aparelho, prévia "Confira antes de enviar" com linhas fora e aviso de nome. Prazo: o texto bruto do laudo fica no servidor no máximo 7 dias (apagado após a análise ou ao expirar); fica só o resumo estruturado |
| 1.9 Computador | grade 2 colunas | registros à esquerda, calendário de 30 dias + sono + saúde à direita, cada coluna rola sozinha; Exames em lista e detalhe; recap e Comida centrados até 760 px |

## 2. Para o dono decidir

### 2.1 Calendário
| | Opção | Prós | Contras |
|---|---|---|---|
| **A (recomendada)** | Faixa de 7 dias no topo + 30 dias numa sheet que cresce do ícone | Dia em branco na primeira tela; tocar o dia troca check-in e checkout | Uma linha a mais acima do check-in |
| B | Cartão no fim, como hoje | Topo só com o check-in | O buraco da semana fica escondido |

### 2.2 Check-in salvo
| | Opção | Prós | Contras |
|---|---|---|---|
| **A (recomendada)** | Recolhe numa linha: prontidão, conselho, resumo e "Editar" | Checkout sobe 5 linhas | Corrigir pede 1 toque |
| B | Fica aberto com "Atualizar check-in" | Corrige direto | Tela longa o dia todo |

### 2.3 Checkout
| | Opção | Prós | Contras |
|---|---|---|---|
| **A (recomendada)** | 3 grupos abertos | Tudo visível, nada esquecido | Mais rolagem |
| B | Só "Corpo" aberto; Hábitos e Como foi recolhidos com resumo | Menos escolhas por vez (Hick) | Álcool atrás de um toque |

### 2.4 "Vai treinar hoje?"
| | Opção | Prós | Contras |
|---|---|---|---|
| **A (recomendada)** | Cartão no Diário depois do check-in de hoje, com "Começar" como `.pri` | Um passo a menos de manhã | Muda o fluxo atual do Hoje |
| B | Tela própria, como hoje (`#diario/treinar`) | Fluxo já conhecido | Uma tela a mais |

## 3. Paridade (nenhuma função sai)

| Função de hoje (`screens/diario`) | Onde fica |
|---|---|
| Check-in: sono, energia, dor muscular 0/1/2, estresse, comida ontem, peso 30–250, nota com voz, "Falta: …", prontidão e conselho | §1.2 e §1.3 |
| Check-in e checkout de outro dia | faixa e calendário (§1.6) |
| Checkout: treinou (sessão do dia), motivo 140 com voz, cardio tipo/minutos/passos, água com média, álcool e bebida na Comida, fumo e quantos, cafeína após 16h, humor, nota, "Preenchido pelo Chat" | §1.4 |
| Recap: fim de semana, semana, mês (médias), tudo registrado em 1 toque, sono, álcool e fumo com quantidade, comida que faltou, "Não lembro" vira estimativa, treinos, cardio, "Algo mais?", pular período, mais tarde | §1.5 |
| Calendário 7/30, cobertura, em branco, marca do Chat | §1.6 |
| Saúde da semana e manutenção sugerida; Evolução | §1.7 e §1.1 |
| Exames: PDF no aparelho, filtro de dado pessoal, prévia, enviar/cancelar, nome no texto, status, apagar | §1.8 |
| "Vai treinar hoje?" (sugestão, Começar, Hoje não → Comida, semana coberta) | §2.4 |
| Aviso "Sem conexão" | §4 |

## 4. Estados (padrão da #452)

- **Carregando:** esqueleto com shimmer curto no lugar dos cartões; sem spinner.
- **Vazio:** check-in sempre disponível; faixa toda tracejada; sono e hábitos com Dica "falta" e 1 ação ("Fazer o check-in"); Exames com texto do que o resumo mostra.
- **Erro:** "Não deu para carregar o Diário · Seus registros estão salvos" + "Tentar de novo" + código curto; nada de stack ou JSON.
- **Offline:** faixa de vidro no topo, some sozinha ao voltar; salvar grava no aparelho e o toast diz "sobe quando voltar". A fila offline guarda só check-in e checkout (nunca texto nem PDF de exame: Exames exige conexão), é limpa no logout, e o service worker não cacheia respostas da API.

## 5. As 10 dicas (D-02 §13)

| Dica | Onde |
|---|---|
| 1 Pulsar | Salvar check-in/checkout (cartão e dia da faixa), cardio, bebida, refeição do recap, cartão novo na Comida |
| 2 Cresce do elemento | Sheets de calendário, cardio, bebida, novo exame e exame; recap cresce da faixa; Comida cresce de "Contar" |
| 3 Crossfade | Estado do check-in/checkout, refeição do recap, microfone ↔ ondas, botão da lateral |
| 4 Elástico | Topo e fim da rolagem (toque e roda), alça da sheet (fecha > 110 px) |
| 5 Máscara | Cada passo do recap, grupo do checkout aberto, faixa offline, "Voltar ao recap" |
| 6 Palco | Sheet aberta: fundo 0,94 e brilho 0,72, pílula a 50%; um `.pri` e um `data-destaque` por tela |
| 7 Fitts | Salvar, Próximo, Começar e Novo exame com 56 px no terço de baixo; alvos ≥ 44 px |
| 8 Hick | Segmentados de 3 a 6; checkout em 3 grupos; recap em 4 passos; 6 tipos de cardio |
| 9 Doherty | Salvar otimista com toast e Desfazer no primeiro quadro (medido no painel do preview); o Desfazer volta o valor anterior no servidor (ou tira o item da fila, se ainda não subiu) |
| 10 Háptico | Não se aplica na web |
| + Tema claro ↔ escuro (#417) | Troca revelada em círculo a partir do botão (View Transition) |

## 6. Telas conferidas

390 e 1280 em `docs/design/shots/d04/`: normal, vazio, carregando, erro, recap (comida), Comida de ontem, offline no claro e Exames no claro. Sem estouro horizontal nem erro de console no preview (só o favicon ausente do servidor local). O print `1280-normal.png` foi refeito com o atalho Evolução no cabeçalho do computador (§1.1).

## 7. Escolhas feitas sem perguntar

- Dor em articulação aponta para o mapa de dores (Mais → Dores); no check-in fica só a dor muscular 0/1/2 (D-02 §6).
- "Comida ontem" ganhou o atalho para a conversa da **véspera do dia do check-in** (mesmo destino do recap): no check-in de hoje o rótulo é "Ver a conversa de ontem"; editando o check-in de sábado, abre sexta e o rótulo mostra a data ("Ver a conversa de sex, 11").
- No computador o calendário de 30 dias fica sempre aberto na coluna da direita (no iPhone é sheet).
