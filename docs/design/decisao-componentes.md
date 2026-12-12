# D-02 · Catálogo de componentes: opções, medidas e escolha

> Issue #382 · fase 10 · zona `design` · Status: **parte 1, rodada 2. Decidido: modo treino B (Cartão que expande) e gráficos 1 (Sólido arredondado). Esperando a escolha do dono nas seções novas (figura, e1RM e recordes, última vez, mapa de dores, evolução por músculo)**. Este PR só tem documento. Base visual fechada na D-01 (`docs/design/decisao-identidade.md` §6): Myko Health, Reishi padrão e escuro ao abrir, 5 temas, Plus Jakarta Sans + Inter nos números, marca Esporos, motor Onda, níveis gráficos Alto/Econômico, só toque, mobile first.

## Padrões aprovados (seguir daqui em diante)

Lista viva: cada decisão do dono entra aqui e vale para toda tela nova. Rodada 2 da D-02, dezembro de 2026.

| Padrão | De onde | Regra curta |
|---|---|---|
| **Reishi** padrão, escuro ao abrir, 5 temas | D-01 §6 | Cores só dos tokens do tema; nada de cor de fora |
| **Pílula** de navegação | D-01 | Barra de vidro em pílula embaixo no iPhone; barra lateral no computador |
| **Sheets que crescem do elemento tocado** | D-01 | View Transition a partir do botão ou cartão, `--mola-abre`; nada de modal que surge do nada |
| **Dica ícone + texto** | D-01 | Estado (feito, atenção, falta) sempre com ícone e palavra; cor nunca sozinha |
| **Onda** | D-01 | Motor de fundo e mola; Alto e Econômico; parado com "reduzir movimento" |
| **Só toque** | D-01 | Nada depende de passar o mouse; alvos de 44 px ou mais |
| **Modo treino: B · Cartão que expande** | D-02 rodada 1 | A sessão é uma lista de cartões; o exercício abre do próprio cartão, com "Imagem \| Registro" |
| **Gráficos: 1 · Sólido arredondado** | D-02 rodada 1 | Canto de 4 px só na ponta, linha de 2 px, 2 px de fundo entre segmentos, rótulo seletivo, tabela como alternativa |

## 1. Onde ver

- **Preview (fora do git):** `../myko-design-preview/d02-treino-graficos/` (pasta irmã do clone). Abrir com um servidor estático (`python3 -m http.server` dentro da pasta) e visitar `index.html`. Todos os dados e imagens são fictícios.
- **Qual arquivo vale para o app:** o `index.html` principal roda sob a mesma CSP do app (`script-src 'self'`, sem script inline; larguras, posições e atrasos só via CSSOM). `publicar/index.html` é a cópia de um arquivo só, com CSS, JS e fontes embutidos de propósito, gerada por `scripts/publicar.mjs` para o artifact privado.
- **O que foi reaproveitado da D-01, sem mudança:** `css/preview.css`, `css/molas.css` (as molas do kit em `linear()`), `css/myko.css` (tokens, vidro, pílula, sheet, dica ícone + texto, níveis Alto/Econômico), `js/temas.js`, `js/contraste.js`, `js/icones.js`, `js/marca.js` e `js/onda.js` (o motor Onda). O que é novo fica em `css/d02.css` e `js/d02-*.js`.
- **Seletores:** opção do modo treino (B decidido; A e C ficam para comparar), estilo do gráfico (1 decidido), **Figura**, **e1RM e recordes**, **Última vez**, **Mapa de dores**, **Evolução por músculo**, tema, aparência, gráficos (Automático, Alto, Econômico), vidro (padrão ou sólido), zona do polegar, áreas seguras e descanso curto de 12 s para testar.
- **Scripts do preview:** `scripts/contraste.mjs` (tabela de contraste; sai com erro se uma linha falhar), `scripts/medir.mjs` (fps e thread principal no Chrome headless), `scripts/cdp.mjs` (screenshot e medida), `scripts/publicar.mjs` (cópia de um arquivo só).

## 2. Modo treino em tela cheia

### 2.1 O fluxo, igual nas três opções

