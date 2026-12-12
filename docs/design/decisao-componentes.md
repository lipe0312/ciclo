# D-02 · Catálogo de componentes: opções, medidas e escolha

> Issue #382 · fase 10 · zona `design` · Status: **parte 1, rodada 3. Decididos: modo treino B numa tela só, gráficos Sólido arredondado, último treino como fantasma, mapa de dores por toque no corpo (Esporo) e evolução em lista + "Ver no mapa" com página de detalhe. Abertos: descanso (faixa ou anel), e1RM e recordes, ícones do treino.** Este PR só tem documento. Base visual fechada na D-01 (`docs/design/decisao-identidade.md` §6): Myko Health, Reishi padrão e escuro ao abrir, 5 temas, Plus Jakarta Sans + Inter nos números, marca Esporos, motor Onda, níveis gráficos Alto/Econômico, só toque, mobile first.

## Padrões aprovados (seguir daqui em diante)

Lista viva: cada decisão do dono entra aqui e vale para toda tela nova. Rodada 3 da D-02, dezembro de 2026.

| Padrão | De onde | Regra curta |
|---|---|---|
| **Reishi** padrão, escuro ao abrir, 5 temas | D-01 §6 | Cores só dos tokens do tema; nada de cor de fora |
| **Pílula** de navegação | D-01 | Barra de vidro em pílula embaixo no iPhone; barra lateral no computador |
| **Sheets que crescem do elemento tocado** | D-01 | View Transition a partir do botão ou cartão, `--mola-abre`; nada de modal que surge do nada |
| **Dica ícone + texto** | D-01 | Estado (feito, atenção, falta) sempre com ícone e palavra; cor nunca sozinha |
| **Onda** | D-01 | Motor de fundo e mola; Alto e Econômico; parado com "reduzir movimento" |
| **Só toque** | D-01 | Nada depende de passar o mouse; alvos de 44 px ou mais |
| **Modo treino: B · Cartão que expande, numa tela só** | D-02 rodadas 1 e 3 | A sessão é uma lista de cartões; o exercício abre do próprio cartão e mostra **junto**, preenchendo a tela: imagem do exercício, chips das séries, último treino, descanso e registro. Nada de alternar imagem e registro; nada de espaço vazio; mapa de dor fora do treino (§2.3) |
| **Imagem do exercício no ângulo do movimento** | D-02 rodada 3 | Perfil para supino, remada e rosca; frente para desenvolvimento e elevação lateral; porção trabalhada destacada na própria imagem, com o nome escrito (§2.4) |
| **Último treino como fantasma nos campos** | D-02 rodada 3 | Rótulo "Último treino" (nunca "antes"); cada série do último treino na mesma academia (`1 60×8 · 2 60×8 · 3 62,5×6`); os campos começam com o valor daquela série, em tom secundário, e "Feito" registra sem digitar (§2.6) |
| **Gráficos: 1 · Sólido arredondado** | D-02 rodada 1 | Canto de 4 px só na ponta, linha de 2 px, 2 px de fundo entre segmentos, rótulo seletivo, tabela como alternativa |
| **Mapa de dores: toque no corpo, figura Esporo como veio** | D-02 rodada 3 | Tela própria (Mais → Dores), fora do modo treino; corpo particionado Esporo com as 16 articulações; tocar abre intensidade, tipo e histórico logo abaixo (§4) |
| **Evolução por músculo: lista + "Ver no mapa"** | D-02 rodada 3 | Lista por músculo; o botão troca para o corpo (Esporo) pintado pelo volume. Tocar num músculo abre a **página de detalhe**: séries 2×/semana, e1RM com recordes, carga da melhor série e o último treino série a série (§5) |
| **Profundidade e fluidez** | D-02 rodada 3 | Vidro só na camada de controle; dentro dele, preenchimento translúcido, brilho de 1 px e sombra curta; duas alturas de sombra; molas da Onda em todo toque (§2.9, §11) |

## 1. Onde ver

- **Preview (fora do git):** `../myko-design-preview/d02-treino-graficos/` (pasta irmã do clone). Abrir com um servidor estático (`python3 -m http.server` dentro da pasta) e visitar `index.html`. Todos os dados e imagens são fictícios.
- **Qual arquivo vale para o app:** o `index.html` principal roda sob a mesma CSP do app (`script-src 'self'`, sem script inline; larguras, posições e atrasos só via CSSOM). `publicar/index.html` é a cópia de um arquivo só, com CSS, JS e fontes embutidos de propósito, gerada por `scripts/publicar.mjs` para o artifact privado.
- **O que foi reaproveitado da D-01, sem mudança:** `css/preview.css`, `css/molas.css` (as molas do kit em `linear()`), `css/myko.css` (tokens, vidro, pílula, sheet, dica ícone + texto, níveis Alto/Econômico), `js/temas.js`, `js/contraste.js`, `js/icones.js`, `js/marca.js` e `js/onda.js` (o motor Onda). O que é novo fica em `css/d02.css`, `css/d02-r3.css` (rodada 3), `js/d02-*.js` e `js/icones-familias.js` (gerado de `vendor/icones`).
- **Seletores (rodada 3):** só o que ainda está aberto (**Descanso**, **e1RM e recordes**, **Ícones do treino**) e os de conferência (tema, aparência, gráficos Automático/Alto/Econômico, vidro padrão ou sólido, zona do polegar, áreas seguras, descanso curto de 12 s). As opções descartadas saíram: A e C do modo treino, "Imagem | Registro", estilos de gráfico 2 a 4, figuras Micélio e Low-poly, opções B e C do mapa de dores e da evolução, e as opções de "Última vez".
- **Scripts do preview:** `scripts/contraste.mjs` (tabela de contraste; sai com erro se uma linha falhar), `scripts/medir.mjs` (fps e thread principal no Chrome headless), `scripts/cdp.mjs` (screenshot e medida), `scripts/publicar.mjs` (cópia de um arquivo só), `scripts/icones.mjs` (famílias de ícones).

## 2. Modo treino em tela cheia

### 2.1 O fluxo

