# Fonte única dos registros do dia (#199)

Cada quantidade do dia mora em **uma** tabela/coluna. As telas e o MCP leem essa fonte, sempre por uma consulta por tabela e intervalo (`user_id` da sessão, com `bind`) e pela mesma função do core (`packages/core/src/registros-dia.ts`). O padrão é o mesmo do álcool (F-02, #197): a tabela dona guarda a quantidade, e a outra guarda no máximo a resposta, nunca uma cópia do número.

Linhas citadas no estado deste PR. "Worker" = `apps/worker/src`, "core" = `packages/core/src`.

## Mapa

| Quantidade | Dona (tabela.coluna, unicidade) | Quem escreve | Quem lê (função única) | Cópia ou agregação duplicada |
|---|---|---|---|---|
| **Treinou / presença** | `attendance.status` (fui, nao_fui, folga), PK `(user_id, date)` | App: Semana "Treinei" `semana.ts:339`, `PUT /api/attendance` `api.ts:261`, fim do treino `api.ts:428`, apagar treino `treino-corrigir.ts:29`. Diário (checkout, resumo, recap) por `responderTreinou` `registros-dia.ts:55`, com a regra do core `presencaAoResponder`. MCP: `mcp.ts:173`, `mcp-treino.ts:110` | Diário `trained` = `treinouDaPresenca` (`diario.ts:48`, via `checkoutsComDia` `diario.ts:55`). Faltas `diario.ts:326`. Dias treinados = `diasTreinados` (sessões ∪ fui): Evolução (core `evolucao.ts:230`), Hoje (core `home.ts:171`, `home-resumo.ts:72`), MCP `mcp-contexto.ts:79` | **Era cópia:** `checkout.trained` (`0007_27_diario.sql:9`). Agora nada a lê nem a grava (legado intacto, como `alcohol_units`) |
| **Cardio (tipo, minutos, intensidade)** | `cardio_log`, PK `(user_id, id)`; o do checkout tem id `ck-<data>` e, desde a 0251, `UNIQUE (user_id, date) WHERE id GLOB 'ck-*'` | Checkout `diario.ts:104-106` (grava ou apaga a linha `ck-`), recap `diario.ts:202`, treino `api.ts:554`, apagar `api.ts:567` | Uma consulta: `consultaCardio` `registros-dia.ts:13`. Total por dia: `cardioPorDia` + `cardioMinutos`. Saúde/MCP `diario.ts:314-320`, Evolução `evolucao.ts:39,68`, Hoje `home.ts:34,62`. O cardio do checkout no Diário = linha `ck-` (`cardioDoCheckout`) | **Era cópia:** `checkout.cardio_json` guardava tipo e minutos além da linha `ck-`. Agora o checkout grava só os passos; o tipo/minutos antigos ficam no banco, sem leitura |
| **Passos** | `checkout.cardio_json` → `{"steps": n}`, PK `(user_id, date)` | Checkout `diario.ts:97` e recap `diario.ts:197` (`checkoutCardioJson`) | `passosDoCheckout` (Diário e Saúde da semana) | — |
| **Água** | `checkout.water_ml`, PK `(user_id, date)` | Checkout `diario.ts:97` | Por dia: `aguaPorDia` (Evolução `evolucao.ts:71`, Hoje `home.ts:75`); média: `healthWeek` (Saúde, MCP, e Hoje via `mediasSemana`) | Antes, Evolução e Hoje convertiam ml→L cada um por conta própria. Agora usam a mesma função |
| **Sono (horas)** | `checkin.sleep_h`, PK `(user_id, date)` | Check-in `api.ts:251` | Por dia: `sonoPorDia` (Evolução `evolucao.ts:70`, Hoje `home.ts:76`); média: `healthWeek` | `checkout.sleep_ok` ("dormiu bem?" do resumo) **não é cópia**: é outra pergunta (sim/não), e nenhuma média a soma às horas |
| **Comida (kcal, proteína)** | `food_log` (várias linhas no dia; o que conta é o predicado `CONTA_SQL` `comida-estimativa.ts:20`, #247); "não comi" em `food_nao_comi`, PK `(user_id, date, meal)` | Comida `comida.ts:142,152`, MCP `mcp.ts:198`, `mcp-comida.ts:127`, recap `diario.ts:231`, bebidas `alcool.ts:61` | Total do dia = `SUM` com `CONTA_SQL` (Hoje `home.ts:37`, Evolução `evolucao.ts:43`, MCP `mcp-contexto.ts:112`, Comida `comida.ts:115`) | `checkin.food` (-1..1, `0003_21_contas.sql:148`) **não é cópia**: é a nota subjetiva do check-in ("comeu bem?"), sem kcal. Média: Evolução aplica a regra da #115 (core `evolucao.ts:297`); Hoje (core `home.ts:307`) e MCP (`mcp-contexto.ts:121`) usam `foodAverages` sem completar refeição (fora do escopo, abaixo) |
| **Fumo** | `checkout.smoke`, `checkout.smoke_qty` | Checkout `diario.ts:97`, recap `diario.ts:197` | `healthWeek` (Saúde e MCP) | — |
| **Cafeína tarde** | `checkout.caffeine_late` | Checkout `diario.ts:97` | `healthWeek` | — |
| **Humor** | `checkout.mood` (1..5) | Checkout `diario.ts:97` | `healthWeek` | — |
| **Álcool** | Quantidade em `food_log` (`bebida = 1`), resposta em `checkout.alcohol_yes` (#197) | `alcool.ts:53` | `consultaAlcool` + `alcoolPorDia` | Fora do escopo (F-02) |

## Regras da migration `0251_199_fonte_unica_dia.sql`

Nada é apagado nem zerado. `checkout.trained` e o tipo/minutos de `checkout.cardio_json` ficam como estavam: são legado, nada os lê, e por isso a migration é reversível e o deploy anterior continua funcionando na janela até o novo. A regra é a do core, e `apps/worker/test/fonte-unica-199.test.ts` confere o SQL contra ela com dados antigos duplicados e divergentes de duas contas.

**Presença** (`presencaUnificada`):
1. Se já existe presença no dia, ela vence sempre, com `reason` e origem intactos. O `updated_at` do checkout é o da linha inteira (mudar só a água o altera), então não serve para decidir.
2. Sem presença, só `trained = 1` vira `fui`, com a origem e a hora do checkout. Um `trained = 0` antigo pode ser o "Treinei" desfeito (o dia ficava pendente), então não vira falta.

**Cardio** (`checkoutCardioEntry`):
1. Só copia para `cardio_log` onde o dia não tem a linha `ck-<data>` e o checkout ainda tem tipo do catálogo (`CARDIO_BY_ID`) e minutos de 1 a 300. Intensidade inválida vira `moderado`. Escolha consciente: não dá para distinguir "nunca copiou" de "a pessoa apagou da lista". O Diário mostrava esse cardio e passa a ler de `cardio_log`, então copiar mantém o que a pessoa via.
2. A linha `ck-` já existe: ela vence, porque é a que Saúde, Hoje, Evolução e MCP já somavam.
3. `UNIQUE (user_id, date) WHERE id GLOB 'ck-*'`: no máximo um cardio de checkout por conta e dia.

## Escritas e leituras (guardas)

- A presença é gravada por `responderTreinou` (`apps/worker/src/registros-dia.ts`). As guardas do core se repetem no próprio SQL, porque a presença pode mudar entre a leitura e o lote: treino gravado (`inicio`/`fim`) nunca vira "não" nem é desfeito, e folga não vira "não fui". Quando a resposta não vale, a escrita devolve `presencaMantida` + `aviso`.
- O checkout salvo sem resposta desfaz a presença marcada à mão, nunca a do treino gravado. Resumo e recap sem resposta não mexem.
- O "Treinou?" de cada dia (`treinosPorDia`): sessão ou `fui` = sim, mesmo com "não fui" marcado; não fui ou folga = não. Sai em `registrosDia` do `GET /api/diario` e do `ciclo_diario`, inclusive em dia sem checkout, e o Diário e o recap leem dali.
- O cardio do dia no Diário e no recap é o total (`cardioMinDia` / `registrosDia.cardioMin`), o mesmo de Hoje, Evolução e MCP. O campo `cardio` é só o formulário do checkout (a linha `ck-`).
- `cardio_log` é lido agregado por dia no SQL (≤ 366 linhas em 12 meses), sem cortar os dias recentes.
- O recap preserva os passos não enviados.

## Comportamento que muda

- "Treinou? Não" no checkout passa a ser uma falta (`nao_fui`) em Hoje, na Evolução e na revisão do MCP; folga e treino gravado ficam.
- Na Semana, trocar "Treinei" por "Não" (começou sem querer) deixa o dia pendente, e o "Treinou?" do Diário fica sem resposta.
- O MCP (`ciclo_contexto`) e as faltas da semana contam os dias treinados como Hoje: sessões ∪ fui.

## Pendências (acompanhamento)

- Média de comida: Hoje e MCP ainda não aplicam as regras da #115 (completar refeição, "não comi"), que a Evolução já aplica.
- Importador do espelho (`dev-espelho.ts:64`) ainda grava as colunas legadas `checkout.trained` e o tipo/minutos em `cardio_json`, que nada lê.
- `dayAction` da Semana (`semana.ts:342`) cria uma linha de checkout vazia ao marcar "Treinei"/"Não treinei", só para guardar o motivo.
- Apagar as colunas legadas (`checkout.trained`, `checkout.alcohol_units`, tipo/minutos em `cardio_json`): o espelho (`espelho-semanal.ts:66`) e o export (`db.ts:408`) ainda as selecionam.
- Álcool (F-02) e dado de treino/séries (#121) ficam fora deste mapa.
