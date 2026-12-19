# D-02 · Catálogo de componentes: opções, medidas e escolha

> Issue #382 · fase 10 · zona `design` · Status: **parte 1 (treino e gráficos) FECHADA na rodada 4. Decididos: modo treino B numa tela só, gráficos Sólido arredondado, último treino como fantasma, e1RM ao vivo com recorde oculto, descanso no anel com "Vai!", ícones Lucide, mapa de dores com toque preciso (sheet grande, busca e lista), evolução em lista + "Ver no mapa" com página de detalhe, lateral retrátil e grade sem espaço vazio no computador. Nada aberto nesta parte.** Este PR só tem documento. Base visual fechada na D-01 (`docs/design/decisao-identidade.md` §6): Myko Health, Reishi padrão e escuro ao abrir, 5 temas, Plus Jakarta Sans + Inter nos números, marca Esporos, motor Onda, níveis gráficos Alto/Econômico, só toque, mobile first.

## Padrões aprovados (seguir daqui em diante)

Lista viva: cada decisão do dono entra aqui e vale para toda tela nova. Rodada 4 da D-02, dezembro de 2026.

**A parte treino e gráficos da D-02 está FECHADA** (rodada 4). Mudança daqui em diante só por decisão nova do dono, registrada nesta tabela.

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
| **Último treino como fantasma nos campos** | D-02 rodada 3 | Rótulo "Último treino" (nunca "antes"); cada série do último treino que vale aqui (máquina e polia: mesma academia; §2.6) (`1 60×8 · 2 60×8 · 3 62,5×6`); os campos começam com o valor daquela série, em tom secundário, e "Feito" registra sem digitar (§2.6) |
| **Gráficos: 1 · Sólido arredondado** | D-02 rodada 1 | Canto de 4 px só na ponta, linha de 2 px, 2 px de fundo entre segmentos, rótulo seletivo, tabela como alternativa |
| **Mapa de dores: toque no corpo, figura Esporo como veio** | D-02 rodada 3 | Tela própria (Mais → Dores), fora do modo treino; corpo particionado Esporo com as 16 articulações; tocar abre intensidade, tipo e histórico logo abaixo (§4) |
| **Evolução por músculo: lista + "Ver no mapa"** | D-02 rodada 3 | Lista por músculo; o botão troca para o corpo (Esporo) pintado pelo volume. Tocar num músculo abre a **página de detalhe**: séries 2×/semana, e1RM com recordes, carga da melhor série e o último treino série a série (§5) |
| **Profundidade e fluidez** | D-02 rodada 3 | Vidro só na camada de controle; dentro dele, preenchimento translúcido, brilho de 1 px e sombra curta; duas alturas de sombra; molas da Onda em todo toque (§2.9, §11) |
| **e1RM ao vivo, recorde oculto** | D-02 rodada 4 | O e1RM (Epley, `packages/core/src/loads.ts`) é recalculado a cada mudança de carga ou reps, mas **nada aparece** até a série passar o recorde. Carga bruta nunca vira recorde; 1 kg × 1 rep não conta. Quando bate: selo "Novo recorde · e1RM" com pulso e uma tremidinha curta no padrão Onda; parado com "reduzir movimento". O último treino aparece como está (§2.5) |
| **Descanso: anel** | D-02 rodada 4 | O anel esvazia no palco; −15, +15 e o botão principal no terço de baixo. No fim: o anel vira "Vai!", pulsa, uma onda passa pelo cartão e o foco volta ao botão da série. **Sem vibrar na web** (§2.7) |
| **Ícones: Lucide** | D-02 rodada 4 | Lucide (ISC), traço de 1,8 px, solto ao lado do texto ou dentro de um botão de verdade. **Proibido:** ícone dentro de quadradinho ou círculo colorido arredondado só para enfeitar (o "boxezinho de IA"). A barra de navegação segue com os ícones próprios da D-01 (§2.8) |
| **Mapa de dores: toque preciso** | D-02 rodada 4 | Tela inicial só com as dores marcadas + "Ver detalhes". Marcar é na sheet grande que cresce do botão: Frente \| Costas \| Lista, corpo ampliado, busca por nome popular ou técnico. Toque ambíguo abre o seletor das vizinhas (no máximo 4, um toque a mais). 26 porções + 16 articulações (§4) |
| **Menu do computador retrátil** | D-02 rodada 4 | A lateral recolhe para ícones com um botão de 44 px no topo dela, com a mola da Onda (passa um pouco e volta). Aberta a partir de 1100 px; recolhida no tablet (§12) |
| **Sem espaço vazio** | D-02 rodada 4 | Nada de buraco nem quadradão vazio, no iPhone e no computador: grade que se reorganiza pela largura do contêiner, cartões que esticam, colunas que dividem o número de cartões, margens iguais. Conferido em 390, 1024, 1280, 1600 e 1920 (§12) |
| **10 dicas de UI/UX** | D-01 §3.4e + D-02 rodada 4 | Regra, valores, onde e como testar em §13. Valem em toda issue de tela |

## 1. Onde ver

- **Preview (fora do git):** artifact privado do dono, com o link na issue #382 (o diff do PR não o carrega). Fonte local: `../myko-design-preview/d02-treino-graficos/` (pasta irmã do clone). Abrir com um servidor estático (`python3 -m http.server` dentro da pasta) e visitar `index.html`. Todos os dados e imagens são fictícios.
- **Qual arquivo vale para o app:** o `index.html` principal roda sob a mesma CSP do app (`script-src 'self'`, sem script inline; larguras, posições e atrasos só via CSSOM). `publicar/index.html` é a cópia de um arquivo só, com CSS, JS e fontes embutidos de propósito, gerada por `scripts/publicar.mjs` para o artifact privado.
- **O que foi reaproveitado da D-01, sem mudança:** `css/preview.css`, `css/molas.css` (as molas do kit em `linear()`), `css/myko.css` (tokens, vidro, pílula, sheet, dica ícone + texto, níveis Alto/Econômico), `js/temas.js`, `js/contraste.js`, `js/icones.js`, `js/marca.js` e `js/onda.js` (o motor Onda). O que é novo fica em `css/d02.css`, `css/d02-r3.css` (rodada 3), `css/d02-r4.css` e `js/d02-r4.js` (rodada 4), `js/d02-*.js` e `js/icones-familias.js` (gerado de `vendor/icones`).
- **Seletores (rodada 4):** nada fica aberto. Sobram só os de conferência: tema, aparência, gráficos Automático/Alto/Econômico, vidro padrão ou sólido, zona do polegar, áreas seguras, descanso curto de 12 s e, na seção do computador, a largura (1024 tablet, 1280, 1600, 1920). Saíram na rodada 4: faixa de descanso, opções B e C do e1RM, Phosphor e Tabler, e a ficha de escolha. Antes já tinham saído A e C do modo treino, "Imagem | Registro", estilos de gráfico 2 a 4, figuras Micélio e Low-poly e as opções B e C do mapa de dores e da evolução.
- **Scripts do preview:** `scripts/contraste.mjs` (tabela de contraste; sai com erro se uma linha falhar), `scripts/medir.mjs` (fps e thread principal no Chrome headless), `scripts/cdp.mjs` (screenshot e medida), `scripts/publicar.mjs` (cópia de um arquivo só), `scripts/icones.mjs` (famílias de ícones).

