# D-03 · Comida: conversa do dia, por refeição, métricas e imagens

> Issue #382 · parte 2 (comida) · zona `design` · Status: **FECHADA na rodada 2 (dezembro de 2026). O dono decidiu os 6 pontos: 1 A, 2 A, 3 C, 4 A, 5 A, 6 A; carboidrato e gordura ficaram para depois e entraram na #573 (decisão nova do dono, 25/12/2026, na tabela abaixo). Nada aberto.** Este PR só tem documento. O preview interativo fica fora do repositório (`myko-design-preview/d03-comida/`, arquivo único em `publicar/index.html`, publicado pelo orquestrador como artifact privado). Todos os dados, alimentos e imagens do preview são fictícios.

## Padrões aprovados (comida)

Lista no mesmo formato da D-02. **A comida está FECHADA**: mudança daqui em diante só por decisão nova do dono, registrada nesta tabela. Vale junto com os padrões da D-01 e da D-02 (seção seguinte).

| Padrão | De onde | Regra curta |
|---|---|---|
| **Registro: A · Conversa do dia** | D-03 rodada 2 (§2.1) | A Comida é a conversa do dia: composer com texto e microfone discreto, a resposta vira cartão de refeição editável; resumo no topo e faixa compacta quando ele sai da tela |
| **Por refeição: A · Anel + 5 colunas** | D-03 rodada 2 (§2.2) | Anel da proteína do dia e 5 colunas (café a ceia) numa linha, valor escrito em cima, "Proteína \| Calorias" troca a métrica; coluna toca e rola até o cartão; ≈ listrado |
| **Imagem da refeição: C · Proporção da proteína** | D-03 rodada 2 (§2.3) | Anel com a parte das calorias da refeição que vem da proteína e o **rótulo sempre escrito** embaixo do total: "**34%** das kcal vêm da proteína". Fórmula: `round(proteína g × 4 ÷ kcal da refeição × 100)`, teto 100, sem kcal → "—" |
| **Meta por refeição: A · Sem meta** | D-03 rodada 2 (§2.4) | A meta é do dia; a coluna mostra a parte da meta do dia |
| **Sugestões: A · Pelo contexto** | D-03 rodada 2 (§2.5) | No máximo 3 chips: refeição da hora, o que falta ("Faltam 80 g: o que como?") e "Não X"; ontem tem as suas |
| **Registrar: A · Regra "Pedir aprovação" + Desfazer** | D-03 rodada 2 (§2.6) | Padrão "Só nas dúvidas": o que está claro entra com Desfazer por 5 s; porção vaga vem como prévia com Registrar e Ajustar |
| **Carboidrato e gordura: aparecem, sem meta** | Decisão do dono, 25/12/2026 (#573; substitui "depois" da rodada 2) | Aparecem por padrão numa linha discreta abaixo da proteína, no cartão da refeição e no resumo do dia ("Carboidrato 42 g · Gordura 3 g"). Sem o valor = "—" (registro antigo, item sem o dado), nunca 0; dia com registro sem o dado diz "incompleto". "Mostrar no resumo do dia → Carboidrato e gordura" esconde a linha nos dois lugares. **Meta personalizada opcional** para cada um, desligada por padrão, em Metas ("Meta de carboidrato", "Meta de gordura"); a proteína continua a única meta padrão. **As calorias não mudam**: o kcal de item, refeição e dia segue vindo da fonte (TACO, rótulo, base pessoal, valor informado), nunca de 4·P + 4·C + 9·G, e a meta de kcal adaptativa fica igual |

### A proporção da proteína (fórmula)

- `% = round(P × 4 × 100 ÷ K)`, com P = proteína da refeição em gramas e K = calorias da refeição (itens + bebidas; se houver ajuste manual, vale o ajuste).
- 4 kcal por grama é o fator de Atwater para proteína (o mesmo usado na TACO). É a forma correta de dizer "quanto da refeição é proteína" sem confundir com o peso do prato (gramas de proteína ÷ gramas de comida não diz nada sobre a dieta).
- Teto de 100% (rótulo de whey pode passar por arredondamento). Sem calorias (K = 0) o anel fica vazio e o rótulo diz "Sem calorias para calcular a proporção". Bebida sem proteína mostra 0% e o anel sem arco.
- Onde aparece: anel de 76 px no cartão com o número no centro (só em 64 px ou mais) e o rótulo escrito embaixo do total, legível sem tocar; nos atalhos (40 px) só o anel, com o nome e as kcal ao lado.
- Referência: a meta do exemplo (150 g e 2.600 kcal) dá 23% no dia. Os ícones de cada alimento nas listas (Alimentos e editor) continuam as formas da A, com o nome escrito ao lado.
- Regra para o core: `propProt({kcal, prot})` em `packages/core`, com teste (0 kcal, bebida, ajuste manual, teto).

## Onde olhar

| Seção do preview | O que mostra |
|---|---|
| Comida no iPhone | Simulador 390 × 844 com o fluxo de verdade e só as escolhas finais: escrever, falar, sugestões, cartão de refeição, editar, Metas e métricas, ontem, Semana e Alimentos. À esquerda, tema, aparência, gráficos, vidro e a lista do que foi decidido |
| Descartadas | As opções que não entraram em cada ponto, com prós e contras (para não reabrir) |
| Imagem da refeição | A proporção da proteína (C) em 6 refeições, com a conta de cada uma; Esporo e Traço recolhidos em "Descartadas" |
| Computador | Duas colunas (conversa + resumo e semana) em 1280 e 1024, lateral retrátil |
| Contraste | As 37 medidas da comida em cada tema e aparência (o mesmo código de `scripts/contraste.mjs`) |

## Padrões herdados

Esta tela não reabre nada da D-01 nem da D-02. Segue:

- **D-01 §6** (`docs/design/decisao-identidade.md`): Myko Health, Reishi padrão e escuro ao abrir, 5 temas (Reishi, Trufa, Lume, Enoki, Musgo), Plus Jakarta Sans + Inter nos números, marca Esporos (avatar da conversa), pílula de vidro com 4 abas + Mais, motor Onda, níveis Alto e Econômico, dica = ícone + texto, só toque.
- **D-02 · Padrões aprovados** (`docs/design/decisao-componentes.md`): gráficos Sólido arredondado (canto de 4 px só na ponta, 2 px de fundo entre segmentos, rótulo seletivo, tabela como alternativa); ícones Lucide; sheets que crescem do elemento tocado; vidro só na camada de controle; molas da Onda em todo toque.
- **D-02 §3** (anel e barras): o anel da proteína do dia é o mesmo componente; a meta é linha tracejada; dia ou refeição pela média aparece listrado com "≈".
- **D-02 §11** (restrições de UI/UX): alvos de 44 px ou mais, 8 px entre alvos, foco visível de 3 px, `prefers-reduced-motion` desliga mola e Onda, nada só por cor, texto de 12 px ou mais.
- **D-02 §12** (computador): lateral retrátil, grade sem espaço vazio, duas colunas que viram uma abaixo de 820 px de conteúdo.
- **D-02 §13** (as 10 dicas): em especial "um foco por vez" (editando, o composer some), "resposta em menos de 100 ms" e "desfazer em vez de confirmar".

## 1. O que muda

A tela de hoje ("O que você comeu?", microfone gigante, formulário com chips de refeição e botão Registrar) vira uma **conversa do dia**:

1. **Composer** fixo acima da pílula: campo de texto com o "+" (atalhos) à esquerda e o **microfone discreto** à direita, que vira "enviar" quando há texto. Falar troca o campo por uma faixa de gravação (ondas + tempo + "pronto"), sem tela cheia.
2. **A resposta vira um cartão de refeição editável**: imagem do prato, refeição e hora, título curto, **kcal e proteína da refeição**, itens com porção e gramas, e a origem como dica (Chat conferiu, ≈ estimativa média, confira a quantidade). O lápis abre a edição dentro do próprio cartão (cresce do cartão).
3. **3 chips de sugestão** acima do composer, no vocabulário Badge/Toggle do shadcn, com as cores do tema: o primeiro em destaque suave, os outros neutros. Nada de brilho, gradiente, ícone de faísca ou "IA" escrita: o avatar é a marca Esporos e a resposta é um cartão, não um balão de texto.
4. **Resumo do dia** no topo: anel da proteína, linha das calorias, "Faltam X g e ~Y kcal" e o bloco **Por refeição** (opção 2). Quando ele sai da tela, uma faixa de vidro compacta (`70/150 g · 892/2.600 kcal`) aparece no topo e volta ao resumo num toque.
5. **Dia | Semana | Alimentos** substituem as seções empilhadas de hoje (registro, painel de 7 dias, base de alimentos). Metas, métricas e ajustes vão para a sheet **Metas e métricas** (botão de sliders no cabeçalho).

## 2. Opções (decididas na rodada 2)

Recomendação da rodada 1 e a escolha do dono em cada ponto. O dono seguiu a recomendação em 1, 2, 4, 5 e 6, e escolheu a **C** no ponto 3 (proporção da proteína, com rótulo explícito).

### 2.1 Como registrar

| | Opção | Prós | Contras |
|---|---|---|---|
| **A (DECIDIDA)** | **Conversa do dia**: o dia é uma conversa; cada mensagem vira cartão | Um gesto só (escrever ou falar); a correção também é conversa ("o arroz eram 2 colheres"); o mesmo motor do Chat (#87) | O dia longo rola; resolvido com a faixa compacta e o toque na refeição do resumo |
| B | **Refeições do dia**: 5 vagas fixas (café a ceia) com cartão ou "+"; o composer continua embaixo | Ver o dia de relance; refeição faltando salta aos olhos | Duas formas de registrar (vaga e composer); menos espaço para a correção conversada |
| C (não desenhada) | Composer numa sheet ("+" abre), sem conversa na tela | Mínima | Esconde o registro, que é a ação principal da tela |

### 2.2 Por refeição (kcal e proteína)

| | Opção | Prós | Contras |
|---|---|---|---|
| **A (DECIDIDA)** | **Anel + colunas por refeição**: 5 colunas numa linha (valor em cima, nome embaixo), "Proteína \| Calorias" troca a métrica | Cabe em 110 px, a conversa aparece já na primeira tela; cada coluna é botão de 71 × 96 px que rola até o cartão; ≈ listrado | Ver as duas métricas juntas pede um toque (os cartões trazem as duas) |
| B | **Barra empilhada**: uma barra do dia dividida por refeição, com legenda | Mostra a parte de cada refeição no total | **Medido:** 5 degraus de um tom não se separam (falha `validateOrdinal`, ΔL < 0,06) em Trufa claro, Lume escuro e claro, Enoki claro e Musgo claro. Só passa alternando 2 tons, o que exige a legenda para ler |

### 2.3 Imagem da refeição

Todas desenhadas **no aparelho**, em SVG, com as cores do tema: prato visto de cima, até 4 porções (formas por tipo de alimento: grão, folha, filé, pão, fruta, líquido) e 1 copo ao lado; bebida sozinha aparece centralizada. Nome do alimento sempre escrito ao lado.

| | Opção | Prós | Contras |
|---|---|---|---|
| A (recomendada na rodada 1, descartada) | **Esporo**: formas cheias nos tons do tema, como a figura Esporo da D-02 | Reconhecível em 76 px; casa com a marca; 2,9 KB gzip | Não é foto: arroz é "nuvem de grãos" |
| B (descartada) | **Traço**: só contorno, uma cor | Mais sóbrio, ótimo no claro | Menos legível em tamanho pequeno |
| **C (DECIDIDA)** | **Proporção da proteína**: anel com a parte das calorias que vem da proteína e rótulo escrito (fórmula na seção Padrões aprovados) | Informação em vez de ilustração; mesmo componente do anel do dia; nada para desenhar por alimento | Não ajuda a reconhecer a refeição pela imagem (o título e os itens fazem isso) |

**Alternativa considerada e não recomendada agora:** imagem gerada por modelo de imagem (estilo clean, a partir do texto). Custa por imagem, demora (segundos, contra < 20 ms do SVG), não funciona offline e envia o que a pessoa comeu (dado de saúde) a mais um operador: exigiria ADR, avaliação do `revisor-lgpd` e cláusula de operador. Fotos de terceiros sem licença ficam fora. Foto do prato tirada pela própria pessoa depende de #385 (visão) e aparece como "em breve" nos atalhos.

### 2.4 Meta por refeição

| | Opção | Prós | Contras |
|---|---|---|---|
| **A (DECIDIDA)** | **Sem meta por refeição**: colunas mostram a parte da meta do dia | Dieta flexível: o que importa é o dia; menos regra | Não diz "seu almoço costuma ter mais" |
| B | **Com meta por refeição**: marca em cada coluna pela distribuição das últimas 2 semanas | Ajuda quem quer proteína bem distribuída | Mais um número; risco de soar como cobrança por refeição |

### 2.5 Sugestões acima do composer

| | Opção | Prós | Contras |
|---|---|---|---|
| **A (DECIDIDA)** | **Pelo contexto**: refeição da hora ("Lanche de sempre"), o que falta ("Faltam 80 g: o que como?") e "Não lanchei"; ontem muda para "Mesmo café de hoje", "Esqueci o lanche" | Cobre registrar, perguntar e marcar "não comi" em 3 chips | Muda ao longo do dia (é o objetivo) |
| B | **Atalhos fixos**: as 3 refeições salvas mais usadas | Previsível | Não ajuda quem não salvou refeição; perde o "o que como?" |

### 2.6 Registrar o que foi dito

| | Opção | Prós | Contras |
|---|---|---|---|
| **A (DECIDIDA)** | **Pela regra "Pedir aprovação"** (Sempre · Só nas dúvidas · Nunca; padrão Só nas dúvidas): o que está claro entra já, com "Desfazer" por 5 s; porção vaga vem como prévia com Registrar e Ajustar | Mantém o ajuste que já existe; menos toques no caso comum | A pessoa precisa confiar no Desfazer |
| B | **Sempre prévia**: todo cartão chega com Registrar | Nada entra sem toque | Um toque a mais em toda refeição |

## 3. Regras da conversa

- Resposta = cartão; texto solto só para perguntas ("o que como?") e para "Não reconheci: registrar assim mesmo?".
- No máximo 3 chips; nunca rolagem horizontal escondendo o terceiro em 390 (o terceiro encolhe o texto ou cai da linha).
- "não X" marca a refeição como "não comi" (conta 0); "Faltando" lista as refeições sem registro com chips "Não comi", como o #115.
- Editando um cartão, composer e sugestões saem (um foco por vez) e o editor vai até a pílula.
- Porção: ½ · 1 · 1½ · 2 ou gramas; ⓘ abre as suposições; ajustar salva a porção pessoal (como `PUT /api/porcao-pessoal`).
- Mudar o texto refaz a estimativa; mudar kcal ou proteína à mão vale como ajuste manual; Apagar pede o segundo toque em 3 s.
- Toda mensagem, item e número passa por `esc()` no app; o preview segue a mesma CSP do app (`script-src 'self'`, sem script inline).

## 4. Metas e métricas (sheet)

Cresce do botão de sliders. Em ordem:

1. Linha de contexto: dieta flexível e modo de registro, com o caminho para Perfil → Comida e registro.
2. **Metas**: proteína em g/kg (stepper, mostra g/dia e peso), calorias com faixa adaptativa (stepper de 50, "Por que mudou?" com o histórico), ritmo de ganho (lento, moderado, rápido, com o alerta de cintura), água (stepper).
3. **Mostrar no resumo**: proteína (sempre), calorias, por refeição, água, carboidrato e gordura (#573: ligado por padrão; desligar esconde a linha no resumo e no cartão).
   **Carboidrato e gordura** (#573, entre Metas e Mostrar no resumo): uma meta personalizada para cada um, desligada por padrão; ligada, abre o campo − valor + em g por dia (carboidrato 20 a 1.000 g, começa em 200; gordura 10 a 400 g, começa em 60). Com meta, o resumo diz "de 250 g" ao lado do valor; sem meta, só o valor.
4. **O que entra na média**: refeições completadas pela média (chips por refeição) e dia sem registro (fora da média ou conta 0).
5. **Pedir aprovação** do que foi dito no Chat: Sempre, Só nas dúvidas, Nunca.

## 5. Paridade com a Comida de hoje

Levantamento de `apps/web/src/screens/comida` e de onde a comida aparece fora dela. **Nenhuma função sai.** Status: **coberta** (desenhada no preview), **readaptada** (mesma função em outro lugar ou forma), **falta desenhar** (fica para a issue de aplicação).

| Função de hoje | Onde fica no novo desenho | Status |
|---|---|---|
| Kicker "Dieta flexível · modo X" | Linha de contexto da sheet Metas e métricas; o cabeçalho mostra o dia | readaptada |
| Link para Evolução (#evolucao/comida) | Botão de gráfico no cabeçalho | coberta |
| Seletor de dia ←/→, calendário nativo, Hoje, até 30 dias | Seletor no cabeçalho (← dia →, toque no dia abre o calendário) | coberta |
| Buscar dias antigos no servidor | Igual (comportamento, sem tela) | readaptada |
| Microfone grande + textarea | Composer com microfone discreto e faixa de gravação | coberta |
| Motores de voz Whisper, navegador e reserva | Os mesmos atrás do microfone do composer | readaptada |
| Estimativa ao vivo | Cartão de prévia (opção 2.6) e estimativa refeita ao editar | coberta |
| Porções #80: gramas, faixa, "≈ estimativa média", "conferir a quantidade", ⓘ suposições | Linhas do cartão e editor (faixa, ⓘ, dica "Confira a quantidade") | coberta |
| Ajustar ½·1·1½·2 ou gramas → porção pessoal | Editor do cartão | coberta |
| "Não reconheci" | Resposta "Não reconheci: registrar assim mesmo?" | coberta |
| Chips de refeição Automático/Café/Almoço/Lanche/Jantar/Ceia (pela hora) | Refeição pela hora no cartão; chips de refeição no editor | coberta |
| Registrar com toast "o Chat confere" | Registro com Desfazer e dica "≈ estimativa média · o Chat confere" | coberta |
| Sheet de bebida (cerveja/vinho/destilado/outra, ml, teor, vezes, kcal, "Registrar como comida") | Bebida reconhecida no texto vira linha do cartão; atalho "Bebida" no "+"; editor com presets e quantidade | coberta |
| Bebida detectada no texto | Igual ("2 cervejas") | coberta |
| Igual ao típico | Atalho "Igual ao típico" no "+" | coberta |
| Salvar como refeição (até 20) | Botão no editor do cartão | coberta |
| Refeições salvas em um toque, Gerenciar/apagar | Atalhos no "+" e sugestão "Lanche de sempre"; Gerenciar no "+" | coberta |
| DiaCard: barras kcal e proteína contra a meta | Resumo: anel da proteína e linha das calorias | coberta |
| Falta: "Faltam X g e ~Y kcal" + 2 sugestões / "Proteína batida" | Dica do resumo e chip "Faltam 80 g: o que como?" que responde com sugestões | coberta |
| Faltando #115: refeições completadas pela média, "ainda sem média", "Não comi" (conta 0) | Item "Faltando" na conversa de ontem com chips "Não comi"; colunas listradas com ≈ | coberta |
| Lista de registros com origem (via Chat hh:mm ≈, Chat conferiu com confiança, estimativa do aparelho) | Dica de origem no pé de cada cartão | coberta |
| Editar registro: texto, refeição, kcal, proteína, Apagar com 3 s | Editor dentro do cartão | coberta |
| Base de alimentos: seus alimentos (usos ×) + 30 comuns | Aba Alimentos (duas colunas no computador) | coberta |
| Ajustar alimento: nome, g por unidade, kcal/prot/carb/gord, outras unidades, Voltar para a TACO | Sheet "Ajustar" que cresce da linha | coberta (campos de outras unidades: falta desenhar) |
| Painel 7 dias: média kcal e proteína contra a meta, %, vs semana anterior | Aba Semana (cartões de colunas) e mini semana no computador | coberta |
| Aderência de proteína, dias na média, dias ≈, dias abaixo da meta | Cartão "O que entra na conta" e balão do toque na coluna | coberta |
| Bebidas da semana | Cartão "O que entra na conta" | coberta |
| Colunas diárias com linha de meta e dias ≈ listrados | Cartões de colunas (Sólido arredondado, tabela como alternativa) | coberta |
| Parte por refeição e alimentos que mais dão proteína | Cartão "Por refeição" da Semana | coberta |
| Metas: proteína g/kg, kcal adaptativa ±50 com "Por que mudou?", alerta de cintura, ritmo, água | Sheet Metas e métricas | coberta |
| Métricas: completar pela média por refeição, dia vazio fora/0 | Sheet, "O que entra na média" | coberta |
| Ajustes: aprovação do que foi dito no Chat | Sheet, "Pedir aprovação" | coberta |
| Hoje: ComidaPainel (hoje + média 7 dias, "Registrar comida", "Ajustar metas") | Mesmo resumo em tamanho de cartão; "Registrar" abre a Comida com o composer em foco | falta desenhar (D-02 parte da tela Hoje) |
| Evolução: aba Comida por período | Inalterada; usa os mesmos gráficos Sólido arredondado | readaptada |
| Chat: proposta de comida (prévia por refeição, dúvidas, Aprovar/Corrigir, "soma ao que está lá") | Mesmo cartão de refeição dentro do Chat | readaptada |
| Chat: caixa registrar_comida e rotina "Checar a comida do dia" | Sem mudança de tela | readaptada |
| Core comida-correcao #87 (corrigir qualquer dia, vários dias numa frase) | A conversa aceita a mesma frase; ontem tem sugestões próprias | coberta |
| Perfil → Comida e registro (modo, dia típico por voz, restrições, suplementos) | Inalterado; a sheet aponta para lá | readaptada |
| Diário: check-in "comida ontem", checkout de bebidas, recap das refeições faltando | Inalterado; o recap abre a conversa de ontem | readaptada |
| Carboidrato e gordura no resumo e no cartão | Linha discreta abaixo da proteína, "—" sem o dado; meta personalizada opcional em Metas (#573) | coberta (`food_log.carb`/`fat`, core `comida-macros.ts`) |
| Foto do prato | Atalho "em breve" no "+" | novo (depende de #385) |

## 6. Medidas

| Medida | Resultado |
|---|---|
| Contraste da comida (`scripts/contraste.mjs`): 29 pares + 4 separações de tom, 5 temas × 2 aparências | **370 de 370 passam** (inclui 4 pares da proporção: arco no trilho e no prato ≥ 3:1, número no centro e rótulo ≥ 4,5:1; tons da ilustração ≥ 1,5:1 no prato, traço ≥ 3:1, texto do balão ≥ 4,5:1, chips, composer, gravação, colunas, marca da meta, listra ≈, contorno de atenção, interruptores) |
| Barra empilhada com 5 degraus (opção 2.2 B) | Falha `validateOrdinal` em 5 combinações; só passa com 2 tons alternados (achado contra a B) |
| Resposta ao toque (Doherty, do clique ao próximo quadro, 390) | 6 a 17 ms: sugestão 11, editar 6, porção 14, métrica 16, sheet 16, interruptor 17, microfone 16, aba 17 |
| Peso do código novo (gzip) | app 12,7 KB, telas 11,6 KB, dados 5,3 KB, CSS 5,4 KB, pratos 2,9 KB; `publicar/index.html` 418 KB com fontes embutidas |
| Estouro horizontal e erros de console | Nenhum em 390 e 1280 (só o favicon ausente do servidor local) |

## 7. Telas conferidas

Rodada 2: 390 (Reishi escuro, Enoki claro ontem, Lume pelo `publicar/index.html`) e 1280 (Trufa e o `publicar/index.html`), com o anel e o rótulo da proporção em cada cartão; sem estouro nem erro de console. Rodada 1: 390 × 844: Dia (hoje e ontem), sugestão tocada, prévia de porção vaga, editor aberto, Metas e métricas, gravação, Semana, Alimentos, opções B (refeições do dia, empilhada, traço); temas Reishi, Trufa, Lume, Enoki e Musgo, escuro e claro. 1280: Dia em duas colunas (escuro e claro), 1024 com lateral recolhida em Alimentos, página inteira.

## 8. Escolhas feitas sem perguntar

- Kicker "Dieta flexível · modo X" saiu do cabeçalho (o dia ocupa o lugar) e foi para a sheet.
- Colunas por refeição em vez de barras horizontais na opção A, para a conversa aparecer na primeira tela.
- A conversa abre no fim (como todo chat); o resumo fica em cima e a faixa compacta cobre a volta.
- No computador, só a mini semana de proteína ao lado do resumo; a completa fica na aba Semana.
- Ícones novos do Lucide 0.468 (ISC): mic, audio-lines, arrow-up, square-pen, sliders-horizontal, wine, utensils, camera, circle-dashed, undo-2, table-2 e outros; a pílula continua com os ícones da D-01.

## 9. Restrições de UI/UX e fontes

- `ui-ux-pro-max` (prioridades 1 a 9): alvos de 44 px, 8 px entre alvos, foco visível, rótulo em todo botão só de ícone, nada só por cor, estados de carregamento e sucesso, desfazer em vez de confirmar, sheet com saída clara, texto de 16 px no campo (evita zoom no iOS), números tabulares.
- shadcn: o MCP do shadcn **não estava disponível** nesta sessão (como na D-02); o vocabulário veio de Badge, Switch, Toggle Group, Item e Input Group pela skill.
- Gráficos: skill `dataviz` (`validate_palette.mjs`) e o estilo Sólido arredondado da D-02.

## 10. Issues de aplicação (depois da decisão)

1. Comida: conversa do dia, composer e cartão de refeição (front, reusa o motor de estimativa e o #87).
2. Resumo com por refeição e faixa compacta.
3. Sheet Metas e métricas (junta Metas, Métricas e Ajustes de hoje).
4. Anel da proporção da proteína no cartão (`propProt` em `packages/core` com teste; front desenha o anel e o rótulo).
5. Carboidrato e gordura: entrou na #573 (migration `0573_573_carb_gordura.sql`, core `comida-macros.ts`, MCP 1.11.0).
6. Cartão de comida na tela Hoje e no Chat com o mesmo componente.
