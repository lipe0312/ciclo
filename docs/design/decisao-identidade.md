# D-01 · Identidade "Myko Health" em Liquid Glass: opções, medidas e escolha

> Issue #381 · fase 10 · zona `design` · Status: **aguardando a escolha do dono**. Este PR só tem documento. O nome "Myko Health" (curto `myko`) é **provisório**: nada dele entra no app até o nome fechar.

## 1. Onde ver

- **Preview (fora do git):** `../myko-design-preview/d01-identidade/` (pasta irmã do clone). Abrir com qualquer servidor estático, por exemplo `python3 -m http.server` dentro da pasta, e visitar `index.html`. Tudo é dado fictício.
- **Artifact privado (para abrir no iPhone):** https://claude.ai/artifact/GqQyPf4uC63DHXxYen7TK1 (também comentado na #381).
- **Qual arquivo vale para o app:** o `index.html` principal do preview roda sob a mesma CSP do app (`script-src 'self'`, sem script nem estilo inline no HTML; estilos dinâmicos só via CSSOM). É ele que prova que a escolha é aplicável.
- **`publicar/index.html` é só a cópia autocontida para o artifact:** um arquivo com CSS, JS, fontes e a demo WebGL embutidos **inline de propósito**, porque o artifact precisa de um arquivo só. Não é o que vai para o app; é gerado por `scripts/publicar.mjs` a partir do principal.
- Scripts do preview: `scripts/contraste.mjs` (tabela de contraste, sai com erro se alguma linha falhar), `scripts/cdp.mjs` (screenshot e fps no Chrome headless), `scripts/publicar.mjs` (gera a cópia de um arquivo só).

O preview tem: simulador de iPhone 390 × 844 com 8 telas (Hoje, Treino, Modo treino, Diário, Comida, Chat, Conta, Convite), cada uma com barra de vidro, botão principal, anel, barra de progresso, cartão e sheet; visão 1280 com barra lateral de vidro; seletores de tema, destaque (para combinar temas), aparência, fonte, organização, nível de vidro, "Vidro: padrão / sólido" e marca; camadas de zona do polegar e de áreas seguras; seções de temas, fontes, organização, vidro, marca, demo WebGL e a ficha de escolha.

## 2. Como é hoje (para comparar)

Fundo `#0B0B0C`, destaque verde-limão `#C6F432`, Inter declarada mas nunca carregada (cai no sistema), movimento ≤ 250 ms, barra inferior fixa com 5 destinos (Hoje, Treino, Diário, Comida, Chat) e o resto em Mais, barra lateral no computador. `docs/DESIGN.md` e o cartão de tela proíbem glassmorphism e gradiente roxo: se o dono escolher vidro, essa regra muda junto (ver §7).

## 3. Opções

### 3.1 Seis temas (escuro e claro)

Hex dos acabamentos da Apple são **aproximados, não oficiais**. Cada tema tem superfícies (`bg`, `sup`, `sup2`), texto (`txt`, `sub`), um destaque (`acc` para texto e indicador, `acc-bg`/`acc-txt` para o botão), estados `ok/warn/bad/info` e um reflexo cromático de 4 paradas usado **só como realce** (borda do vidro, luz de fundo fraca, marca).

| Tema | Fundo escuro | Destaque escuro | Destaque claro (texto) | Reflexo | Ajuste para não brigar |
|---|---|---|---|---|---|
| Space Black | `#0A0B0D` | `#8AB4FF` | `#2C5BC9` | perolado | `info` vira verde-água `#6FE3E1` |
| Midnight | `#0E1220` | `#8E8CFF` | `#4F4BD6` | tinta | `info` azul-claro `#6FD0FF` |
| Deep Blue | `#0B1220` | `#5AA9FF` | `#1A62C4` | gelo | `info` vira verde-água `#67E0CF` |
| Cosmic Orange | `#0D0B0A` | `#FF8A3D` | `#B4490A` | brasa | "pendente" vira amarelo `#F2D54B`; "ruim" vira vermelho-rosado `#FF6B8B` |
| Starlight | `#121110` | `#F5E6C8` | `#6E5B36` | madrepérola | no claro o botão é café `#3A3127` com texto areia; `warn` claro `#A14800` |
| Lavender | `#0F0D14` | `#C9A8F0` | `#6E40B3` | aurora | nenhum (o reflexo é o mais colorido: só realce) |

