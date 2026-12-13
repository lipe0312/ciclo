# Raio concêntrico em cantos aninhados (#471)

Pesquisa e viabilidade. Nada do app foi alterado. Base: `apps/web/src/app.css` da main em 2026-12-13 e os PRs abertos do redesign (#470, #472, #474, #475, #476).

## Resumo

- **Recomendação: parcial (go só em contêineres apertados).** Aplicar onde o filho encosta no canto do pai com folga de até metade do raio do pai (padding ≤ 6 px na escala de hoje). Nos cartões com padding de 12 a 16 px a técnica dá 8 px contra os 10 de hoje: imperceptível, e trocaria o raio de todo botão dentro de cartão. Não aplicar em massa.
- **Por que agora vale:** a #418 vai subir o raio de cartão para 22–38 px trocando só `--r`/`--raio-cartao`. Com o filho preso em `--r-btn` 10, o desencontro em contêiner apertado vai de 3 px hoje para 7 a 12 px depois (ex.: miniatura do treino, 22 − 1 − 4 = 17 contra 10). Um token derivado de `--r` acompanha a troca sozinho.
- **Esforço:** P (meio dia): 1 token + 1 linha no `DESIGN.md` e no §11 + 4 a 6 seletores. Risco de regressão baixo: muda só `border-radius` de filhos de contêiner apertado; não mexe em layout nem em toque.

## Como os raios estão hoje

Tudo por token no `:root` (`app.css:19`): `--r` 12, `--r-btn` 10, `--r-chip` 999, `--r-sheet` 16, `--r-circ` 50%, e degraus soltos `--r-3` `--r-4` `--r-6` `--r-8` `--r-9`; `--raio-cartao` = `--r` (`app.css:25`). Não há raio solto nas regras da main; nos PRs abertos aparecem alguns (`22px` em `.fx` da #470, `20px 20px 6px 20px` na bolha da #474). Nenhuma regra relaciona o raio do filho ao do pai: cada peça usa o seu token.

Três padrões já resolvem o problema sem a técnica e devem ficar como estão:
- **Recorte com `overflow:hidden`** e padding 0: `.eq` (`app.css:235`), `.libcard` (`:348`), `.stepper` (`:256`). O filho herda a curva do recorte.
- **Pílula dentro de pílula**: `.cv-composer` (raio 999, padding 6) com `.cv-btn` circular (PR #474). Já é concêntrico por natureza.
- **Círculo no canto** (`.eq .ckm`, `:238`): círculo não tem canto para alinhar.

## Exemplos do Ciclo (raios em px)

Fórmula: `filho = max(pai / 2, pai − borda − padding)`; acima de padding = pai / 2 o filho volta aos poucos ao raio próprio até padding = 2 × pai.

| # | Pai → filho (arquivo:linha) | Pai | Borda | Padding | Filho hoje | Depois | Depois com `--r` 22 (#418) | Efeito |
|---|---|---|---|---|---|---|---|---|
| 1 | `.tl-mini` → `.thumb` (`app.css:405` → `:217`/`:406`) | 12 | 1 | 4 | 10 | **7** | 17 | Melhora: miniatura colada no canto, o arco interno "abraça" o do cartão |
| 2 | `.cv-menu` → `.cv-item` (PR #474, `app.css`) | 12 | 1 | 6 | 10 | **6** (5 bate no piso de 6) | 15 | Melhora: é o caso do vídeo (menu com item realçado) |
| 3 | `.tl-rest` → `.btn` (`app.css:432` → `:433`) | 12 | 0 | 6 | 10 | **6** | 16 | Melhora, mas a #421 troca o descanso pelo anel |
| 4 | `.minibar-in` → `.btn` (`app.css:334` → `:437`) | 12 | 0 | 6 | 10 | **6** | 16 | Melhora hoje; a #429 vira pílula (filho 999, já concêntrico) |
| 5 | `.media` → `.mbox` / vídeo (`app.css:226` → `:228`/`:229`) | 10 | 1 | 6 | 8 / 6 | **5** (3 bate no piso) | 5 (pai é `--r-btn`) | Leve melhora, pouco visível (borda tracejada) |
| 6 | `.seg` → `button` (`app.css:150` → `:151`) | 10 | 0 | 3 | 8 | **7** | 7 | Imperceptível (1 px); já está quase certo |
| 7 | `.sec` → `.n` (`app.css:246` → `:248`) | 12 | 1 | 14 | 10 | **8** (padding grande: volta ao próprio) | 11 | Imperceptível; manter o token |
| 8 | `.card` → `.btn`/`.input` (`app.css:114` → `:128`/`:154`) | 12 | 1 | 16 | 10 | **8** (padding grande) | 11 | Imperceptível e espalharia: manter `--r-btn` |
| 9 | `.fx` → `.fx-d` (PR #470) | 22 | 0 | 4 | 12 | 18 | 18 | **Pioraria**: os 7 dias viram quase pílulas e só os 2 das pontas tocam o canto; design decidido na #405 |

Screenshot dos casos 2, 1 e 3 (filho 10 → 6/7/6, mesmo padding): `docs/pesquisa/471/antes-depois.png`.

![Antes e depois](471/antes-depois.png)

## Onde melhora, onde é imperceptível, onde pioraria

- **Melhora:** contêiner com padding ≤ 6 px e filho que encosta no canto (menu, linha com miniatura, barra com botão). Diferença de 3–4 px hoje, de 7–12 px depois da #418.
- **Imperceptível:** padding ≥ 12 px (cartões, sheets, `.sec`, boxes de vidro da #404 com 24/14 → 12 contra 10) e segmentado (1 px).
- **Pioraria:** filhos em fileira onde só os das pontas tocam o canto (`.fx`, grades); bolha do chat (forma assimétrica é intenção); trocar o raio do mesmo botão conforme o lugar onde ele está (padding grande) quebra a consistência que o §11 pede.

## Proposta de CSS (token único, só comprimento, roda em todos os navegadores do alvo)

```css
/* app.css :root: raio do filho que encosta no canto do pai. Padrão = raio próprio. */
:root{ --r-filho: var(--r-btn); }
/* contêiner apertado declara pai, borda e padding; o filho lê --r-filho */
.conc{ --r-filho: max(calc(var(--conc-r, var(--r)) / 2),
                      calc(var(--conc-r, var(--r)) - var(--conc-b, 1px) - var(--conc-p, var(--sp-1)))); }
.tl-mini{ --conc-p: var(--sp-1); }                 /* 12 − 1 − 4 = 7 */
.tl-mini .thumb{ border-radius: var(--r-filho); }
```

- **Borda:** entra como `--conc-b` (1 px no cartão, 0 nas barras sem borda). A borda esquerda de 4 px da `.faixa` (`:330`) não conta: o filho não encosta nela.
- **Padding grande:** o `max(pai / 2, …)` é o piso. A volta gradual ao raio próprio até 2 × pai exige dividir comprimento por comprimento (`calc(var(--p) / var(--r))`), que o Safari e o Firefox de hoje não garantem. Na nossa escala a volta dá no máximo 2 px de diferença para o token próprio, então a regra prática é: **padding maior que metade do raio do cartão (`--r` / 2: 6 px hoje, 11 px ou mais depois da #418) → não usar `.conc`, fica o token do filho.** Se um dia precisar da curva completa, a versão com tokens numéricos (`--r-n: 12`, `--r: calc(var(--r-n) * 1px)`) cabe sem mudar valores; fica fora do escopo.
- Encaixa na escala: não cria degrau novo (`--r-3`…`--r-9` continuam para o que não é aninhado) e acompanha a #418, que só troca `--r`.

## Issues do redesign afetadas (sem conflito se seguir a ordem)

- **#418 / PR #475** (raio 22–38): aplicar depois do merge; a troca de `--r` já recalcula `--r-filho`.
- **#406 / PR #474** (`.cv-menu`): aplicar em issue própria depois do merge, ou como ajuste não bloqueante no follow-up dela.
- **#405 / PR #470** (`.fx`): não aplicar (caso 9).
- **#421, #429, #420** (descanso, mini-barra, cartão do treino): os seletores dos casos 1, 3 e 4 serão redesenhados lá; entra como **critério de aceite** no brief, não como varredura agora.
- **#404, #452 / PR #476, #455**: #404 com padding 14 fica no token; #476 não tem filho em canto apertado; #455 (varredura final) ganha uma linha de checagem.

## Próximas issues propostas (criar só com a decisão do dono)

1. **Raio concêntrico em contêiner apertado** · zona `app.css` + `docs/DESIGN.md` (Raio) + `decisao-componentes.md` §11 · depois do merge da #475 e da #474 · escopo: token `--r-filho` e utilitário `.conc`; aplicar em `.cv-menu`/`.cv-item`, `.media`/`.mbox`, `.seg` e no que ainda existir de `.tl-mini`, `.tl-rest`, `.minibar-in`; regra escrita "padding ≤ `--r` / 2 e filho no canto → `--r-filho`; senão token próprio"; prints 390 e 1280 antes/depois nos temas claro e escuro. Fora: cartões, sheets, `.fx`, bolhas. Esforço P, sonnet.
2. **Critério nas issues de redesign abertas** (sem código): uma linha no brief de #420, #421, #429 e #455: "filho que encosta no canto de contêiner apertado usa `--r-filho`". Esforço XS, junto da 1.
