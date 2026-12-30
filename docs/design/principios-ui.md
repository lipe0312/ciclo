# Princípios de UI/UX (dono, 2026-12-13)

O dono mandou três listas de princípios: 10 dicas de motion, 20 princípios e leis de UX e 10 regras de formulário e estado. Aqui elas estão adaptadas ao que já foi escolhido nos previews (D-01 a D-04). Só entrou o que vale para o projeto.

- **O que já está decidido vence.** Os valores de `decisao-componentes.md` §11 e §13 continuam valendo. Quando um item abaixo refina um deles, isso está escrito no próprio item.
- **Onde cada princípio entra.** Toda issue de tela traz no PR uma tabela "princípio → onde aplicou / por que não se aplica". Essa tabela inclui as 10 dicas de §13 e os itens M1–M13, L1–L5 e P1–P10 abaixo.
- **Exceções globais.** Com "reduzir movimento", tudo de M1 a M10 vira troca seca. No nível Econômico, a animação dura no máximo 320 ms e não quica.

## Motion (M)

| # | Princípio | Regra no Myko | Valores |
|---|---|---|---|
| M1 | Cascata em listas (stagger) | Na primeira entrada da tela, as linhas de uma lista entram em cascata. Rolar e filtrar não usam cascata. | 30–40 ms entre itens; no máximo 6 itens em cascata, os seguintes entram juntos; cada item com fade e 8 px de subida |
| M2 | Dropdown e menu rápidos | Menu, dropdown, popover e balão abrem rápido | Abrir em 250 ms (`cubic-bezier(.2,.8,.2,1)`) |
| M3 | Saídas mais curtas | Tudo que sai dura cerca de 70% da entrada | Menu sai em 170 ms; sheet fecha em 70% da abertura; toast sai em 180 ms |
| M4 | Popover começa em 0,95 | Popover, menu e balão abrem a partir de escala 0,95 com opacidade 0, nunca de 0. A sheet grande continua crescendo do elemento tocado (dica 2) | 0,95 → 1, com origem no ponto de onde nasce |
| M5 | Squash & stretch, contido | Só no toque (o botão afunda) e no pulso de confirmação ou recorde (dica 1). Conteúdo e texto nunca deformam | Toque: escala 0,97; recorde: 1 → 1,08 |
| M6 | Antecipação | Uma ação de peso faz um pequeno recuo antes de agir: Terminar treino, "Vai!" do descanso, Começar série | Recuo de 0,97 em 80 ms, depois a mola |
| M7 | Follow-through | Só a mola espacial passa do ponto (§11): sheet solta, cartão que abre, anel. Cor e opacidade nunca passam do ponto | `--mola-abre`, `--mola-gel` |
| M8 | Movimento em arco | O que viaja longe faz um arco leve: cartão → aberto pela View Transition, e selo ou item "voando" para a pílula | Arco por translate em duas curvas; sem suporte, linha reta |
| M9 | Curvas certas | Sem mola: entrar usa ease-out, sair usa ease-in, mover de um lugar a outro usa ease-in-out | `ease-out` (.2,.8,.2,1) · `ease-in` (.4,0,1,1) · `ease-in-out` (.4,0,.2,1) |
| M10 | Sem quique no dia a dia | Listas, menus, abas, toasts, navegação e troca de página não passam do ponto. O quique fica reservado ao pulso de confirmar, ao recorde, à sheet solta e ao anel do descanso. **Refina §11:** a "mola espacial pode passar do ponto" só nesses quatro casos | — |
| M11 | Ação secundária | Junto com a ação principal, um detalhe acompanha: o check se desenha enquanto o botão pulsa, o número sobe enquanto o anel enche | Começa até 60 ms depois da principal |
| M12 | Pose a pose | Cada animação tem estados de início e fim nomeados em tokens (`--pose-*`), sem animar quadro a quadro em JS | Só `transform` e `opacity` (§11) |
| M13 | Timing ágil e feedback | O toque responde no primeiro quadro, em menos de 100 ms. O feedback exagerado fica com o recorde e o salvar (dica 1) | Doherty: dica 9 |

Fora: "Solid drawing 3D" (não há 3D no app; o mapa do corpo é 2D). "Overall appeal" já está coberto pela identidade (D-01).

## Leis de UX (L)

Fitts, Hick e Doherty já estão nas dicas 7, 8 e 9 de §13. Entram também:

| # | Lei | Regra no Myko |
|---|---|---|
| L1 | Áreas de toque maiores | A área tocável é maior que o desenho: alvo de pelo menos 44 px, com folga de 8 px para fora em ícone pequeno e 8 px entre alvos |
| L2 | Miller | No máximo 7 itens por grupo visível. Número longo vem em blocos (código de recuperação em grupos de 4). Formulário longo vira passos |
| L3 | Postel | A entrada aceita várias formas e a saída sai num formato só. Exemplos: "1,3", "1.3" e "1300 ml" valem 1,3 L; "ontem à noite" vira uma data explícita; espaço sobrando é ignorado |
| L4 | Jakob | Padrões que a pessoa já conhece não se reinventam: voltar à esquerda ou gesto de borda, × fecha, puxar a sheet para baixo fecha, a busca no topo, a pílula embaixo |
| L5 | Frequência de uso | O que se usa todo dia fica na pílula e no terço de baixo (Hoje, Treino, Comida, Diário). O que é raro vai para Mais ou Conta |

## Formulário e estado (P)

| # | Regra | Como |
|---|---|---|
| P1 | O botão principal fica sempre no mesmo lugar | Rodapé no terço de baixo, 56 px de altura, a mesma posição em todas as telas e passos (dica 7) |
| P2 | Rótulo acima do campo | Sempre acima, nunca só placeholder; a unidade vai como sufixo (§11, stepper) |
| P3 | O erro explica o conserto | Diz o que aconteceu e o que fazer ("Peso entre 30 e 300 kg"), perto do campo, pelo padrão da #452 |
| P4 | A posição de rolagem se mantém | Lista → detalhe → voltar retorna ao mesmo ponto; trocar de aba na pílula guarda a rolagem de cada aba |
| P5 | Mostrar progresso | Passos ("Passo 2 de 3" com barra), gerar treino com etapas visíveis, upload com porcentagem, e salvar com estado (salvando → salvo) |
| P6 | Estado selecionado claro | Não depende só de cor: check, peso da fonte ou preenchimento, com contraste de pelo menos 3:1 contra o vizinho |
| P7 | Ação destrutiva separada | Longe da ação principal, na cor de perigo, nunca como `.pri`. Usa "Desfazer" por 5 s ou um 2º toque em 3 s (`decisao-comida.md` §2.6) |
| P8 | O vazio ensina | Dica (ícone + texto) explicando o que vai aparecer ali e uma ação para começar (#452) |
| P9 | Botão desabilitado explica | Prefira não desabilitar: deixe tocar e diga o que falta. Se precisar desabilitar, mostre o motivo logo abaixo |
| P10 | Linha legível | Texto corrido entre 45 e 75 caracteres (`max-width: 65ch`) no computador; cartões e grades seguem §12.1 |