Sessão fictícia: Supino reto (4 × 8), Remada curvada (4 × 10), Desenvolvimento (3 × 10), 11 séries.

| Passo | Como funciona no preview |
|---|---|
| Abrir o exercício | O cartão da lista cresce até virar a tela do exercício (View Transition, `--mola-abre`); ‹ fecha o cartão e volta à lista, sem sair do treino |
| Registrar a série | "Feito" registra o que está nos campos (o fantasma do último treino, se a pessoa não mexeu), mostra um aviso no topo e entra no descanso |
| Descanso | Na mesma tela, num espaço próprio: faixa de vidro ou anel no palco (escolha aberta, §2.7). 75 a 90 s no real; 12 s com o seletor de teste. −15 s, +15 s; tocar na contagem pausa |
| Próxima série | Começa sozinha quando o descanso acaba (o botão pulsa e o aviso diz a série), ou por "Começar série N" |
| Corrigir uma série feita | Tocar no chip dela; a cabeça diz "Editando a série 1 · feita"; cada − ou + grava e avisa; "Desfazer" devolve a série para agora |
| Adicionar série | Chip "+" no fim dos chips (até 12) |
| Trocar exercício | Sheet que cresce do botão: ir para outro exercício da sessão ou substituir o atual. Substituir troca também a imagem (ex.: Elevação lateral, vista de frente) e o último treino |
| Sair | × na lista abre "Sair do treino?". O botão principal é "Continuar treino"; depois vêm "Salvar e sair" e "Descartar este treino" |
| Celular apoiado | Botão no topo do cartão: fonte maior, some o texto secundário, o palco encolhe e a tela fica acesa (Wake Lock; onde não houver, o aviso diz isso) |
| Uma mão | Ações de cada série (−, +, descanso, Feito) no terço de baixo; no topo só as raras (fechar, trocar, apoiado) |
| Fim | Resumo com séries, volume, tempo e "Recordes de hoje", e "Salvar e sair" |

### 2.2 Opções da rodada 1

Na rodada 1 havia A · Foto em destaque, B · Cartão que expande e C · Foco total. **O dono decidiu B.** A e C saíram do preview na rodada 3 (o texto delas fica no histórico deste arquivo).

### 2.3 Cartão B numa tela só (rodada 3, decidido pelo dono)

O dono pediu uma visualização única, sem espaço vazio e sem alternar entre imagem e registro. O segmentado "Imagem | Registro" saiu. O cartão aberto mostra tudo junto, de cima para baixo, e preenche a tela:

1. **Cabeça (44 px):** ‹, nome do exercício e uma linha ("Série 3 de 4 · meta 8 reps", "Descanso · 1 de 4 feitas" ou "Editando a série 1 · feita"), ⇄ Trocar e Celular apoiado.
2. **Palco:** a imagem do exercício, que ocupa o espaço que sobra (mínimo de 150 px; ~330 px num iPhone de 390 × 844). Detalhes em §2.4.
3. **Chips das séries (44 px):** §2.9.
4. **Último treino:** uma linha com cada série do último treino deste exercício nesta academia, com a série de agora marcada. §2.6.
5. **Descanso:** só durante o descanso, no seu espaço (faixa de 64 px) ou dentro do palco (anel). §2.7.
6. **Carga e Reps:** stepper de 56 × 52 px nos botões, valor no meio, arrastar para os lados também muda (18 px = um passo). "Sobrar 1–2" vai no rótulo de Reps.
7. **e1RM** (escolha aberta, §2.5) e **o botão principal** (Feito, Começar série N, ou Desfazer + Ir à série N na edição).

O mapa de dor não aparece no modo treino. O corpo particionado também saiu do cartão: a porção trabalhada agora fica destacada na própria imagem do exercício.

### 2.4 Imagem do exercício e figura do corpo

**Imagem do exercício (rodada 3).** Ela está mais definida e foi desenhada no ângulo que melhor mostra o movimento:

- **Vista de perfil:** supino, remada e rosca;
- **Vista de frente:** desenvolvimento e elevação lateral.

O ângulo vem escrito no canto ("vista de perfil"). Como a imagem ganha volume sem filtro:

- o membro do lado de lá num tom mais escuro;
- uma sombra no chão;
- o aparelho em dois tons.

A porção trabalhada é uma forma cheia no destaque do tema, com um halo de duas elipses translúcidas que respira devagar no Alto. A porção que ajuda fica num degrau mais apagado. A legenda escreve as duas ("Peito · ajuda: deltoide anterior, tríceps"). O movimento é animado em SMIL no Alto e fica parado no Econômico e com "reduzir movimento". São placeholders próprios: as imagens de verdade saem da P-01.

**Figura do corpo (mapa de dores e evolução): Esporo, como veio.** Formas cheias e macias, com o vão entre as porções. Micélio e Low-poly saíram do preview.

### 2.5 e1RM e recordes no cartão (escolha aberta)

**ERM (fala do dono) = e1RM + recordes.** e1RM é a carga estimada para 1 repetição a partir de carga × reps. O app já calcula com a fórmula de Epley (`packages/core/src/loads.ts`: `kg × (1 + reps/30)`). Recorde é o maior e1RM antes de hoje, por exercício e por academia nas máquinas. O preview usa a mesma fórmula.

| Opção | Durante a série (cartão B) | Prós | Contras |
|---|---|---|---|
| **A · e1RM ao vivo** | "e1RM 76,0 kg · recorde 76,0 · 05/12", que muda ao mexer em carga ou reps; quando passa o recorde, aparece "Novo recorde" (ícone de troféu) com pulso | Ajuda a escolher a carga; é o que o app já mostra, só que ao vivo | Mais um número na tela; quem não conhece e1RM pede uma explicação curta na 1ª vez |
| **B · Só quando bate** | Nada até a série passar o recorde; aí o selo "Novo recorde" pulsa | Cartão limpo; o recorde vira surpresa boa | Não ajuda a escolher a carga |
| **C · Quanto falta** | "Para bater o recorde (76,0): 62,5 kg × 8 ou 60 kg × 9" | Traduz o e1RM em carga e reps, que é o que se ajusta | Pode empurrar para a falha quando o plano pede sobrar 1–2 reps; texto longo |

