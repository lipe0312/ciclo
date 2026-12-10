# Fonte única dos registros do dia (#199)

Cada quantidade do dia mora em **uma** tabela/coluna. As telas e o MCP leem essa fonte, sempre por uma consulta por tabela e intervalo (`user_id` da sessão, com `bind`) e pela mesma função do core (`packages/core/src/registros-dia.ts`). O padrão é o mesmo do álcool (F-02, #197): a tabela dona guarda a quantidade, e a outra guarda no máximo a resposta, nunca uma cópia do número.

Linhas citadas no estado deste PR. "Worker" = `apps/worker/src`, "core" = `packages/core/src`.

## Mapa

| Quantidade | Dona (tabela.coluna, unicidade) | Quem escreve | Quem lê (função única) | Cópia ou agregação duplicada |
|---|---|---|---|---|
| **Treinou / presença** | `attendance.status` (fui, nao_fui, folga), PK `(user_id, date)` | App: Semana "Treinei" `semana.ts:339`, `PUT /api/attendance` `api.ts:261`, fim do treino `api.ts:428`, apagar treino `treino-corrigir.ts:29`. Diário (checkout, resumo, recap) por `responderTreinou` `registros-dia.ts:35`, com a regra do core `presencaAoResponder`. MCP: `mcp.ts:173`, `mcp-treino.ts:110` | Diário `trained` = `treinouDaPresenca` (`diario.ts:44`, via `checkoutsComDia` `diario.ts:50`). Faltas `diario.ts:312`. Dias treinados = `diasTreinados` (sessões ∪ fui): Evolução (core `evolucao.ts:230`), Hoje (core `home.ts:171`, `home-resumo.ts:72`), MCP `mcp-contexto.ts:79` | **Era cópia:** `checkout.trained` (`0007_27_diario.sql:9`). Agora a coluna fica vazia e nada a lê nem a grava (legado, como `alcohol_units`) |
| **Cardio (tipo, minutos, intensidade)** | `cardio_log`, PK `(user_id, id)`; o do checkout tem id `ck-<data>` e, desde a 0251, `UNIQUE (user_id, date) WHERE id GLOB 'ck-*'` | Checkout `diario.ts:95-97` (grava ou apaga a linha `ck-`), recap `diario.ts:189`, treino `api.ts:554`, apagar `api.ts:567` | Uma consulta: `consultaCardio` `registros-dia.ts:13`. Total por dia: `cardioPorDia` + `cardioMinutos`. Saúde/MCP `diario.ts:300-306`, Evolução `evolucao.ts:39,68`, Hoje `home.ts:34,62`. O cardio do checkout no Diário = linha `ck-` (`cardioDoCheckout`) | **Era cópia:** `checkout.cardio_json` guardava tipo e minutos além da linha `ck-`. Agora guarda só os passos |
| **Passos** | `checkout.cardio_json` → `{"steps": n}`, PK `(user_id, date)` | Checkout `diario.ts:88` e recap `diario.ts:184` (`checkoutCardioJson`) | `passosDoCheckout` (Diário e Saúde da semana) | — |
| **Água** | `checkout.water_ml`, PK `(user_id, date)` | Checkout `diario.ts:88` | Por dia: `aguaPorDia` (Evolução `evolucao.ts:71`, Hoje `home.ts:75`); média: `healthWeek` (Saúde, MCP, e Hoje via `mediasSemana`) | Antes, Evolução e Hoje convertiam ml→L cada um por conta própria. Agora usam a mesma função |
| **Sono (horas)** | `checkin.sleep_h`, PK `(user_id, date)` | Check-in `api.ts:251` | Por dia: `sonoPorDia` (Evolução `evolucao.ts:70`, Hoje `home.ts:76`); média: `healthWeek` | `checkout.sleep_ok` ("dormiu bem?" do resumo) **não é cópia**: é outra pergunta (sim/não), e nenhuma média a soma às horas |
| **Comida (kcal, proteína)** | `food_log` (várias linhas no dia; o que conta é o predicado `CONTA_SQL` `comida-estimativa.ts:20`, #247); "não comi" em `food_nao_comi`, PK `(user_id, date, meal)` | Comida `comida.ts:142,152`, MCP `mcp.ts:198`, `mcp-comida.ts:127`, recap `diario.ts:218`, bebidas `alcool.ts:61` | Total do dia = `SUM` com `CONTA_SQL` (Hoje `home.ts:37`, Evolução `evolucao.ts:43`, MCP `mcp-contexto.ts:112`, Comida `comida.ts:115`) | `checkin.food` (-1..1, `0003_21_contas.sql:148`) **não é cópia**: é a nota subjetiva do check-in ("comeu bem?"), sem kcal. Média: Evolução aplica a regra da #115 (core `evolucao.ts:297`); Hoje (core `home.ts:307`) e MCP (`mcp-contexto.ts:121`) usam `foodAverages` sem completar refeição (fora do escopo, abaixo) |
| **Fumo** | `checkout.smoke`, `checkout.smoke_qty` | Checkout `diario.ts:88`, recap `diario.ts:184` | `healthWeek` (Saúde e MCP) | — |
| **Cafeína tarde** | `checkout.caffeine_late` | Checkout `diario.ts:88` | `healthWeek` | — |
| **Humor** | `checkout.mood` (1..5) | Checkout `diario.ts:88` | `healthWeek` | — |
| **Álcool** | Quantidade em `food_log` (`bebida = 1`), resposta em `checkout.alcohol_yes` (#197) | `alcool.ts:53` | `consultaAlcool` + `alcoolPorDia` | Fora do escopo (F-02) |

## Regras da migration `0251_199_fonte_unica_dia.sql`

Nenhuma linha de registro é apagada. A regra é a do core, e o teste `apps/worker/test/fonte-unica-199.test.ts` confere o SQL contra ela com dados antigos duplicados e divergentes de duas contas.

**Presença** (`presencaUnificada`):
1. `checkout.trained` sem presença no dia: vira presença (`fui`/`nao_fui`), com a origem e o `updated_at` do checkout.
2. Respostas compatíveis (fui ↔ sim; nao_fui ou folga ↔ não): fica a presença.
3. Treino gravado no app (`fui` com origem `inicio`/`fim`): fica a presença.
4. Respostas divergentes: vence o `updated_at` mais recente (no empate, fica a presença). A presença trocada perde o `reason`.
5. Depois disso, `checkout.trained` fica `NULL`.

**Cardio** (`checkoutCardioEntry`):
1. `cardio_json` com tipo e minutos válidos, mas sem a linha `ck-<data>` (por exemplo, apagada da lista de cardio e ainda visível no Diário): a linha volta. A intensidade inválida vira `moderado`.
2. A linha `ck-` já existe: ela vence, porque é a que Saúde, Hoje, Evolução e MCP já somavam.
3. `cardio_json` fica só com `{"steps": n}`, ou `NULL` quando não há passos.
4. `UNIQUE (user_id, date) WHERE id GLOB 'ck-*'`: no máximo um cardio de checkout por conta e dia.

## Comportamento que muda

- "Treinou? Não" no checkout passa a ser uma falta (`nao_fui`) em Hoje, na Evolução e na revisão do MCP. A folga continua folga, e um treino terminado no app continua contando.
- Na Semana, trocar "Treinei" por "Não" (começou sem querer) deixa o dia pendente e sem presença, e o "Treinou?" do Diário fica sem resposta. Antes, o check-in mostrava "não".
- No Diário, o cardio do checkout vem com a intensidade gravada. Apagar a linha `ck-` da lista de cardio também tira o cardio do Diário.
- O MCP (`ciclo_contexto`) conta os dias treinados como Hoje: sessões ∪ fui.

## Fora do escopo

- Média de comida: Hoje e MCP ainda não aplicam as regras da #115 (completar refeição, "não comi"), que a Evolução já aplica. Unificar essa média pede ler regras, "não comi" e 28 dias de histórico em Hoje e no MCP.
- Apagar as colunas legadas `checkout.trained` e `checkout.alcohol_units`: o espelho (`espelho-semanal.ts:66`), o import de dev (`dev-espelho.ts:64`) e o export (`db.ts:408`) ainda as selecionam.
- Álcool (F-02) e dado de treino/séries (#121).