## 2. Modo treino em tela cheia

### 2.1 O fluxo

Sessão fictícia: Supino reto (4 × 8), Remada curvada (4 × 10), Desenvolvimento (3 × 10), 11 séries.

| Passo | Como funciona no preview |
|---|---|
| Abrir o exercício | O cartão da lista cresce até virar a tela do exercício (View Transition, `--mola-abre`); ‹ fecha o cartão e volta à lista, sem sair do treino |
| Registrar a série | "Feito" registra o que está nos campos (o fantasma do último treino, se a pessoa não mexeu), mostra um aviso no topo e entra no descanso |
| Descanso | Na mesma tela: o anel no palco esvazia com o tempo (§2.7). 75 a 90 s no real; 12 s com o seletor de teste. −15 s e +15 s ao lado do botão, no terço de baixo; tocar no anel pausa |
| Próxima série | Quando o descanso acaba, o anel vira "Vai!" (700 ms), uma onda passa pelo cartão e o foco volta ao "Feito" da série seguinte; ou "Começar série N" a qualquer hora |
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
4. **Último treino:** uma linha com cada série do último treino deste exercício (recorte do §2.6), com a série de agora marcada. §2.6.
5. **Descanso:** o anel de 170 px dentro do palco, com a imagem apagada atrás. §2.7.
6. **Carga e Reps:** stepper de 56 × 52 px nos botões, valor no meio, arrastar para os lados também muda (18 px = um passo). "Sobrar 1–2" vai no rótulo de Reps.
7. **O botão principal** (Feito; no descanso, −15 · Começar série N · +15; na edição, Desfazer + Ir à série N). O selo do recorde não ocupa linha: aparece no canto do palco só quando bate (§2.5).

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

### 2.5 e1RM e recordes: ao vivo, recorde oculto (decidido na rodada 4)

**ERM (fala do dono) = e1RM + recordes.** e1RM é a carga estimada para 1 repetição a partir de carga × reps, pela fórmula de Epley que o app já usa (`packages/core/src/loads.ts`: `epley(kg, reps) = kg × (1 + reps/30)`). Recorde é o maior e1RM antes de hoje, por exercício. O recorte do histórico é o do código (`escolherHistorico` e `historicoPorLocal`, `packages/core/src/historico-local.ts`): em **máquina e polia** só valem as sessões da **mesma academia**; em **barra, halter, peso do corpo e elástico** o histórico é **um só**, de qualquer academia. Assim, quem faz supino com barra na academia A e passa a marca na B ganha o selo.

**Como ficou:**

- o e1RM é recalculado **ao vivo** a cada −, +, arraste ou fantasma, mas **não aparece** no cartão;
- o recorde fica **oculto** até a série bater. Aí entra o selo "Novo recorde · e1RM 79,2 kg" no canto do palco, sem empurrar nada;
- **conta como recorde só se** (todas ao mesmo tempo):
  1. **a série vale:** carga ≥ 2,5 kg, reps de 1 a 12 (acima disso o Epley perde precisão) e não é série por tempo. Fora disso o e1RM nem é calculado para recorde: 0,5 kg × 8 e 1 kg × 1 não valem, nem como série nova nem como histórico;
  2. **há base:** existe ao menos uma série que vale no histórico que vale para o exercício (regra de recorte acima: máquina e polia na mesma academia; o resto, qualquer academia). A 1ª vez só cria a base, sem selo; sem série que valha no histórico, também não há selo;
  3. **passa a marca:** o e1RM da série arredondado a 0,1 kg é maior que o recorde arredondado a 0,1 kg. **Carga bruta nunca decide.**

  Exemplos: 62,5 kg × 4 (70,8) não bate 60 × 8 (76,0), mesmo com mais carga; 1 kg × 1 (1,03) não vale; com histórico só de 0,5 kg × 8, a série de 1 kg × 1 também não ganha selo (as duas ficam fora). O limite de 2,5 kg e o de 12 reps são desta decisão; o preview usava só carga > 0 e reps de 1 a 12, e a Evolução de hoje (`apps/worker/src/evolucao.ts`) só pede carga e reps > 0 e não separa por academia. A issue de aplicação aplica o mesmo filtro nos dois lados (série nova e histórico) com teste em `packages/core` antes;
- **animação quando bate:** a máscara revela o selo da esquerda (320 ms), ele pulsa a 1,08 com `--mola-press` e dá uma tremidinha de senoide amortecida (±3, ±2, ±1 px, 420 ms). Só na primeira vez que a série passa; mexer de novo sem cair abaixo não repete. Com "reduzir movimento", o selo aparece parado;
- **último treino como está** (o dono gostou): a linha "Último treino · data · academia" com cada série segue igual (§2.6);
- ao registrar: aviso "Novo recorde · e1RM 79,2 kg" e o botão pulsa; no fim, "Recordes de hoje (e1RM)"; na Evolução, o anel vazado no gráfico.

No preview: Supino, carga + (60 → 62,5 kg × 8 = 79,2 > 76,0) mostra o selo; voltar a 60 kg tira o selo.

### 2.6 Último treino e fantasma (decidido pelo dono)

- **Rótulo:** "Último treino" (o "antes" da rodada 2 saiu).
- **Cada série do último treino** (em máquina e polia, na mesma academia; no resto, a última sessão de qualquer academia, igual ao recorte do §2.5): "Último treino · 05/12 · Academia Centro" e, embaixo, `1 60×8 · 2 60×8 · 3 62,5×6 · 4 60×7`, com a série de agora marcada. Sem histórico que valha, a linha diz "Primeira vez neste exercício em …"; numa máquina ou polia só feita em outra academia, o app já mostra a carga de lá com o aviso "Carga de outra academia: confira na 1ª série" (`AVISO_OUTRA_ACADEMIA`), sem usá-la como recorde.
- **Fantasma nos campos:** a série N começa com a carga e as reps da série N do último treino. Enquanto a pessoa não mexe, o valor aparece em tom secundário (contraste de texto, ≥ 4,5:1), com o ícone de histórico e "como no último" embaixo. "Feito" registra o fantasma sem digitar. Ao tocar em − ou + (ou arrastar), o valor fica sólido. Se a pessoa subiu a carga numa série, as próximas que ela ainda não mexeu seguem a carga nova.
- **Mapa de acompanhamento na Evolução:** §5.