Nas três: o aviso "Novo recorde · e1RM 79,2 kg" ao registrar, "Recordes de hoje (e1RM)" no resumo do fim e o anel vazado no gráfico da Evolução. **Minha recomendação continua A**, com a explicação curta na primeira vez.

### 2.6 Último treino e fantasma (decidido pelo dono)

- **Rótulo:** "Último treino" (o "antes" da rodada 2 saiu).
- **Cada série do último treino, na mesma academia:** "Último treino · 05/12 · Academia Centro" e, embaixo, `1 60×8 · 2 60×8 · 3 62,5×6 · 4 60×7`, com a série de agora marcada. Sem histórico do exercício nesta academia, a linha diz "Primeira vez neste exercício em …".
- **Fantasma nos campos:** a série N começa com a carga e as reps da série N do último treino. Enquanto a pessoa não mexe, o valor aparece em tom secundário (contraste de texto, ≥ 4,5:1), com o ícone de histórico e "como no último" embaixo. "Feito" registra o fantasma sem digitar. Ao tocar em − ou + (ou arrastar), o valor fica sólido. Se a pessoa subiu a carga numa série, as próximas que ela ainda não mexeu seguem a carga nova.
- **Mapa de acompanhamento na Evolução:** §5.

### 2.7 Descanso (escolha aberta)

O descanso fica num espaço próprio, na mesma tela, sem tela vazia.

| Opção | Como é | Prós | Contras |
|---|---|---|---|
| **Faixa de vidro** | Faixa de 64 px entre o último treino e os campos: −15 · contagem com ícone de cronômetro e "Próxima: série 2 de 4" · +15. Enche da esquerda para a direita com a borda em onda (Onda), só com `transform` | Tudo continua à vista (imagem, séries, último treino, campos da próxima série); controles no terço de baixo; nada pula de lugar | Número menor (28 px) que o do anel |
| **Anel no palco** | O anel de 150 px aparece no palco, com a imagem apagada atrás; −15 e +15 ao lado | Número grande, lê de longe; conversa com os anéis por dia da D-01 | A imagem some no descanso; os ajustes ficam no meio da tela, fora da zona do polegar |

**Minha recomendação: Faixa de vidro.** É a única que mantém a tela inteira útil durante o descanso. Com o celular apoiado, o número da faixa sobe para 34 px.

### 2.8 Ícones do treino (escolha aberta; licença livre)

O dono pediu ícones modernos e clean, que combinem com o Liquid Glass e com o Myko. O preview aplica três famílias aos 13 ícones do treino e das séries: voltar, trocar, apoiado, check, menos, mais, cronômetro, pausa, histórico, recorde, desfazer, peso e fechar. O seletor "Ícones" troca a família ao vivo. Os SVG foram baixados do unpkg para `vendor/icones/<família>`, com a LICENSE junto, e convertidos por `scripts/icones.mjs`.

| Família | Licença | Como fica | Prós | Contras |
|---|---|---|---|---|
| **Phosphor duotone** | MIT | Traço macio + camada de fundo translúcida no destaque do tema (34%) | A camada translúcida conversa com o vidro e com os esporos sem desenho extra; cantos redondos, peso perto da Jakarta; 6 pesos e 1.500+ ícones | Fica diferente dos estados em Lucide da D-01 (trocar juntos na parte 2); grade de 256 |
| **Lucide** | ISC | Traço de 1,8 px | Já é a base dos estados e ações da D-01; o mais usado com o shadcn | O mais comum; sem preenchimento, perde presença no vidro |
| **Tabler** | MIT | Traço de 2 px, geométrico | Maior catálogo livre (barra, anilha, cronômetro); traço firme de longe | Mais técnico e menos macio que a marca |

Também pesquisei:

- **Solar:** CC BY 4.0, que pede atribuição. Ficou de fora.
- **Huge Icons:** o pacote livre é MIT. Ficou de fora para manter três famílias.
- **SF Symbols:** só serve de referência visual. A licença da Apple não permite usar fora das plataformas dela.

Ícones da barra: continuam os próprios, aprovados na D-01. Nos ícones de linha simples (voltar, menos, mais, check, fechar), o duotone usa o regular, porque a camada de fundo vira um bloco.

**Minha recomendação: Phosphor duotone** no treino e, se o dono gostar, nos estados e ações da parte 2.

### 2.9 Chips das séries, ícones e profundidade (rodada 3)

- **Chips de vidro com micélio e esporo:** cada chip tem 54 × 44 px, preenchimento translúcido, brilho de borda e uma sombra curta. Uma hifa tracejada liga os chips e fica cheia no destaque até a última série feita. Os estados:
  - **feita:** fundo com 16% do destaque e ✓;
  - **agora:** contorno no destaque com halo e o glifo dos três esporos da marca, que respira no Alto;
  - **falta:** vazio;
  - **editando:** cheio no destaque.

  A lógica é a mesma da rodada 2.
- **Profundidade:** duas alturas de sombra (`--sombra-1` nos cartões, `--sombra-2` no cartão aberto), por aparência. Brilho de 1 px na borda de cima e um leve gradiente nos cartões. Vidro só na camada de controle (cartão aberto, barras, sheets, balão). Dentro do vidro, preenchimento translúcido, nunca vidro sobre vidro (§11).
- **Molas:** apertar qualquer botão, chip ou stepper encolhe para 94% com `--mola-press`. A faixa e o anel do descanso entram com `--mola-abre`. A hifa enche com `--mola-grafico`. O fundo atrás do cartão aberto ganha desfoque de 6 px no Alto.

## 3. Gráficos (skill `dataviz`)

### 3.1 O que entra e como se comporta