Sessão fictícia: Supino reto (4 × 8, 60 kg), Remada curvada (4 × 10, 50 kg), Desenvolvimento (3 × 10, 18 kg), 11 séries.

| Passo | Como funciona no preview |
|---|---|
| Registrar a série | "Feito" registra a série, mostra um aviso no topo e entra no descanso |
| Descanso | Anel com contagem (75 a 90 s no real; 12 s com o seletor de teste). −15 s e +15 s ao lado. Tocar no anel pausa |
| Próxima série | Começa sozinha quando o descanso acaba (o botão pulsa e o aviso diz a série), ou por "Começar série N" |
| Trocar exercício | Sheet que cresce do botão tocado: ir para outro exercício da sessão ou substituir o atual por uma de duas alternativas |
| Ajuste rápido | Carga (passo de 2,5 kg na barra, 2 kg no halter) e reps com − e + de 64 × 56 px, na zona do polegar. O número pulsa ao mudar |
| Sair | × no topo abre "Sair do treino?". O botão principal é "Continuar treino"; depois vêm "Salvar e sair" e "Descartar este treino" |
| Celular apoiado | Botão no topo: fonte maior, some o texto secundário, a imagem encolhe e a tela fica acesa com a Wake Lock API (Safari 16.4+ e Chrome; onde não houver, o aviso diz isso) |
| Uma mão | Tudo o que se usa a cada série fica no terço de baixo; no topo só as ações raras (sair, trocar, apoiado) |
| Fim | Resumo com séries, volume e tempo, e "Salvar e sair" |

**Imagens:** placeholders próprios em SVG. A silhueta é desenhada com o secundário do tema, o aparelho é mais apagado e o músculo trabalhado vai no destaque do tema. O nome do músculo vem escrito ao lado, porque a cor não pode ser o único sinal. No Alto o movimento é animado em SMIL (sem script, passa na CSP). No Econômico e com "reduzir movimento" a imagem fica parada. Nenhuma foto nem desenho de terceiro. As animações de verdade saem da P-01.

### 2.2 As três opções

**A · Foto em destaque.** A imagem fica no topo, com uns 30% da tela. Embaixo vêm o nome, a série, os ajustes de carga e reps, e no descanso o anel. A barra de vidro no rodapé tem "Trocar" e "Feito".

| Prós | Contras |
|---|---|
| A imagem está sempre à vista: quem não lembra o movimento confere sem tocar | Ocupa ~30% da tela o tempo todo, mesmo para quem já sabe o exercício |
| Lê de cima para baixo: o que fazer, quanto, quando | Com o celular apoiado e a fonte grande, a imagem encolhe para caber o registro |
| É a mais perto do app de hoje (cartão de exercício + modo treino) | A imagem animada roda durante a série toda e gasta um pouco mais de bateria (no Econômico ela para) |

**B · Cartão que expande.** A sessão aparece como lista de cartões. O exercício abre do próprio cartão, com o padrão de sheet aprovado na D-01 (View Transition, `--mola-abre`). Um segmentado "Imagem | Registro" (ou um toque na imagem) alterna as duas vistas. "Feito" fica embaixo nas duas vistas.

| Prós | Contras |
|---|---|
| Usa o padrão já aprovado na D-01: nada novo para aprender | Ver a imagem durante a série custa um toque a mais, e voltar ao registro também |
| A lista da sessão fica a um toque, para ver o que vem e mudar a ordem | Tem dois níveis: é preciso deixar claro que o ‹ fecha o cartão e não sai do treino |
| Imagem e registro ganham a tela inteira, cada um na sua vez | A transição do cartão é a mais pesada das três (View Transition em tela cheia) |

**C · Foco total.** A série aparece em número gigante (104 px; 132 px com o celular apoiado), com carga e reps logo abaixo. "Feito" é um botão redondo de 148 px com um pulso que respira e, no descanso, vira o anel no mesmo lugar. A imagem abre por "Ver exercício" ou deslizando para cima.

