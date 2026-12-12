# Cartão: tela (implementer em front; ui-reviewer)

Resumo de `docs/DESIGN.md`. Os tokens vivem em `apps/web/src/app.css` (nunca hex solto).

**Medidas**
- 390 px primeiro, sem rolagem lateral; depois 1280 px. Claro **e** escuro.
- Toque ≥ 44 px (`--alvo`). Foco visível de 3 px. Input com 16 px. Número com `tabular-nums` (`.num`).
- Espaço em múltiplos de 4 (`--sp-1…5`); raio `--r` 12, `--r-btn` 10, chip 999.
- Barra ou rodapé fixo respeita `env(safe-area-inset-*)` e não cobre a barra inferior.
- Movimento de mola conforme `docs/DESIGN.md` (até 800 ms, interrompível); `prefers-reduced-motion` desliga.
- JS inicial ≤ 130 KB gzip; o `npm run build` falha se passar (`scripts/orcamento-js.mjs`). Tela fora de Hoje/Treino é `telaLenta`.

**Componentes que já existem** (reuse, não recrie): `.btn` (`.pri` só **um por cartão**, `.ghost`, `.danger`), `Chip`, `Seg`, `Card`, `openSheet` + `SheetHead` (`lib/folha`), `Estado` (vazio, erro, offline), `Esqueleto`, `Voltar`, `toast()`, `showFaixa`. Toda tela fora das 5 raízes tem `‹ Destino`.

**Texto**
- pt-BR, frase curta, verbo no começo do botão. Vazio diz o próximo passo; erro diz o que houve e como tentar de novo; offline diz que os dados do aparelho valem.
- Sem culpa nem exclamação. O assistente é **Chat**; nome de fornecedor só no passo a passo de conexão. Sem logo ou print de terceiros.
- A cor nunca é o único sinal: o valor vem escrito.

**Padrões aprovados (D-02/D-03):** antes de criar tela, siga `docs/DESIGN.md` § "Padrões aprovados" (comida > componentes > identidade).
- Ícone: Lucide traço 1,8, solto ou dentro de botão; **sem caixinha ou círculo colorido** de enfeite (`docs/design/decisao-componentes.md` §2.8).
- Sem espaço vazio em 390, 1280 e 1600 px (§12.1); Chat com ≤ 3 sugestões, sem rolagem lateral em 390 (§13, dica 8).

**Proibido:** emoji como ícone, sombra pesada, `dangerouslySetInnerHTML`, script inline.

**ui-reviewer, "Quebrado" (bloqueia):** erro de console ou CSP, layout estourado em 390, texto cortado, ação principal invisível, contraste ilegível, alvo < 44 px, dado aparecendo como HTML.