| Gráfico | Forma | Detalhe |
|---|---|---|
| Peso corporal | Linha (8 semanas) | Grade fina, 3 marcas no eixo, valor escrito só no fim (79,8), área a 10% |
| Volume por músculo na semana | Barras horizontais, 1ª e 2ª vez na semana | 1ª vez no destaque, 2ª vez num degrau mais apagado do mesmo destaque (escala ordinal), 2 px de fundo entre as duas, marca da meta (10 séries), total escrito na ponta. Músculo treinado só 1 vez ganha a dica "atenção" com ícone + texto |
| Proteína do dia | Anel + barras por refeição | Percentual no centro; café, almoço e lanche com o valor escrito |
| Sono | Colunas (7 noites) | Linha da meta de 8 h, rótulo só no extremo (a maior noite), média no título |

- **Como sobem:** crescem do zero com `--mola-grafico` (a mola da Onda), escalonados de 25 a 40 ms por marca e por cartão. No Alto, tudo termina em **900 ms** (medido por `getAnimations()`). No Econômico a animação dura 320 ms (400 ms na linha), sem quique e sem escalonar. Com "reduzir movimento", os gráficos aparecem parados. Cada cartão tem o botão "repetir", e o painel tem "Repetir a animação".
- **Toque mostra o valor:** um balão de vidro (texto por `textContent`). Na linha e nas colunas, arrastar percorre os pontos com uma régua vertical; no volume e na proteína, cada linha e o anel são botões de 44 px ou mais. No computador as setas do teclado também percorrem.
- **Alternativa acessível:** cada SVG tem uma frase no `aria-label`, e cada cartão tem o botão "tabela", que troca o gráfico por uma `<table>` com os mesmos números. O painel tem "Tabelas no lugar dos gráficos".
- **Cores:** só da paleta de cada tema. A série principal usa o destaque, a 2ª vez usa o destaque misturado ao cartão e o fim do degradê (estilo Vidro) usa o destaque puxado para o reflexo `c2`. Texto nunca usa a cor da série. Cores de estado ficam reservadas para as dicas.

### 3.2 Estilo: 1 · Sólido arredondado (decidido)

Na rodada 1 havia quatro estilos (Sólido arredondado, Linha fina, Vidro com reflexo e Cápsulas). **O dono decidiu 1 · Sólido arredondado.** Os outros três saíram do preview na rodada 3. O Sólido vale para todos os gráficos novos: a linha do e1RM, a carga da melhor série, as colunas de 2×/semana, o último treino série a série e os sparklines.

## 4. Mapa de dores: A · Toque no corpo (decidido)

É uma **tela própria** (Mais → Dores, e o atalho do Terminar), fora do modo treino. A figura é o corpo particionado **Esporo, como veio**.

**Como é hoje:**

- 16 articulações tocáveis em Frente e Costas (ombro, cotovelo, punho, quadril, joelho e tornozelo de cada lado, mais cervical, escápulas e lombar);
- intensidade **leve, média ou forte** (1 a 3, não 0 a 10);
- tipo: articular, muscular, pontada, formigamento ou cansaço;
- quando, em qual exercício, nota, "Salvar e ajustar treino";
- dores ativas com fortalecimento, exercícios evitados, "Melhorou" e "Passou";
- aviso médico.

O novo mapa junta as 16 articulações (círculos) com as porções de músculo do corpo particionado. As porções têm lado (esquerdo e direito), porque dor é de um lado.

**O que vale nas três opções:**

- a mesma escala leve, média e forte, com o nível escrito, uma legenda e as cores do aviso ao ruim (contraste em §7.2);
- tipo em chips;
- histórico do local;
- "Salvar e ajustar o treino";
- o aviso de profissional sempre visível na folha: "Isto não é diagnóstico. Dor forte, que piora, que acorda você ou vem com formigamento: procure um médico ou fisioterapeuta.";
- o botão "Ajustar o treino com o Chat", que abre o Chat com a dor já descrita (skill de dor).

**Alvo de toque:** as porções pequenas (deltoide lateral, antebraço) têm menos de 44 px desenhadas. Por isso um toque a até 30 px escolhe a porção mais próxima, testado no preview: tocar fora do deltoide lateral escolhe "Deltoide lateral direito".

**Decidido pelo dono: A · Toque no corpo.** O corpo fica em cima. Tocar abre intensidade, tipo e histórico logo abaixo. As dores ativas vêm numa lista compacta, depois. B (dores ativas primeiro) e C (linha do tempo) saíram do preview. O histórico do local continua na folha.

## 5. Evolução por músculo: lista + "Ver no mapa" (decidido)

**Tela (Treino → Evolução → Por músculo):**

- uma linha por músculo, com total e meta, 1× ou 2×, a barra de dois segmentos (1ª e 2ª vez) com a meta, o sparkline do e1RM do principal, a tendência em ícone + texto e uma seta;
- o botão **"Ver no mapa"** troca a lista pelo corpo Esporo pintado pelo volume da semana (4 degraus do neutro ao destaque, com legenda); "Ver em lista" volta;
- tocar num músculo, na lista ou no corpo, abre a **página de detalhe**. Ela entra com a mola e tem "‹ Evolução" para voltar.

**Página de detalhe do músculo**, tudo no Sólido arredondado:

| Cartão | Gráfico | Detalhe |
|---|---|---|
| Séries por semana · 2 vezes | Colunas empilhadas, 6 semanas | 1ª vez embaixo (destaque), 2ª vez em cima (degrau apagado), 2 px de fundo entre elas, linha tracejada da meta, total escrito só na última coluna. Tocar numa coluna mostra o balão ("11 séries · semana de 08/12 · 1ª 6 · 2ª 5"). Só 1 vez na semana → dica de atenção |
| Um por exercício principal | Linha do **e1RM** (6 semanas) | Recordes como anéis vazados; valor escrito só no fim; tendência em ícone + texto; miniatura do exercício com o ângulo |
| | Linha da **carga da melhor série** | Gráfico separado, com o mesmo eixo de tempo; nunca dois eixos no mesmo gráfico |
| | **Último treino, série a série** (mapa de acompanhamento) | Para cada série, duas barras: o último treino (destaque) e o anterior (degrau), com barra = carga × reps e os dois valores escritos ("60×8" sobre "57,5×8"). Tendência do volume total no título. Mesma academia |

Cada cartão tem o botão "tabela", que troca o gráfico por uma `<table>` com os mesmos números.

## 6. Paridade de funcionalidades