| Prós | Contras |
|---|---|
| É a que menos põe na tela: série e "Feito" se leem de longe | Quem não lembra o exercício precisa tocar ou deslizar |
| O botão "Feito" vira o anel do descanso: um lugar só para olhar e tocar | O botão redondo ocupa a zona do polegar, e os ajustes sobem um pouco |
| É a mais leve: sem imagem animada durante a série | Fica mais longe do app de hoje |

Na rodada 1 eu recomendei A. **O dono decidiu B · Cartão que expande.** As seções 2.3 a 2.6 desenham o B por dentro.

### 2.3 Cartão B: editar a série depois de feita (decidido como pedido)

- **Cabeça do cartão:** miniatura de 64 px do exercício (toque abre a vista Imagem), nome e detalhe (Supino reto · com barra · banco reto).
- **Chips das séries:** `1 ✓ 2 ✓ 3 • 4`, cada chip com 44 px de altura. ✓ = feita, ponto = agora, vazio = falta. Tocar num chip pula para a série.
- **Corrigir uma série feita:** tocar no chip dela reabre carga e reps **no próprio cartão**, sem modal novo. A linha diz "Editando a série 1 · feita". Cada toque em − ou + grava e avisa "Série 1 corrigida · 60 kg × 9".
- **Stepper grande ou arrastar:** os botões − e + seguem com 64 × 56 px. Também dá para arrastar o número para os lados (18 px = um passo de carga ou uma rep); ao soltar, grava.
- **Desfazer "feito":** no modo edição, a barra de baixo troca para "Desfazer" e "Voltar à série N". Desfazer devolve a série para "agora", com o aviso "Série 1 desfeita". Sem confirmação, como hoje: dá para refazer com um toque.
- **Faixa do corpo:** entre a última vez e o stepper, o corpo particionado (2.4) mostra as porções trabalhadas, com os nomes escritos ("peito superior, peito inferior · ajuda: deltoide anterior, tríceps").
- **Vista Imagem:** o movimento animado em cima e o corpo de frente e de costas embaixo, com a legenda principal/ajuda.

### 2.4 Figura do corpo: 3 estilos (seletor "Figura")

Um só mapa de porções, desenhado no preview e sem nada de terceiro. Frente: deltoide anterior e lateral, peito superior e inferior, bíceps, antebraço, abdômen, oblíquo, quadríceps e canela. Costas: trapézio, deltoide posterior e lateral, tríceps, antebraço, dorsal, lombar, glúteo, posterior de coxa e panturrilha. A porção principal vai no destaque do tema. A que ajuda vai num degrau mais apagado do mesmo destaque. As outras ficam numa peça neutra. Os nomes vêm sempre escritos. No Alto, a porção principal "respira" devagar; no Econômico e com "reduzir movimento", fica parada.

| Estilo | Como é | Prós | Contras |
|---|---|---|---|
| **Esporo · formas arredondadas** | Cada porção é uma forma cheia e macia; o vão entre elas separa as porções | Mesma linguagem da marca Esporos; lê bem pequena (miniatura, cartão de dor) | Menos anatômica; porções pequenas (antebraço, canela) viram pontinhos |
| **Micélio · traço orgânico** | Contorno fino com uma hifa tracejada por dentro; só a porção trabalhada é cheia | O mais leve e editorial; o destaque salta sem cor extra | Traço fino some de longe (celular apoiado); muitas linhas no tronco |
| **Low-poly macio** | Facetas em dois tons, junções arredondadas | Dá volume, parece 3D leve | 6 a 7 facetas por porção (SVG mais pesado); estilo pode envelhecer rápido |

**Minha recomendação: Esporo.** É o único que funciona nos três tamanhos (miniatura de 44 px, faixa do cartão e mapa de dores) e é o que mais parece Myko. Uma variação possível: Micélio só na vista Imagem, que é grande.

### 2.5 e1RM e recordes no cartão

