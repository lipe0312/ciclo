# D-01 · Identidade "Myko Health" em Liquid Glass: opções, medidas e escolha

> Issue #381 · fase 10 · zona `design` · Status: **escolhas parciais do dono registradas (§6); o resto aguarda**. Este PR só tem documento. O nome "Myko Health" (curto `myko`) é **provisório**: nada dele entra no app até o nome fechar.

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

### 3.1 Temas: três ficam, personalizáveis, padrão Ônix

**Decisão do dono (#381):** o tema é personalizável pelo usuário, com padrão no antigo Space Black. **Descartados:** Deep Blue, Cosmic Orange e Lavender. Ficam três, com nomes próprios (sem nome de cor da Apple, para não parecer cópia). Hex dos acabamentos da Apple são **aproximados, não oficiais**. Cada tema tem superfícies (`bg`, `sup`, `sup2`), texto (`txt`, `sub`), um destaque (`acc` para texto e indicador, `acc-bg`/`acc-txt` para o botão), estados `ok/warn/bad/info` e um reflexo cromático de 4 paradas usado **só como realce**.

| Nome proposto (no preview) | Alternativa | Inspirado em | Fundo escuro | Destaque escuro | Destaque claro (texto) | Reflexo | Ajuste |
|---|---|---|---|---|---|---|---|
| **Ônix** (padrão) | Eclipse | Space Black | `#0A0B0D` | `#8AB4FF` | `#2C5BC9` | perolado | `info` vira verde-água `#6FE3E1` |
| **Maré** | Abissal | Midnight | `#0E1220` | `#8E8CFF` | `#4F4BD6` | tinta | `info` azul-claro `#6FD0FF` |
| **Duna** | Pérola | Starlight | `#121110` | `#F5E6C8` | `#6E5B36` | madrepérola | no claro o botão é café `#3A3127` com texto areia; `warn` claro `#A14800` |

Os valores completos estão em `js/temas.js` do preview. Os três descartados ficam só no histórico deste documento.

**Personalize o seu tema (onboarding):** nova tela "Personalize o seu tema" no passo 2 de 3 do cadastro (depois de criar a conta). Mostra os 3 temas, cada um com prévia ao vivo em escuro e claro, e Ônix já marcado como padrão. Tocar num tema repinta o app na hora. Tem a escolha Automático / Claro / Escuro, "Pular" no topo e "Continuar com Ônix" (ou o tema escolhido). Dá para trocar depois em Conta. No preview: tela "Personalize o tema" (o "Criar conta" do Convite leva até ela).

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

A navegação, a faixa de dias e os botões usam agora o **Lucide** (ISC), o conjunto que o shadcn/ui usa (traço 2, pontas redondas). Nesta sessão não havia MCP do shadcn; a escolha veio da skill `ui-ux-pro-max`, que integra o shadcn. Estados da faixa: `circle-check` (feito), `circle-dot` (hoje), `circle-minus` (descanso), `circle-dashed` (pendente), `circle` (livre).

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

29 pares por tema e modo (32 no claro): texto e secundário sobre fundo e cartões, destaque como texto, texto sobre o botão de destaque, botão contra o fundo (≥ 3:1), os 4 estados como texto sobre o cartão, e o texto e o secundário **no vidro** nos piores casos do que passa por trás: o fundo, o botão de destaque, um bloco **branco** uniforme e um **preto** uniforme (foto, mapa, vídeo). Mais 6 pares da faixa de dias (§3.6), o vidro branco e o botão com brilho do claro (§3.4b) e o texto sobre a Onda: título, secundário e rótulo da barra (§3.4c). **Com os 3 temas que ficaram, todas as 174 linhas passam.** ΔE 76 = distância do destaque até o estado mais próximo (< 20 seria parecido demais).

| Tema · modo | Texto/fundo | Sub/cartão | Destaque como texto | Texto no botão | Sub no vidro sobre branco | Sub no vidro sobre preto | Sub no cartão de vidro (claro) | Sub sobre a Onda | Rótulo da barra sobre a Onda | Pior par | ΔE mínimo |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Ônix · escuro | 17,87 | 7,59 | 9,43 | 9,43 | 5,04 | 8,43 | — | 4,95 | 5,93 | 4,95 | 52 |
| Ônix · claro | 17,30 | 7,06 | 5,54 | 6,09 | 7,06 | 4,86 | 6,59 | 5,39 | 7,48 | 4,74 | 70 |
| Maré · escuro | 16,69 | 7,44 | 6,52 | 6,52 | 4,77 | 8,41 | — | 5,41 | 5,75 | 4,77 | 54 |
| Maré · claro | 16,65 | 6,98 | 5,73 | 6,34 | 6,98 | 4,81 | 6,34 | 4,86 | 7,20 | 4,81 | 69 |
| Duna · escuro | 16,75 | 9,13 | 15,30 | 14,59 | 5,85 | 10,26 | — | 5,85 | 6,21 | 5,85 | 47 |
| Duna · claro | 16,26 | 7,24 | 5,95 | 10,33 | 7,24 | 4,98 | 6,87 | 5,88 | 7,35 | 4,98 | 42 |

O que a medida mudou (achados):
- Com o vidro a 58% (escuro) e 66% (claro), o secundário no vidro sobre o botão de destaque caía para 2,1–4,4:1. A 74% / 78% passava nesse caso, mas a revisão cruzada achou um pior: um bloco **branco** uniforme atrás da barra no escuro (Starlight: `#C4BCB0` a ~4,35:1) e um **preto** no claro (Deep Blue: 3,97:1); falhavam os 12 temas-modo. O mínimo que passa tudo é 81% / 83%; o vidro ficou em **82% / 84%** (com folga) e, no escuro, usa o **fundo** do tema como tom. Consequência: o vidro no iPhone é mais "fosco" que o da Apple; o que resta de transparência vem do blur e da borda cromática.
- Starlight claro: o botão areia sobre fundo claro dava **1,29:1**; virou botão café com texto areia (10,33:1). O secundário escuro do Starlight subiu para `#C4BCB0`.
- Nos temas azuis, `info` azul ficaria colado no destaque: virou verde-água. No Cosmic Orange, "pendente" e "ruim" saíram do laranja.
- Os rótulos inativos da barra passaram a ser 60% `sub` + 40% `txt`: com a Onda por trás, o `sub` puro caía para 4,2:1 no Ônix e no Maré escuros.
- Combinações ("Maré com o destaque do Duna") são medidas ao vivo no painel do simulador.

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

## 5. Demo da skill bilalgursen/liquid-glass

Clonada e compilada **só dentro da pasta do preview** (MIT). Faz botões, cartões e abas cujo vidro é desenhado em canvas WebGL2: fotografa o DOM de trás e aplica refração, aberração cromática e física de mola. Sem WebGL2 cai num CSS simples. Depende de React 19, Tailwind v4 e `@ui-sdk/*` em beta, de um mantenedor só; o preflight do Tailwind precisou ficar preso num `@scope` para não resetar a página.

Onde quebra no Safari do iPhone: o iOS limita contextos WebGL (cerca de 16) e derruba os mais antigos quando há muitos componentes; a "foto" do DOM é refeita a cada rolagem (risco de 30–45 fps em A15/A16 com 4 peças ou mais; em economia de energia o rAF fica em 30 fps); não há `prefers-reduced-transparency`; `backdrop-filter: url()` é ignorado.

**Por que não entra no app:** o app é Preact com teto de 130 KB gzip de JS inicial e já usa 127,2 KB (o kit com React leva mais 127 KB); dependência de runtime nova exige ADR e o UI SDK é beta; o kit injeta estilos e desenha em canvas, o que briga com a CSP e com "reduzir movimento"; a Apple põe vidro na navegação, e isso o CSS já entrega no iPhone.

## 6. Escolha do dono

> Preencher quando o dono comentar na #381 (a ficha no fim do preview gera o texto).

- Tema: **personalizável pelo usuário; padrão Ônix (ex-Space Black); ficam Ônix, Maré e Duna; descartados Deep Blue, Cosmic Orange e Lavender** (dono, #381). Nomes finais: _ (proposta: Ônix/Eclipse, Maré/Abissal, Duna/Pérola)
- Aparência padrão: _
- Par de fonte: _
- Organização: _
- Até onde vai o vidro: _
- Motion: **o dono quer movimento fluido, tipo onda** (#381); caminho proposto: Onda (§3.4c). Confirmar: _
- Marca: _
- Faixa de dias: _
- Observações: _

## 7. Depois da escolha

1. Registrar a escolha na §6 deste documento.
2. Atualizar `docs/DESIGN.md` (atmosfera, cor, tipografia, navegação, vidro), sem tocar no código. Isso inclui tirar "glassmorphism" e "gradiente roxo" da lista de proibidos e trocar por regras: vidro só na camada escolhida, reflexo cromático só como realce, contraste medido no pior caso do vidro.
3. Abrir as issues de aplicação, uma zona cada:

| Issue prevista | Zona | O que faz |
|---|---|---|
| Tokens dos 3 temas | front (`apps/web/src/app.css`) | `--bg … --info` por tema (`data-tema`), `--sup-2`, `--acc-bg/--acc-txt`, `--c1..c4`, `--glass-*`; claro e escuro; tabela de contraste no teste do core |
| Tema personalizável no onboarding | front (cadastro + Conta) + worker (preferência por conta, `user_id`) | Tela "Personalize o seu tema" no passo 2, prévia ao vivo, padrão Ônix, Pular; troca depois em Conta |
| Motion de onda | front (casca + `lib/onda`) | `onda.js` sob demanda, lente com mola, cascata, sheet com mola; desliga com reduzir movimento e Vidro: sólido; regra de movimento nova no `DESIGN.md` |
| Ícones Lucide | front (`icons`) | Trocar o conjunto de ícones da navegação, da faixa e dos botões pelo Lucide (paths copiados, sem dependência) |
| Modo claro "liquid" | front (`app.css`) | Vidro branco nos cartões, camadas de reflexo, um ponto focal por tela |
| Fonte | front (`app.css` + `public/fonts/`) | Self-host do par escolhido (ou nada, se for o sistema) com `font-display: swap`; números com `tabular-nums` |
| Vidro + interruptor "Vidro: padrão / sólido" | front (casca + Conta) | Receita `.vidro`, nível escolhido, preferência salva por conta, fallback sólido |
| Navegação | front (`app.tsx`, `nav.ts`, Mais) | Pílula flutuante (ou a opção escolhida), áreas seguras, Chat no lugar certo, View Transitions na troca claro ↔ escuro |
| Faixa de dias | front (Hoje e Treino) | A forma escolhida em §3.6, com `aria-label` por dia, legenda única e alvo ≥ 44 px |
| Marca (só depois do nome final) | front (`public/` ícones, manifest) + docs | Ícone, wordmark e manifest; nada com "myko" antes de o nome fechar |
| Atualizar cartão de tela e ui-reviewer | agentes | `docs/agentes/cartao-tela.md` e o revisor passam a conferir as regras novas de vidro |

Componentes (D-02) e a aplicação no app (D-03) ficam fora desta issue.
