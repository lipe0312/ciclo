# Algoritmo v2 · "Gerar treino" profundo, sem IA

Origem: #604 (core) e #605 (Worker), reunião de 2026-12-21. Base: `docs/17-ux-algoritmo-e-futuro.md` §4 e `docs/09-base-cientifica.md`.
Código: `packages/core/src/historico-geracao.ts`, `packages/core/src/treino-profundo.ts` e o gerador (`packages/core/src/gerador.ts`).

O gerador antigo montava o dia só com o perfil e o catálogo. O v2 cruza tudo o que o app já sabe da pessoa e, quando há
treinos que a IA salvou ou que a pessoa editou, parte deles. Continua determinístico (mesmo dado + mesma semente = mesmo
treino) e continua passando no `validarSemana`. A IA só revisa por cima, depois (pedido `revisar_treino`).

## Camadas

Cada camada é pura e tem teste (`packages/core/test/algoritmo-604.test.ts` e `algoritmo-604-precisao.test.ts`). A ordem é a de prioridade: uma camada de baixo
nunca fura uma de cima.

1. **Objetivo e prioridades.** Sem `alvos` explícitos, o volume semanal sai do método do objetivo do onboarding
   (`goal.id` → `METODOS` em `contexto-metodo.ts`): prioridade dentro de `volume.prioridade`, demais músculos só em
   `volume.manter`. Ex.: braços e ombros → prioridades entre 14 e 20 séries, o resto em até 6. O método também dá as
   **repetições** (`reps`, ex.: força 3–6), o **descanso** (`descanso`, ex.: força 150–180 s) e a **ordem** do dia depois
   dos compostos (`ordem`: "prioridade" ou "carga", em que o mais pesado vem antes). O sexo ajusta por cima.
2. **Cadastro.** Academia do dia e aparelhos, dias, minutos, nível e sexo. Os mesmos filtros e a mesma régua do #65
   (`faixasSemana`).
