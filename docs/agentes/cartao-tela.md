# Cartão: tela (implementer em front; ui-reviewer)

Resumo de `docs/DESIGN.md`. Os tokens vivem em `apps/web/src/app.css` (nunca hex solto).

**Medidas**
- 390 px primeiro, sem rolagem lateral; depois 1280 px. Claro **e** escuro.
- Toque ≥ 44 px (`--alvo`). Foco visível de 3 px. Input com 16 px. Número com `tabular-nums` (`.num`).
- Espaço em múltiplos de 4 (`--sp-1…5`); raio `--r` 12, `--r-btn` 10, chip 999.
- Barra ou rodapé fixo respeita `env(safe-area-inset-*)` e não cobre a barra inferior.
- Movimento de mola conforme `docs/DESIGN.md` (até 800 ms, interrompível); `prefers-reduced-motion` desliga.
- JS inicial ≤ 126 KB gzip; o `npm run build` falha se passar (`scripts/orcamento-js.mjs`). Tela fora de Hoje/Treino é `telaLenta`.

**Componentes que já existem** (reuse, não recrie; tela não cria botão, cartão, linha, painel ou barra próprios, #504): `Botao` (`v="pri"` só **um por cartão**, `texto`, `perigo`; `grande`, `cheio`), `BotaoIcone` (redondo), `Cartao`, `Linha`, `Painel`, `Barra` (`lib/ui`, catálogo em `?demo#catalogo`), `Chip`, `Seg`, `openSheet` + `SheetHead` (`lib/folha`), `Estado` (vazio, erro, offline), `Esqueleto`, `Voltar`, `toast()`, `showFaixa`. Toda tela fora das 5 raízes tem `‹ Destino`.

**Texto**
- pt-BR, frase curta, verbo no começo do botão. Vazio diz o próximo passo; erro diz o que houve e como tentar de novo; offline diz que os dados do aparelho valem.
- Sem culpa nem exclamação. O assistente é **Chat**; nome de fornecedor só no passo a passo de conexão. Sem logo ou print de terceiros.
- A cor nunca é o único sinal: o valor vem escrito.

**Padrões aprovados (D-02/D-03):** antes de criar tela, siga `docs/DESIGN.md` § "Padrões aprovados" (comida > componentes > identidade).
- Ícone: Lucide traço 1,8, solto ou dentro de botão; **sem caixinha ou círculo colorido** de enfeite (`docs/design/decisao-componentes.md` §2.8).
- Sem espaço vazio em 390, 1280 e 1600 px (§12.1); Chat com ≤ 3 sugestões, sem rolagem lateral em 390 (§13, dica 8).

**Regras do redesign (checklist do ui-reviewer; valores nas seções citadas, não copie)**
- Vidro só na camada de controle: pílula e lateral, sheets, boxes de métrica, cartão de destaque/aberto do treino, balão de gráfico, faixa da Comida e composer (`decisao-identidade.md` §3.4 e §6, linha "Vidro"). Chip de sugestão **não** é vidro. Sem vidro sobre vidro (D-02 §11).
- Um `.pri` por cartão/tela. Ícone Lucide sem caixinha (§2.8): ícone com pai de `background` colorido e `border-radius`, que não seja botão = **Quebrado**.
- Sem espaço vazio (§12.1): captura em 390, 1280 e 1600, e 1024 com a lateral recolhida; retângulo de fundo sem conteúdo maior que um cartão = **Quebrado**.
- Contraste (texto ≥ 4,5:1, peça de interface ≥ 3:1) nos 5 temas × claro/escuro; estado nunca só pela cor. Dica sem pílula: grade `16px minmax(0,1fr)`, 13 px peso 600, linha 1,35, ícone alinhado à 1ª linha, sem caixa ou contorno, cores só `--st-*` (`decisao-identidade.md` §3.4g e §6).
- Estados: erro, vazio, carregando e offline existem e dizem o próximo passo. Sem `:hover`; `navigator.vibrate` nunca; Vidro Sólido e reduzir movimento: sem `backdrop-filter`, sem canvas da Onda, sem mola. Gráficos: blur e Onda só no Alto; Econômico ≤ 320 ms, sem quique e sem WebGL.
- Comida: ≤ 3 chips, sem rolagem horizontal em 390 (`decisao-comida.md` §3).
- As 10 dicas (D-02 §13, coluna "Como testar") e `docs/design/principios-ui.md`: o PR traz a tabela "princípio → onde aplicou / por que não se aplica".

**Casos de teste do revisor (entrada → reprovação)**
- Caixinha: screenshot com ícone dentro de círculo/quadrado colorido que não é botão → **Quebrado: "caixinha decorativa em <arquivo:linha> (§2.8)"**.
- Buraco: screenshot em 1280 com retângulo de fundo vazio maior que um cartão → **Quebrado: "espaço vazio em 1280 (§12.1)"**.
- Chips: 4 chips de sugestão, ou o 3º escondido por rolagem horizontal em 390 → **Quebrado: "mais de 3 chips / rolagem lateral em 390 (comida §3)"**.

**Como capturar (ui-reviewer):** esperar a porta que você subiu responder antes do 1º print; telas de conta (`?demo` não as mostra) com `npm run dev:cenario dono`; capturar só o pedido; matar só o PID que subiu, ao fim.

**Proibido:** emoji como ícone, sombra pesada, `dangerouslySetInnerHTML`, script inline.

**ui-reviewer, "Quebrado" (bloqueia):** erro de console ou CSP, layout estourado em 390, texto cortado, ação principal invisível, contraste ilegível, alvo < 44 px, dado aparecendo como HTML, e qualquer item da lista "Regras do redesign" violado (caixinha decorativa, buraco em 1280, 4 chips, vidro em chip, 2 `.pri`).