Os valores completos estão em `js/temas.js` do preview.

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

### 3.5 Três direções de marca (feitas com os cartões da skill `brand-identity`)

| Direção | Ideia | Pequeno (16 px) | Clichê vigiado |
|---|---|---|---|
| **A · Anel** (recomendada) | O anel de progresso do app, aberto, com uma gota de vidro no vão | Segura (forma única) | Anéis do Apple Fitness: aqui é um só, aberto |
| B · Esporos | Três discos de vidro sobrepostos (treino, comida, descanso); "myko" = fungo | Embola abaixo de 24 px | Diagrama de Venn / "bolha gradiente" |
| C · Lente | Marca de palavra: o "o" e o monograma "m" passam por uma lente de vidro | Depende do monograma | Inicial no quadrado (formato do ícone) |

Cada uma aparece em ícone 180 e 512 px, tamanhos 60/40/32/16, wordmark "myko" e "Myko Health", em claro e escuro, na tela de convite e na barra. No claro o símbolo puxa o destaque para não sumir no branco. No kit final o wordmark é contornado da fonte (no preview é texto vivo porque o nome ainda muda).

## 4. Medidas

### 4.1 Contraste (WCAG 2.x, `node scripts/contraste.mjs`)

19 pares por tema e modo: texto e secundário sobre fundo e cartões, destaque como texto, texto sobre o botão de destaque, botão contra o fundo (≥ 3:1), os 4 estados como texto sobre o cartão, e o texto e o secundário **no vidro** nos piores casos do que passa por trás: o fundo, o botão de destaque, um bloco **branco** uniforme e um **preto** uniforme (foto, mapa, vídeo). **Todas as 228 linhas passam.** ΔE 76 = distância do destaque até o estado mais próximo (< 20 seria parecido demais).

| Tema · modo | Texto/fundo | Sub/cartão | Destaque como texto | Texto no botão | Texto no vidro sobre o destaque | Sub no vidro sobre branco | Sub no vidro sobre preto | Pior par | ΔE mínimo |
|---|---|---|---|---|---|---|---|---|---|
| Space Black · escuro | 17,87 | 7,59 | 9,43 | 9,43 | 13,23 | 5,04 | 8,43 | 5,04 | 52 |
| Space Black · claro | 17,30 | 7,06 | 5,54 | 6,09 | 15,06 | 7,06 | 4,86 | 4,86 | 70 |
| Midnight · escuro | 16,69 | 7,44 | 6,52 | 6,52 | 12,74 | 4,77 | 8,41 | 4,77 | 54 |
| Midnight · claro | 16,65 | 6,98 | 5,73 | 6,34 | 14,49 | 6,98 | 4,81 | 4,81 | 69 |
| Deep Blue · escuro | 16,94 | 7,81 | 7,63 | 7,76 | 12,58 | 5,00 | 8,79 | 5,00 | 64 |
| Deep Blue · claro | 16,85 | 6,70 | 5,35 | 5,85 | 14,61 | 6,70 | 4,61 | 4,61 | 72 |
| Cosmic Orange · escuro | 17,66 | 7,82 | 8,37 | 8,12 | 13,38 | 5,15 | 8,65 | 5,15 | 48 |
| Cosmic Orange · claro | 16,56 | 7,19 | 4,88 | 4,78 | 14,68 | 7,19 | 4,95 | 4,78 | 41 |
| Starlight · escuro | 16,75 | 9,13 | 15,30 | 14,59 | 10,50 | 5,85 | 10,26 | 5,85 | 47 |
| Starlight · claro | 16,26 | 7,24 | 5,95 | 10,33 | 13,28 | 7,24 | 4,98 | 4,98 | 42 |
| Lavender · escuro | 17,29 | 7,54 | 9,51 | 9,19 | 12,47 | 4,89 | 8,38 | 4,89 | 33 |
| Lavender · claro | 16,70 | 7,16 | 6,27 | 6,89 | 14,31 | 7,16 | 4,93 | 4,93 | 29 |