3. **Cuidados (filtros duros).** Dor em **articulação**, em qualquer intensidade, tira todo exercício que carrega a região
   (`carregaDor`: carga > 0 na articulação no mapa `joints` do catálogo): com dor leve no ombro, nem a elevação lateral
   entra. Dor num **músculo** (#443): média ou forte tira o músculo inteiro; leve tira só o exercício que usa a região
   (`painBlocks`: carga alta na articulação próxima ou que mira a parte dolorida, como a cadeira adutora na dor em
   adutores). O exercício que a pessoa apontou na dor ("Em qual exercício?" no app, `exerciseId` no MCP) sai em qualquer
   intensidade. Fica uma variação segura ou o músculo sai com o motivo "dor". O validador recusa o mesmo. Lista de evitar e aparelho que falta também saem antes de qualquer preferência; o histórico nunca devolve um
   exercício filtrado. Sinais de saúde do perfil (`saude`: gestação, pós-parto, RED-S) geram o aviso de encaminhamento e
   contam na etapa `cuidados`.
4. **O que a pessoa já faz (base).** Exercícios dos `day_plan` das últimas 4 semanas com `source` claude ou manual. Peso
   por fonte (`PESO_BASE`): editado à mão (6) > salvo pelo Chat ou revisado pela IA (3) > gerado pelo app e ainda não
   revisado (0,5). O fixado ("sempre", `pinned`) fica na frente de todos. Sem o mesmo exercício disponível, um do mesmo
   padrão de movimento ganha `PADRAO_BASE`. **Divisão da base:** os grupos do treino da base no mesmo dia da semana
   (manual ganha da IA; empate → o mais recente) mandam na divisão do dia gerado. Se essa divisão não couber hoje
   (aparelho, dor, tempo), volta a divisão da régua.
5. **Histórico.** Ranking dos exercícios mais feitos: bônus `RANKING_MAX × s ÷ (s + RANKING_MEIO)` com `s` = séries em 4
   semanas. Ele cresce sempre (40 > 12 > 4) e nunca alcança a base da IA. Também entram os pulos (`PULO_PESO`),
   dias por semana e volta de pausa (`PAUSA_DIAS`, `FATOR_PAUSA`). **Tempo médio real:** com pelo menos
   `SESSOES_MIN_DURACAO` (3) sessões válidas (terminadas, com 10 min ou mais: `SESSAO_MIN_MS`; as fechadas sozinhas no teto
   ficam fora), o dia cabe em `min(minutos do perfil, duração média + FOLGA_DURACAO (10%))`,
   nunca abaixo de `MINUTOS_MIN`; com menos sessões, valem os minutos do perfil (`minutosDoDia`). A etapa `rotina` cita a
   média e, quando ela limitou, o tempo do treino ("· treino de 44 min").
6. **Régua de volume e desconto.** A régua é **semanal**, então o desconto usa a **semana do plano** (segunda do dia
   gerado até antes do primeiro dia que ainda vem), nunca os "últimos 7 dias". Estes só aparecem nos números da etapa
   `rotina`. Em cada dia que ainda vem, as séries de um músculo viram `⌈régua do dia × (alvo − feito) ÷ régua restante⌉`,
   no máximo a régua do dia. O `gerarSemana` com `historico` aplica o mesmo desconto, e os dias que já passaram não mudam.
   **2× antes do volume:** músculo com menos de 2 sessões na semana fica, na 1ª sessão que vem, com pelo menos
   `min(2, régua)`. **Nunca compensa dobrado:** o dia nunca passa da régua, mesmo depois de faltas. O dia sai **só com os
   músculos que ainda estão abaixo da meta**. Se nenhum estiver, sai uma **sessão leve**: as prioridades do dia, até 2
   séries cada, 3 em reserva, com o achado "Volume da semana já batido · sessão leve". Nunca volta o treino inteiro.
7. **Escolha com semente.** Entre opções válidas, a ordem é `candidates` + bônus da base e do ranking + uma variação pequena
   (`SEMENTE_JITTER`) da semente (usuário, semana ISO, dia). A semana seguinte pode trocar um empate; a mesma semana repete.
8. **Validação.** A semana sai do `gerarSemana` (que nunca devolve semana inválida). O dia descontado passa de novo pelo
   `validarSemana`, sem os códigos que olham a semana inteira (`volume_min`, `frequencia`, `fora`), cobertos pelo que já
   foi feito. Falhou → fica o dia da régua.

**Revisão da IA:** a resposta passa pelos mesmos limites do profundo. Isso inclui os minutos do histórico, a dor
(`carregaDor`) e o desconto: nenhum músculo pode ter mais séries do que o profundo deixou para o dia (código `desconto`).

**Gerar outro:** `POST /api/week/day/:date` com `action: "outro"` usa o mesmo gerador, a mesma leitura única, o waitUntil
e a mesma gravação. As 4 respostas entram como restrições extras: aparelhos ocupados saem, o estilo vira a preferência de
todos os músculos, "mais leve" põe 3 em reserva e "adiantar" abre o grupo do músculo no dia. A resposta também traz `etapas`.

## Entradas

O Worker (#605) lê tudo num único `DB.batch`, sempre com `bind` e `user_id` da sessão, janela de 28 dias
(`JANELA_HISTORICO_DIAS`) e teto de linhas por tabela (`LIMITE_LINHAS`):

| Entrada | Tabela | Uso |
|---|---|---|
| perfil | `profile.data` | nível, sexo, minutos, dias, prioridades, objetivo (`goal.id`), evitar, preferências, fixados, treino atual |
| academia do dia | `gym` (+ `profile.dayGym`) | aparelhos |
| dores abertas | `pain` (`resolved_at IS NULL`) | filtro duro; na tela só a contagem |
| séries | `set_log` + `session.date` | volume por músculo (7 dias, semana, média de 4 semanas), ranking, última carga e RIR |
| sessões | `session` | duração real (as fechadas sozinhas no teto de 2 h ficam fora) |
| treinos da IA e editados | `day_plan` (`source` claude/manual) | base |
| pulos | `exercise_skip` | penalidade leve |
| presença | `attendance` (`fui`) | dias treinados |

`historicoGeracao(dados, hoje)` recebe essas linhas cruas e devolve o resumo. Exercício personalizado (`cus_`) conta no
volume, mas nunca vira preferência nem texto.

## Contrato das etapas

`gerarTreinoProfundo({ perfil, dia, hoje, usuario, dados })` → `{ treino, etapas, historico, descontado }`.
`etapas` tem sempre 6 itens `{ id, titulo, achado }`, nesta ordem:

| `id` | título | achado (exemplo) |
|---|---|---|
| `rotina` | Vendo sua rotina | "4 treinos na última semana · 52 min em média" |
| `historico` | Observando o que você já treina | "Mais feitos: elevação lateral com halteres, rosca direta" |
| `volume` | Conferindo o volume por músculo | "Ombro lateral: 6 de 14 séries" |
| `cuidados` | Respeitando seus cuidados | "1 cuidado aplicado" (nunca o nome da dor) |
| `escolha` | Escolhendo os exercícios | "6 exercícios · 4 que você já faz" |
| `pronto` | Tudo pronto | "18 séries · cerca de 54 min" |

A rota `POST /api/week/day/:date/gerar-treino` devolve `{ week, etapas }`. O ritmo da animação é do modal (#606).

## Templates

Como o gerador se comporta em perfis típicos. Os números saem das constantes; a fonte de cada regra está em
`docs/09-base-cientifica.md`.

### Template iniciante 3×

Nível 0, 3 dias (superior, inferior, corpo inteiro), 45–60 min. `weeklyTargets` tira 2 séries dos músculos grandes; com
objetivo, a prioridade sobe até o piso do método. Sem histórico, o desempate vem da popularidade e da semente. 2× por
músculo com 10 ou mais séries nos que importam (`docs/09-base-cientifica.md#frequência` e `#volume-semanal`: Schoenfeld
2016 e 2017).

### Template intermediário braços e ombros 4–5×

Nível 1–2, objetivo `bracos_ombros`, 4 ou 5 dias alternando superior e inferior a partir do grupo da 1ª prioridade. Ombro,
bíceps e tríceps entre 14 e 20 séries; o resto em manutenção (6). Com histórico, os exercícios mais feitos e os da IA ficam;
a semana só troca empates. Base: `docs/09-base-cientifica.md#volume-semanal` (dose-resposta, Pelland 2024) e
`#volume-por-sessão` (tetos de 6 e 4 séries por sessão).

### Template pouco tempo (30 min)

10 séries por dia (`MIN_POR_SERIE` = 3). As prioridades entram primeiro; os demais músculos saem por tempo com aviso, e
manter pede bem menos volume (Bickel 2011, `docs/09-base-cientifica.md#volume-semanal`). Compostos antes dos isolados
(`docs/09-base-cientifica.md#ordem`).

### Template volta de pausa

Treinou nas últimas 4 semanas, mas nada nos últimos 14 dias (`PAUSA_DIAS`): o volume da semana fica em 75% (`FATOR_PAUSA`,
nunca abaixo de 4 séries). Uma pausa curta tira pouco músculo e um pouco de força (Coleman 2024, citado em
`docs/09-base-cientifica.md#deload`); voltar com menos volume segue a mesma lógica do deload (Bell 2023).

### Template com dor registrada

Dor aberta tira toda opção que carrega a região (`painBlocks`), antes do histórico: o exercício mais feito sai se pegar a
dor. Se nenhuma opção sobra, o músculo sai da semana com o motivo "dor". Na tela, só "1 cuidado aplicado". Saúde e
encaminhamento: `docs/09-base-cientifica.md#saúde-e-encaminhamento`.

## Testes

`packages/core/test/algoritmo-604.test.ts`:
- `historicoGeracao`: séries (7 dias, semana, média de 4 semanas), ranking, última carga, duração sem as fechadas sozinhas,
  dias por semana, base com peso por fonte, pulos, pausa e entradas hostis (`__proto__`, JSON quebrado);
- com histórico, o mais feito ganha do 1º da lista; base da IA entra, editado à mão ganha, fixado ganha de todos;
- histórico nunca fura dor, evitar nem aparelho;
- desconto: volume batido com 2 sessões tira o músculo; com 1 sessão fica o mínimo de 2; faltas não dobram o dia;
- sem histórico, o volume segue o método do objetivo; volta de pausa reduz o volume;
- precisão (`algoritmo-604-precisao.test.ts`): dor leve tira o que carrega a região, saúde conta como cuidado, desconto pela
  semana do plano (também no `gerarSemana`), só os músculos abaixo da meta e a sessão leve, divisão da base, método nas
  reps/descanso/ordem, ranking crescente, sessão < 10 min fora da média e revisão da IA nos limites do profundo;
- propriedade: perfil válido nunca devolve treino null;
- tempo médio: com 3 ou mais sessões limita o dia (média + 10%), com menos usa o perfil, nunca acima do perfil nem abaixo de 20 min;
- etapas: 6 ids na ordem, achado real, sem nome de dor;
- semente: mesmo dado e semente → mesmo treino; semanas diferentes podem variar;
- propriedade: 200 perfis e históricos aleatórios → `validarSemana` aprova a semana e o dia.

Worker (#605): `apps/worker/test/treino-profundo-605.test.ts` (6 etapas, isolamento entre contas, idempotência, número
constante de consultas, log sem dor, tempo da rota).