**ERM (fala do dono) = e1RM + recordes.** e1RM é a carga estimada para 1 repetição a partir de carga × reps. O app já calcula com a fórmula de Epley (`packages/core/src/loads.ts`: `kg × (1 + reps/30)`). Recorde é o maior e1RM antes de hoje, por exercício e por academia nas máquinas. O app já mostra isso no modo treino ("e1RM hoje", "Melhor marca", selo "recorde"), no resumo do treino encerrado (PRs), no treino-resumo (força dos exercícios-chave) e na Evolução (e1RM com recorde). O preview usa a mesma fórmula.

| Opção | Durante a série (cartão B) | Prós | Contras |
|---|---|---|---|
| **A · e1RM ao vivo** | "e1RM 76,0 kg · recorde 72,8 · 05/12", que muda ao mexer em carga ou reps; quando passa o recorde, aparece "Novo recorde" com pulso (mola de toque) | Ajuda a escolher a carga; é o que o app já mostra, só que ao vivo | Mais um número na tela; quem não conhece e1RM pede uma explicação curta na 1ª vez |
| **B · Só quando bate** | Nada até a série passar o recorde; aí o selo "Novo recorde" pulsa | Cartão limpo; o recorde vira surpresa boa | Não ajuda a escolher a carga |
| **C · Quanto falta** | "Para bater o recorde (72,8): 62,5 kg × 8 ou 60 kg × 9" | Traduz o e1RM em carga e reps, que é o que se ajusta | Pode empurrar para a falha quando o plano pede sobrar 1–2 reps; texto longo |

**Nas três opções, igual:**

- ao registrar uma série que bate o recorde, o aviso diz "Novo recorde · e1RM 87,8 kg";
- o resumo do fim lista "Recordes de hoje (e1RM)", com o valor de antes;
- na Evolução por músculo, a linha do e1RM marca cada recorde com um anel vazado no gráfico sólido arredondado (§5).

**Minha recomendação: A · e1RM ao vivo**, com a explicação curta na primeira vez. É o que o app já tem, agora sem precisar abrir as referências. Se o dono achar que é número demais, B é o recuo natural.

### 2.6 "Última vez"

Hoje o app já mostra a última vez em duas formas:

- a coluna "última", com o kg × reps da mesma série na sessão anterior;
- a média da última vez no bloco de referências.

Os dois vêm filtrados pela academia nas máquinas e polias.

| Opção | Como é | Prós | Contras |
|---|---|---|---|
| **A · Linha discreta** | "Última vez · 05/12: 57,5 kg × 8" sob a meta, com tendência em ícone + texto ("subiu 2,5 kg") | Uma linha só, com data e tendência | Mostra uma série, não a sessão |
| **B · Fantasma nos campos** | "antes 57,5" e "antes 8" dentro dos campos de carga e reps | Compara sem mexer o olho; é o que o app faz hoje (coluna "última") | Texto pequeno; sem data nem tendência |
| **C · Mini-histórico** | Linha "Últimas vezes" fechada que abre as 3 sessões série a série e um sparkline do e1RM | A sessão inteira de antes e a tendência | Um toque a mais; o cartão cresce quando aberto |

**Minha recomendação: B · Fantasma nos campos, com a data e a tendência de A numa linha só** quando houver espaço (celular não apoiado). B mantém a paridade com a coluna "última" de hoje; C fica como a porta para "Suas cargas" do detalhe do exercício.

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

### 3.2 Os quatro estilos

| Estilo | Como é | Prós | Contras |
|---|---|---|---|
| **1 · Sólido arredondado** | Barras com 4 px de canto só na ponta, linha de 2 px, anel de 12 px | Segue a skill dataviz ao pé da letra; lê bem nos 5 temas, claro e escuro; o mais barato | O mais "comum"; no Reishi (destaque prata) fica sóbrio demais para quem gosta de cor |
| **2 · Linha fina** | Linha de 1,5 px sem área, hastes com ponto, barras de 4 px, anel de 6 px | Elegante e editorial; deixa os números grandes serem a estrela | O alvo visual é pequeno (a área de toque continua grande); some de longe, com o celular apoiado |
| **3 · Vidro com reflexo** | Degradê do destaque ao reflexo do tema, cartão de vidro, brilho no último ponto | O mais "Liquid"; dá personalidade a Lume e Musgo | Com o degradê, comparar barras fica um pouco menos exato; no Econômico vira o sólido; no Reishi o degradê quase não aparece (reflexo cinza) |
| **4 · Cápsulas (estilo Atividade)** | Traço grosso, pontas redondas, linha de 4 px, anel de 16 px | Lê de longe; conversa com os anéis por dia da D-01 | Marcas grossas escondem diferenças pequenas (0,3 kg); fica parecido com o app Atividade e foge do limite da skill (barra ≤ 24 px, linha de 2 px) |