### 2.7 Descanso: anel (decidido na rodada 4)

- **O anel** de 170 px aparece no palco, com a imagem apagada atrás (16%). Ele **esvazia** com o tempo (`stroke-dashoffset` de 0 a 100, só ele e o texto mudam, a cada 250 ms). Tocar no anel pausa e continua.
- **Ajustes no terço de baixo:** −15 (60 × 56 px) · "Começar série N" · +15 (60 × 56 px), no lugar do "Feito". Isso tirou o contra da rodada 3 (ajustes no meio da tela, fora do polegar).
- **Animação de volta, quando acaba:** o anel se enche de novo no destaque (300 ms) e vira **"Vai!"** com "série N" embaixo; pulsa; 700 ms depois a tela volta à série, **uma onda** (anel de 3 px do destaque) sai do centro do palco e cresce até 5× sumindo em 850 ms; o chip da série de agora e o "Feito" pulsam; **o foco vai para o "Feito"**; o aviso diz "Vai! · série N de M". Com "reduzir movimento": sem pulso nem onda, "Vai!" por 400 ms e o foco volta igual.
- **Sem vibrar na web.** Som e aviso com a tela bloqueada seguem o app de hoje (push).
- A faixa de vidro saiu do preview.

### 2.8 Ícones: Lucide (decidido na rodada 4)

- **Lucide** (ISC) em todo o treino, estados e ações: traço de 1,8 px, pontas redondas, grade de 24. Os SVG ficam em `vendor/icones/lucide` com a LICENSE; os que faltavam no treino (painel abrir/fechar, busca, lista, limpar) são do mesmo pacote.
- **A barra de navegação** segue com os ícones próprios aprovados na D-01 (par inativo/ativo).
- **O que incomodava o dono** eram os "boxezinhos com round e cor padrão de IA". Regra para não voltarem:
  - ícone **solto** ao lado do texto (dica ícone + texto) ou **dentro de um botão de verdade** (alvo de 44 px, fundo neutro do vidro ou nenhum);
  - **nunca** quadradinho ou círculo colorido só para enfeitar um ícone (nem no destaque, nem em tons pastel, nem em grade de "features");
  - o fim do treino perdeu o medalhão de 96 px cheio no destaque: agora é o check de 64 px solto, na cor do destaque;
  - a amostra de famílias (ícones em caixinhas) saiu do preview junto com Phosphor e Tabler.
- Como testar: procurar no diff por um ícone cujo pai tenha `background` de cor e `border-radius` sem ser botão; o ui-reviewer marca como "Quebrado".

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

**O que vale sempre:**

- a mesma escala leve, média e forte, com o nível escrito, uma legenda e as cores do aviso ao ruim (contraste em §7.2);
- tipo em chips;
- histórico do local;
- "Salvar e ajustar o treino";
- o aviso de profissional sempre visível na folha: "Isto não é diagnóstico. Dor forte, que piora, que acorda você ou vem com formigamento: procure um médico ou fisioterapeuta.";
- o botão "Ajustar o treino com o Chat", que abre o Chat com a dor já descrita (skill de dor).

**Decidido pelo dono (rodada 3): A · Toque no corpo, boneco Esporo.** B (dores ativas primeiro) e C (linha do tempo) saíram do preview.

### 4.1 Fluxo de toque preciso (rodada 4, decidido)

O corpo pequeno dava clique errado. Agora:

1. **Tela inicial do mapa:** só o que já está marcado. Um cartão "Marcadas agora · 3 dores" com o corpo (frente e costas, 170 px de altura) onde só as porções e articulações marcadas aparecem pintadas, a legenda leve/média/forte, a lista das dores (nome com lado, nível, tipo, desde quando, fortalecimento) e **"Ver detalhes"** (o botão principal). O corpo dessa tela não recebe toque de marcar. Embaixo: "Ajustar o treino com o Chat" e "Passaram: …".
2. **Marcar:** "Ver detalhes" (ou tocar numa dor da lista) abre a **sheet grande que cresce do elemento**, do topo (52 px) até o fim da tela. Dentro, de cima para baixo: busca, **Frente | Costas | Lista** e o corpo **ampliado**, um lado por vez, com 470 px de altura (1,9× o desenho; 2,3× no computador). Tocar numa dor da lista já abre com ela escolhida e na vista certa.
3. **Cada toque acerta uma porção.** Teste de toque: o centro do dedo e mais 8 pontos num anel de 12 px.
   - centro dentro de uma porção só → ela;
   - centro no círculo de dentro de uma articulação → a articulação;
   - centro em duas coisas (ex.: músculo e o halo da articulação) ou fora de tudo com duas ou mais vizinhas no anel → **seletor das vizinhas**: um balão de vidro "Qual destes?" no ponto do toque, com até 4 botões de 48 px. É **um toque a mais**, nunca 3 ou 4;
   - fora de tudo, com uma vizinha só → ela; com nenhuma → nada muda.
4. **Escolhida a porção**, o painel entra revelado por máscara logo abaixo do corpo (a sheet rola até ele): nome com lado, leve/média/forte, tipo, histórico, "Salvar e ajustar o treino" e o aviso de profissional. Salvar fecha a sheet, volta ao cartão e a linha da dor pulsa.
5. **Busca** (campo de 16 px, sem acento, cada palavra precisa aparecer, no máximo 6 resultados): acha por nome popular ou técnico, em pt-BR. Ex.: "batata" → Panturrilha; "isquio" → Posterior de coxa; "omoplata" → Escápula; "TFL" → Lateral da coxa. Cada resultado tem "Esq." e "Dir." (44 px) ou "Marcar" (cervical e lombar). O "limpar" entra com crossfade e blur.
6. **Lista:** todas as porções por região, com os mesmos botões de lado: Pescoço e coluna · Ombros e escápulas · Braços · Tronco · Quadril e coxas · Pernas e pés.
7. **Fecha** no ×, no fundo, arrastando para baixo (rubber band) ou com **Esc**, e o foco volta ao elemento que abriu a sheet (o "Ver detalhes" ou a linha da dor tocada), com a posição da lista preservada.

**No computador:** o resumo fica à esquerda (o corpo estica para encher a coluna) e o seletor preciso fica sempre aberto à direita, com o corpo de 520 px; "Ver detalhes" leva o foco para a busca.

### 4.2 Porções que dá para marcar

