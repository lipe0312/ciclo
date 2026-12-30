# DESIGN.md: Ciclo

> A fonte da verdade visual são os tokens em `apps/web/src/app.css`. Mudou aqui, muda lá. Direção feita com as skills `ui-build`, `ui-design-references` e `web-design-guidelines` (Vercel).
>
> **Identidade D-01 decidida (#381, `docs/design/decisao-identidade.md`).** As seções abaixo já descrevem o alvo. O `app.css` já tem os 5 temas (#410, sem verde-limão); as demais issues de aplicação estão listadas no fim daquele documento.

## Atmosfera
É uma ferramenta de academia, não um app de startup: números grandes e tabulares, uma cor de destaque por tema, usável com uma mão, suada, entre séries. O acabamento é de **vidro líquido discreto**: o vidro fica na navegação, nas sheets e nos boxes de métrica, e o conteúdo fica em superfície sólida. Cada tela tem um ponto focal. O movimento é de mola e responde ao dedo. Nada que não ajude a decidir ou registrar.

## Tokens

### Cor
São 5 temas, todos aprovados. O usuário escolhe o tema no cadastro e em Conta, e o padrão é **Reishi**. Cada tema tem escuro e claro e é **fechado**: o destaque nunca vem de outro tema. Os tokens são os mesmos em todos os temas (`data-tema` no `html`); só mudam os valores.

| Tema | `--bg` / `--sup` | `--txt` / `--sub` | `--acc-bg` / `--acc-txt` | dicas `--st-feito` · `--st-atencao` · `--st-falta` |
|---|---|---|---|---|
| **Reishi** (padrão) | `#111113` / `#1A1B1E` | `#F4F4F6` / `#A8AAB1` | `#E4E6EB` / `#111113` | `#8ED0AB` · `#E7C473` · `#CCCED4` |
| ↳ claro | `#F1F1F3` / `#FFFFFF` | `#111113` / `#54565E` | `#1C1D21` / `#F4F4F6` | `#286042` · `#765115` · `#3B3D44` |
| **Trufa** | `#0A0B0D` / `#15171B` | `#F2F4F7` / `#A3A9B3` | `#8AB4FF` / `#0A0B0D` | `#77C3B0` · `#DBBE76` · `#94B0E1` |
| ↳ claro | `#F3F4F6` / `#FFFFFF` | `#0E1014` / `#525965` | `#2C5BC9` / `#FFFFFF` | `#286B67` · `#765729` · `#3B5AA1` |
| **Lume** | `#0E1220` / `#171C2E` | `#F1F2F8` / `#A6ABC3` | `#8E8CFF` / `#0E1220` | `#78BAB3` · `#DCB978` · `#9898E7` |
| ↳ claro | `#F2F3F9` / `#FFFFFF` | `#0F1324` / `#525874` | `#4F4BD6` / `#FFFFFF` | `#30676E` · `#7A552D` · `#5050AF` |
| **Enoki** | `#121110` / `#1D1B19` | `#F5F1EA` / `#C4BCB0` | `#F5E6C8` / `#1A1612` | `#97D3A2` · `#EEC76F` · `#E1D5BE` |
| ↳ claro | `#F7F4EE` / `#FFFFFF` | `#1A1714` / `#5D564C` | `#3A3127` / `#F5E6C8` | `#3A6A3F` · `#904D12` · `#67593F` |
| **Musgo** | `#0D100C` / `#161A14` | `#EEF2E9` / `#A9B2A0` | `#A9D48C` / `#0D100C` | `#88D2A9` · `#E0C365` · `#A9C694` |
| ↳ claro | `#F5F7F2` / `#FFFFFF` | `#12160F` / `#545C4D` | `#3B6A2A` / `#FFFFFF` | `#276A4D` · `#785911` · `#456438` |

- Os outros tokens (`--sup-2`, `--borda`, `--acc` para texto, `--ok/--warn/--bad/--info`, reflexo `--c1..--c4`) estão no `app.css` (#410), com os mesmos valores de `packages/core/src/temas.ts`; o teste `apps/web/test/temas-410.test.ts` confere cada um.
- **Atributos no `<html>`:** sem nenhum = **Reishi escuro** (decisão do dono, 12/12). `data-modo="claro"` troca o modo; `data-tema="trufa|lume|enoki|musgo"` troca o tema. "Seguir o sistema" é escolha explícita (script antes da pintura, #397/#398); o CSS não lê `prefers-color-scheme`.
- **Contraste é medido, não estimado**: texto ≥ 4,5:1 e peça de interface ≥ 3:1. Isso vale também no pior caso do vidro (um bloco branco ou preto passando atrás) e para as cores de dica sobre o cartão e sobre o próprio tom. Hoje são 380 linhas e todas passam.
- O reflexo `--c1..--c4` é **só realce**: borda do vidro a no máximo 20–30%, luz de fundo fraca e marca. Nunca é fundo de texto.

### Tokens que existem hoje no `app.css`
Os valores abaixo são os do código (D-03, #383). As tabelas de Cor e Movimento e a de Tipografia descrevem o alvo da identidade e entram pelas issues de aplicação. Trocar um valor é trocar o token no `:root` do `app.css`; nenhuma regra usa cor, espaço, raio ou duração solta.

| Grupo | Tokens (valor de hoje) |
|---|---|
| Cor (por tema e modo) | `--bg` `--sup` `--sup-2` `--sup-3` `--txt` `--sub` `--borda` `--borda-ctrl` `--acc` `--acc-bg` `--acc-txt` `--acc-suave` `--foco` `--on-cor` `--ok` `--warn` `--bad` `--info` `--c1`…`--c4` `--st-feito` `--st-atencao` `--st-falta` (+ `-f`) `--hatch`; `--scrim` e `--lavagem` (luz de fundo) são comuns |
| Cor fixa (igual em todos os temas) | `--papel` (branco), `--mask-on`, `--card-dark-bg` / `-txt` / `-sub` (cartão escuro), `--dor-1` `--dor-2` `--dor-2-bg` `--dor-3` (mapa de dor), `--diff-menos` `--diff-mais` |
| Espaço | `--sp-1` 4, `--sp-2` 8, `--sp-3` 12, `--sp-4` 16, `--sp-5` 24 px (escala de 4), mais os meios-degraus que o app já usa: `--sp-px` 1, `--sp-0` 2, `--sp-0b` 3, `--sp-1b` 6, `--sp-2b` 10, `--sp-2c` 9, `--sp-3b` 14, `--sp-4b` 18, `--sp-4c` 20, `--sp-5b` 22, `--sp-6` 28, `--sp-7` 32, `--sp-8` 40, `--sp-9` 48, `--sp-nav` 104 (reserva da barra inferior), `--sp-rodape` 120 |
| Raio | `--raio-cartao` 22 (cartão, #504), `--r` 12 (estado), `--r-botao` 999 (botão), `--r-btn` 10 (input, segmento), `--r-chip` 999, `--r-sheet` 16 (topo da sheet), `--r-circ` 50%, `--r-3` `--r-4` `--r-6` `--r-8` `--r-9` |
| Alvo | `--alvo` 44 px: menor área de toque |
| Movimento | `--dur-0` 80, `--dur-1` 150, `--dur-2` 200, `--dur-3` 250 ms; `--dur-pulse` 1 s, `--dur-pisca` 1,2 s, `--dur-pulso` 2,4 s, `--dur-alterna` 3 s (ciclos de animação); `--ease` `cubic-bezier(.2,.8,.2,1)` |
| Profundidade e layout | `--sombra-1` (cartões) e `--sombra-2` (cartão aberto) por aparência, `--borda-luz` (brilho de 1 px no topo do cartão); `--raio-cartao` 12 px; `--gap-cartao` 12 px; `--margem` 16 px (32 px a partir de 960 px); `--sheet-largura` 600 px. Os valores novos de raio 22–38, gap 10–12 e margem de 40 px no computador entram na #418 trocando só estes tokens |
| Vidro | `--glass-tom` (fundo do tema a 82% no escuro, superfície a 84% no claro), `--glass-bg`, `--glass-blur` 24 px, `--glass-sat` 160%, `--glass-borda`, `--glass-brilho`, `--glass-sombra`: receita `.vidro` e `[data-destaque]` (as peças a aplicam nas issues de aplicação). `data-vidro="solido"` no `html`, ou `prefers-reduced-transparency: reduce`, força opaco, sem blur e sem brilho |
| Fonte | `--f-tit` `--f-corpo` `--f-num` (e `--font`, alias de `--f-corpo`) |

### Espaço, raio, alvo (alvo da identidade)
| Token | Valor | Uso |
|---|---|---|
| `--sp-1` … `--sp-5` | 4 / 8 / 12 / 16 / 24 px | espaçamento (múltiplos de 4) |
| `--r` | 12 px | estado, sheet (16 px no topo); o cartão usa `--raio-cartao` (22 px) |
| `--r-btn` | 10 px | input, segmento |
| `--r-botao` | 999 px | botão (pílula); o botão de ícone é círculo |
| `--botao-g` | 56 px | botão grande (ação principal na zona do polegar) |
| `--r-chip` | 999 px | chip de escolha (não é usado em dica de estado) |
| `--r-vidro` | 22–30 px | cartão de vidro, box de métrica, sheet (ainda não existe no `app.css`; entra na #410) |
| `--alvo` | 44 px | menor área de toque |

### Tipografia
**Fontes (#407):** Plus Jakarta Sans nos títulos (26,6 KB) e Inter no texto e nos números (47,1 KB), self-host em `public/fonts/` (woff2 variável 400–800, subset latin, `font-display: swap`, OFL 1.1; total 73,7 KB, teto 80 KB). Tokens `--f-tit` (Jakarta), `--f-corpo` e `--f-num` (Inter), reserva `system-ui,-apple-system,sans-serif`; `--font` é alias de `--f-corpo`. CSP `default-src 'self'` cobre a fonte; nada de CDN. Corpo 16 px, linha 1,45; `.small` 13; `.tiny` 12; títulos com `letter-spacing:-.022em` e linha 1,12: `h1` 28–32 px (clamp) peso 700, `h2` 20 px peso 700, `h3` 16 px peso 650; `.big` 34 (um por cartão). **Inputs com 16 px no celular** (o iOS não dá zoom). Números com `tabular-nums` (`.num`).

### Marca (#408)
Nome final **Myko Health** (curto "myko"). Marca **B · Esporos**: três discos que se sobrepõem (treino, comida, descanso), cores do tema; abaixo de 24 px o glifo sólido (3 discos separados, uma cor). Ícones em `public/`: `icon-512`/`icon-192` (cantos arredondados), `icon-maskable-512` (glifo na zona segura de 80%), `apple-touch-icon` 180 (quadrado cheio), `favicon-32`/`16` e `icon.svg` (glifo sólido). Cor: destaque do Reishi escuro `#E4E6EB` sobre `#111113`. Componente: `lib/marca`.

### Movimento
Motor **Onda**: JS solto, sem React. São as molas do kit liquid-glass (MIT) convertidas em curvas CSS `linear()` (`molas.css`), mais dois canvas WebGL2 pequenos (fundo e barra) carregados sob demanda (3,7 KB gzip).

| Token | Mola (ω, ζ) | Duração | Uso |
|---|---|---|---|
| `--mola-press` | 16, 0,6 | 700 ms | apertar, entrada de tela, troca de ícone |
| `--mola-slide` | 14, 0,75 | 620 ms | lente da barra indo para a aba |
| `--mola-gel` | soltar depois de puxar | 850 ms | rubber band, elástico do toque |
| `--mola-abre` | 16, 0,58 | 800 ms | sheet ou detalhe crescendo do próprio elemento |
| `--mola-grafico` | 11, 0,7 | 800 ms | anel enchendo, barra, água, barras de 7 dias em cascata (40–45 ms entre itens) |
| `--mola-sai` | 30, 1 | 300 ms | fechar, sem quicar |

- A regra antiga de "nada passa de 250 ms" foi trocada. Mola pode ir até 800 ms porque a interface responde ao toque desde o primeiro quadro e a animação nunca bloqueia: pode ser interrompida a qualquer momento.
- Anima só `transform` e `opacity` (nunca `height` nem `filter` no quadro). O redesenho que segue um toque cuida primeiro da tela visível; o resto espera a animação acabar.
- **Só toque.** Apertar, arrastar e soltar com mola. Nada depende de hover; no computador, o máximo é o foco de teclado.
- `prefers-reduced-motion: reduce` desliga mola, cascata, Onda e lente (a troca fica seca), inclusive o esqueleto.

### Cenas (#654)
Animações curtas de reação à resposta (`lib/cenas`, só nos Primeiros passos): o app responde e só então vem a próxima pergunta.

- Palco de altura fixa; uma ideia por cena; o cartão que reage é o único vidro. Um toque na cena ou em "Pular" leva ao quadro final; `onFim` dispara uma vez.
- Até 3,6 s (Econômico 1,95 s, sem quique; os tempos ficam em `lib/ritmo-pp.ts`); conta como vista quando termina ou é pulada, e já vista abre no quadro final sem `onFim` (`cenaVista(id)`); "reduzir movimento" mostra o quadro final, sem botão nem rodapé.
- Sem resposta da pessoa, o título diz que é exemplo. A cena só diz que adaptou quando algo mudou.
- O CSS desenha o quadro final e a animação parte do começo até ele, só com `transform` e `opacity` e as molas de `molas.css`.
- A cena é uma imagem com uma frase (`role="img"`); o miolo fica fora do leitor de tela. Só mostra o que o app já faz; dor e corpo não têm cena.

### Níveis gráficos
| | **Alto** (padrão no iPhone) | **Econômico** (padrão no Android ou em aparelho fraco) |
|---|---|---|
| Mola | curvas completas (64 pontos) | `ease-out` de 160–320 ms, sem quique |
| Vidro | blur de 30 px, saturação 175% | blur de 12 px, sem lente nem borda cromática |
| Onda | WebGL2 (fundo a 1/2 da resolução, 60 fps) | desligada; o `onda.js` nem carrega |

Detecção: Android vira Econômico. Com `hardwareConcurrency` ≤ 2 ou `deviceMemory` ≤ 2, também. Depois, um teste de 2 s de rAF: abaixo de 28 fps, cai para Econômico. **A escolha manual vence sempre** ("Gráficos: Alto / Econômico" na tela de tema e em Conta).

## Padrões aprovados (D-02 + D-03)
Fonte: `design/decisao-componentes.md` (tabela "Padrões aprovados") e `design/decisao-comida.md` (tabela "Padrões aprovados (comida)"). Em conflito vale o mais novo: comida (D-03) > componentes (D-02) > identidade (D-01). Lê-se só a linha e o link; o detalhe fica no arquivo citado.

| Padrão | Regra curta | Detalhe |
|---|---|---|
| Reishi padrão, 5 temas | Cor só dos tokens do tema | `design/decisao-identidade.md` §6 |
| Pílula de navegação | Vidro embaixo no celular; lateral no computador | `design/decisao-identidade.md` (D-01) |
| Sheets que crescem do elemento | View Transition do botão, `--mola-abre` | `design/decisao-identidade.md` (D-01) |
| Dica ícone + texto | Estado com ícone e palavra; cor nunca sozinha | `design/decisao-identidade.md` (D-01) |
| Onda | Motor de fundo e mola; Alto e Econômico | `design/decisao-identidade.md` (D-01) |
| Só toque | Sem hover; alvos ≥ 44 px | `design/decisao-identidade.md` (D-01) |
| Modo treino: cartão que expande, numa tela só | Lista de cartões; o exercício abre mostrando imagem, séries, último treino, descanso e registro juntos; sem espaço vazio | `design/decisao-componentes.md` §2.3 |
| Imagem no ângulo do movimento | Perfil ou frente; porção destacada com o nome escrito | `design/decisao-componentes.md` §2.4 |
| Último treino fantasma | Rótulo "Último treino"; campos começam com o valor; "Feito" registra sem digitar | `design/decisao-componentes.md` §2.6 |
| Gráficos: Sólido arredondado | Canto de 4 px na ponta, linha de 2 px, rótulo seletivo, tabela alternativa | `design/decisao-componentes.md` §3.2 |
| Mapa de dores: toque no corpo | Tela Mais → Dores; tocar abre intensidade, tipo e histórico | `design/decisao-componentes.md` §4 |
| Mapa de dores: toque preciso | Sheet grande: Frente \| Costas \| Lista; busca; vizinhas ≤ 4; 26 porções + 16 articulações | `design/decisao-componentes.md` §4.1, §4.2 |
| Evolução: lista + "Ver no mapa" | Lista por músculo; tocar abre página de detalhe | `design/decisao-componentes.md` §5 |
| Profundidade e fluidez | Vidro só na camada de controle; duas alturas de sombra | `design/decisao-componentes.md` §2.9, §11 |
| e1RM ao vivo, recorde oculto | Só aparece ao passar o recorde; 1 kg × 1 rep não conta | `design/decisao-componentes.md` §2.5 |
| Descanso: anel | Esvazia no palco; no fim enche e diz "Vai!" com a série que vem, com onda de volta, salto do chip e do Feito e foco no Feito (até 300 ms no Econômico; nada anima com reduzir movimento); depois sai e fica "Descanso acabou" (linha leve com ponto pulsando, na área do descanso e no topo da lista, até o toque ou a próxima série; sem pulso com reduzir movimento, sem repetir no Econômico); sem vibrar na web (#636, #640) | `design/decisao-componentes.md` §2.7 |
| Ícones: Lucide 1,8 | Solto ou dentro de botão; proibida caixinha colorida | `design/decisao-componentes.md` §2.8 |
| Menu do computador retrátil | Recolhe para ícones; aberto a partir de 1100 px | `design/decisao-componentes.md` §12.2 |
| Sem espaço vazio | Grade pela largura do contêiner; 390 a 1920 px | `design/decisao-componentes.md` §12.1 |
| Registro: conversa do dia | Composer com texto e microfone; resposta vira cartão editável | `design/decisao-comida.md` §2.1 |
| Por refeição: anel + 5 colunas | Proteína do dia; "Proteína \| Calorias" troca a métrica | `design/decisao-comida.md` §2.2 |
| Proporção da proteína | `round(P × 4 ÷ K × 100)`, teto 100, rótulo escrito | `design/decisao-comida.md` (fórmula) |
| Meta por refeição: sem meta | A meta é do dia; a coluna mostra a parte dela | `design/decisao-comida.md` §2.4 |
| Sugestões: até 3 chips | Pelo contexto: refeição da hora, o que falta, "Não X" | `design/decisao-comida.md` §2.5 |
| Registrar: só nas dúvidas + Desfazer | Claro entra com Desfazer por 5 s; vago vem como prévia | `design/decisao-comida.md` §2.6 |
| Carboidrato e gordura: aparecem, sem meta | Linha discreta abaixo da proteína (cartão e resumo), "—" sem o dado; meta personalizada opcional, desligada por padrão; o kcal não muda (#573) | `design/decisao-comida.md` (padrões) e §4 |

**10 dicas de UI/UX** (regra, valores e como testar em `design/decisao-componentes.md` §13):
1. Pulse to confirm: ação que grava pulsa o elemento tocado (500 ms).
2. Expand the same element: abre do elemento tocado e volta a ele (800 ms).
3. Crossfade icons w/ blur: ícone que troca cruza, não pisca (200 ms, blur 3 px).
4. Rubber band: arrastar além do limite resiste; soltar volta com mola.
5. Reveal with masks: conteúdo novo entra por `clip-path`, nunca animando `height`.
6. Stage the focus: com algo aberto, o resto recua e só um `.pri` pede atenção.
7. Fitts: alvo ≥ 44 px; ação principal de 56 px no terço de baixo.
8. Hick: poucas escolhas (vizinhas ≤ 4, busca ≤ 6, Chat ≤ 3 sugestões).
9. Doherty: primeiro retorno em < 100 ms; resultado em < 400 ms (medido na issue de app).
10. Háptico: proposta, desligada por padrão; na web nada vibra.

## Navegação
- **Pílula de vidro flutuante** no celular, com **4 destinos + Mais** (Hoje, Treino, Diário, Comida; o Chat e o resto ficam em Mais). Tem 64–66 px de altura e fica a 12 px das bordas mais a área segura. A lente de vidro marca a aba atual, desliza com mola e se arrasta com o dedo. No computador, barra lateral de vidro.
- **Ícones da barra: os próprios do Ciclo (aprovados; não mudam).** Grade de 24, 26 px na barra, traço 1,75 no inativo e 2,1 com preenchimento de 22% no ativo, trocados com crossfade e blur. Fora da barra (estado, ação), Lucide com traço 1,8, solto ao lado do texto ou dentro de botão; **proibida a caixinha ou círculo colorido de enfeite** (`design/decisao-componentes.md` §2.8).
- **Toda tela tem saída previsível.** Fora das 5 raízes, o topo mostra `‹ Destino` (componente `Voltar`, `lib/voltar`). O destino é o nível de cima (`voltarDe` no core), nunca `history.back`: Semana → Hoje, dia → Semana, exercício → Exercícios, telas do Mais → Mais, Mais → Hoje. Teste: `packages/core/test/navegacao.test.ts`.
- **Esc** (computador) e **arrasto da borda esquerda** (app instalado no iPhone) levam ao mesmo destino. Esc com sheet aberto fecha só o sheet.
- O modo treino tem o próprio `×` (sair sem encerrar).

## iPhone
- `viewport-fit=cover` e `env(safe-area-inset-*)` em toda barra: topo da tela, barra inferior, sheet, modo treino e rodapés fixos.
- `overscroll-behavior` em `html` e nos sheets (sem puxar a página atrás).
- `apple-touch-icon` PNG 180 px, `apple-mobile-web-app-*` e status bar translúcida.

## Componentes
**Regra (#504): tela nova não cria botão, cartão, linha, painel ou barra próprios; usa `lib/ui`.** O CSS da tela só posiciona (flex, grid, margem); altura, raio, cor e sombra vêm das peças. A varredura #455 confere (`grep` por `class="btn`, `iconbtn`, `class="card` e por `border-radius`/`background` em cartão de tela).

| Componente | Onde | Regra |
|---|---|---|
| **Botão** `Botao` | `lib/ui/botao.tsx` | `v`: `pri` (a ação principal, **uma por cartão**), padrão (secundário), `texto` (leve, sem fundo), `perigo` (apagar, sair; `cls="armado"` no 2º toque); `grande` = 56 px na zona do polegar, `cheio` = largura toda; `carregando` (aria-busy, não toca de novo), `disabled`, `motivo="…"` (apagado e, ao tocar, diz por quê); `href` vira link. Sempre em pílula, 44 px, afunda com a mola. Ex.: `<Botao v="pri" grande cheio onClick={f}>Começar</Botao>`. Sem componente (label de arquivo, span dentro de link, /autorizar): `classeBotao({ v, grande, cheio })` de `lib/ui/classes.ts` |
| **Botão de ícone** `BotaoIcone` | `lib/ui/botao.tsx` | ×, ⋯, voltar, tema, enviar: **sempre redondo**, 44 px; `rotulo` vira o `aria-label`; `icone="x"` ou um filho; `pri` (enviar); `aria-pressed` = ligado. Ex.: `<BotaoIcone icone="x" rotulo="Fechar" onClick={f} />` |
| **Chip** `Chip` / `.chip` | `lib/ui` | 44 px, raio 999; `aria-pressed` quando liga/desliga |
| **Segmento** `Seg` | `lib/ui` | opções curtas (2–5) |
| **Campo − valor +** `CampoNumero` | `lib/ui/campo-numero.tsx` | o único campo com − e +: tocar no número digita (vírgula ok; Enter, sair e sumir da tela confirmam, Esc cancela, inválido mostra "De X a Y" até corrigir, "—" sem resposta; o contorno no número diz que é tocável). Antes de salvar ou avançar, `conferirCampos()` grava o que está aberto e segura se for inválido. O `tipo` traz unidade, passo, limites e casas de `packages/core/src/campo-numero.ts`; o passo vale só para − e +. `largo` = pílula na largura toda. Ex.: `<CampoNumero tipo="duracao" rotulo="Duração do treino" valor={min} onMuda={f} />` |
| **Cartão** `Cartao` | `lib/ui/cartao.tsx` | raio 22 (`--raio-cartao`), borda 1 px, padding 16, sombra `--sombra-1`; `vidro` só na camada de controle (D-02 §11); `marcado` = o escolhido ou o de agora; `href` ou `onClick` = cartão de toque (link ou botão, com a mola); `tag` para section/article/nav/li. Ex.: `<Cartao tag="section" marcado>…</Cartao>` |
| **Linha** `Linha` | `lib/ui/linha.tsx` | linha de lista dentro de `<Cartao tag="nav" cls="linhas">`: `icone`, `titulo`, `sub`, `valor`, chevron quando tem `href`/`onClick`; `alta` para texto de várias linhas; `atual` = página aberta. Ex.: `<Linha icone="key" titulo="Conta" sub="Senha e sessões" href="#conta" />` |
| **Clipe** `Clipe`, `MiniClipe` | `lib/clipe` | o movimento do exercício, na cor de fundo do vídeo; só toca visível. `MiniClipe` é a miniatura na lista, antes de abrir: sem botão nem texto (o toque é da linha), com `anima` só em lista curta (treino, semana, trocar); lista longa, Econômico e "reduzir movimento" ficam na capa; sem clipe, o ícone. Ex.: `<MiniClipe id={it.exerciseId} size={48} anima />` |
| **Painel** `Painel` | `lib/ui/painel.tsx` | o cartão com cabeçalho (`kicker`, `titulo`, `resumo` ou `fechar={["Desmarcar", f]}`), conteúdo e `acoes` no pé. Um só para Hoje, Comida e Corpo. Ex.: `<Painel titulo="Peso" acoes={<Botao href="#corpo">Ver</Botao>}>…</Painel>` |
| **Barra** `Barra` | `lib/ui/barra.tsx` | progresso 0–100 (`role=progressbar`), trilho com 3:1 e vão de 3 px (`--barra-sep`); `fina` = 5 px; o número vai escrito ao lado. Ex.: `<Barra pct={62} rotulo="Proteína" />` |
| **Conexão** `Conexao` | `lib/faixa/conexao.tsx` (casca) | a pílula de status e a faixa "Sem conexão" viraram uma peça: mora no cabeçalho, ao lado do tema, e só aparece com algo a dizer ("Sem conexão · salvando no aparelho", "De volta online" por 3 s, "Demonstração"; no celular em duas linhas curtas; a fila só no leitor de tela; "Não sincronizou · tentar de novo" quando o servidor não respondeu com a rede de pé, e o toque busca de novo); sem vidro, brilho nem emoji |
| **Botão de tema** `BotaoTema` | `lib/aparencia/botao-tema.tsx` (casca) | céu (arco de horizonte) com o sol no claro e a lua no escuro, 22 px, traço 1,8, dentro do `BotaoIcone`; na troca o astro desce por um lado do arco e o outro sobe, junto da transição de sempre; parado com "reduzir movimento" |
| **Catálogo** | `#catalogo`, só em localhost | cada peça e variante; troca os 5 temas e claro/escuro na hora. Copie daqui |
| **Sheet** `openSheet` + `SheetHead` | `lib/folha` | **cresce do próprio elemento tocado** e volta para ele ao fechar (View Transition, `--mola-abre`; sem suporte, sobe direto). Fecha no `×`, no scrim, no Esc e **arrastando para baixo** (para cima resiste com rubber band). O fundo recua (escala 0,94) |
| **Dica de estado** `Dica` | `lib/ui` | **Ícone + texto**, sem caixa nem contorno. Cor de `--st-feito/atencao/falta` do tema (regra de alinhamento em Regras) |
| **Box de métrica** | Hoje | vidro, lente de vidro sob o dedo, preenchimento com mola; toca e expande até o detalhe |
| **EstadoVazio** `Estado` | `lib/estado` | um só para `vazio`, `erro` e `offline`: ícone, título, uma linha e no máximo um CTA |
| **Esqueleto** `Esqueleto` | `lib/estado` | no lugar de spinner, com a forma da tela que vem |
| **Voltar** `Voltar` | `lib/voltar` | no topo, rótulo = nome do destino |
| **Avatar** | Home (#62) | círculo 44 px, iniciais em `--sup-2` |
| **Faixa de dias** | Hoje, Treino | **um anel por dia** (padrão Atividade): cheio com check = feito, aberto = hoje, tracejado = pendente, traço = descanso; `aria-label` por dia; alvo ≥ 44 px |
| **Aviso leve de registro** `AvisoRegistro` (#668) | `lib/aviso/aviso-registro.tsx` | o que a pessoa talvez só não anotou (dia planejado sem registro, lembretes do Diário): `Cartao`, ícone solto em `--sub`, título curto, uma linha de apoio e respostas em texto **alinhadas à coluna do texto** (da 3ª em diante em `--sub`); `dispensar` mostra o × e só cala o aviso no aparelho, sem gravar nada. Sem tom de alerta e sem `.pri`. Resposta que grava (devolve Promise) trava todas e mostra "Gravando…" no lugar do apoio; erro reabilita, e logo depois de gravar o toque repetido é ignorado (o cartão troca de dia com o botão no mesmo lugar). Aviso que importa (dor, IA expirada, sem rede) não usa. Ex.: `<AvisoRegistro icone="cal" titulo="Ontem era Superior. Não deu?" apoio="Responder reorganiza o resto da semana." respostas={[{ rotulo: "Fui e esqueci de marcar", onClick: fui }, { rotulo: "Não fui · reorganizar", onClick: naoFui }, { rotulo: "Folga planejada", onClick: folga }]} dispensar={{ rotulo: "Dispensar este aviso", fn: calar }} />` |
| **Faixa** `showFaixa` | `lib/faixa` | aviso da casca (offline, ambiente de teste); uma linha, borda esquerda colorida |
| **Toast** `toast()` | `lib/ui` | confirmação curta, 2,4 s |
| **Chat** (#134) | `screens/claude` | balões (pessoa à direita em `--sup-3`, IA à esquerda com borda); composer fixo acima da barra inferior (e do teclado, via `visualViewport`) com `+`, campo de até 5 linhas, microfone e enviar, todos de 44 px; faixa de pedidos da rotina recolhida em 1 linha; "pensando…" com pontos que param em `prefers-reduced-motion`; o nome da IA vem sempre do perfil (#133) |

## Microcopy
- pt-BR, frases curtas, verbo no começo do botão ("Registrar", "Gerar outro treino").
- O assistente se chama **Chat** em toda a interface. O nome do fornecedor aparece só no passo a passo de conexão ("Funciona com o Claude, da Anthropic"). Sem logo ou marca de terceiros. Teste: `apps/web/test/textos.test.ts`.
- Estado vazio diz o que fazer a seguir; erro diz o que aconteceu e como tentar de novo; offline diz que os dados do aparelho continuam valendo.
- Sem culpa nem exclamação ("Faltou ontem?" e não "Você faltou!").

## Regras
- **Uma ação principal por cartão** (`--acc-bg` do tema) e **um ponto focal por tela** (`data-destaque`). Toques de ≥ 44 px.
- Números com `tabular-nums`. Um número grande por cartão.
- Gráficos em SVG/CSS: barra = feito (cor do texto) + hoje (hachurado no destaque do tema) + marca da meta. O valor sempre vem escrito; a cor nunca é o único sinal.
- **Dica de estado (ícone + texto), alinhamento fixo:** ícone de 16 px à esquerda, **alinhado à primeira linha** (`margin-top: (1,35em − 16px)/2`), gap de 6 px, texto de 13 px com altura de linha 1,35. O texto quebra na própria coluna, sem recuo sob o ícone (grade `16px 1fr`). Estados: feito (`circle-check`), atenção (`circle-alert`), falta (`circle-dashed`). Sem pílula, sem contorno, sem cor solta.
- **Vidro:** a receita é uma só (`.vidro`: tom do tema a 82% no escuro e 84% no claro, blur, borda de 1 px e reflexo a no máximo 20–30%). Vale só para navegação, sheets, boxes de métrica e o cartão de destaque; o resto é superfície sólida. Tem o interruptor **Vidro: padrão / sólido** (o Safari não avisa "reduzir transparência").
- Selo de modelo: Haiku verde, Sonnet azul, Opus âmbar (contorno, não preenchido).
- Mapa de dor: âmbar (leve), laranja (média), vermelho (forte).
- Não usar emoji como ícone nem sombra pesada. Reflexo cromático só como realce, nunca de fundo atrás de texto.
- Foco visível de 3 px.
- Celular primeiro (390 px, sem rolagem lateral).
- Marca (Esporos, três discos de vidro; abaixo de 24 px, glifo sólido próprio) **só entra depois que o nome final fechar**.

## Performance (iPhone no 4G)
- JS inicial ≤ 126 KB gzip (Hoje + Treino); cada tela que baixa ao abrir ≤ 40 KB; pdf.js e Leaflet ≤ 180 KB e só numa ação. `scripts/orcamento-js.mjs` roda no `npm run build` e falha se passar.
- Telas fora de Hoje/Treino são `telaLenta` (`lib/tela-lenta`): baixam ao abrir e, no ócio depois da 1ª tela, uma a uma, para o service worker guardar (abre sem sinal).