Na rodada 1 eu recomendei 1, com o 3 só no cartão de destaque. **O dono decidiu 1 · Sólido arredondado.** Ele vale para todos os gráficos novos desta rodada (linha do e1RM, barras de 2×, sparklines).

## 4. Mapa de dores (seletor "Mapa de dores")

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

| Opção | Como é | Prós | Contras |
|---|---|---|---|
| **A · Toque no corpo** | Corpo em cima; tocar abre intensidade, tipo e histórico logo abaixo; dores ativas em lista compacta | Um toque até o registro | Com 3 ou mais dores ativas, a lista fica embaixo da dobra |
| **B · Dores ativas primeiro** | Cartões das dores ativas (miniatura com o ponto, nível, tipo, fortalecimento); o corpo vem depois | O que importa hoje aparece primeiro | Marcar dor nova pede rolar |
| **C · Linha do tempo** | Corpo + histórico de 30 dias; tocar filtra pela região | Mostra se melhora ou volta; bom para levar ao profissional | Menos direto para registrar |

**Minha recomendação: A · Toque no corpo.** É o caminho mais curto para registrar, que é o momento em que a pessoa está com dor. O histórico de C entra como a linha "Histórico" da folha, que já está em A.

## 5. Evolução por músculo (seletor "Evolução por músculo")

**O que vale nas três opções:**

- séries da semana na 1ª e na 2ª vez contra a meta (a barra de dois segmentos do volume);
- e1RM dos exercícios principais em 6 semanas, com os recordes como anéis vazados;
- tendência em ícone + texto ("subiu 11%");
- tudo no Sólido arredondado.

| Opção | Como é | Prós | Contras |
|---|---|---|---|
| **A · Lista por músculo** | Uma linha por músculo (total/meta, 2×, barra, sparkline do e1RM, tendência); tocar abre o detalhe no lugar | Todos os músculos numa tela, de cima a baixo | Pouco "corpo" |
| **B · Corpo clicável** | Corpo pintado pelo volume da semana (4 degraus do neutro ao destaque); tocar abre o músculo | Mostra de relance o que ficou para trás (pernas) | Um toque por número; a cor por volume pede legenda |
| **C · Grade de cartões** | Dois cartões por linha, número grande, barra, sparkline e tendência | Lê de longe; parece os boxes de métrica da D-01 | A 390 px o gráfico fica mínimo |

**Minha recomendação: A · Lista por músculo** como tela, com o corpo de B no topo da aba Corpo da Evolução se o dono quiser o visual. A lista é a que mais se parece com o treino-resumo de hoje (volume por músculo + força).

## 6. Paridade de funcionalidades