**26 porções de músculo** (cada uma com lado esquerdo e direito) e **as 16 articulações de hoje**. As 20 entradas do desenho da rodada 3 eram 18 porções distintas (deltoide lateral e antebraço aparecem nas duas vistas); a rodada 4 juntou 8 que faltavam para dor.

| Região | Porção (vista) | Também acha por |
|---|---|---|
| Pescoço e coluna | **Pescoço** (frente, nova) | esternocleidomastoideo, ECOM, escalenos, torcicolo |
| | Trapézio (costas) | trapézio superior, médio, cangote |
| | Lombar (costas) | eretores da espinha, paravertebrais, parte baixa das costas |
| Ombros e escápulas | Deltoide anterior (frente) | frente do ombro |
| | Deltoide lateral (frente e costas) | deltoide médio, lado do ombro |
| | Deltoide posterior (costas) | parte de trás do ombro |
| | **Manguito rotador** (costas, nova) | infraespinhal, supraespinhal, redondo menor, subescapular |
| | **Romboides** (costas, nova) | entre as escápulas, meio das costas |
| Braços | Bíceps (frente) | bíceps braquial, braquial, muque |
| | Tríceps (costas) | tríceps braquial, parte de trás do braço |
| | Antebraço (frente e costas) | flexores e extensores do punho, braquiorradial |
| Tronco | Peito superior (frente) | peitoral maior clavicular |
| | Peito inferior (frente) | peitoral maior esternal |
| | **Serrátil** (frente, nova) | serrátil anterior, costelas |
| | Abdômen (frente) | reto abdominal, barriga |
| | Oblíquo (frente) | lado da barriga, cintura |
| | Dorsal (costas) | latíssimo do dorso, grande dorsal |
| Quadril e coxas | Glúteo (costas) | glúteo máximo, bumbum |
| | **Glúteo médio** (costas, nova) | glúteo mínimo, lado do quadril, abdutores |
| | **Flexor do quadril** (frente, nova) | iliopsoas, psoas, ilíaco |
| | **Adutores** (frente, nova) | parte de dentro da coxa, virilha |
| | Quadríceps (frente) | reto femoral, vasto lateral e medial |
| | **Lateral da coxa** (frente, nova) | trato iliotibial, banda iliotibial, TFL |
| | Posterior de coxa (costas) | isquiotibiais, isquiossurais, bíceps femoral |
| Pernas e pés | Canela (frente) | tibial anterior, canelite |
| | Panturrilha (costas) | batata da perna, gastrocnêmio, sóleo, gêmeos |

**Articulações (16):** ombro, cotovelo, punho, quadril, joelho e tornozelo, cada uma com lado (12); escápula direita e esquerda (2); cervical (1); lombar, a coluna (1). Na busca: "pulso" → Punho, "patela" ou "menisco" → Joelho, "omoplata" → Escápula, "tendão de aquiles" → Tornozelo.

**Ficou de fora de propósito:** mão, pé e fáscia plantar (sem exercício que o app ajuste por eles hoje; a nota livre cobre). Para entrar depois, é uma linha no mapa de porções e uma forma no desenho.

**Chaves no app:** `<porção>-e` e `<porção>-d` (ex.: `manguito-d`), articulações como hoje (`ombro-e`, `cervical`, `lombar-j`). O nome escrito é sempre "Nome · lado direito", que evita erro de gênero ("panturrilha direito").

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

Levantamento de `apps/web/src/screens/treino`, `treino-resumo`, `evolucao` e `corpo`, atualizado nas rodadas 3 e 4 (o que mudou está marcado com **r3** e **r4**). **Status:**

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
| Referências: última vez, últimas 4, melhor marca (e1RM), e1RM hoje com "recorde", aviso por academia | **r3:** linha "Último treino · data · academia" com cada série + fantasma (§2.6); **r4:** e1RM ao vivo com recorde oculto, selo só quando bate (§2.5); últimas sessões na página de detalhe da Evolução (§5) | coberta (aviso por academia = a academia escrita na linha e "Primeira vez neste exercício em …") |
| Linha por série: "última", kg, reps (ou tempo), ✓ que conclui e desfaz | Chips + último treino + stepper com fantasma (2.3, 2.6) | coberta (tempo em s falta desenhar) |
| Seletor Tempo \| Reps | Segmentado no cartão B | falta desenhar |
| Adicionar série (até 12) e remover a última pendente | **r3:** chip "+" no fim dos chips de série | coberta em parte (adicionar; remover a última pendente falta desenhar) |
| Botão grande "Concluir série N · kg × reps", próximo exercício, terminar, avanço sozinho | "Feito" do cartão B; avanço sozinho | coberta |
| Descanso automático (−15/+15, pular, "Vai!", vibra, apita, push; tempos por superset e circuito) | **r4:** anel no palco que esvazia; −15/+15 no terço de baixo; "Vai!" com onda e foco de volta (§2.7); "Começar série N" pula | coberta (**r4:** não vibra na web, decisão do dono; som, push e tempos especiais seguem o app) |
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
| Mapa de dor: 16 articulações, leve/média/forte, tipo, quando, exercício, nota, salvar e ajustar | **r4:** tela inicial só com as marcadas + sheet grande com Frente \| Costas \| Lista, busca e seletor das vizinhas; 26 porções + as 16 articulações (§4.1, §4.2) | coberta (quando, exercício e nota falta desenhar) |
| Dores ativas: fortalecimento, evitados, Melhorou, Passou, aviso médico | **r4:** lista do cartão "Marcadas agora" com fortalecimento; "Passaram" embaixo (§4.1) | coberta em parte (evitados, Melhorou e Passou como ação falta desenhar) |
| Navegação no computador (barra lateral de hoje) | **r4:** lateral de vidro retrátil (ícones ↔ ícones + nome), tablet recolhido (§12) | coberta |
| Medidas (braço, cintura), peso da semana, atalho para a Evolução | Aba Corpo da Evolução (gráfico de peso da rodada 1) | readaptada |
| Dor muscular 0/1/2 no check-in | Diário (fora desta parte) | readaptada |

**O que mudou na rodada 4:** e1RM ao vivo com recorde oculto; descanso só no anel, com os ajustes embaixo e o "Vai!"; ícones Lucide sem caixinha; mapa de dores com toque preciso, busca e lista (8 porções novas); lateral retrátil; computador sem espaço vazio (treino, gráficos, dores e evolução em mestre e detalhe).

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
- evitados, Melhorou e Passou como ações nas dores;
- quando, exercício e nota da dor.

Nada disso é desta parte: vai para a parte 2 da D-02 (§10), que desenha sheets, segmentado, campos e estado vazio.

## 7. Medidas

