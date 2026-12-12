# D-02 · Catálogo de componentes: opções, medidas e escolha

> Issue #382 · fase 10 · zona `design` · Status: **parte 1 aberta (modo treino em tela cheia e gráficos), esperando a escolha do dono**. Este PR só tem documento. Base visual fechada na D-01 (`docs/design/decisao-identidade.md` §6): Myko Health, Reishi padrão e escuro ao abrir, 5 temas, Plus Jakarta Sans + Inter nos números, marca Esporos, motor Onda, níveis gráficos Alto/Econômico, só toque, mobile first.

## 1. Onde ver

- **Preview (fora do git):** `../myko-design-preview/d02-treino-graficos/` (pasta irmã do clone). Abrir com um servidor estático (`python3 -m http.server` dentro da pasta) e visitar `index.html`. Todos os dados e imagens são fictícios.
- **Qual arquivo vale para o app:** o `index.html` principal roda sob a mesma CSP do app (`script-src 'self'`, sem script inline; larguras, posições e atrasos só via CSSOM). `publicar/index.html` é a cópia de um arquivo só, com CSS, JS e fontes embutidos de propósito, gerada por `scripts/publicar.mjs` para o artifact privado.
- **O que foi reaproveitado da D-01, sem mudança:** `css/preview.css`, `css/molas.css` (as molas do kit em `linear()`), `css/myko.css` (tokens, vidro, pílula, sheet, dica ícone + texto, níveis Alto/Econômico), `js/temas.js`, `js/contraste.js`, `js/icones.js`, `js/marca.js` e `js/onda.js` (o motor Onda). O que é novo fica em `css/d02.css` e `js/d02-*.js`.
- **Seletores:** opção do modo treino (A, B, C), estilo do gráfico (1 a 4), tema, aparência, gráficos (Automático, Alto, Econômico), vidro (padrão ou sólido), zona do polegar, áreas seguras e descanso curto de 12 s para testar.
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

**Minha recomendação: A (Foto em destaque).** É a que mais protege a execução: a imagem vem sem toque, e o celular apoiado resolve o caso de quem já conhece o exercício. Como segunda opção, levar de C o "Feito" que vira anel, se o dono gostar.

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

**Minha recomendação: 1 · Sólido arredondado** como padrão do app, com o **3 · Vidro** só no cartão de destaque de cada tela (a regra de vidro da D-01) e caindo para o sólido no Econômico.

## 4. Medidas

### 4.1 Desempenho

Mac (Apple Silicon), Chrome headless, 430 × 900 @3x, 6 s por cena, 2026-12-12. A máquina estava na bateria, com teto de 30 fps (o mesmo da rodada 7 da D-01). Por isso o fps sai igual nos dois níveis. O que separa os níveis é a thread principal e o custo do quadro, medido sem o teto de vsync.

| Cena | Nível | CPU | fps (mediana · médio) | Quadros longos | Thread principal | Custo do quadro (mediana · p95) |
|---|---|---|---|---|---|---|
| Gráficos: repetir a animação a cada 1 s | Alto | 1× | 30 · 30 | 0 | 7% | 0,2 ms · 3 ms |
| Gráficos: repetir a animação a cada 1 s | Alto | 6× | 30 · 30 | 0 | 6% | 1,1 ms · 3 ms |
| Gráficos: repetir a animação a cada 1 s | Econômico | 1× | 30 · 30 | 0 | 4% | 0,3 ms · 1 ms |
| Gráficos: repetir a animação a cada 1 s | Econômico | 6× | 30 · 30 | 0 | 3% | 1,5 ms · 18 ms |
| Modo treino: Feito → descanso → próxima | Alto | 1× | 30 · 30 | 0 | 6% | 0,1 ms · 0 ms |
| Modo treino: Feito → descanso → próxima | Alto | 6× | 30 · 30 | 0 | 5% | 0,6 ms · 2 ms |
| Modo treino: Feito → descanso → próxima | Econômico | 1× | 30 · 30 | 0 | 4% | 0,1 ms · 0 ms |
| Modo treino: Feito → descanso → próxima | Econômico | 6× | 30 · 30 | 0 | 4% | 0,8 ms · 2 ms |