Levantamento de `apps/web/src/screens/treino`, `treino-resumo`, `evolucao` e `corpo`, atualizado na rodada 3 (o que mudou está marcado com **r3**). **Status:**

- **coberta:** está no preview;
- **readaptada:** existe hoje e tem lugar definido no novo design, sem tela desenhada nesta rodada;
- **falta desenhar:** ainda não tem desenho.

| Funcionalidade de hoje | Onde fica no novo design | Status |
|---|---|---|
| Treino do dia (nome, local, séries, minutos, "sobrar 1–2") | Cabeça da lista de cartões B | readaptada |
| Começar e continuar com relógio | Lista B + topo do modo treino (relógio) | coberta |
| Gerar outro treino (aparelhos ocupados, estilo, intensidade, músculo a adiantar) | Sheet a partir do ⋯ da lista do dia | falta desenhar |
| Selo "mais leve hoje" | Dica ícone + texto na cabeça da lista | readaptada |
| Cartão por exercício (imagens, séries × reps, carga sugerida, supersérie A1/A2, "seu · em revisão", "personalizado") | Cartão B fechado (miniatura, séries, carga); selos como dicas | readaptada (supersérie e selos falta desenhar) |
| "Como fazer" (carrossel, passos, dicas, mídia do aparelho) | **r3:** palco do cartão aberto (imagem no ângulo do movimento, porção destacada) + sheet "Como fazer" a partir do palco | coberta em parte (a imagem; carrossel, passos e mídia do aparelho falta desenhar) |
| Trocar (mesma parte, Hoje/Sempre, outra parte com aviso, bloqueados por dor, sem aparelho) | Sheet "Trocar" que cresce do botão | coberta em parte (ir/substituir; **r3:** substituir troca a imagem e o último treino); Hoje/Sempre e bloqueios falta desenhar |
| Editar exercício (séries 1–8, faixa de reps, tirar do treino) | Sheet a partir do ⋯ do cartão B | falta desenhar |
| Fazer junto / Par (superset à mão) | ⋯ do cartão B; selo A1/A2 na lista | falta desenhar |
| Aquecimento com fortalecimento pela dor | Primeiro cartão da lista B, com dica | readaptada |
| Cardio previsto, Registrar cardio, Meu treino atual, "Como foi montado" | Abaixo da lista B | readaptada |
| Aviso de descanso com tela bloqueada (push) | Mesmo convite, no fim da lista | readaptada |
| Menu ⋯: Cancelar, Retirar o treino de hoje, Corrigir séries | ⋯ no topo da lista | readaptada |
| Resumo do treino encerrado (duração, séries, volume vs últimas 4, PRs, médias vs última vez, situação de cada exercício) | Tela de fim (+ "Recordes de hoje") | coberta em parte (volume vs média e situação por exercício falta desenhar) |
| Treinar de novo hoje | Tela de fim | readaptada |
| Mini-barra "Treino em andamento" | Pílula de vidro acima da navegação | falta desenhar |
| Topo do modo treino: sair (o treino continua), séries x/y, relógio, volume vs média, Terminar, ⋯, progresso | Topo da lista (×, séries, relógio, barra de progresso) + cabeça do cartão aberto (‹, série, trocar, apoiado) | coberta em parte (volume % e Terminar falta desenhar) |
| Outros exercícios em miniatura com estado (feito, parcial, não fiz, trocado) | Lista B com dica de estado | coberta (parcial e "não fiz" falta desenhar) |
| Referências: última vez, últimas 4, melhor marca (e1RM), e1RM hoje com "recorde", aviso por academia | **r3:** linha "Último treino · data · academia" com cada série + fantasma (§2.6); e1RM e recorde (§2.5); últimas sessões na página de detalhe da Evolução (§5) | coberta (aviso por academia = a academia escrita na linha e "Primeira vez neste exercício em …") |
| Linha por série: "última", kg, reps (ou tempo), ✓ que conclui e desfaz | Chips + último treino + stepper com fantasma (2.3, 2.6) | coberta (tempo em s falta desenhar) |
| Seletor Tempo \| Reps | Segmentado no cartão B | falta desenhar |
| Adicionar série (até 12) e remover a última pendente | **r3:** chip "+" no fim dos chips de série | coberta em parte (adicionar; remover a última pendente falta desenhar) |
| Botão grande "Concluir série N · kg × reps", próximo exercício, terminar, avanço sozinho | "Feito" do cartão B; avanço sozinho | coberta |
| Descanso automático (−15/+15, pular, "Vai!", vibra, apita, push; tempos por superset e circuito) | **r3:** faixa de vidro ou anel no palco, na mesma tela (§2.7); "Começar série N" pula | coberta (som, push e tempos especiais seguem o app) |
| Não fiz, com motivo em chips (dor leva ao mapa), desfazer, "Prefiro trocar" | ⋯ do cartão B → sheet | falta desenhar |
| Mídia do seu aparelho, exercício personalizado (descrição, YouTube) | Palco do cartão aberto + sheet "Como fazer" | readaptada |
| Aviso quando o treino muda no meio | Dica de atenção no topo | readaptada |
| Tela acesa; fecha sozinho depois de 2 h | Celular apoiado (Wake Lock) | coberta |
| Terminar: pump por músculo (5 níveis), esforço geral (fácil/certo/pesado), dor articular → mapa, marcar "não fiz" | Sheet "Terminar" | falta desenhar |
| Corrigir séries depois de terminar (kg, reps, tempo, apagar série, tirar exercício) | Mesmos chips + stepper do 2.3 dentro de uma sheet | readaptada |
| RIR por série (o banco e a API guardam; o app manda `rir: null`; só a IA grava) | Fica como hoje (meta "sobrar 1–2" em texto) | readaptada |
| Biblioteca (busca, filtros), detalhe do exercício ("Suas cargas", alternativas, mapa de músculos) | Aba Exercícios; "Suas cargas" = cartão do exercício da página de detalhe da Evolução (e1RM, carga, último treino série a série) | coberta em parte (**r3:** "Suas cargas"; biblioteca, busca e alternativas falta desenhar) |
| Histórico (sessões, cardio, Corrigir, Carregar mais) | Aba Histórico | falta desenhar |
| Cardio (modalidade, minutos, distância, intensidade, kcal, semana, apagar) | Aba Cardio | falta desenhar |
| Treino-resumo: janela 4 semanas/3 meses, volume por músculo com meta, força e1RM, presença, cardio | Evolução por músculo (§5: lista, mapa e detalhe) + gráficos da rodada 1 | coberta em parte (janela 3 meses, presença e cardio falta desenhar) |
| Evolução: abas Treino, Comida, Saúde, Corpo; períodos até Personalizado; diferença vs período anterior e começo; "Ver os números" | Gráficos da rodada 1 + §5; tabela = "Ver os números" | coberta em parte (seletor de período falta desenhar) |
| Conquistas do período; destaque na Home (Ver/Dispensar) | Cartão de destaque (vidro) | falta desenhar |
| Mapa de dor: 16 articulações, leve/média/forte, tipo, quando, exercício, nota, salvar e ajustar | Mapa de dores (§4), tela própria fora do treino | coberta (quando, exercício e nota falta desenhar) |
| Dores ativas: fortalecimento, evitados, Melhorou, Passou, aviso médico | Mapa de dores (§4) | coberta em parte (Melhorou e Passou falta desenhar) |
| Medidas (braço, cintura), peso da semana, atalho para a Evolução | Aba Corpo da Evolução (gráfico de peso da rodada 1) | readaptada |
| Dor muscular 0/1/2 no check-in | Diário (fora desta parte) | readaptada |