### 7.1 Desempenho

**Rodada 4: tempo até o primeiro quadro depois do toque** (Doherty, §13), Chrome headless a 390 px, do `click` ao `requestAnimationFrame` seguinte: abrir a sheet de dores 9 ms; toque ambíguo no corpo até o seletor 16 ms; escolher a vizinha 18 ms; busca a cada letra 13 ms (redesenha só o seletor e devolve o foco); Feito 11 ms; +15 s 13 ms; Começar série + carga 18 ms; recolher a lateral 14 ms. Todos abaixo de 100 ms; o resultado completo (fim da mola) fica em 800 ms e pode ser interrompido. As cenas de fps abaixo são da rodada 3: na rodada 4 a faixa saiu (menos uma animação no descanso) e o anel só muda o `stroke-dashoffset`; o mapa de dores ganhou 8 porções (mesmo SVG, sem animação). Peso do código (gzip -9): `d02-r4.css` 4,4 KB e `d02-r4.js` 6,3 KB, sem dependência nova.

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

**360 de 360 pares passam** (36 por tema e aparência × 5 temas × escuro e claro), e o validador ordinal da skill passa nos 10. Rodado de novo na rodada 4: as peças novas (selo do recorde, "Vai!", seletor das vizinhas, busca, lateral) usam só pares já medidos (texto sobre vidro e preenchimento, destaque sobre o fundo, nível de dor). Na rodada 3 entraram 9 pares do cartão aberto, medidos sobre o vidro com o preenchimento: valor fantasma (secundário) e valor digitado no campo, contagem e rótulo na faixa de descanso cheia, número e ✓ do chip feito, borda do chip de agora e o esporo, série atual do último treino e o halo do músculo (peça). O rótulo da faixa ficava em 3,6–4,4:1 no secundário e passou a usar o texto. Na rodada 2 entraram: o corpo (porção neutra, principal, ajuda, principal × neutra) e a dor (leve, média, forte, forte × leve). O validador ordinal da skill dataviz (`validateOrdinal`) também passa em todos, para o par 2ª vez → 1ª vez. Mínimos usados:

- marca de gráfico, silhueta, músculo e botão contra o fundo: ≥ 3:1;
- texto: ≥ 4,5:1, inclusive no balão de vidro;
- degrau da 2ª vez: ≥ 2:1, porque tem legenda, valor escrito e tabela;
- porção neutra do corpo: ≥ 1,4:1 (é peça; a informação está na porção destacada e no nome escrito); dor leve e porção que ajuda: ≥ 2:1 (degrau ordinal, com rótulo e legenda);
- músculo × silhueta: razão ≥ 1,8 ou ΔE ≥ 30. No Enoki claro o destaque ficava perto da silhueta (1,72), e o músculo passou a usar o tom do botão de destaque, que é mais escuro.

### 7.3 Telas conferidas

**Rodada 4** (screenshots `r4-*.png` em `../myko-design-preview/d02-treino-graficos/shots/`):

- **390:** selo "Novo recorde · e1RM 79,2 kg" depois de +carga; anel no descanso com −15 · Começar série 2 · +15; "Vai!"; dores (cartão "Marcadas agora"), sheet com o ombro escolhido, busca "batata", lista por região; a página inteira;
- **computador:** 1024 (tablet, lateral recolhida), 1280, 1280 com a lateral recolhida pelo botão, 1600 e 1920; treino, gráficos 2 × 2, dores (resumo + seletor) e evolução (lista + detalhe) sem buraco;
- **fluxo no Chrome headless:** abrir a sheet → toque entre ombro e peito → seletor "Ombro · lado direito / Peito superior · lado direito" → escolher → busca "batata" → Panturrilha, "isquio" → Posterior de coxa (o foco fica no campo) → toque no meio do quadríceps escolhe direto → Feito → +15 → Começar série 2 → +carga → recolher a lateral;
- **erros:** nenhum erro de console ou de CSP (só o 404 do favicon do servidor de teste); nenhuma rolagem lateral em 390, 1280 e 1600.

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
- **Rodada 4:**
  - o recorde só conta com reps de 1 a 12 e com histórico do exercício na academia (a 1ª vez cria a base sem selo);
  - o selo do recorde fica no canto do palco, para não empurrar o registro quando aparece;
  - no descanso, −15 e +15 foram para o lado do botão principal (terço de baixo), e o "Vai!" dura 700 ms antes de voltar à série;
  - as 8 porções novas foram escolhidas pelas dores mais comuns em academia (manguito, romboides, trapézio, lombar, adutores, flexor do quadril, banda iliotibial, glúteo médio); mão, pé e fáscia plantar ficaram de fora;
  - o nome com lado é "Nome · lado direito" (evita erro de gênero);
  - o modo treino no computador não tem a lateral (é tela cheia, como no iPhone);
  - o fim do treino trocou o medalhão colorido pelo check solto (regra dos ícones).
- **Rodada 3:**
  - se a pessoa sobe a carga numa série, as próximas que ela ainda não mexeu seguem a carga nova (o fantasma continua nas reps);
  - "sobrar 1–2" foi para o rótulo de Reps, para a cabeça do cartão caber em 390 px;
  - o corpo particionado saiu do cartão do treino, porque a porção trabalhada já está na imagem;
  - no último treino série a série, a barra é carga × reps (o volume da série);
  - a "carga da melhor série" da Evolução é estimada do e1RM para 8 reps (dado fictício);
  - o chip "+" adiciona uma série com a carga de agora;
  - o desfoque atrás do cartão aberto só existe no Alto.

## 9. Escolha do dono

**Tudo decidido; a parte treino e gráficos está FECHADA** (rodada 4): modo treino B numa tela só; gráficos 1 · Sólido arredondado; último treino como fantasma; **e1RM ao vivo com recorde oculto**; **descanso no anel** com "Vai!"; **ícones Lucide**; mapa de dores por toque no corpo (Esporo) com **toque preciso, busca e lista**; evolução em lista + "Ver no mapa" com página de detalhe; **lateral retrátil** e **nada de espaço vazio**; as 10 dicas (§13). A dica 10 continua proposta minha, sem confirmação do dono.

## 10. O que fica para a parte 2 da D-02

Este PR entrega só a parte 1 (treino e gráficos) e a issue #382 continua aberta. Os critérios de aceite da #382 que **este documento não fecha** e onde ficam:

| Critério da #382 | Situação neste PR | Vai para |
|---|---|---|
| 3 a 4 opções de cada componente | Fechado para treino, gráficos, ícones, mapa de dores e evolução (rodadas 1 a 4; as opções descartadas estão em §1 e §2.2). Faltam botões, transições entre telas, sheets, campos, seletor, aviso, estado vazio, esqueleto, segmentado, convite e cadastro com consentimento (L-06) e "Gerando seu treino" | parte 2 |
| Árvore do menu e checklist de telas sem saída | Só a apresentação do menu (lateral retrátil, §12.2) e a pílula. A árvore e o checklist (inclusive Conta e Segurança) ainda não foram escritos | parte 2 |
| Constraints de UI escritas | Parcial: §11 (vidro, alvo, raio, cor de destaque, movimento) e §13. Faltam a grade de 4 px e a densidade máxima por cartão | parte 2 |
| Escolhas registradas e issues de aplicação por zona | Escolhas da parte 1 registradas aqui. Atualizar `docs/DESIGN.md` e abrir as issues de aplicação, separadas por zona, é da parte 2, depois da decisão do dono sobre o resto do catálogo | parte 2 |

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
| Ícone de licença livre, com a licença junto | **Lucide (ISC), decidido na rodada 4**, em `vendor/icones/lucide`; Phosphor e Tabler saíram do preview; Solar (CC BY 4.0) e SF Symbols (só Apple) de fora | npm registry (campo `license`) e os arquivos LICENSE |
| Ícone sem caixinha decorativa | Ícone solto ao lado do texto ou dentro de um botão de verdade; nunca dentro de quadrado ou círculo colorido só de enfeite | Pedido do dono (rodada 4); skill `ui-ux-pro-max` (evitar padrões genéricos) |
| Sem espaço vazio | Grade por largura do contêiner, cartões que esticam, colunas que dividem o número de cartões (§12) | Pedido do dono (rodada 4) |

**Fontes:**

- Apple HIG, Materials: developer.apple.com/design/human-interface-guidelines/materials. O WebFetch só trouxe o título; as regras vêm do HIG e da WWDC25 que conheço. Conferir na página antes de citar literalmente.
- Material 3, Motion: m3.material.io/styles/motion. Mesma ressalva.
- shadcn/ui: ui.shadcn.com/docs/changelog, `2025-10-new-components` e `2026-03-luma`.

## 12. Layout: sem espaço vazio e menu retrátil (rodada 4, decidido)

### 12.1 Regra de layout

Vale no iPhone e, principalmente, no computador. Conferido em 390, 1024 (tablet), 1280, 1600 e 1920.

1. **Nada de buraco.** Nenhuma área vazia dentro do conteúdo: cartão órfão com espaço ao lado, coluna curta ao lado de uma longa, cartão grande com pouco dentro.
2. **A grade segue o contêiner, não a janela.** Use `@container` na tela (a lateral aberta ou recolhida muda a largura útil). Margem lateral fixa de 40 px no computador e 16 px no iPhone; o conteúdo centraliza com largura máxima (treino 1280 px, gráficos 1500 px), e as margens que sobram ficam iguais dos dois lados.
3. **Colunas que dividem o número de cartões.** 4 gráficos → 1 coluna abaixo de 760 px, 2 × 2 acima. Se sobrar um, ele estica pela linha (`grid-column: 1/-1`), como o cartão de séries no detalhe da evolução.
4. **Cartões esticam.** Na mesma linha, a mesma altura (`align-items: stretch`), e o gráfico encosta embaixo. As linhas da grade usam `minmax(auto, 1fr)`: enchem a altura da tela quando cabe e nunca espremem o conteúdo.
5. **Colunas de mestre e detalhe rolam sozinhas.** Evolução (lista | detalhe) e dores (resumo | seletor) ocupam a altura toda; a coluna curta estica a lista (linhas com `minmax(84px, 1fr)`) ou o corpo, em vez de deixar vazio embaixo.
6. **Só o que cabe com boa UX.** Para encher o espaço, estica o que já existe (imagem, corpo, linhas); nada de pôr um cartão a mais só para tapar buraco.
7. **iPhone:** o cartão do treino preenche a tela (o palco absorve a sobra); a tela de dores empilha corpo e lista em vez de deixar o corpo numa coluna com vazio embaixo.

**Como fica em cada tela do computador:**

| Tela | Layout |
|---|---|
| Modo treino | Sem lateral (tela cheia). Lista da sessão (1 fr) + cartão aberto (1,7 fr), as duas na altura toda; os cartões da lista esticam e a miniatura cresce |
| Gráficos | 2 × 2 enchendo a altura; 1 coluna abaixo de 760 px |
| Dores | Resumo à esquerda (o corpo estica) e o seletor preciso à direita, sempre aberto |
| Evolução | Lista à esquerda (linhas esticam, a atual com contorno) e o detalhe do músculo à direita; o detalhe vira 2 colunas a partir de 1150 px de tela, com o cartão de séries na linha inteira |

**Como testar:** screenshot em 390, 1280 e 1600 (e 1024 com a lateral recolhida); procurar um retângulo de fundo sem conteúdo maior que um cartão. O ui-reviewer marca como "Quebrado".

### 12.2 Menu do computador retrátil

- **Aberta:** 274 px (lateral de 260 px + 14 de margem), ícone + nome. **Recolhida:** 98 px (84 + 14), só ícones de 60 px de largura, com o nome no `aria-label`.
- **Botão** de 44 px no topo da lateral (Lucide `panel-left-close` ↔ `panel-left-open`, com crossfade e blur), `aria-expanded`. Abaixo de 1100 px (tablet) começa recolhida; a escolha da pessoa fica guardada.
- **Animação Liquid Glass:** FLIP só com `transform`, 800 ms com `--mola-abre` (passa um pouco e volta). O vidro da lateral é desenhado em três fatias: as pontas de 28 px ficam fixas (o canto não deforma), a do meio estica em `scaleX` e a ponta direita desliza; o conteúdo desliza junto (`translateX`). Os nomes somem em 120 ms ao recolher e voltam em 250 ms (atraso de 80 ms) ao abrir. Com "reduzir movimento", troca seca.

## 13. 10 dicas: regra e onde aplicar

Para os agentes implementadores seguirem em toda issue de tela. Todas desligam com `prefers-reduced-motion` (troca seca, sem quique) e no nível Econômico ficam curtas (≤ 320 ms, sem quique). Molas em `apps/web/src/app.css` (`--mola-*`, §Movimento do `docs/DESIGN.md`).