- Nenhum quadro longo, nem com a CPU 6× mais lenta. No Alto, com o Onda ligado, a thread principal fica em 6–7%; no Econômico, em 3–4%.
- O p95 de 18 ms no Econômico com CPU 6× apareceu numa só rodada de 4 s e não se repetiu nas outras cenas: tomo como ruído, a conferir no Android.
- Para animar, só `transform`, `opacity` e `stroke-dash*`. O anel do descanso muda só o `stroke-dashoffset` e o texto a cada 250 ms, sem redesenhar a tela.
- **Peso do código novo** (gzip -9): JS do treino, das figuras e dos gráficos, 9,7 KB; `d02.css`, 5,0 KB. Nenhuma dependência nova.
- O iPhone de verdade é o teste que decide (D-01 §8: validar durante um treino).

### 4.2 Contraste (`scripts/contraste.mjs`)

**190 de 190 pares passam** (19 pares × 5 temas × escuro e claro). O validador ordinal da skill dataviz (`validateOrdinal`) também passa em todos, para o par 2ª vez → 1ª vez. Mínimos usados:

- marca de gráfico, silhueta, músculo e botão contra o fundo: ≥ 3:1;
- texto: ≥ 4,5:1, inclusive no balão de vidro;
- degrau da 2ª vez: ≥ 2:1, porque tem legenda, valor escrito e tabela;
- músculo × silhueta: razão ≥ 1,8 ou ΔE ≥ 30. No Enoki claro o destaque ficava perto da silhueta (1,72), e o músculo passou a usar o tom do botão de destaque, que é mais escuro.

### 4.3 Telas conferidas

Screenshots em `../myko-design-preview/d02-treino-graficos/shots/`. Conferi a 390 as três opções (série, descanso, sheet de sair, B aberto em imagem e em registro, C apoiado, fim), Musgo e Enoki no claro, e os 4 estilos de gráfico com balão e tabela. A 1280 conferi o modo treino com a lista da sessão ao lado e os gráficos em duas colunas. Nenhuma rolagem lateral (largura do documento = viewport) e nenhum erro de console ou de CSP. O fluxo foi testado no Chrome headless de ponta a ponta: ajuste, Feito, ±15 s, pausa, próxima série sozinha, trocar, substituir, sair e salvar, B abre e fecha, C imagem, apoiado, fim com 11 séries.

## 5. Escolhas que fiz sem perguntar

- O descanso termina e a próxima série começa sozinha, com pulso e aviso. Não vibra: a vibração segue desligada (D-01 §8).
- Em "Sair do treino?", o botão principal é "Continuar treino" (a ação segura). O que foi feito fica salvo em "Salvar e sair".
- "Trocar exercício" junta duas coisas na mesma sheet: ir para outro exercício da sessão e substituir o atual por uma alternativa do mesmo músculo.
- No volume, a "2× por músculo" virou uma barra em dois segmentos (1ª e 2ª vez), com o total escrito e a meta marcada. O músculo que só teve 1 vez ganha a dica de atenção.
- No sono, o rótulo fica só na maior noite e a média vai no título, para não pôr um número em cada coluna (regra da skill).
- No Econômico a animação é curta (320 ms) em vez de parada; parada só com "reduzir movimento".
- No 1280 o modo treino mostra a lista da sessão ao lado, no lugar do botão "Trocar".

## 6. Escolha do dono

Responder na #382 (a ficha do preview gera o texto):

- **Modo treino em tela cheia:** A · Foto em destaque (recomendada) / B · Cartão que expande / C · Foco total. Pode misturar, por exemplo "A com o Feito-anel do C".
- **Estilo dos gráficos:** 1 · Sólido arredondado (recomendado) / 2 · Linha fina / 3 · Vidro com reflexo / 4 · Cápsulas.
- Observações livres.

Escolha registrada: _a preencher depois do comentário do dono._

## 7. O que fica para a parte 2 da D-02

Botões, transições entre telas, ícones, menu e árvore de navegação, sheets, navegação sem beco, campos, seletor, aviso, estado vazio, esqueleto, segmentado, convite e cadastro, "gerando seu treino", as constraints de UI escritas e as issues de aplicação (critérios de aceite da #382).