O que a medida mudou (achados):
- Com o vidro a 58% (escuro) e 66% (claro), o secundário no vidro sobre o botão de destaque caía para 2,1–4,4:1. A 74% / 78% passava nesse caso, mas a revisão cruzada achou um pior: um bloco **branco** uniforme atrás da barra no escuro (Starlight: `#C4BCB0` a ~4,35:1) e um **preto** no claro (Deep Blue: 3,97:1); falhavam os 12 temas-modo. O mínimo que passa tudo é 81% / 83%; o vidro ficou em **82% / 84%** (com folga) e, no escuro, usa o **fundo** do tema como tom. Consequência: o vidro no iPhone é mais "fosco" que o da Apple; o que resta de transparência vem do blur e da borda cromática.
- Starlight claro: o botão areia sobre fundo claro dava **1,29:1**; virou botão café com texto areia (10,33:1). O secundário escuro do Starlight subiu para `#C4BCB0`.
- Nos temas azuis, `info` azul ficaria colado no destaque: virou verde-água. No Cosmic Orange, "pendente" e "ruim" saíram do laranja.
- Combinações ("Midnight com o destaque do Deep Blue") são medidas ao vivo no painel do simulador.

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

## 5. Demo da skill bilalgursen/liquid-glass

Clonada e compilada **só dentro da pasta do preview** (MIT). Faz botões, cartões e abas cujo vidro é desenhado em canvas WebGL2: fotografa o DOM de trás e aplica refração, aberração cromática e física de mola. Sem WebGL2 cai num CSS simples. Depende de React 19, Tailwind v4 e `@ui-sdk/*` em beta, de um mantenedor só; o preflight do Tailwind precisou ficar preso num `@scope` para não resetar a página.

Onde quebra no Safari do iPhone: o iOS limita contextos WebGL (cerca de 16) e derruba os mais antigos quando há muitos componentes; a "foto" do DOM é refeita a cada rolagem (risco de 30–45 fps em A15/A16 com 4 peças ou mais; em economia de energia o rAF fica em 30 fps); não há `prefers-reduced-transparency`; `backdrop-filter: url()` é ignorado.

**Por que não entra no app:** o app é Preact com teto de 130 KB gzip de JS inicial e já usa 127,2 KB (o kit com React leva mais 127 KB); dependência de runtime nova exige ADR e o UI SDK é beta; o kit injeta estilos e desenha em canvas, o que briga com a CSP e com "reduzir movimento"; a Apple põe vidro na navegação, e isso o CSS já entrega no iPhone.

## 6. Escolha do dono

> Preencher quando o dono comentar na #381 (a ficha no fim do preview gera o texto).

- Tema: _
- Destaque (se combinar): _
- Aparência padrão: _
- Par de fonte: _
- Organização: _
- Até onde vai o vidro: _
- Marca: _
- Observações: _

## 7. Depois da escolha

1. Registrar a escolha na §6 deste documento.
2. Atualizar `docs/DESIGN.md` (atmosfera, cor, tipografia, navegação, vidro), sem tocar no código. Isso inclui tirar "glassmorphism" e "gradiente roxo" da lista de proibidos e trocar por regras: vidro só na camada escolhida, reflexo cromático só como realce, contraste medido no pior caso do vidro.
3. Abrir as issues de aplicação, uma zona cada:

| Issue prevista | Zona | O que faz |
|---|---|---|
| Tokens do tema escolhido | front (`apps/web/src/app.css`) | Troca `--bg … --info`, cria `--sup-2`, `--acc-bg/--acc-txt`, `--c1..c4`, `--glass-*`; claro e escuro; tabela de contraste no teste |
| Fonte | front (`app.css` + `public/fonts/`) | Self-host do par escolhido (ou nada, se for o sistema) com `font-display: swap`; números com `tabular-nums` |
| Vidro + interruptor "Vidro: padrão / sólido" | front (casca + Conta) | Receita `.vidro`, nível escolhido, preferência salva por conta, fallback sólido |
| Navegação | front (`app.tsx`, `nav.ts`, Mais) | Pílula flutuante (ou a opção escolhida), áreas seguras, Chat no lugar certo, View Transitions na troca claro ↔ escuro |
| Marca (só depois do nome final) | front (`public/` ícones, manifest) + docs | Ícone, wordmark e manifest; nada com "myko" antes de o nome fechar |
| Atualizar cartão de tela e ui-reviewer | agentes | `docs/agentes/cartao-tela.md` e o revisor passam a conferir as regras novas de vidro |

Componentes (D-02) e a aplicação no app (D-03) ficam fora desta issue.