Levantamento de `apps/web/src/screens/treino`, `treino-resumo`, `evolucao` e `corpo`. **Status:**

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
| "Como fazer" (carrossel, passos, dicas, mídia do aparelho) | Vista Imagem do cartão + sheet "Como fazer" | readaptada (carrossel e passos falta desenhar) |
| Trocar (mesma parte, Hoje/Sempre, outra parte com aviso, bloqueados por dor, sem aparelho) | Sheet "Trocar" que cresce do botão | coberta em parte (ir/substituir); Hoje/Sempre e bloqueios falta desenhar |
| Editar exercício (séries 1–8, faixa de reps, tirar do treino) | Sheet a partir do ⋯ do cartão B | falta desenhar |
| Fazer junto / Par (superset à mão) | ⋯ do cartão B; selo A1/A2 na lista | falta desenhar |
| Aquecimento com fortalecimento pela dor | Primeiro cartão da lista B, com dica | readaptada |
| Cardio previsto, Registrar cardio, Meu treino atual, "Como foi montado" | Abaixo da lista B | readaptada |
| Aviso de descanso com tela bloqueada (push) | Mesmo convite, no fim da lista | readaptada |
| Menu ⋯: Cancelar, Retirar o treino de hoje, Corrigir séries | ⋯ no topo da lista | readaptada |
| Resumo do treino encerrado (duração, séries, volume vs últimas 4, PRs, médias vs última vez, situação de cada exercício) | Tela de fim (+ "Recordes de hoje") | coberta em parte (volume vs média e situação por exercício falta desenhar) |
| Treinar de novo hoje | Tela de fim | readaptada |
| Mini-barra "Treino em andamento" | Pílula de vidro acima da navegação | falta desenhar |
| Topo do modo treino: sair (o treino continua), séries x/y, relógio, volume vs média, Terminar, ⋯, progresso | Topo do cartão B + lista | coberta em parte (volume % e Terminar falta desenhar) |
| Outros exercícios em miniatura com estado (feito, parcial, não fiz, trocado) | Lista B com dica de estado | coberta (parcial e "não fiz" falta desenhar) |
| Referências: última vez, últimas 4, melhor marca (e1RM), e1RM hoje com "recorde", aviso por academia | Seções 2.5 e 2.6 | coberta (últimas 4 só na opção C; aviso por academia falta desenhar) |
| Linha por série: "última", kg, reps (ou tempo), ✓ que conclui e desfaz | Chips + stepper + fantasma (2.3, 2.6) | coberta (tempo em s falta desenhar) |
| Seletor Tempo \| Reps | Segmentado no cartão B | falta desenhar |
| Adicionar série (até 12) e remover a última pendente | Chip "+" no fim dos chips de série | falta desenhar |
| Botão grande "Concluir série N · kg × reps", próximo exercício, terminar, avanço sozinho | "Feito" do cartão B; avanço sozinho | coberta |
| Descanso automático (−15/+15, pular, "Vai!", vibra, apita, push; tempos por superset e circuito) | Anel do cartão B | coberta (som, push e tempos especiais seguem o app) |
| Não fiz, com motivo em chips (dor leva ao mapa), desfazer, "Prefiro trocar" | ⋯ do cartão B → sheet | falta desenhar |
| Mídia do seu aparelho, exercício personalizado (descrição, YouTube) | Vista Imagem + sheet "Como fazer" | readaptada |
| Aviso quando o treino muda no meio | Dica de atenção no topo | readaptada |
| Tela acesa; fecha sozinho depois de 2 h | Celular apoiado (Wake Lock) | coberta |
| Terminar: pump por músculo (5 níveis), esforço geral (fácil/certo/pesado), dor articular → mapa, marcar "não fiz" | Sheet "Terminar" | falta desenhar |
| Corrigir séries depois de terminar (kg, reps, tempo, apagar série, tirar exercício) | Mesmos chips + stepper do 2.3 dentro de uma sheet | readaptada |
| RIR por série (o banco e a API guardam; o app manda `rir: null`; só a IA grava) | Fica como hoje (meta "sobrar 1–2" em texto) | readaptada |
| Biblioteca (busca, filtros), detalhe do exercício ("Suas cargas", alternativas, mapa de músculos) | Aba Exercícios; mapa de músculos = corpo particionado | falta desenhar |
| Histórico (sessões, cardio, Corrigir, Carregar mais) | Aba Histórico | falta desenhar |
| Cardio (modalidade, minutos, distância, intensidade, kcal, semana, apagar) | Aba Cardio | falta desenhar |
| Treino-resumo: janela 4 semanas/3 meses, volume por músculo com meta, força e1RM, presença, cardio | Evolução por músculo (§5) + gráficos da rodada 1 | coberta em parte (presença e cardio falta desenhar) |
| Evolução: abas Treino, Comida, Saúde, Corpo; períodos até Personalizado; diferença vs período anterior e começo; "Ver os números" | Gráficos da rodada 1 + §5; tabela = "Ver os números" | coberta em parte (seletor de período falta desenhar) |
| Conquistas do período; destaque na Home (Ver/Dispensar) | Cartão de destaque (vidro) | falta desenhar |
| Mapa de dor: 16 articulações, leve/média/forte, tipo, quando, exercício, nota, salvar e ajustar | Mapa de dores (§4) | coberta (quando, exercício e nota falta desenhar) |
| Dores ativas: fortalecimento, evitados, Melhorou, Passou, aviso médico | Mapa de dores (§4) | coberta em parte (Melhorou e Passou falta desenhar) |
| Medidas (braço, cintura), peso da semana, atalho para a Evolução | Aba Corpo da Evolução (gráfico de peso da rodada 1) | readaptada |
| Dor muscular 0/1/2 no check-in | Diário (fora desta parte) | readaptada |