**O que mudou na rodada 3:** o cartão B virou uma tela só (a vista Imagem saiu); a imagem do exercício ganhou ângulo e a porção destacada; o último treino passou a mostrar cada série com a academia; o fantasma pré-preenche os campos; o descanso ganhou espaço próprio; o chip "+" adiciona série; a Evolução ganhou a página de detalhe com "Suas cargas" e o último treino série a série.

**O que continua faltando desenhar** cabe quase todo em sheets e telas da parte 2 (sheets, segmentado, campos, estado vazio):

- gerar treino;
- editar exercício e par (supersérie A1/A2 e selos);
- não fiz;
- terminar (pump e esforço);
- seletor Tempo | Reps (e tempo em segundos na série);
- remover a última série pendente;
- mini-barra "Treino em andamento";
- volume % e Terminar no topo;
- "Como fazer" (carrossel, passos, mídia do aparelho);
- Trocar Hoje/Sempre e bloqueios;
- biblioteca e histórico;
- cardio;
- conquistas;
- seletor de período e janela de 3 meses;
- Melhorou e Passou nas dores;
- quando, exercício e nota da dor.

## 7. Medidas

### 7.1 Desempenho

**Rodada 3.** Mac (Apple Silicon), Chrome headless, 430 × 900 @3x, 6 s por cena, 2026-12-12, na tomada (60 fps), com o cartão aberto numa tela só. O que separa os níveis é a thread principal e o custo do quadro, medido sem o teto de vsync.

| Cena | Nível | CPU | fps (mediana · médio) | Quadros longos | Thread principal | Custo do quadro (mediana · p95) |
|---|---|---|---|---|---|---|
| Gráficos: repetir a animação a cada 1 s | Alto | 1× · 6× | 60 · 60 | 0 · 0 | 12% · 8% | 0,2 ms · 3 ms / 1,1 ms · 3 ms |
| Gráficos: repetir a animação a cada 1 s | Econômico | 1× · 6× | 60 · 60 | 0 · 0 | 6% · 5% | 0,3 ms · 1 ms / 1,4 ms · 19 ms |
| Tela só: Feito → descanso na faixa → próxima | Alto | 1× · 6× | 60 · 60 | 0 · 0 | 18% · 14% | 0,3 ms · 0 ms / 1,6 ms · 3 ms |
| Tela só: Feito → descanso na faixa → próxima | Econômico | 1× · 6× | 60 · 60 | 0 · 0 | 7% · 6% | 0,1 ms · 0 ms / 0,1 ms · 2 ms |
| Tela só: corrigir série feita (chip, +carga, e1RM ao vivo) | Alto | 1× · 6× | 60 · 60 | 0 · **1** | 17% · 15% | 0,3 ms · 0 ms / 1,6 ms · 3 ms |
| Tela só: corrigir série feita | Econômico | 1× · 6× | 60 · 60 | 0 · 0 | 9% · 8% | 0,2 ms · 0 ms / 1,5 ms · 18 ms |
| Tela só: descanso correndo (faixa com onda + imagem animada) | Alto | 1× · 6× | 60 · 60 | 0 · 0 | 17% · 15% | 0,3 ms · 2 ms / 1,7 ms · 3 ms |
| Tela só: descanso correndo | Econômico | 1× · 6× | 60 · 60 | 0 · 0 | 5% · 3% | ocioso / 0,1 ms · 1 ms |
| Mapa de dores: tocar porções | Alto e Econômico | 1× · 6× | 60 · 60 | 0 | 2–3% | ~18,5 ms (intervalo do vsync, ocioso) |
| Evolução: abrir o detalhe do músculo e voltar | Alto | 1× · 6× | 60 · 60 | 0 · 0 | 12% · 10% | 0,2 ms · 1 ms / 1,1 ms · 3 ms |
| Evolução: abrir o detalhe e voltar | Econômico | 1× · 6× | 60 · 60 | 0 · 0 | 7% · 7% | 0,2 ms · 1 ms / 1,3 ms · 6 ms |