| # | Dica | Regra objetiva | Valores | Onde aparece | Como testar |
|---|---|---|---|---|---|
| 1 | Pulse to confirm | Toda ação que grava algo pulsa o elemento que a pessoa tocou (ou o resultado) | Escala 1 → 1,06 → 1 em 500 ms, `cubic-bezier(.3,1.4,.5,1)`, com halo de 0 a 16 px sumindo; selo do recorde 1 → 1,08 com `--mola-press` | Feito, "Vai!", chip da série de agora, selo do recorde, "Salvar e ajustar" (a linha da dor pulsa), porção escolhida | Tocar e ver a classe `.pulsa` (ou a animação) no elemento certo; sem ela com "reduzir movimento" |
| 2 | Expand the same element | O que abre nasce do elemento tocado e volta para ele ao fechar | View Transition, grupo `met`, 800 ms `--mola-abre`; sem suporte, troca seca | Cartão do exercício → cartão aberto; Sair e Trocar; "Ver detalhes" → sheet de dores; linha do músculo → detalhe da evolução | Gravar a tela: o retângulo cresce do botão; fechar volta para ele |
| 3 | Crossfade icons w/ blur | Ícone que troca de estado não pisca: os dois estão no DOM e cruzam | 200 ms de opacidade e blur de 3 px; escala 0,6 → 1 com `--mola-press` (350 ms) | Barra (inativo ↔ ativo), botão da lateral (fechar ↔ abrir), "limpar" da busca, check do exercício | Alternar devagar (DevTools a 10%): os dois ícones aparecem juntos, borrados, no meio |
| 4 | Rubber band past the edge | Arrastar além do limite resiste; soltar volta com mola | Para baixo acompanha o dedo e fecha a partir de 110 px; para cima anda `√dy × 3`; solta com `--mola-gel` (850 ms) | Sheets (treino e dores), rolagem no topo e no fim | Arrastar a alça para cima: anda pouco e volta; para baixo > 110 px: fecha |
| 5 | Reveal with masks | Conteúdo novo que entra numa área existente aparece por máscara, não por salto | `clip-path: inset()` de 320 a 450 ms, `cubic-bezier(.3,.9,.2,1)` | Selo do recorde (da esquerda), painel da dor e resultados da busca (de cima), título das telas | Ver o recorte andando; nada de `height` animado |
| 6 | Stage the focus | Com algo aberto por cima, o resto recua e só uma coisa pede atenção | Fundo a escala 0,94 e brilho 0,72; barra a 50% e 0,96; desfoque de 6 px atrás do cartão aberto só no Alto; um `.pri` por tela; no "Vai!", o foco do teclado vai para o Feito | Sheets, cartão aberto, sheet de dores, fim do descanso | Abrir a sheet: o fundo encolhe; no fim do descanso `document.activeElement` é o Feito |
| 7 | Fitts | O que se toca muito é grande e fica no terço de baixo | Alvo ≥ 44 px; ação principal 56 px de altura; −15/+15 60 × 56; seletor das vizinhas 48 px; Esq./Dir. 56 × 44 | Cartão aberto, descanso, mapa de dores, lista e busca | Ligar "Zona do polegar" no preview; medir com o ui-reviewer |
| 8 | Hick | Poucas escolhas por vez | Seletor das vizinhas ≤ 4; busca ≤ 6 resultados; barra com 4 destinos + Mais; lateral com 6; chat ≤ 3 sugestões; 1 ação principal por cartão | Mapa de dores, navegação, Chat | Contar opções visíveis em cada passo |
| 9 | Doherty (< 400 ms) | A tela responde no primeiro quadro e o resultado aparece em < 400 ms; a mola pode durar até 800 ms, mas nunca bloqueia | No preview, a rodada 4 mediu só o **primeiro retorno visual**: 9 a 18 ms do `click` ao `requestAnimationFrame` seguinte (o botão vira "Feito" na hora, ação otimista, com aviso e "Desfazer"). O **resultado em < 400 ms não foi medido no preview** (tudo é local, sem rede); quem mede é a issue de aplicação, com dado de verdade | Todo toque; busca redesenha só o seletor | Dois tempos, por `performance.now()`: do `click` ao `requestAnimationFrame` seguinte < 100 ms (primeiro retorno); do `click` até o resultado estar no DOM (selo, lista nova, tela aberta, via `MutationObserver`) < 400 ms. Passar no primeiro não prova o segundo |
| 10 | "Comment tips for #10" (**proposta**, o dono não especificou) | Háptico opcional, **desligado por padrão**, só no app nativo (Taptic); **na web nada vibra** (decisão do dono para o descanso) | Toque curto de 12 ms ao confirmar, quando ligado | Conta → "Vibrar ao confirmar" (app nativo) | Na web, conferir que `navigator.vibrate` nunca é chamado |

**Conferido no preview inteiro (rodada 4):** o que faltava e foi corrigido: rubber band nas sheets do D-02 (só existia na D-01), crossfade no botão da lateral e no "limpar", máscara no selo, no painel da dor e na busca, crescer do elemento na sheet de dores e no detalhe da evolução, foco de volta ao Feito no fim do descanso e o medalhão colorido do fim (trocado pelo check solto).


### 13.1 Peças prontas (#417)

