# D-01 · Identidade "Myko Health" em Liquid Glass: opções, medidas e escolha

> Issue #381 · fase 10 · zona `design` · Status: **fechado: todas as decisões do dono registradas em §6** (rodada final). O que ficou para o D-02 está em §8. Este PR só tem documento. O nome "Myko Health" (curto `myko`) é **provisório**: nada dele entra no app até o nome fechar.

## 1. Onde ver

- **Preview (fora do git):** `../myko-design-preview/d01-identidade/` (pasta irmã do clone). Abrir com qualquer servidor estático, por exemplo `python3 -m http.server` dentro da pasta, e visitar `index.html`. Tudo é dado fictício.
- **Artifact privado (para abrir no iPhone):** https://claude.ai/artifact/GqQyPf4uC63DHXxYen7TK1 (também comentado na #381).
- **Qual arquivo vale para o app:** o `index.html` principal do preview roda sob a mesma CSP do app (`script-src 'self'`, sem script nem estilo inline no HTML; estilos dinâmicos só via CSSOM). É ele que prova que a escolha é aplicável.
- **`publicar/index.html` é só a cópia autocontida para o artifact:** um arquivo com CSS, JS, fontes e a demo WebGL embutidos **inline de propósito**, porque o artifact precisa de um arquivo só. Não é o que vai para o app; é gerado por `scripts/publicar.mjs` a partir do principal.
- Scripts do preview: `scripts/contraste.mjs` (tabela de contraste, sai com erro se alguma linha falhar), `scripts/cdp.mjs` (screenshot e fps no Chrome headless), `scripts/publicar.mjs` (gera a cópia de um arquivo só).

O preview tem: simulador de iPhone 390 × 844 com 9 telas (Hoje, Treino, Modo treino, Diário, Comida, Chat, Conta, Convite, Personalize o tema), cada uma com barra de vidro, botão principal, anel, barra de progresso, cartão e sheet; visão 1280 com barra lateral de vidro; seletores de tema, destaque (para combinar temas), aparência, fonte, organização, nível de vidro, "Vidro: padrão / sólido", marca, motion e faixa de dias; camadas de zona do polegar e de áreas seguras; seções de temas, fontes, organização, vidro, marca, demo WebGL e a ficha de escolha.

## 2. Como é hoje (para comparar)

Fundo `#0B0B0C`, destaque verde-limão `#C6F432`, Inter declarada mas nunca carregada (cai no sistema), movimento ≤ 250 ms, barra inferior fixa com 5 destinos (Hoje, Treino, Diário, Comida, Chat) e o resto em Mais, barra lateral no computador. `docs/DESIGN.md` e o cartão de tela proíbem glassmorphism e gradiente roxo: se o dono escolher vidro, essa regra muda junto (ver §7).

## 3. Opções

### 3.1 Temas: cinco, todos aprovados, padrão Reishi