- **60 fps em todas as cenas.** Houve **1 quadro longo** (> 50 ms) em 24 rodadas: corrigir série no Alto com a CPU 6× mais lenta. Corrigir redesenha o cartão inteiro (e1RM ao vivo). No app, o redesenho fica só no stepper e na linha do e1RM.
- **A thread principal do treino no Alto subiu de 7–9% (rodada 2) para 14–18%.** O cartão agora tem sempre a imagem animada grande (SMIL), o halo do músculo, a onda da faixa e o esporo que respira. No Econômico, tudo isso fica parado e o treino volta a 3–9%. No iPhone real, o SMIL e os `transform` vão para o compositor. É o teste que decide (D-01 §8).
- **Os p95 de 18–19 ms** (Econômico com CPU 6×) são um quadro de vsync perdido numa rodada, não trabalho: a mediana fica em ~1,5 ms.
- Para animar, só `transform`, `opacity` e `stroke-dash*`. A faixa do descanso muda só uma variável (`--r` → `translateX`) e o texto a cada 250 ms. A onda é um `translateY` em loop.
- **Peso do código** (gzip -9): rodada 3, `d02-r3.css` 4,2 KB; treino numa tela só + imagens dos exercícios 8,3 KB; e1RM, dores e evolução com detalhe 9,2 KB; as 4 variantes de ícones 2,6 KB (só no preview: no app entra uma família só). Nenhuma dependência nova: os ícones são SVG copiados, com a licença junto.

**Rodada 2** (para comparar): cartão B com 6–9% de thread principal, gráficos 12–14% no Alto, nenhum quadro longo.

### 7.2 Contraste (`scripts/contraste.mjs`)

**360 de 360 pares passam** (36 por tema e aparência × 5 temas × escuro e claro), e o validador ordinal da skill passa nos 10. Na rodada 3 entraram 9 pares do cartão aberto, medidos sobre o vidro com o preenchimento: valor fantasma (secundário) e valor digitado no campo, contagem e rótulo na faixa de descanso cheia, número e ✓ do chip feito, borda do chip de agora e o esporo, série atual do último treino e o halo do músculo (peça). O rótulo da faixa ficava em 3,6–4,4:1 no secundário e passou a usar o texto. Na rodada 2 entraram: o corpo (porção neutra, principal, ajuda, principal × neutra) e a dor (leve, média, forte, forte × leve). O validador ordinal da skill dataviz (`validateOrdinal`) também passa em todos, para o par 2ª vez → 1ª vez. Mínimos usados:

- marca de gráfico, silhueta, músculo e botão contra o fundo: ≥ 3:1;
- texto: ≥ 4,5:1, inclusive no balão de vidro;
- degrau da 2ª vez: ≥ 2:1, porque tem legenda, valor escrito e tabela;
- porção neutra do corpo: ≥ 1,4:1 (é peça; a informação está na porção destacada e no nome escrito); dor leve e porção que ajuda: ≥ 2:1 (degrau ordinal, com rótulo e legenda);
- músculo × silhueta: razão ≥ 1,8 ou ΔE ≥ 30. No Enoki claro o destaque ficava perto da silhueta (1,72), e o músculo passou a usar o tom do botão de destaque, que é mais escuro.

### 7.3 Telas conferidas

**Rodada 3** (screenshots `r3-*.png` em `../myko-design-preview/d02-treino-graficos/shots/`):

- **390, cartão aberto:** série com fantasma, descanso na faixa (Reishi), descanso no anel (Musgo claro), edição da série 1 (Lume, Lucide), Elevação lateral de frente depois de trocar, as três famílias de ícones;
- **390, evolução e dores:** lista com "Ver no mapa", mapa, página de detalhe do Peito (colunas de 2×, e1RM, carga, último treino série a série), mapa de dores com a folha;
- **1280:** lista da sessão ao lado do cartão aberto; dores e evolução em duas colunas;
- **fluxo no Chrome headless:** Feito ("Série 1 registrada · 60 kg × 8", faixa aparece) → Começar série 2 → +carga (62,5 kg, o fantasma da carga some, o de reps fica, "Novo recorde" aparece) → Feito ("Novo recorde · e1RM 79,2 kg") → chip 1 → reps+ ("Série 1 corrigida · 60 kg × 9") → Desfazer → chip + ("Série 5 adicionada") → Trocar → Desenvolvimento → substituir por Elevação lateral ("vista de frente", último treino 8×12 · 8×12 · 8×10);
- **erros:** nenhum erro de console ou de CSP (só o 404 do favicon do servidor de teste); nenhuma rolagem lateral (largura do documento = 390).

**Rodada 2:**

- **390, cartão B:** série atual, edição da série 1 (chips, "Desfazer", "Voltar à série 3"), vista Imagem nos 3 estilos de figura.
- **390, dores e evolução:** mapa de dores (A e B) e evolução por músculo (A, B, C), no Reishi, Musgo e Starlight claro.
- **1280:** página inteira, com as molduras de computador do treino, dores e evolução.
- **Fluxo no Chrome headless:** Feito → chip 1 → reps+ ("Série 1 corrigida") → arrastar a carga (+5 kg, e1RM ao vivo muda) → Desfazer ("Série 1 desfeita") → carga+ → "Novo recorde" → Feito ("Novo recorde · e1RM 87,8 kg"); dor no joelho direito salva como forte; toque fora do deltoide lateral escolhe a porção mais próxima; músculo na evolução abre o detalhe.
- **Erros:** nenhum erro de console ou de CSP (só o 404 do favicon do servidor de teste); nenhuma rolagem lateral.

**Rodada 1:** Screenshots em `../myko-design-preview/d02-treino-graficos/shots/`. Conferi a 390 as três opções (série, descanso, sheet de sair, B aberto em imagem e em registro, C apoiado, fim), Musgo e Enoki no claro, e os 4 estilos de gráfico com balão e tabela. A 1280 conferi o modo treino com a lista da sessão ao lado e os gráficos em duas colunas. Nenhuma rolagem lateral (largura do documento = viewport) e nenhum erro de console ou de CSP. O fluxo foi testado no Chrome headless de ponta a ponta: ajuste, Feito, ±15 s, pausa, próxima série sozinha, trocar, substituir, sair e salvar, B abre e fecha, C imagem, apoiado, fim com 11 séries.

## 8. Escolhas que fiz sem perguntar