**O que falta desenhar** cabe quase todo em sheets e telas da parte 2 (sheets, segmentado, campos, estado vazio): gerar treino, editar exercício e par, não fiz, terminar (pump e esforço), seletor Tempo \| Reps, adicionar série, mini-barra, biblioteca, histórico, cardio, conquistas e seletor de período.

## 7. Medidas

### 7.1 Desempenho

Mac (Apple Silicon), Chrome headless, 430 × 900 @3x, 6 s por cena, 2026-12-12, refeito na rodada 2 com o B aberto como modo treino e duas cenas novas (corrigir série e mapa de dores). Desta vez a máquina estava na tomada (60 fps). O que separa os níveis é a thread principal e o custo do quadro, medido sem o teto de vsync.

| Cena | Nível | CPU | fps (mediana · médio) | Quadros longos | Thread principal | Custo do quadro (mediana · p95) |
|---|---|---|---|---|---|---|
| Gráficos: repetir a animação a cada 1 s | Alto | 1× | 60 · 60 | 0 | 12% | 0,2 ms · 2 ms |
| Gráficos: repetir a animação a cada 1 s | Alto | 6× | 60 · 60 | 0 | 14% | 1,1 ms · 3 ms |
| Gráficos: repetir a animação a cada 1 s | Econômico | 1× | 60 · 60 | 0 | 2% | 0,6 ms · 17 ms |
| Gráficos: repetir a animação a cada 1 s | Econômico | 6× | 60 · 60 | 0 | 10% | 1,3 ms · 18 ms |
| Cartão B: Feito → descanso → próxima série | Alto | 1× | 60 · 60 | 0 | 7% | 0,1 ms · 0 ms |
| Cartão B: Feito → descanso → próxima série | Alto | 6× | 60 · 60 | 0 | 9% | 0,7 ms · 2 ms |
| Cartão B: Feito → descanso → próxima série | Econômico | 1× | 60 · 60 | 0 | 6% | 0,2 ms · 1 ms |
| Cartão B: Feito → descanso → próxima série | Econômico | 6× | 60 · 60 | 0 | 7% | 0,9 ms · 4 ms |
| Cartão B: corrigir série feita (chip, +carga, e1RM ao vivo) | Alto | 1× | 60 · 60 | 0 | 8% | 0,1 ms · 1 ms |
| Cartão B: corrigir série feita (chip, +carga, e1RM ao vivo) | Alto | 6× | 60 · 60 | 0 | 9% | 0,7 ms · 2 ms |
| Cartão B: corrigir série feita (chip, +carga, e1RM ao vivo) | Econômico | 1× | 60 · 60 | 0 | 6% | 0,2 ms · 2 ms |
| Cartão B: corrigir série feita (chip, +carga, e1RM ao vivo) | Econômico | 6× | 60 · 60 | 0 | 7% | 1,1 ms · 17 ms |
| Mapa de dores: tocar porções | Alto | 1× | 60 · 60 | 0 | 2% | 17,9 ms · 18 ms |
| Mapa de dores: tocar porções | Alto | 6× | 60 · 60 | 0 | 2% | 17,5 ms · 18 ms |
| Mapa de dores: tocar porções | Econômico | 1× | 60 · 60 | 0 | 2% | 17,9 ms · 18 ms |
| Mapa de dores: tocar porções | Econômico | 6× | 60 · 60 | 0 | 2% | 17,5 ms · 18 ms |