As dicas viraram peças em `apps/web/src/lib/dicas/` (valores e regras em `packages/core/src/dicas.ts`; tokens no bloco #417 de `app.css`). A tela só chama:

| Dica / princípio | Peça | Observação |
|---|---|---|
| 1 Pulse to confirm (M5, M11) | `pulsa(el)` · `pulsa(el, "selo")` | classe `.dica-pulsa` 500 ms; selo 1,08 com `--mola-press` |
| 2 Expandir o mesmo elemento (M8) | `cresceDe(origem, muda, alvo)` · `voltaPara(...)` | grupo `met`; a folha já cresce do toque (#402) |
| 3 Crossfade de ícone | `<IconeTroca de para on />` | CSS `.ic-troca` em `app.css`; a pílula usa os mesmos tokens |
| 4 Elástico | automático na página e em contêiner `overflow:auto` | só onde o nativo falta (`precisaElastico`); a folha tem o dela (#402); `[data-sem-elastico]` desliga |
| 5 Máscara | `revela(el, "cima" \| "esquerda" \| ...)` | `clip-path: inset()` 380 ms |
| 6 Palco | `const soltar = focoEm(el)` | `html.palco-on`; devolve o foco ao soltar |
| 7 Fitts / 8 Hick | `ALVO`, `HICK` (core) · `--alvo`, `--alvo-pri`, `--alvo-folga` | constantes para contar e medir |
| 9 Doherty (M13) | `medeToque(acao, pronto)` | helper de teste; usado no `e2e:navegacao` |
| 10 Háptico | nenhuma: na web nada vibra | teste e `orcamento-js` falham com `vibrate` |
| M1 Cascata | `cascata(lista, chave)` | 35 ms, ≤ 6, só na 1ª entrada |
| M2/M3/M9 | `--dur-entra`, `--dur-sai`, `--ease-out`, `--ease-in`, `--ease-in-out` | sair ≈ 70% de entrar |
| M4 Popover | classe `.entra-popover` / `.sai-popover` | de 0,95, origem em `--origem` |
| M6 Antecipação | `antecipar(el, acao)` | 0,97 em 80 ms, depois age |
| M10 Sem quique | `--trava`; `curvaDe(contexto)` e `podeQuicar` no core | quique só em pulso, recorde, folha solta e anel |
| Tema e modo | `lib/aparencia` | círculo do toque em 360 ms; automático do sistema em crossfade de 320 ms; seca com reduzir |
| Seleção do vídeo (#516, #519) | `<Seg desliza>` · `<Liga>` (`lib/ui/liga.tsx`) · `<Menu>` (`lib/ui/menu.tsx`); regras em `core/selecao.ts` | aba com a frente adiantada, bolinha que estica e menu que nasce do botão; slider não se aplica. Ver `docs/design/decisao-motion-video-selecao.md` |
| Escolha (#481, D-06) | `<GrupoEscolha rotulo tipo><Escolha on titulo sub icone onClick /></GrupoEscolha>` (`lib/ui/escolha.tsx`) | rádio ou caixa em linha de 64 px, marca à direita (círculo × quadrado com ✓), `role` radio/checkbox + `aria-checked`; promove o `Opt` local dos Primeiros passos (o Perfil ainda usa o dele) |
| DiasAneis (#481, D-06 opção 2) | `<DiasAneis dias onAlternar falta />` (`lib/aneis/dias-aneis.tsx`) | o `Anel` da faixa em modo escolha, num cartão sólido com "N dias por semana" e legenda única; cada dia é botão ≥ 44 px com `aria-pressed` e o nome no `aria-label`; `falta` = contorno de atenção |
| TopoPassos (#481, D-06) | `<TopoPassos n total onVoltar pular={{ texto, rotulo, onClick }} />` (`lib/ui/topo-passos.tsx`) | Voltar, "Rótulo · N de M" com M segmentos (M muda com as respostas) e Pular sempre à vista; serve a qualquer fluxo de passos |

### 13.2 Dica × tela (#417)

Quais dicas cada pasta de `apps/web/src/screens/` usa. É a lista da tabela do PR de cada issue de tela (#420–#435, #452–#454) e a que a #455 confere. **Já** = aplicado na #417; **✓** = se aplica e a issue da tela aplica; **—** = não se aplica. Com reduzir movimento tudo é troca seca; no Econômico, ≤ 320 ms sem quique. As dicas 7 (Fitts), 8 (Hick) e 9 (Doherty) valem em toda tela e não se repetem na tabela; a 10 não se aplica na web.

| Tela (`screens/`) | 1 Pulso | 2 Cresce | 3 Crossfade | 4 Elástico | 5 Máscara | 6 Palco | M1 Cascata | M4 Popover | M6 Antecipa |
|---|---|---|---|---|---|---|---|---|---|
| `hoje` | ✓ marcar presença | ✓ box → detalhe | — | **Já** | ✓ título | ✓ detalhe | ✓ cartões | ✓ balão | ✓ Começar |
| `treino` | **Já** concluir série; ✓ "Vai!", chip da série | ✓ cartão do exercício, Sair e Trocar | ✓ check do exercício | **Já** | ✓ selo do recorde (esquerda) | ✓ cartão aberto; foco no Feito no fim do descanso | ✓ exercícios | ✓ menu da série | ✓ Terminar, "Vai!", Começar série |
| `treino-resumo` | ✓ selo do recorde | — | — | **Já** | ✓ selos | — | ✓ linhas | — | — |
| `semana` | ✓ empurrar dia | ✓ dia → detalhe | — | **Já** | ✓ título | ✓ folha | ✓ dias | ✓ menu do dia | — |
| `comida` | ✓ refeição salva, porção escolhida | ✓ item → folha | ✓ "limpar" da busca | **Já** | ✓ resultados da busca (cima) | ✓ folha grande | ✓ refeições | ✓ balão | — |
| `diario` | ✓ salvar | ✓ dia → detalhe | — | **Já** | ✓ resumo | ✓ folha | ✓ entradas | — | — |
| `corpo` (dores) | ✓ "Salvar e ajustar" (a linha pulsa) | ✓ "Ver detalhes" → folha | ✓ "limpar" | **Já** | ✓ painel da dor (cima) | ✓ folha de dores | — | ✓ seletor das vizinhas | — |
| `evolucao` | ✓ recorde | ✓ linha do músculo → detalhe | — | **Já** | ✓ título | ✓ detalhe | ✓ linhas | — | — |
| `vida` | ✓ salvar | — | — | **Já** | ✓ título | ✓ folha | ✓ linhas | — | — |
| `claude` (Chat) | ✓ enviado | — | ✓ enviar ↔ parar | **Já** | ✓ resposta nova | — | — | ✓ sugestões (≤ 3) | — |
| `perfil` | ✓ salvar | — | — | **Já** | — | ✓ folha | — | — | — |
| `conta` | ✓ salvar | — | — | **Já** | — | ✓ folha | ✓ listas | — | ✓ apagar conta |
| `academias` | ✓ aparelho marcado | ✓ academia → detalhe | ✓ check do aparelho | **Já** | ✓ grade nova | ✓ folha | ✓ academias | — | — |
| `mais` | — | — | — | **Já** | — | — | ✓ itens | — | — |
| `primeiros-passos` | ✓ passo concluído | — | — | **Já** | ✓ passo novo | — | — | — | ✓ Concluir |
| `entrar`, `autorizar`, `seguranca` | ✓ entrou | — | ✓ mostrar ↔ ocultar senha | **Já** | ✓ erro do campo | — | — | — | — |
| `legal` | — | — | — | **Já** | — | — | — | — | — |
| Estrutura (pílula e lateral) | — | — | **Já** pílula (barra); ✓ botão da lateral | — | — | **Já** folha | — | — | — |
| Tema e modo (seletor, Conta, sistema) | — | **Já** círculo do toque | — | — | — | — | — | — | — |

**Motion do vídeo, passos 2, 3, 5, 6, 8 e 10 (#517, #518, #520):** segurar para confirmar (`<Botao segurar={fn} onClick={alternativa}>`, já ligado no `BotaoPerigo`), botão que vira progresso (`<Botao progresso={p}>` com `useProgresso()`), esqueleto por forma e passagem por máscara (`<Esqueleto forma="lista|cartao|detalhe">`, `<ComEsqueleto pronto>`); ímã, coração e busca que abre ficam como não aplicáveis. Decisão, motivo e onde foi usado: [`decisao-motion-video-feedback.md`](decisao-motion-video-feedback.md).