**Decisão do dono (#381):** o tema é personalizável e o padrão é o antigo Space Black. **Descartados:** Deep Blue, Cosmic Orange e Lavender. **Rodada 6:**
- o nome "Ônix" saiu;
- todos os nomes vêm do universo do Myko (*mykes*, fungo);
- entraram dois temas limpos: **Reishi**, cinza quase preto laqueado com brilho fino no topo das superfícies, e **Musgo**, claro e limpo.

Cada tema tem superfícies (`bg`, `sup`, `sup2`), texto (`txt`, `sub`), destaque (`acc`, `acc-bg`/`acc-txt`), estados `ok/warn/bad/info` e um reflexo de 4 paradas usado só como realce, agora mais fraco (§3.4f).

| Nome proposto | Alternativa | De onde vem | Base | Fundo escuro | Destaque escuro | Destaque claro (texto) |
|---|---|---|---|---|---|---|
| **Reishi** (padrão, decisão final) | Micélio | o reishi, cogumelo de casca laqueada; o micélio é a rede sob a terra | piano preto laqueado | `#111113` | `#E4E6EB` (prata) | `#2B2D33` (grafite) |
| **Trufa** | Terra | a trufa negra, que cresce escondida na terra | Space Black | `#0A0B0D` | `#8AB4FF` | `#2C5BC9` |
| **Lume** | Fogo-fátuo | os cogumelos que brilham no escuro da mata | Midnight | `#0E1220` | `#8E8CFF` | `#4F4BD6` |
| **Enoki** | Esporo | o enoki, fino e cor de creme; o esporo é a semente do fungo | Starlight | `#121110` | `#F5E6C8` | `#6E5B36` |
| **Musgo** (novo) | Líquen | o musgo e o líquen (fungo + alga) sobre a pedra | claro limpo com verde de mata | `#0D100C` | `#A9D48C` | `#3B6A2A` |

No Musgo, o `ok` vira verde-água (`#6FDDB8` no escuro, `#0F6E5C` no claro) para não se confundir com o destaque verde. Mesmo assim, é o tema com o menor ΔE entre destaque e estado (26–28): o estado continua com ícone e texto, nunca só pela cor. Os valores completos estão em `js/temas.js` do preview.

**Personalize o seu tema (onboarding):** é o passo 2 de 3 do cadastro. Mostra os 5 temas, cada um com prévia ao vivo em escuro e claro, com **Reishi** já marcado como padrão. Tocar num tema repinta o app com uma máscara em círculo saindo do toque. A tela tem a escolha Automático / Claro / Escuro, "Pular" no topo e "Continuar com Reishi". Dá para trocar depois em Conta.

### 3.2 Três pares de fonte (self-host, woff2 variável 400–800, subset latin; todas OFL 1.1)

| Par | Títulos / texto / números | Peso na primeira visita | Nota |
|---|---|---|---|
| (a) Sistema | SF (Apple) / SF / SF, Inter de reserva | **0 KB** no iPhone e no Mac; Inter 47,1 KB só se baixada | Custo zero; no Android/Windows cai na fonte do sistema |
| (b) Geist + Inter | Geist / Inter / Geist `tabular-nums` | **75,7 KB** (Geist 28,6 + Inter 47,1) | A cara de landing page de San Francisco |
| (c) Plus Jakarta Sans + Inter | Jakarta / Inter / Inter | **73,7 KB** (Jakarta 26,6 + Inter 47,1) | Títulos mais redondos |

As três cobrem os acentos do pt-BR (Á É Í Ó Ú Â Ê Ô Ã Õ Ç à ü) e têm números tabulares; o preview mostra o espécime de cada uma.

### 3.3 Três organizações no celular

| Opção | Onde ficam os botões | Limites | Nota |
|---|---|---|---|
| (a) **Pílula de vidro flutuante, 4 + Mais** (recomendada pela pesquisa) | Ação principal logo acima da pílula, na zona fácil do polegar | Pílula de 66 px, 12 px das bordas + área segura; conteúdo termina 24 px acima | Chat passa para o Mais |
| (b) Barra fixa 5 + Mais (hoje) | Acima da barra | 6 alvos de ~65 × 49 px, área segura por dentro | Ninguém reaprende; o vidro rende pouco |
| (c) Gaveta lateral (só comparar) | Troca de destino no topo esquerdo (zona difícil) | Gaveta 300 px, alvos 48 px | Um toque a mais para tudo |

Valem para as três: alvo ≥ 44 px (botão principal 52 px), margem 16 px no celular e 32 px no computador, `env(safe-area-inset-*)`, troca claro ↔ escuro em 240 ms com View Transitions (círculo saindo do botão; sem suporte, cor em 200 ms; com "reduzir movimento", troca seca) e o interruptor **"Vidro: padrão / sólido"** em Conta (o Safari não expõe `prefers-reduced-transparency`).

### 3.4 Até onde vai o vidro

1. **Só navegação** (Apple; recomendado): barra, botões flutuantes e sheet. Conteúdo sólido.
2. Navegação + cartões de destaque (anel do dia, série atual).
3. Tudo de vidro: mostrado para ver por que não (texto lavado, mais GPU).

Receita única em CSS: `backdrop-filter: blur(24px) saturate(160%)`, tom do vidro (escuro: fundo do tema a 82%; claro: superfície a 84%), borda clara de 1 px, brilho interno no topo, borda cromática de 1 px a 55% com o reflexo do tema. "Sólido" troca tudo por superfície opaca sem blur. Refração real (`feDisplacementMap` dentro de `backdrop-filter`) só funciona no Chromium; no iPhone o vidro é blur + brilho + borda.

### 3.4b Modo claro "liquid" (pedido do dono)

No claro o fundo ganha camadas de reflexo (4 manchas do tema), os cartões viram vidro branco (94% → 80%, blur 18 px, borda branca, sombra em 3 camadas) e **cada tela tem um ponto focal**: o cartão `data-destaque` ganha borda cromática e sombra colorida pelo destaque. O botão principal ganha brilho no topo. O contraste continua passando: o secundário no cartão de vidro branco sobre a pior parada do reflexo fica entre 6,34 e 6,87:1, e o texto no botão com brilho, entre 4,74 e 10,33:1.

### 3.4c Motion: três caminhos medidos lado a lado

O dono gostou do movimento da demo do kit (WebGL2 + React) e achou o CSS puro sem graça. O preview agora tem um terceiro caminho, a **Onda**, ligado por padrão no simulador (seletor "Motion") e lado a lado na seção de demo:
- **Dois canvas WebGL2 pequenos**: o "fundo" (aurora lenta no topo da tela, renderizada a 1/3 da resolução e ampliada pelo CSS, a 30 fps) e a "barra" (brilho líquido só na borda da pílula e em volta da lente, a 60 fps). No miolo, onde ficam os rótulos, o alfa é 0,06.
- **Movimento em CSS**: a lente da pílula desliza com mola e se estica na troca de aba (420 ms), a tela entra em cascata (35 ms por bloco), a sheet abre com mola e os botões afundam ao toque.
- **Carga e desligamento**: `js/onda.js` é carregado sob demanda (`script-src 'self'`) e para sozinho com "reduzir movimento", "Vidro: sólido", aba oculta e canvas fora da tela. Sem WebGL2, um gradiente animado em CSS faz o papel.

As medidas estão em §4.4. **Qual dá para levar ao app:** a Onda. São 2,6 KB de JS gzip, fora do JS inicial porque carrega sob demanda; o teto de 130 KB não muda, e hoje o app já usa 127,2 KB. Não tem dependência, não injeta estilo e roda em Preact (é JS solto, sem framework). **Não precisa de ADR**: não adiciona dependência de runtime. Fica como regra nova no `DESIGN.md`: "movimento com mola até 450 ms, sempre desligável". **O kit exigiria ADR** (React 19 + UI SDK beta + Tailwind, 127 KB gzip de JS, estilos injetados, um mantenedor só) e não cabe no teto de JS. O CSS puro serve de base e de reserva.

### 3.4d Ícones

**Rodada 5:** o dono preferiu os ícones próprios da rodada 1. Voltaram, refinados: traço 1,75 no inativo e 2,1 no ativo, com preenchimento a 22% nas formas fechadas; 26 px na barra (tamanho óptico) e 24 px na lateral. A troca entre inativo e ativo é um crossfade com blur (dica 3). O Lucide saiu da barra. O texto abaixo é o histórico da rodada 4.

A navegação, a faixa de dias e os botões usam agora o **Lucide** (ISC), o conjunto que o shadcn/ui usa (traço 2, pontas redondas). Nesta sessão não havia MCP do shadcn; a escolha veio da skill `ui-ux-pro-max`, que integra o shadcn. Estados da faixa: `circle-check` (feito), `circle-dot` (hoje), `circle-minus` (descanso), `circle-dashed` (pendente), `circle` (livre).

### 3.4e Boxes de métrica, chat e as 10 dicas de UI/UX (rodada 5)

**Boxes de métrica** (Hoje: sono, proteína, água e kcal) usam o vocabulário da demo do kit sem o kit:
- vidro com borda cromática;
- uma lente de vidro que aparece sob o dedo e segue o ponteiro, com um brilho que acompanha;
- afundam com mola ao toque;
- o preenchimento é animado: o anel e a barra enchem, e a água sobe com a superfície ondulando.

Tocar num box expande o mesmo elemento até o detalhe (View Transition com mola), com uma barra de 7 dias e a ação "Registrar…".

**Chat:**
- cabeçalho com o símbolo Esporos discreto e um ponto de "online";
- bolhas com hierarquia: a primeira linha da resposta em negrito e o resto em texto;
- horário e "lida" nas mensagens do usuário;
- marca pequena como avatar;
- "digitando…" com três pontos;
- cartões de ação dentro da conversa ("Encurtar o treino", "Registrar 30 g de proteína", com Aplicar ou Registrar e um botão secundário);
- 3 sugestões em chips de vidro;
- composer fixo de vidro, com câmera e enviar;
- as bolhas entram em cascata com mola.

Tocar num chip manda a pergunta e mostra a resposta depois do "digitando…".

Onde ficam as dicas no preview. Todas desligam com "reduzir movimento".

| # | Dica | Onde aparece |
|---|---|---|
| 1 | Pulse to confirm | Treino: tocar no círculo do exercício marca feito com pulso. Modo treino: "Concluir série" pulsa e a série sobe. Botões "Registrar/Aplicar/Salvar" |
| 2 | Expandir o mesmo elemento | Hoje: o box de métrica cresce até virar o detalhe (e volta ao fechar) |
| 3 | Crossfade de ícone com blur | Barra (inativo ↔ ativo), play/pausa do descanso no Modo treino, check do exercício |
| 4 | Rubber band além da borda | Rolagem da tela no topo e no fim (curva do iOS); sheet arrastada para cima resiste, para baixo fecha |
| 5 | Reveal com máscara | Troca de tema e de aparência abre em círculo a partir do toque; título de cada tela entra com máscara |
| 6 | Stage the focus | Com sheet ou detalhe aberto, o resto recua (escala 0,94, escurece) e a barra esmaece; um `data-destaque` por tela |
| 7 | Lei de Fitts | Ação principal com 56 px de altura, na zona do polegar (Começar treino, Concluir série); alvos ≥ 44 px |
| 8 | Lei de Hick | Barra com 4 destinos + Mais; chat com no máximo 3 sugestões; 2 ações por cartão |
| 9 | Limiar de Doherty | Toque responde em < 100 ms: botão vira "Feito" na hora (otimista), aviso com "Desfazer"; o box de proteína já mostra 126 g |
| 10 | **Proposta:** háptico opcional | Conta → "Vibrar ao confirmar", **desligado por padrão**: toque de 12 ms ao confirmar (só onde `navigator.vibrate` existe; o Safari do iPhone ignora, no app nativo seria a Taptic) |

### 3.4f Rodada 6: mobile primeiro, sheets do próprio elemento, motion do kit na Onda, vidro mais limpo

- **Mobile primeiro.** Saíram o hover e tudo que dependia de mouse, como a lente seguindo o cursor e o rubber band com mouse. Toda interação é por toque:
  - **apertar**: a lente de vidro aparece sob o dedo no box;
  - **arrastar**: o vidro apertado segue o dedo por um elástico de até 10 px, estica na direção do puxão e afina na outra (o `PULL` do kit). A lente da barra também se arrasta com o dedo e estica com a velocidade;
  - **soltar**: volta como gel, ou a lente assenta na aba mais perto.

  No desktop fica só o foco de teclado visível (anel de 3 px no destaque).
- **Sheet ou modal sai do próprio elemento, em todo lugar.** Qualquer botão que abre uma sheet ("Trocar dia", "Ver detalhe", "Registrar refeição", "Anotar dor", "Exportar meus dados"…) faz a sheet crescer dele e voltar para ele ao fechar, como o box de métrica. Usa View Transition; sem suporte, a troca é seca. Arrastar a sheet para baixo também fecha de volta para o elemento.
- **Motion do kit sem React.** As molas do `engine.ts` do kit viraram curvas CSS `linear()`, geradas por `scripts/molas.mjs` em `css/molas.css` (1,1 KB gzip). O navegador interpola essas curvas sem nenhum JS por quadro.

  | Mola | Parâmetros do kit | Onde é usada |
  |---|---|---|
  | `slide` | ω 14, ζ 0,75 | lente da barra |
  | `press` | ω 16, ζ 0,6 | entrada, apertar, ícones |
  | `gel` | soltar depois de puxar | rubber band, `PULL` |
  | `abre` | `MORPH` ω 16, ζ 0,58 | sheet e box crescendo do elemento, recuo do fundo, aviso |
  | `grafico` | ω 11, ζ 0,7 | anéis enchendo, barras, água subindo, barras de 7 dias em cascata |
  | `sai` | ω 30, ζ 1 | fechar |

  Os gráficos entram em cascata (40–45 ms entre itens), passando um pouco do ponto como no kit.
- **Vidro mais limpo nos dois motores.** A borda cromática caiu de 55% para 20% (claro: de 80% para 30%), o brilho interno de 20% para 10% e a lente do box ficou mais neutra. A Onda caiu para 14% (escuro) e 20% (claro), com a beira da barra a 22% e o miolo a 4%. O fundo do claro ficou com 2 manchas de reflexo em vez de 4. No Kit, a linha da borda do `GlassCard` caiu de 45% para 16%.

### 3.4g Dicas e estados sem "cara de IA" (rodada 7)

As pílulas com borda redonda e cor solta ("faltam 44 g", "ok", "Feito") saíram. Nesta sessão não havia MCP do shadcn: o desenho veio do vocabulário do shadcn/ui (Badge, Alert/Callout, Progress) pela skill `ui-ux-pro-max`, com ícones Lucide de estado (`circle-check`, `circle-alert`, `circle-dashed`). Os ícones da barra de baixo não mudaram.

**Cores de estado vêm do tema.** São três estados: **feito**, **atenção** e **falta**. Cada um nasce do estado base do tema misturado com 15–30% do destaque e 15–20% do secundário. Por isso nada fica verde-limão nem vermelho genérico. Depois, `M.dicaCores` (em `js/contraste.js`) empurra a cor para o texto até passar 4,6:1 sobre o cartão, o fundo, o cartão 2 e o próprio tom.

Exemplos no Reishi:

| Estado | Escuro | Claro |
|---|---|---|
| Feito | `#8ED0AB` | `#286042` |
| Atenção | `#E7C473` | `#765115` |
| Falta | `#CCCED4` | `#3B3D44` |

São 9 linhas novas por tema e modo no script de contraste.

**Três opções** (seletor "Estilo de dica" no preview; aplicadas em Hoje, Comida, boxes de métrica e, por tabela, Treino e Diário):

| Opção | Componente do shadcn | Como fica |
|---|---|---|
| A · Badge discreto | Badge `secondary` | Retângulo de canto 6 px no tom do estado, sem borda, ícone de 13 px |
| **B · Ícone + texto** (recomendada) | ícone + rótulo, sem contêiner | Ícone de estado de 16 px e texto no tom do estado; não tem caixa nenhuma, por isso é o mais limpo |
| C · Alerta em linha | Alert / Callout | Linha inteira com fundo no tom, canto 12 px, sem contorno; serve para a dica que precisa de frase ("Faltam 44 g de proteína para a meta") |

### 3.4h Qualidade gráfica: Alto e Econômico (rodada 7)

**De onde vinha o "travadinho": do código, não do peso do artifact.**
- O artifact (768 KB) e o `index.html` principal abrem no mesmo tempo, cerca de 0,75 s com CPU 6× mais lenta, e rolam igual.
- O peso só conta na abertura.
- O problema era que cada toque redesenhava no mesmo quadro o app do iPhone, a cópia 1280, todos os seletores e as notas: 22–37 ms com CPU 6× mais lenta. A animação começava com 1 a 2 quadros perdidos.

O que mudou:
- O app do iPhone é redesenhado primeiro, e o resto espera a animação acabar (`requestIdleCallback`). O toque caiu para 5–16 ms no Alto e 3–6 ms no Econômico.
- As animações passaram a usar só `transform` e `opacity`: a água subindo e o recuo do fundo deixaram de animar `height` e `filter`.

O publicar não foi enxugado, porque o peso não era a causa.

Os níveis:

| | Alto (padrão no iPhone) | Econômico (padrão no Android ou em aparelho fraco) |
|---|---|---|
| Mola | curvas do kit com 64 pontos (eram 40), duração completa | `ease-out` curto, sem quique (160–320 ms) |
| Vidro | blur de 30 px, saturação 175% | blur de 12 px, sem lente, sem borda cromática |
| Onda | WebGL2, fundo a 1/2 da resolução e 60 fps (era 1/3 e 30 fps) | sem WebGL (nem carrega o `onda.js`) |
| Entrada e gráficos | cascata com mola | sem atraso de cascata |

**Detecção** (a escolha manual vence sempre):
1. Android vira Econômico.
2. Com `hardwareConcurrency` ≤ 2 ou `deviceMemory` ≤ 2, vira Econômico.
3. iPhone, iPad ou o resto fica em Alto.
4. Um teste de 2 s de `requestAnimationFrame` depois de abrir: abaixo de 28 fps cai para Econômico. O limite é 28 para que o teto de 30 fps do modo de pouca energia não dispare sozinho.

O controle "Gráficos: Alto / Econômico" fica na tela "Personalize o seu tema", ao lado de "Vidro: Padrão / Sólido", e em Conta, ao lado do interruptor de Vidro. A razão da escolha automática aparece embaixo, por exemplo "Automático: Alto (iPhone)".

### 3.5 Três direções de marca (feitas com os cartões da skill `brand-identity`)

| Direção | Ideia | Pequeno (16 px) | Clichê vigiado |
|---|---|---|---|
| **A · Anel** (recomendada) | O anel de progresso do app, aberto, com uma gota de vidro no vão | Segura (forma única) | Anéis do Apple Fitness: aqui é um só, aberto |
| B · Esporos | Três discos de vidro sobrepostos (treino, comida, descanso); "myko" = fungo | Embola abaixo de 24 px | Diagrama de Venn / "bolha gradiente" |
| C · Lente | Marca de palavra: o "o" e o monograma "m" passam por uma lente de vidro | Depende do monograma | Inicial no quadrado (formato do ícone) |

Cada uma aparece em ícone 180 e 512 px, tamanhos 60/40/32/16, wordmark "myko" e "Myko Health", em claro e escuro, na tela de convite e na barra. No claro o símbolo puxa o destaque para não sumir no branco. No kit final o wordmark é contornado da fonte (no preview é texto vivo porque o nome ainda muda).

### 3.6 Faixa de dias da semana (pedido do dono: sair da "cara de IA")

A faixa de hoje é uma caixa igual por dia com a palavra escrita ("Seg Feito", "Qua Descanso"…). No preview ela tem 4 formas novas e a atual para comparar, no seletor "Faixa de dias". Elas aparecem em Hoje (com legenda) e em Treino. O estado vai pela forma: **feito** = preenchido com check, **hoje** = destaque, **descanso** = traço, **pendente** = contorno, **livre** = vazio. A palavra fica só no `aria-label` de cada dia ("Quinta, 11 de dezembro: hoje, 62% do dia") e numa legenda única. Não havia MCP do shadcn nesta sessão: os padrões vieram da skill `ui-ux-pro-max`, que integra o shadcn, e dos componentes do shadcn que eles imitam.

| Forma | Base | Como lê |
|---|---|---|
| **Calendário com marcas** (recomendada) | shadcn Calendar (modificadores do react-day-picker) | Letra e número do dia como no Calendário do iOS; marca pequena embaixo; hoje é o número no círculo de destaque |
| Anéis por dia | Progress em anel (Atividade do Apple Watch) | Anel cheio com check, aberto no progresso de hoje, tracejado se pendente, traço se descanso; conversa com a marca A |
| Trilha (linha do tempo) | Timeline / stepper | Uma linha liga os dias; o trecho feito fica na cor de ok |
| Pílula segmentada de vidro | shadcn ToggleGroup (`type="single"`) | Os 7 dias numa pílula de vidro; o dia escolhido ganha a lente |
| Caixas com rótulo (hoje) | — | Só para comparar |

Medidas: cada dia é um botão de no mínimo 44 × 44 px a 390 px (calendário 45 × 72, anéis 45 × 64, trilha 45 × 58, segmentada 44 × 48), sem rolagem lateral. A faixa ficou mais vidrada: as quatro formas novas ficam numa superfície de vidro (`.vidro`, raio 22 px), e os estados usam ícones Lucide (ver §3.4d). As marcas entraram no script de contraste como peça de interface (≥ 3:1), com mais um par de texto: feito contra o cartão, check sobre o feito, hoje contra o cartão, pendente contra o cartão, traço do descanso contra o cartão e a letra na pílula de vidro (≥ 4,5:1). Passam nos 12 temas-modo.

## 4. Medidas

### 4.1 Contraste (WCAG 2.x, `node scripts/contraste.mjs`)

29 pares por tema e modo (32 no claro): texto e secundário sobre fundo e cartões, destaque como texto, texto sobre o botão de destaque, botão contra o fundo (≥ 3:1), os 4 estados como texto sobre o cartão, e o texto e o secundário **no vidro** nos piores casos do que passa por trás: o fundo, o botão de destaque, um bloco **branco** uniforme e um **preto** uniforme (foto, mapa, vídeo). Mais 6 pares da faixa de dias (§3.6), o vidro branco e o botão com brilho do claro (§3.4b) e o texto sobre a Onda: título, secundário e rótulo da barra (§3.4c). **Com os 5 temas e as cores de dica da rodada 7, **todas as 380 linhas passam**.** ΔE 76 = distância do destaque até o estado mais próximo (< 20 seria parecido demais).

| Tema · modo | Texto/fundo | Sub/cartão | Destaque como texto | Texto no botão | Sub no vidro sobre branco | Sub no vidro sobre preto | Sub no cartão de vidro (claro) | Sub sobre a Onda | Rótulo da barra sobre a Onda | Pior par | ΔE mínimo |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Trufa · escuro | 17,87 | 7,59 | 9,43 | 9,43 | 5,04 | 8,43 | — | 6,01 | 6,30 | 5,04 | 52 |
| Trufa · claro | 17,30 | 7,06 | 5,54 | 6,09 | 7,06 | 4,86 | 6,59 | 5,75 | 7,55 | 4,74 | 70 |
| Reishi · escuro | 17,17 | 7,42 | 15,10 | 15,10 | 4,75 | 8,31 | — | 5,92 | 5,99 | 4,75 | 37 |
| Reishi · claro | 16,72 | 7,32 | 12,20 | 15,33 | 7,32 | 5,03 | 6,84 | 5,88 | 7,72 | 5,03 | 56 |
| Lume · escuro | 16,69 | 7,44 | 6,52 | 6,52 | 4,77 | 8,41 | — | 6,28 | 5,96 | 4,77 | 54 |
| Lume · claro | 16,65 | 6,98 | 5,73 | 6,34 | 6,98 | 4,81 | 6,34 | 5,30 | 7,27 | 4,81 | 69 |
| Enoki · escuro | 16,75 | 9,13 | 15,30 | 14,59 | 5,85 | 10,26 | — | 7,09 | 6,52 | 5,85 | 47 |
| Enoki · claro | 16,26 | 7,24 | 5,95 | 10,33 | 7,24 | 4,98 | 6,87 | 6,12 | 7,35 | 4,98 | 42 |
| Musgo · escuro | 16,88 | 8,02 | 11,38 | 11,38 | 5,15 | 8,89 | — | 6,34 | 6,17 | 5,15 | 26 |
| Musgo · claro | 16,97 | 6,97 | 5,93 | 6,40 | 6,97 | 4,79 | 6,61 | 5,96 | 7,33 | 4,79 | 28 |

O que a medida mudou (achados):
- Com o vidro a 58% (escuro) e 66% (claro), o secundário no vidro sobre o botão de destaque caía para 2,1–4,4:1. A 74% / 78% passava nesse caso, mas a revisão cruzada achou um pior: um bloco **branco** uniforme atrás da barra no escuro (Starlight: `#C4BCB0` a ~4,35:1) e um **preto** no claro (Deep Blue: 3,97:1); falhavam os 12 temas-modo. O mínimo que passa tudo é 81% / 83%; o vidro ficou em **82% / 84%** (com folga) e, no escuro, usa o **fundo** do tema como tom. Consequência: o vidro no iPhone é mais "fosco" que o da Apple; o que resta de transparência vem do blur e da borda cromática.
- Starlight claro: o botão areia sobre fundo claro dava **1,29:1**; virou botão café com texto areia (10,33:1). O secundário escuro do Starlight subiu para `#C4BCB0`.
- Nos temas azuis, `info` azul ficaria colado no destaque: virou verde-água. No Cosmic Orange, "pendente" e "ruim" saíram do laranja.
- Os rótulos inativos da barra passaram a ser 60% `sub` + 40% `txt`: com a Onda por trás, o `sub` puro caía para 4,2:1 no Trufa e no Lume escuros.
- Combinações ("Reishi com o destaque do Musgo") são medidas ao vivo no painel do simulador.

### 4.2 Peso

| Item | Tamanho |
|---|---|
| CSS do vidro (receita + níveis + pílula) | 0,7 KB gzip, 0 KB de JS |
| Fontes | 0 KB (sistema) · 75,7 KB (Geist + Inter) · 73,7 KB (Jakarta + Inter) |
| Kit bilalgursen/liquid-glass (demo: 3 componentes + React 19) | **127,0 KB JS gzip** + 13,2 KB CSS gzip |
| Orçamento de JS inicial do app | 130 KB gzip no total |

### 4.3 fps e custo (Chrome headless, Mac M4, rolagem contínua de 6 s, 430 × 900 @3x)

| | Kit WebGL | CSS puro |
|---|---|---|
| fps (mediana) | 60 | 60 |
| Quadros > 50 ms | 1 | 0 |
| Thread principal ocupada | 14% (34% com CPU 6× mais lenta) | 3% (6%) |

No Mac os dois chegam a 60 fps; a diferença está no custo (4 a 6 vezes mais thread principal). O teste que decide é no iPhone: o preview mostra um contador de fps em cada lado da demo.

### 4.4 Os três caminhos de motion (Chrome headless, Mac M4, cada um isolado na página, rolagem de 6 s)

| | Kit WebGL (React) | CSS puro | Onda (WebGL2 leve) |
|---|---|---|---|
| JS gzip | 127,0 KB (inicial) | 0 | 2,6 KB, sob demanda |
| CSS gzip | 13,2 KB | 0,7 KB | 1,2 KB |
| Dependências novas | react, react-dom, @ui-sdk/* (beta), tailwindcss | nenhuma | nenhuma |
| fps (mediana) | 60 (médio 55–59) | 60 | 60 |
| Quadros > 50 ms | 1 | 0 | 0 |
| Thread principal (CPU normal / 6× mais lenta) | 19% / 22% | 7% / 6% | 9% / 7% |
| Passa na CSP do app | não (injeta estilos) | sim | sim |
| Entra no app | só com ADR, e estoura o teto de JS | sim | **sim, sem ADR** |

O simulador com a Onda ligada (fundo + barra) mediu 8% / 7% de thread principal, contra 8% / 9% com CSS puro: o custo extra fica dentro do ruído no Mac. O número que decide é o do iPhone; os três lados da demo têm contador de fps.

### 4.5 Os dois motores no app inteiro (rodada 5)

O seletor "Motor" do simulador troca o app todo. Com o **Kit**, a barra vira o `GlassTabs` do kit (lente líquida) e cada box e cartão da tela ganha um `GlassCard live` (7 canvas WebGL na Hoje). Com a **Onda**, ficam os 2 canvas pequenos e o CSS. Tela Hoje rolando 6 s, Chrome headless, Mac M4:

| | Onda (vanilla) | Kit (React + UI SDK) |
|---|---|---|
| JS gzip | 3,7 KB, sob demanda (era 2,6; +arrastar e puxar) + 1,1 KB de molas em CSS | 127,5 KB (+ 13,5 KB de CSS) |
| fps (mediana / médio) | 60 / 60 | 60 / 60 |
| Thread principal | 12–13% (rodada 6) | 25–26% |
| CPU 6× mais lenta | 60 / 60, thread 7% | mediana 60, **médio 48–49, p95 33 ms**, thread **98–100%** |

Rodada 6: a Onda ganhou a física de toque e as molas do kit e continuou no mesmo custo (duas medições de 6 s cada). Com CPU lenta o kit satura a thread principal e começa a perder quadros. É o cenário de um iPhone mais velho ou em economia de energia. A Onda continua folgada. A decisão da rodada 4 não muda: a Onda entra no app, e o Kit só com ADR e fora do teto de JS.

### 4.6 Alto × Econômico (rodada 7)

Medido na tela Hoje rolando 6 s, com Chrome headless no Mac M4. Nesta rodada a máquina estava na bateria (19%) e o Chrome travou tudo em 30 fps, então o fps saiu igual nos dois níveis e quem diferencia é a thread principal. O número que decide continua sendo o do iPhone.

| | Alto | Econômico |
|---|---|---|
| JS extra | 3,7 KB sob demanda (Onda) | 0 |
| fps | 30 (teto da máquina), sem quadro > 50 ms | 30 (teto da máquina), sem quadro > 50 ms |
| Thread principal | 8% (CPU 6×: 5%) | 2% (CPU 6×: 2%) |
| Custo de um toque na barra, CPU 6× | 5–16 ms (era 22–37) | 3–6 ms |

## 5. Demo da skill bilalgursen/liquid-glass

Clonada e compilada **só dentro da pasta do preview** (MIT). Faz botões, cartões e abas cujo vidro é desenhado em canvas WebGL2: fotografa o DOM de trás e aplica refração, aberração cromática e física de mola. Sem WebGL2 cai num CSS simples. Depende de React 19, Tailwind v4 e `@ui-sdk/*` em beta, de um mantenedor só; o preflight do Tailwind precisou ficar preso num `@scope` para não resetar a página.

Onde quebra no Safari do iPhone: o iOS limita contextos WebGL (cerca de 16) e derruba os mais antigos quando há muitos componentes; a "foto" do DOM é refeita a cada rolagem (risco de 30–45 fps em A15/A16 com 4 peças ou mais; em economia de energia o rAF fica em 30 fps); não há `prefers-reduced-transparency`; `backdrop-filter: url()` é ignorado.

**Por que não entra no app:** o app é Preact com teto de 130 KB gzip de JS inicial e já usa 127,2 KB (o kit com React leva mais 127 KB); dependência de runtime nova exige ADR e o UI SDK é beta; o kit injeta estilos e desenha em canvas, o que briga com a CSP e com "reduzir movimento"; a Apple põe vidro na navegação, e isso o CSS já entrega no iPhone.

## 6. Decisões do dono (todas fechadas)

Resumo do que o dono disse ao longo das rodadas da #381. A última palavra vale.

| Tema | Decisão | O que o dono disse (resumo) |
|---|---|---|
| Temas | **5 temas aprovados e personalizáveis: Reishi (padrão), Trufa, Lume, Enoki, Musgo.** Deep Blue, Cosmic Orange e Lavender saíram | "Tema personalizável", "nomes inspirados no Myko", "mais dois temas clean, um black piano"; na final: "todos aprovados, Reishi como padrão" |
| Tema fechado | Cada tema é fechado: o destaque não vem de outro tema | "Nada de tema vazado" |
| Personalize o seu tema | Passo 2 de 3 do cadastro, prévia ao vivo, Reishi marcado, Pular; esporos vivos da marca no lugar do ícone de paleta; Vidro e Gráficos lado a lado | "Logo depois do cadastro, fácil de pular"; na final: "um ícone com mais personalidade, ligado à marca" |
| Organização | **Pílula de vidro flutuante, 4 destinos + Mais** | Fechado na rodada final |
| Vidro | **Padrão** (com o interruptor sólido): navegação, sheets, boxes de métrica e o cartão de destaque. O resto é sólido, e o reflexo é mais limpo | "Vidro com menos reflexo, mais limpo" |
| Modo claro | "Liquid": vidro branco, um ponto focal por tela | "Claro mais líquido, com hierarquia" |
| Fonte | **Plus Jakarta Sans** (títulos) + **Inter** (texto e números tabulares) | Escolha direta |
| Marca | **B · Esporos**, com glifo sólido próprio abaixo de 24 px; só depois do nome final | "Não copia sistema existente" |
| Faixa de dias | **Anéis por dia** (padrão Atividade) | Escolha direta |
| Motion | **Onda** (sem React) com as molas do kit em `linear()`; sheets e detalhes crescem do elemento tocado | "Adorei o motion do kit, inclusive nos gráficos"; "o modal que abre do toque ficou ótimo, use em todo lugar" |
| Interação | **Só toque**: apertar, arrastar, soltar com mola; sem hover; foco de teclado no desktop | "Mobile primeiro" |
| Gráficos | **Alto** (iPhone) / **Econômico** (Android ou fraco), com detecção e escolha manual | "As animações estão meio travadinhas"; a causa era o redesenho, não o peso (§3.4h) |
| Dicas | **Ícone + texto**, com alinhamento fixo | "Pílulas com borda redonda têm cara de IA" |
| Ícones | **Barra: ícones próprios aprovados (não mudam).** Estados e ações em Lucide | "Os ícones de antes eram melhores"; na final: "aprovados" |
| Chat | Bolhas com hierarquia, avatar discreto, digitando…, 3 chips, composer de vidro, cartões de ação | "Mais cara de chat, só que clean" |
| Dicas de UI/UX | As 10 dicas de §3.4e; a 10ª (vibrar ao confirmar, desligada por padrão) é proposta minha | Lista do dono, item 10 em aberto |

**Regra de alinhamento da dica (ícone + texto).**
- O ícone tem 16 px, fica à esquerda e é **alinhado à primeira linha**: `margin-top: calc((1.35em - 16px) / 2)`.
- O gap entre ícone e texto é de 6 px.
- O texto tem 13 px, peso 600, altura de linha 1,35.
- O texto quebra na própria coluna (grade `16px minmax(0,1fr)`), **sem recuo** sob o ícone.
- A cor vem de `--st-feito`, `--st-atencao` ou `--st-falta`.
- Sem caixa, sem contorno, sem pílula.

`docs/DESIGN.md` e `docs/agentes/cartao-tela.md` já foram atualizados com estas decisões. Saíram as proibições que conflitavam (glassmorphism, gradiente roxo, "nada passa de 250 ms").

## 7. Issues de aplicação (uma zona cada)

| # | Issue | Zona | Escopo | Critérios de aceite | Modelo |
|---|---|---|---|---|---|
| 1 | Contraste dos 5 temas como função pura | core | `packages/core`: `temas` (os 5 × claro/escuro) + `dicaCores` + `medirContraste` | Teste `node --test` falha se alguma das 380 linhas ficar abaixo de 4,5:1 (texto) ou 3:1 (peça); cada tema fechado | sonnet |
| 2 | Tokens dos 5 temas no `app.css` | front | `apps/web/src/app.css`, `data-tema` no `html` | Valores iguais aos do core (teste compara); Reishi padrão; claro e escuro; verde-limão sai | sonnet |
| 3 | Preferência de aparência por conta | worker | migration nova + rota `GET/PUT /api/preferencias` | Tema, aparência, vidro e gráficos por `user_id`; SQL com `bind`; entrada validada com `http.ts`; recusa valor fora da lista | sonnet |
| 4 | Tela "Personalize o seu tema" | front | cadastro (passo 2) + Conta | 5 temas com prévia ao vivo, Reishi marcado, Pular, Vidro e Gráficos lado a lado; esporos animados (param com reduzir movimento); 390/1280 | sonnet |
| 5 | Níveis gráficos Alto/Econômico | front | casca (`lib/graficos`) | Detecção por plataforma, núcleos, memória e teste de fps < 28; escolha manual vence; Econômico não carrega WebGL | sonnet |
| 6 | Motion Onda e molas | front | `lib/onda` (sob demanda, ≤ 4 KB gzip) + `molas.css` gerado | Lente arrastável, puxar com elástico, gráficos com mola, só `transform`/`opacity`; redesenho em duas fases; desliga com reduzir movimento e Vidro sólido; JS inicial segue ≤ 130 KB | opus |
| 7 | Sheet que cresce do elemento | front | `lib/folha` | Abre e fecha para o elemento tocado (View Transition); sem suporte, sobe direto; arrastar para baixo fecha; foco preso e Esc | sonnet |
| 8 | Componente `Dica` | front | `lib/ui` + telas Hoje, Comida, Treino, Diário | Ícone + texto com a regra de alinhamento; cores `--st-*`; nenhuma pílula contornada restante (busca no código) | haiku |
| 9 | Boxes de métrica | front | Hoje | Vidro, lente sob o dedo (sem hover), preenchimento com mola, expande até o detalhe; `aria-label` com valor e meta | sonnet |
| 10 | Pílula de navegação 4 + Mais | front | `nav.ts`, Mais | Pílula flutuante, ícones próprios aprovados sem mudança, crossfade com blur, áreas seguras; Chat dentro de Mais | sonnet |
| 11 | Faixa de dias em anéis | front | Hoje e Treino | Anel por dia, estado pela forma, `aria-label` por dia, alvo ≥ 44 px a 390 | haiku |
| 12 | Chat clean | front | `screens/claude` | Bolhas com hierarquia, avatar discreto, digitando…, até 3 chips, composer de vidro, cartões de ação dentro da conversa | sonnet |
| 13 | Fontes Jakarta + Inter | front | `public/fonts/` + `app.css` | Self-host woff2 subset, `font-display: swap`, números `tabular-nums`; peso ≤ 80 KB | haiku |
| 14 | Marca Esporos | front | `public/` (ícones, manifest) | Só depois do nome final; glifo sólido < 24 px; ícone 180/512 | haiku |
| 15 | Revisor de tela com as regras novas | agentes | `.claude/agents/ui-reviewer.md` | Confere vidro só onde pode, dica sem pílula, contraste por tema, reduzir movimento, Alto/Econômico | haiku |

Ordem sugerida: 1 → 2 → (3, 4, 10 em paralelo, zonas diferentes) → 5 → 6 → 7 → 8, 9, 11, 12, 13 → 14 quando o nome fechar → 15.

## 8. O que ficou sem decisão (para o D-02, componentes)

| Ponto | Minha recomendação |
|---|---|
| Nome final (Myko Health é provisório) | Fechar antes da issue 14; a marca Esporos aguenta outro nome ligado a fungo |
| Aparência padrão (sistema, claro ou escuro) | Seguir o sistema |
| Vibrar ao confirmar (10ª dica, proposta) | Manter desligado por padrão e só no app instalado; no Safari do iPhone a vibração pela web não funciona |
| Componentes que ainda não foram desenhados no vidro: input, select, toast, estado vazio, esqueleto, segmento, avatar | D-02 com o mesmo preview: um componente por cartão, claro e escuro, nos 5 temas |
| Gráficos maiores (semana, volume, peso) | Barras e anéis com `--mola-grafico`, a cor do tema e o valor escrito; desenhar no D-02 |
| Dicas A (Badge) e C (Alerta em linha) | Ficar só com B; usar C apenas para aviso que pede frase (erro, offline) |
| Modo treino em tela cheia (vidro e mola no cronômetro) | Mesmo motor; validar no iPhone durante um treino de verdade |

Componentes (D-02) e a aplicação no app (D-03) ficam fora desta issue.