- Nenhum quadro longo em nenhuma cena, nem com a CPU 6× mais lenta. No cartão B, a thread principal fica em 6–9%, com quadro de 0,1–1,1 ms na mediana. Corrigir uma série redesenha o cartão inteiro (e1RM ao vivo) e custa o mesmo que o Feito.
- Os gráficos no Alto, a 60 fps, ocupam 12–14% da thread principal (eram 6–7% com o teto de 30 fps); no Econômico, 2–10%.
- **Os p95 de 17–18 ms** (Econômico com CPU 6×) são um quadro de vsync perdido numa rodada, não trabalho: a mediana fica em ~1 ms.
- **No mapa de dores**, os ~18 ms são o intervalo do vsync. Não há animação contínua ali, então a medida sem teto só conta o tempo ocioso. A thread principal fica em 2%.
- Para animar, só `transform`, `opacity` e `stroke-dash*`. O anel do descanso muda só o `stroke-dashoffset` e o texto a cada 250 ms, sem redesenhar a tela.
- **Peso do código novo** (gzip -9): rodada 1, JS do treino, das figuras e dos gráficos 9,7 KB. Rodada 2: corpo particionado 4,2 KB, cartão B, dores e evolução 8,4 KB; `d02.css` inteiro 7,6 KB. O low-poly é o estilo de figura mais pesado no DOM (6 a 7 facetas por porção). Nenhuma dependência nova.
- O iPhone de verdade é o teste que decide (D-01 §8: validar durante um treino).

### 7.2 Contraste (`scripts/contraste.mjs`)

**270 de 270 pares passam** (27 por tema e aparência × 5 temas × escuro e claro), e o validador ordinal da skill passa nos 10. Na rodada 2 entraram: o corpo (porção neutra, principal, ajuda, principal × neutra) e a dor (leve, média, forte, forte × leve). O validador ordinal da skill dataviz (`validateOrdinal`) também passa em todos, para o par 2ª vez → 1ª vez. Mínimos usados:

- marca de gráfico, silhueta, músculo e botão contra o fundo: ≥ 3:1;
- texto: ≥ 4,5:1, inclusive no balão de vidro;
- degrau da 2ª vez: ≥ 2:1, porque tem legenda, valor escrito e tabela;
- porção neutra do corpo: ≥ 1,4:1 (é peça; a informação está na porção destacada e no nome escrito); dor leve e porção que ajuda: ≥ 2:1 (degrau ordinal, com rótulo e legenda);
- músculo × silhueta: razão ≥ 1,8 ou ΔE ≥ 30. No Enoki claro o destaque ficava perto da silhueta (1,72), e o músculo passou a usar o tom do botão de destaque, que é mais escuro.

### 7.3 Telas conferidas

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
- No 1280 o modo treino mostra a lista da sessão ao lado, no lugar do botão "Trocar".

## 9. Escolha do dono

Já decidido (rodada 1): **modo treino B · Cartão que expande** e **gráficos 1 · Sólido arredondado**.

Responder na #382 (a ficha do preview gera o texto):

- **Figura do corpo:** Esporo (recomendado) / Micélio / Low-poly macio.
- **e1RM e recordes:** A · ao vivo (recomendado) / B · só quando bate / C · quanto falta.
- **Última vez:** A · linha / B · fantasma nos campos (recomendado, com a data de A) / C · mini-histórico.
- **Mapa de dores:** A · toque no corpo (recomendado) / B · dores ativas primeiro / C · linha do tempo.
- **Evolução por músculo:** A · lista (recomendado) / B · corpo clicável / C · grade.
- Observações livres.

## 10. O que fica para a parte 2 da D-02

Botões, transições entre telas, ícones, menu e árvore de navegação, sheets, navegação sem beco, campos, seletor, aviso, estado vazio, esqueleto, segmentado, convite e cadastro, "gerando seu treino", as constraints de UI escritas e as issues de aplicação (critérios de aceite da #382).