- O descanso termina e a próxima série começa sozinha, com pulso e aviso. Não vibra: a vibração segue desligada (D-01 §8).
- Em "Sair do treino?", o botão principal é "Continuar treino" (a ação segura). O que foi feito fica salvo em "Salvar e sair".
- "Trocar exercício" junta duas coisas na mesma sheet: ir para outro exercício da sessão e substituir o atual por uma alternativa do mesmo músculo.
- No volume, a "2× por músculo" virou uma barra em dois segmentos (1ª e 2ª vez), com o total escrito e a meta marcada. O músculo que só teve 1 vez ganha a dica de atenção.
- No sono, o rótulo fica só na maior noite e a média vai no título, para não pôr um número em cada coluna (regra da skill).
- No Econômico a animação é curta (320 ms) em vez de parada; parada só com "reduzir movimento".
- No 1280 o modo treino mostra a lista da sessão ao lado do cartão aberto.
- **Rodada 3:**
  - se a pessoa sobe a carga numa série, as próximas que ela ainda não mexeu seguem a carga nova (o fantasma continua nas reps);
  - "sobrar 1–2" foi para o rótulo de Reps, para a cabeça do cartão caber em 390 px;
  - o corpo particionado saiu do cartão do treino, porque a porção trabalhada já está na imagem;
  - no último treino série a série, a barra é carga × reps (o volume da série);
  - a "carga da melhor série" da Evolução é estimada do e1RM para 8 reps (dado fictício);
  - o chip "+" adiciona uma série com a carga de agora;
  - o desfoque atrás do cartão aberto só existe no Alto.

## 9. Escolha do dono

Já decidido: **modo treino B numa tela só**, **gráficos 1 · Sólido arredondado**, **último treino como fantasma nos campos**, **mapa de dores por toque no corpo (Esporo, como veio)**, **evolução em lista + "Ver no mapa" com página de detalhe**, e a D-01 inteira.

Responder na #382 (a ficha do preview gera o texto):

- **Descanso:** Faixa de vidro (recomendado) / Anel no palco.
- **e1RM e recordes:** A · ao vivo (recomendado) / B · só quando bate / C · quanto falta.
- **Ícones do treino:** Phosphor duotone (recomendado) / Lucide / Tabler.
- Observações livres.

## 10. O que fica para a parte 2 da D-02

Botões, transições entre telas, ícones, menu e árvore de navegação, sheets, navegação sem beco, campos, seletor, aviso, estado vazio, esqueleto, segmentado, convite e cadastro, "gerando seu treino", as constraints de UI escritas e as issues de aplicação (critérios de aceite da #382).

## 11. Constraints de UI/UX (rodada 3)

Regras que adotei no preview e que valem para as telas da parte 2. Cada uma tem a fonte. **Não há MCP do shadcn nesta sessão** (ToolSearch "shadcn" não achou nada). Por isso usei a skill `ui-ux-pro-max`, a skill `dataviz` e o registro público do shadcn (changelog).

| Regra | Como aplico | Fonte |
|---|---|---|
| Vidro só na camada de controle e navegação, nunca no conteúdo | Vidro no cartão aberto, na pílula, nas barras, nas sheets e no balão; cartões de conteúdo são sólidos com sombra | Apple HIG, Materials (Liquid Glass) |
| Sem vidro sobre vidro | Dentro do cartão aberto: preenchimento translúcido (5–9% do texto), brilho de 1 px e sombra curta; nada de `backdrop-filter` de novo | Apple HIG, Materials |
| Cor de destaque só na ação principal | Um `.pri` por tela (Feito / Começar série); o destaque no resto só marca estado (série de agora, recorde) | Apple HIG, Materials; `cartao-tela.md` |
| Reduzir transparência e movimento | Vidro "Sólido" no seletor; com "reduzir movimento", sem halo, esporo, onda, mola nem desfoque | Apple HIG, Materials e Accessibility |
| Mola espacial pode passar do ponto; mola de efeito não | Escala, posição e abrir (`--mola-press`, `--mola-abre`, `--mola-grafico`) quicam; cor e opacidade só fazem fade | Material 3 Expressive, Motion (springs espaciais × de efeito) |
| Velocidade da mola pelo tamanho do elemento | Botão e chip: rápida (`--mola-press`); faixa, anel e cartão: média (`--mola-abre`); troca de página: fade curto | Material 3 Expressive, Motion |
| Stepper = grupo de botões + valor; unidade como complemento | − valor + num grupo só; "kg" como sufixo do valor; rótulo acima ("Carga", "Reps · sobrar 1–2") | shadcn/ui Button Group, Input Group e Field (out. 2025) |
| Linha de lista = mídia + título + descrição + ação | Cartão do exercício na lista, linha da evolução, cartão de dor | shadcn/ui Item (out. 2025) |
| Profundidade macia, geometria redonda, espaço para respirar | Duas alturas de sombra, raio 22–38 px, gap de 10–12 px | shadcn/ui estilo Luma (mar. 2026: "inspirado no macOS Tahoe, sem o vidro") |
| Alvo ≥ 44 px, contraste 4,5:1 no texto, só `transform` e `opacity` na animação, sem emoji como ícone, uma família de ícones por contexto | Chips de 44, botões de 52–56; 360 pares medidos; faixa e anel só com `transform` e `stroke-dashoffset` | skill `ui-ux-pro-max` (Accessibility, Touch, Performance) |
| Marcas finas, canto de 4 px só na ponta, 2 px de fundo entre segmentos, legenda com ≥ 2 séries, rótulo seletivo, tabela alternativa, nunca dois eixos | Colunas de 2×/semana, linhas de e1RM e de carga em gráficos separados, último treino série a série | skill `dataviz` |
| Ícone de licença livre, com a licença junto | Lucide (ISC), Phosphor (MIT), Tabler (MIT) em `vendor/icones`; Solar (CC BY 4.0) e SF Symbols (só Apple) de fora | npm registry (campo `license`) e os arquivos LICENSE |

**Fontes:**

- Apple HIG, Materials: developer.apple.com/design/human-interface-guidelines/materials. O WebFetch só trouxe o título; as regras vêm do HIG e da WWDC25 que conheço. Conferir na página antes de citar literalmente.
- Material 3, Motion: m3.material.io/styles/motion. Mesma ressalva.
- shadcn/ui: ui.shadcn.com/docs/changelog, `2025-10-new-components` e `2026-03-luma`.

