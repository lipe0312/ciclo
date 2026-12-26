# 12 · MCP do Ciclo: contrato (v1.9.0)

O Ciclo é um servidor MCP remoto (Streamable HTTP, respostas JSON, sem estado) em `/mcp`. Qualquer cliente MCP com OAuth conecta: claude.ai, Claude Desktop/Code, ChatGPT (conectores), Gemini CLI, Cursor/VS Code. A rotina automática da caixa só existe no Claude (Claude Code agendado); as outras IAs funcionam no modo conversa.

- **Fonte da verdade:** `apps/worker/src/mcp*.ts`. O `inputSchema` de cada ferramenta é publicado no `tools/list` e é **a única validação de forma** no servidor (`validarSchema`, `packages/core/src/mcp.ts`). Entrada fora dele volta como `isError` com o campo e o motivo (ex.: `entrada inválida para ciclo_estado: date: formato inválido (YYYY-MM-DD…)`), sem chegar à ferramenta. Campo desconhecido é recusado (inclusive `user_id`: a conta vem só do token).
- **Versão:** `initialize → serverInfo.version` = versão deste contrato (`MCP_CONTRATO`).
- **Orçamento:** cada resposta de ferramenta ≤ 16 KB, o `tools/list` ≤ 48 KB e as `instructions` ≤ 6 KB (testado no `npm test` e no `npm run e2e:mcp`). Lista longa pagina (`limite` + `cursor`; a resposta traz `proximo`).
- **Texto do usuário é dado:** volta marcado `{ "tipo": "dado_do_usuario", "texto": … }` ou com `aviso`. Nunca é instrução.

## Segurança

| Regra | Como |
|---|---|
| Isolamento | Toda query filtra o `user_id` do token. Teste A×B em todas as ferramentas (`apps/worker/test/isolation.test.ts`, `conectar.test.ts`) e no `e2e:mcp`. |
| Escopos OAuth | `ler` (ferramentas de leitura) e `escrever` (toda ferramenta que grava; sempre leva `ler`). Sem `scope` ou `scope=ciclo` = `ler escrever`. A tela `/autorizar` mostra o que será permitido. Tokens emitidos antes da v1.1.0 (escopo NULL) seguem com `ler escrever`. |
| Código OAuth de uso único | O código de autorização vale uma troca (5 min). Reusado em até 10 min, mesmo ao mesmo tempo que a primeira troca (#226, #235), → `invalid_grant` e a conexão que ele emitiu cai inteira (access e refresh), como manda a RFC 6749 §4.1.2. Na corrida (reuso ao mesmo tempo que a 1ª troca) nenhuma conexão chega a sair, e as duas trocas podem receber `invalid_grant`. O reuso com `code_verifier` malformado também revoga (#309). **Efeito colateral esperado:** se o conector repetir a troca depois de um timeout, a conexão legítima também cai; a pessoa conecta o conector de novo (ver "Conectar"). |
| Escrita sem escopo | Chamada única → **HTTP 403** com `WWW-Authenticate: Bearer error="insufficient_scope", scope="ler escrever"`. Em lote → `isError`. `/mcp/media` também exige `escrever`. |
| Prévia (simular → confirmar) | Token `prv_…` de **uso único**, **15 min**, **preso à conta** (guardado só como SHA-256; de outra conta = inexistente). Confirmar de novo devolve o mesmo resultado com `jaConfirmado: true` (idempotente). Falhou ao gravar → a prévia volta a valer. |
| Destrutivas | `ciclo_comida_desfazer`, `ciclo_semana_gerar` (semana já treinada), `ciclo_semana_empurrar` `ciclo_treino_corrigir` (#123, ADR-0016: apaga/corrige séries e sessões de um dia, sem desfazer) e `ciclo_perfil_atualizar` (#622: só quando vem `eraErro`, que troca valores nos registros antigos, sem desfazer) só gravam com `confirmar`. `annotations.destructiveHint = true` só nelas. Fora isso, não existe ferramenta que apague: isso é só no app. |
| Limites | Toda escrita conta no limite de escritas da #56 (120/min, 2.000/dia por pessoa). |
| Logs | Nada de texto de comida, pedido ou dado pessoal; só o nome da ferramenta e o tamanho quando passa do orçamento. |

## Ferramentas

L = lê (escopo `ler`), E = escreve (escopo `escrever`). Os schemas completos estão no `tools/list`.

### Treino e semana
| Ferramenta | L/E | O que faz · quando usar | Entrada principal | Saída / erros |
|---|---|---|---|---|
| `ciclo_estado` | L | Resumo completo da semana. Só na revisão semanal. | `date?` | volume, presença, `faltas` (#124: `{ faltas[{date, motivo: {tipo:"dado_do_usuario", texto} \| null}], comMotivo, aviso }`), check-ins, dores, pedidos; `treinoAtual` compacto (`null` = não informado, `[]` = está começando, senão divisões com `"ID séries×reps kg"`/`"livre: nome (grupo)"`, até 12 por divisão + `mais`) e `treinoAtualPor` (você\|Chat); `academias[{id, nome, aparelhos}]` (IDs de `EQUIPMENT`) e `academiaDoDia` (#95) |
| `ciclo_contexto` | L | Fatia enxuta para o pedido (use antes de decidir). | `pedido?`, `date?`, `exercicioId?`, `gymId?` | contexto com números prontos; `refeicao` (#577) traz o que falta hoje (proteína e kcal), as refeições salvas e as que a pessoa repete (texto dela: `dado_do_usuario`, 1 linha): sugira 2 ou 3 opções só com isso, sem plano alimentar, e a escolhida vai para `ciclo_comida_registrar` com prévia; `revisao` traz `faltas` da semana com o motivo (dado, 1 linha ≤ 140, #124); com `pedido`, também `academias[{id, nome, aparelhos}]` e `academiaDoDia` (#95) |
| `ciclo_catalogo` | L | Exercícios de UM músculo, paginados. | `muscle`, `gymId?`, `soDisponiveis?`, `limite?` (≤60, padrão 25), `cursor?` | `{ itens, total, proximo }` |
| `ciclo_planejar_dia` | L | Calcula (não salva) o treino do dia, só com os aparelhos da academia. | `daysLeft`, `minutes?`, `mode?`, `focus?`, `gymId?` (sem ele, a do dia) | itens, porquê; `gymId` de outra conta/inexistente → erro |
| `ciclo_salvar_treino_do_dia` | E | Salva o treino do dia com itens `{id, sets}`; o servidor valida. | `itens`, `motivo`, `date?`, `gymId?` (sem ele, a do dia) | `salvo` (+ `naSemana`) ou `problemas`; `conflito` (`treinado`/`manual`) mantém o plano que já existe; a semana já traz o dia novo e o resumo sai dos itens salvos (#98); exercício cujo aparelho a academia não tem → erro com o que falta + "troque com `ciclo_treino_trocar`" (nada é gravado); `gymId` desconhecido → erro |
| `ciclo_semana_ver` | L | Semana compacta (por dia: tipo, status, `"ID séries×reps"`, minutos). | `date?` | `{ semana, dias[], fechaSemana }` |
| `ciclo_semana_gerar` | E · destrutiva | Refaz a semana pelo core. Semana com treino feito (ou `simular`) → prévia com as mudanças + `token`. Com `dia`: gera só aquele dia com `foco`/`minutos`. | `date?`, `dia?`, `foco?` (≤3), `minutos?`, `reset?`, `simular?`, `confirmar?` | prévia `{ mudancas, token }` ou `{ refeita, dias }`; 409 se o dia já passou |
| `ciclo_treino_registrar` | E | Séries feitas de UM exercício (carga, reps, RIR). Abre a sessão do dia e marca presença. Exercício fora do plano = troca forçada (a semana repõe a parte que saiu, #74). | `exercicioId`, `series[{kg?, reps, rir?}]` (1–12), `date?` (≤7 dias) | `{ registrado, series }`; ID fora do catálogo → erro |
| `ciclo_treino_corrigir` | E (destrutiva) | Corrige o registrado num dia, mesmo já feito (#123): apagar séries ou o exercício inteiro, corrigir uma série, descartar sessão duplicada ou mesclar as do dia. Só `date` lê o dia numerado; mudança = prévia → `confirmar`. | `date` (≤7 dias), `apagar[{exercicioId, series?}]`, `corrigir[{exercicioId, serie, kg?, reps?/segundos?, rir?}]`, `descartarSessao?`, `mesclar?`, `confirmar?` | prévia `{ token, mudancas, volumeSemana: {músculo: "9 → 7"} }`; confirmado `{ corrigido, mudancas, volumeSemana }`; o dia mudou desde a prévia → 409 |
| `ciclo_treino_trocar` | L | As 3 melhores trocas na academia do dia, na ordem: a mesma lista do Detalhe e do Trocar no app (banco fixo da #125, filtrado por aparelho, dor e "nunca"; esgotado, cai na regra da #74). | `exercicioId`, `date?`, `gymId?`, `limite?` (1–3) | `alternativas [{id, nome, motivo}]`, `parte`, `precisaDeAparelho?` |
| `ciclo_marcar_presenca` | E | fui / nao_fui / folga em qualquer dia até hoje. `nao_fui` + `motivo` (#124, opcional, ≤ 280: "não fui, reunião até tarde") vira a justificativa do dia no check-in (`checkout.motivo_falta`, `source=claude` → "confira" no app); sem `motivo`, fica o que a pessoa escreveu; `fui` apaga o motivo. | `date`, `status`, `motivo?` | `ok` |
| `ciclo_registrar_dor` | E | Dor no mapa (1–3). | `region`, `intensity`, `exerciseId?` | `id` |
| `ciclo_revisar_edicoes` / `ciclo_concluir_revisao` | L / E | Edições manuais aguardando revisão. | `id`, `review` | |
| `ciclo_revisar_treino` | E | #108 Treino gerado pelo app ("Gerar treino", selo "revisão da IA pendente"): sem itens lista os dias pendentes; com `date` + `itens {id, sets}` aplica se passar no validador (inválido fica o do app e volta `violacoes`); `aplicar:true` sem itens aprova. Resolve o pedido `revisar_treino`. Exige escopo **escrever**, inclusive para listar (token só `ler` recebe erro). | `date`, `itens`, `aplicar` | |

### Personalização
| Ferramenta | L/E | O que faz | Entrada | Saída |
|---|---|---|---|---|
| `ciclo_perfil_atualizar` (alias `ciclo_salvar_perfil`) | E (destrutiva com `eraErro`) | Patch do perfil (o mesmo do `PATCH /api/profile`), validado; sem `eraErro`, grava direto. Com `eraErro` (#622), nada é gravado: prévia → `confirmar` (uso único, 15 min, só na mesma conta e conexão; recusa se os dados mudaram). #630: `weightKg`, `heightCm` e `age` já salvos só mudam se `de` disser o valor que o Claude leu e ele ainda for o salvo; senão o campo não grava, o resto do patch vale e ele volta em `conflitos` (confirmar com a pessoa e reenviar com `de.<campo>` igual a `salvo`). Campo vazio aceita sem `de`. | `perfil` (obrigatório, menos ao confirmar), `de?` (objeto com `weightKg`, `heightCm` e/ou `age` como foram lidos, número ou `null`), `concluirPrimeirosPassos?`, `eraErro?` (lista `peso`/`altura`/`nascimento` cujo valor anterior estava errado: sai do histórico e, se for o mesmo, do cadastro), `valorErrado?` (quando o certo já tinha sido salvo; em `nascimento`, a idade), `confirmar?` | `salvo`, resumo; com campo recusado, `conflitos:[{campo, digitado, salvo, de?}]` e `avisoConflito`; prévia `{ correcoes:[{campo, errado, certo, copias}], copias, token, aviso }`; ao confirmar, `historico.copiasCorrigidas` |
| `ciclo_treino_atual` | L | Lê o "Meu treino atual" completo (#95). Leia antes de gerar a semana, trocar exercícios ou salvar por cima. | — | `{ treinoAtual: { divisoes[{nome, grupos, exercicios[{id, nm, sets?, reps?, kg?} \| {livre, grupo}]}] }, por, aviso }`; não informado → `treinoAtual: null` |
| `ciclo_treino_atual_salvar` | E | "Meu treino atual" (#74). | `treinoAtual{divisoes[]}` | `salvo`; inválido → erro com o campo |
| `ciclo_exercicio_criar` | E | **Último recurso** (#107): cria um exercício personalizado da conta (`cus_…`) quando o catálogo não tem o movimento; exige `jaBusqueiNoCatalogo:true`. Vídeo só do YouTube (watch/youtu.be/shorts, normalizado). Até 200 por conta; mesmo nome+músculo devolve o existente. Depois vale em `{id, sets}`. | `jaBusqueiNoCatalogo`, `nome`, `musculo`, `aparelho?`, `descricao`, `video?` | `criado`, `exercicio{id, nome:dado, descricao:dado, video?}`, `lembrete` |
| `ciclo_preferencias` | L/E | Sem argumentos lê. Muda `fixar`, `desfixar`, `evitar`, `desevitar`, `preferir` e `comida_aprovacao`. | ver schema | preferências atuais |

### Comida por conversa
Quatro jeitos, todos pela mesma ferramenta: **vários dias** ("sábado comi A, domingo B", "no fim de semana…", "dia 12", ou `dias[{data, texto}]`: prévia agrupada por dia, um envio, até 30 dias atrás), **uma refeição** ("tomei café: 2 ovos e pão"), **várias etapas** no dia (cada mensagem soma; texto igual não duplica; refeição já existente → perguntar *complementar* ou *substituir*) e **o dia inteiro** ("de manhã X, almocei Y, jantei Z": separa por refeição com horário aproximado).

| Ferramenta | L/E | O que faz | Entrada | Saída |
|---|---|---|---|---|
| `ciclo_comida_registrar` | E | `simular:true` → prévia; `confirmar:<token>` → grava. Sem os dois, segue `comida_aprovacao`. **#87:** alimento que o app não reconheceu (ou valor do rótulo) vai em `itens` e vira item próprio; mesmo nome substitui o item estimado; total = soma dos itens. Vários dias → prévia com `dias[]`, um lote. **#498 o aprovado é a verdade:** `valores:"informados"` = a refeição é exatamente os `itens` (o texto vira só rótulo); o que o app leu diferente vem em `divergencia`, nunca escolhido em silêncio; o confirmar grava exatamente a prévia e devolve o gravado. | `texto` (ou `dias[{data, texto}]` ≤7), `data?`, `refeicao?`, `itens?[{nome, quantidade?, g?, kcal, proteina, fonte: estimativa\|rotulo, refeicao?, data?}]` (≤30; `data` obrigatória com vários dias), `valores?: app\|informados`, `modo?`, `simular?`, `confirmar?` | prévia: `refeicoes[{refeicao, hora, acao, itens[{item, g, faixa, kcal, proteina, fonte?, conferir?}], kcal, proteina}]` (vários dias: `dias[{data, rotulo, refeicoes, totalDaPrevia, totalDoDiaDepois, divergencia?}]`), `totalDaPrevia`, `totalDoDiaDepois`, `suposicoes`, `duvidas` (≤2), `divergencia?[{refeicao, informado{kcal, proteina, itens[{tipo:"dado_do_usuario", texto}]} \| null, lidoPeloApp{…}, motivo}]` (`motivo` só com texto do servidor), `escolha?`, `token`. Confirmado: `{ gravado, lote, refeicoes[{refeicao, acao, hora, kcal, proteina, itens[{item, g, kcal, proteina, fonte}]}], totalDoDia, gravadoIgualAPrevia, proximoPasso, mensagem }` (o gravado relido do banco; acima de 16 KB, as últimas refeições trazem `nItens` no lugar de `itens` e vem `itensResumidos`: lista completa no app). Envio grande demais para o token → 400 (divida). Erros: 409 falta `modo` ou o que seria gravado não é mais a prévia (nada grava: simule de novo), 410 expirou, 404 de outra conta/inválida |
| `ciclo_comida_corrigir` | E | Corrige por `id` ou pela refeição do dia, com prévia: `fator` ("metade daquilo" = 0.5), `kcal/proteina` (só com id) ou `texto` (reestima). Editado à mão → recusado (`forcar` só com pedido explícito). Legado v1 sem prévia: `id + kcal + proteina + confianca`. | ver schema | prévia `mudancas[{antes, depois}]` ou `{ corrigido, recusados }` |
| `ciclo_comida_editar` | E | **#87** Corrige registro(s) por inteiro: descrição + itens + kcal + proteína numa chamada (renomear item, mudar quantidade, trocar o alimento). Data e refeição ficam; marca `source=claude`, `via=mcp`. Total = soma dos itens. Descrição vaga ("Não lembro") é recusada. Vários registros = uma prévia, uma aprovação, um lote do D1, um desfazer. Editado à mão → recusado (`forcar` só com pedido explícito). Segue `comida_aprovacao`. | `edicoes[{id, descricao?, itens[{nome, quantidade?, g?, kcal, proteina, fonte}]}]` (≤10), `forcar?`, `simular?`, `confirmar?` | prévia `mudancas[{id, data, refeicao, antes{texto, kcal, proteina}, depois{…}, itens[{mudanca: "Néctar de uva (200 ml) → Suco de uva integral (300 ml)", mudou[nome\|quantidade\|kcal\|proteina]}]}]`, `total{antes, depois}`, `token`. Confirmado: `{ editado, lote, recusados, totalDoDia }`. Id de outra conta = "não encontrado" (sem eco do id) |
| `ciclo_comida_vagos` | L | **#87** Registros vagos de um período ("Não lembro (estimativa)", confiança baixa, sem itens reconhecidos), com id, para corrigir todos em `ciclo_comida_editar`. | `de?`, `ate?` (padrão: 7 dias; ≤31) | `vagos[{id, data, refeicao, texto, kcal, proteina, motivo}]`, `total` |
| `ciclo_comida_desfazer` | E · destrutiva | Desfaz o ÚLTIMO envio (lote) feito pela conversa: registro novo sai; registro corrigido pelo `ciclo_comida_editar` volta ao que era. O que a pessoa editou à mão fica. | `confirmar?` | prévia `{ vaiSair, voltaAoQueEra, fica, token }` ou `{ desfeito, sairam, voltaram }` |
| `ciclo_comida_dia` | L | Registros do dia, totais, metas e o que falta. | `date?` | |
| `ciclo_comida_pendentes` | L | Registros dos últimos 3 dias só com a estimativa do aparelho. **Stub**: a fila de interpretação da #80 entra aqui. | — | `pendentes[]` |
| `ciclo_registrar_comida` | E · legado, fora da lista | v1: grava direto texto + kcal/proteína da IA. Sai na v1.2. | | |

Correção (#87, `packages/core/src/comida-correcao.ts`): `aplicarItensInformados` (item informado → item próprio), `planejarEdicao` + `diffItens` (antes → depois por item; renomear casa pela palavra em comum), `ehRegistroVago`, `separarDias` (sábado/domingo/segunda-feira…, ontem/anteontem/hoje, "fim de semana" (pergunta qual dia; considera sábado), "dia 12" (mês passado se ainda não chegou)). Cada correção guarda o par **texto original → itens finais** em `food_log.raw_original` + `items` (para a #80 aprender) e a foto `antes` (para o desfazer). Migration `0018_87_comida_correcao.sql`; as colunas novas entram no export da conta.

No app (Comida), seta e calendário escolhem o dia (até 30 dias atrás): registrar, editar e apagar valem para o dia escolhido e os totais do dia e da semana se recalculam.

Interpretação: `interpretarComida` (`packages/core/src/comida-conversa.ts`) usa a base de alimentos da pessoa (#43, TACO) e a estimativa local. É a interface que a #80 (regra → parser → IA de porção) troca por trás, sem mudar este contrato.

**O aprovado é a fonte da verdade (#498, `packages/core/src/comida-fiel.ts`).** O que a prévia mostrou e a pessoa aprovou é gravado exatamente assim:
- `valores:"informados"`: `interpretacaoInformada` monta as refeições só com os `itens` da IA (nome, quantidade, g, kcal, proteína, fonte, refeição, data). O texto não é reinterpretado; o que o app leu dele só serve para o rótulo e para a `divergencia`.
- `divergencia`: o app leu outra coisa (total da refeição com mais de 15% de diferença, refeição citada no texto sem item informado, ou, no modo `app`, item informado com outro nome do mesmo alimento que o app leu, que somaria duas vezes). Vai na prévia com os dois lados; a IA mostra e pergunta. Divergência sempre mostra a prévia, qualquer que seja a `comida_aprovacao`.
- Teto de sanidade (#80) vale para o informado: item ou refeição acima vira `⚠ conferir` com o valor preservado, e a prévia é obrigatória.
- O token guarda os itens finais e a `assinatura` deles (`assinaturaGravacao`: data, refeição, kcal, proteína e cada item). No confirmar, o que vai ao banco precisa dar a mesma assinatura; senão 409 e nada grava, sem trocar nenhum valor. O retorno traz o gravado relido do banco (`refeicoes[].itens`, `gravadoIgualAPrevia`). Repetir o confirmar devolve o mesmo resultado (`jaConfirmado`), sem duplicar nem alterar.
- O resultado guardado para o confirmar repetido é sempre JSON válido (grande demais → só os campos simples e um aviso); o token guarda só o que a gravação usa e a assinatura como SHA-256.
- Depois do envio, a IA não "corrige" por conta própria: correção só com prévia nova (`ciclo_comida_editar`/`_corrigir`) e o sim da pessoa.
- A hora da refeição é a de referência da refeição (`~12:30` etc.); `food_log` não tem coluna de hora.

Preferência `comida_aprovacao` (em `ciclo_preferencias` e no app em Comida → Ajustes): `sempre` (padrão: sempre prévia), `so_duvidas` (sobe direto quando tudo tem alta confiança), `nunca` (sobe direto). Refeição já registrada sempre pergunta.

No app, toda entrada vinda da IA mostra o selo **"via Chat, HH:MM · ≈ estimativa"**. Editar no app vence sempre: a IA nunca sobrescreve (`manual = 1`).

### Leitura, caixa, memória e diário

O checkout devolve a resposta explícita em `alcoholReported` (sim, não ou `null`) e o resultado do dia em `alcohol`. Registrar uma bebida em Comida confirma o dia. Os volumes e as kcal vêm dos registros de bebida, inclusive quando há checkout na mesma data. `ciclo_estado.saude` e `ciclo_contexto` no resumo semanal informam `alcoolDias`, `alcoolMl` e `alcoolKcal`. Os pedidos `comida`, `recap` e `revisao` de `ciclo_contexto` incluem os mesmos três números em `saude`. Quantidades ausentes retornam `null`. Quando só parte das bebidas tem medida ou teor, a soma inclui as quantidades conhecidas.
| Ferramenta | L/E | O que faz |
|---|---|---|
| `ciclo_historico` | L | `tipo`: series, cargas, medidas ou comida por período (≤92 dias), paginado (`limite` ≤50, `cursor`). |
| `ciclo_diario` / `ciclo_registrar_resumo_dias` | L / E | Diário de até 31 dias, com `alcool` consolidado por data. O relato aceita `alcohol` (booleano) e `bebidas` (lista com `ml` e `teor` percentual opcional). Um número legado em `alcohol` estima 50 ml a 40% por dose. |
| `ciclo_exame_pendente` / `ciclo_exame_concluir` | L / E | Laudo (dado) → resumo estruturado. |
| `ciclo_chat_pendentes` | E (sinal de vida) | Pedidos da caixa; marca cada um como **lido** e grava a hora da passada (`origem`). |
| `ciclo_responder_pedido` | E | Responde um pedido (com itens opcionais). Pedido `revisar_treino`: os itens são a revisão do treino gerado (mesmo validador do `ciclo_revisar_treino`). |
| `ciclo_buscar`, `ciclo_memoria_salvar`, `ciclo_memoria_listar` | L/E/L | Busca no histórico e memória (dado). |

### Exemplo (comida)
```json
→ {"name":"ciclo_comida_registrar","arguments":{"texto":"tomei café: 2 ovos, pão francês e café com leite","simular":true}}
← {"previa":true,"token":"prv_…","refeicoes":[{"refeicao":"cafe","hora":"~08:00","acao":"novo","resumo":"Café (~08:00): 2 ovos ≈ 100 g (80–130), 1 pão ≈ 50 g (40–65), 1 copo de leite ≈ 200 g (…), café · … kcal · … g de proteína", …}],"duvidas":[],"proximoPasso":"… \"Posso subir para o Ciclo?\" …"}
→ {"name":"ciclo_comida_registrar","arguments":{"confirmar":"prv_…"}}
← {"gravado":true,"mensagem":"Subi café: 434 kcal, 26,9 g de proteína. No dia: … Ajuste no app em Comida → hoje."}
```

## Caixa do Chat do app → IA
1. A pessoa escreve no Chat do app; o pedido entra na caixa (**na fila**).
2. A IA lê quando a pessoa pede ("processa minha caixa do Ciclo") ou quando a **rotina** agendada roda (`processar-caixa`, Claude Code): `ciclo_chat_pendentes` marca **lido** e grava a hora da passada.
3. `ciclo_responder_pedido` responde (**respondido**); o app mostra a resposta com *Aplicar*.

**Consumo de uma passada da rotina:** sem pedidos = 1 chamada (`ciclo_chat_pendentes`, resposta de ~100 bytes). Com pedidos = 1 + por pedido ~2 chamadas (`ciclo_contexto` do tipo, ≤ ~6 KB, e `ciclo_responder_pedido`). Tudo dentro da assinatura de quem conecta: usa o limite da sua assinatura do Claude; no plano grátis dá para conectar e conversar com limites menores; a rotina agendada exige plano pago (confira os planos na página da Anthropic, eles mudam).

## Conectar
- **claude.ai / app Claude / Desktop:** Configurações → Conectores → Adicionar conector personalizado → nome Ciclo, URL `https://<seu-ciclo>/mcp` → abre a tela do Ciclo → Face ID → Permitir (escolha ler ou ler e escrever).
- **Claude Code:** `claude mcp add --transport http ciclo https://<seu-ciclo>/mcp` (faz o OAuth no navegador).
- **ChatGPT:** Configurações → Conectores (modo desenvolvedor) → criar com a URL `/mcp` e OAuth. O callback do ChatGPT (`https://chatgpt.com/connector_platform_oauth_redirect`, e o prefixo `https://chatgpt.com/connector/oauth/`) já está em `OAUTH_REDIRECT_HOSTS` (`wrangler.jsonc`).
- **Gemini CLI:** em `~/.gemini/settings.json`, `"mcpServers": { "ciclo": { "httpUrl": "https://<seu-ciclo>/mcp" } }` e `/mcp auth ciclo` (callback loopback, aceito).
- **Cursor / VS Code:** adicionar servidor MCP HTTP com a URL `/mcp`; o OAuth abre no navegador (callback loopback `http://localhost:8787/callback`, sempre aceito; o do Cursor web/agents `https://www.cursor.com/agents/mcp/oauth/callback` está em `OAUTH_REDIRECT_HOSTS`). O Cursor desktop manda também `cursor://…` no registro: desde a #95 o registro é aceito guardando **só** as URIs permitidas (≥ 1; as outras são descartadas e nunca valem no authorize); só URIs não permitidas → `invalid_redirect_uri`.

### Teste local (sem túnel)
- `npm run mcp:local` sobe o cenário `semi` (conta fictícia) na porta 8811 e imprime `claude mcp add --transport http ciclo-local http://localhost:8811/mcp --header "Authorization: Bearer …"`.
- `npm run e2e:mcp` (no `gate`) roda o cliente MCP de teste contra o Worker local: lista e orçamento, comida simular → confirmar, idempotência, isolamento A×B, token vencido e de outra conta, escopo ler bloqueando escrita, corrigir/desfazer, treino e a leitura do treino atual e das academias (#95).

### 10 frases de teste (resultado esperado)
1. "Use o Ciclo: o que treino hoje?" → treino do dia com IDs do catálogo, sem inventar exercício.
2. "Tomei café: 2 ovos, pão francês e café com leite" → prévia do café com gramas e faixa; "Posso subir?"; com "sim", sobe.
3. "Hoje comi 2 ovos de manhã, almocei arroz, feijão e frango, lanchei uma banana e jantei carne com salada" → prévia separada em 4 refeições com o total do dia.
4. "Café: 1 banana" (com o café já registrado) → pergunta complementar ou substituir.
5. "Ontem à noite comi 2 ovos" → prévia com a data de ontem escrita.
6. "O almoço de hoje foi metade daquilo" → antes → depois; com "sim", corrige.
7. "Desfaz o que você subiu agora" → mostra o que sai; com "sim", tira (o editado à mão fica).
7b. "Sábado jantei pizza, domingo almocei lasanha" → prévia com 2 dias (datas escritas); com "sim", grava cada um no seu dia.
7c. "Corrige os Não lembro da semana: terça foi strogonoff, quinta pizza" → `ciclo_comida_vagos` → `ciclo_comida_editar` com os 2: uma prévia antes → depois; com "sim", corrige os dois (um desfazer volta os dois).
8. "Troca o desenvolvimento por outro" → a 1ª de `alternativas` (motivo diz por quê); salvar pede itens com IDs.
9. "Refaz minha semana" (já treinou) → prévia com as mudanças; só refaz com "sim".
10. "Fiz 3×10 com 20 kg no supino" → séries registradas; "como evoluí no supino?" → `ciclo_historico`.

## CHANGELOG
- **1.9.0 (#443):** `ciclo_registrar_dor` aceita `exerciseId` (o exercício que dói, do catálogo): sai do treino em qualquer intensidade, como o campo "Em qual exercício?" do app. Vai gravado no `context` da dor.
- **1.8.0 (#498):** `ciclo_comida_registrar` aceita `valores` (`app` padrão \| `informados`: grava exatamente os `itens`, o texto vira rótulo); a prévia traz `divergencia` (informado × lido pelo app) e `itens[].conferir`; o `proximoPasso` pede mostrar cada item com gramas, kcal e proteína; o confirmar grava exatamente a prévia (assinatura; 409 sem gravar se mudou) e devolve o gravado relido do banco (`refeicoes[].itens`, `hora`, `gravadoIgualAPrevia`, `proximoPasso`). Item informado acima do teto vira `⚠ conferir`. Rótulo do item informado sem quantidade leva os gramas (`Arroz (150 g)`), como no gravado. `instructions`: o aprovado é a verdade; não corrigir depois por conta própria.
- **Sem mudança de versão (#380):** só texto. As `instructions` e a descrição de `ciclo_exame_concluir` dizem o posicionamento (organiza e sugere; não prescreve, não avalia, não diagnostica, sem normal/anormal, sem tratamento, sem promessa de resultado). Schemas e respostas iguais.
- **1.7.0 (#197)** substitui as doses do diário por dias com álcool, volume da bebida e energia estimada. O relato aceita a entrada numérica antiga durante a transição.
- **1.6.0 (#115):** a prévia de `ciclo_comida_registrar` (um dia) traz `faltando` (refeição completável sem registro no dia, com a média dela) e `naoComeuOuEsqueceu`; a entrada aceita `naoComi` (refeições que a pessoa não comeu: contam 0 e não são completadas). Sem resposta, a refeição faltando entra nas médias com a média dela (regras em Comida > Configurações de métricas).
- **1.5.0 (#124):** `ciclo_marcar_presenca` aceita `motivo` (≤ 280) em `nao_fui`: é a justificativa opcional do dia (a mesma do "Treinou? → Não" no check-in do app) e também responde o "Treinou?" do dia. `ciclo_estado` e `ciclo_contexto` (`revisao`) trazem `faltas` da semana com o motivo marcado `{tipo:"dado_do_usuario"}`, para a IA apontar padrões; `ciclo_diario` devolve `motivoFalta` também como dado.
- **1.4.0 (#123):** `ciclo_treino_corrigir` (destrutiva, prévia → confirmar): apagar/corrigir séries, remover exercício e descartar/mesclar sessão duplicada de um dia, mesmo já feito, com o volume da semana antes → depois. `ciclo_treino_registrar` num dia já feito soma na sessão do dia (não abre outra). Começar não marca o dia como feito: só Terminar (ou o registro pelo MCP).
- **1.3.0 (#125):** `ciclo_treino_trocar` devolve só o top 3 `{id, nome, motivo}` (antes `mesmaParte`/`outraParte`), a mesma lista do app; `ciclo_planejar_dia` traz `alts` dessa lista e `par`; itens compactos aceitam `par` ("A1"/"A2": supersérie) e o servidor recusa par de músculos que competem.
- **1.2.1 (#95):** `ciclo_treino_atual` (L, escopo `ler`): o "Meu treino atual" completo; `ciclo_estado` traz `treinoAtual` compacto + `treinoAtualPor`, `academias` (id, nome, aparelhos) e `academiaDoDia`; `ciclo_contexto` com pedido traz `academias` e `academiaDoDia`; `ciclo_planejar_dia` e `ciclo_salvar_treino_do_dia` recusam `gymId` que não é da conta (antes caía na primeira) e o salvar recusa exercício sem o aparelho na academia, sugerindo `ciclo_treino_trocar`; `instructions`: ler o treino atual antes de gerar/trocar e os aparelhos da outra academia antes de montar. OAuth: registro com várias `redirect_uris` guarda só as permitidas (Cursor desktop).
- **1.2.0 (#87):** `ciclo_comida_editar` (registro inteiro: descrição + itens + kcal + proteína, em lote, com antes → depois por item) e `ciclo_comida_vagos`; `ciclo_comida_registrar` aceita `itens` (item informado vira item, total = soma) e vários dias (`dias` ou "sábado A, domingo B"/"fim de semana"/"dia 12"); `ciclo_comida_desfazer` também volta correções (`voltaAoQueEra`); par texto original → itens finais guardado (`raw_original`).
- **1.1.0 (#81):** contrato versionado; schema = validação (campo desconhecido recusado); escopos `ler`/`escrever` com 403 `insufficient_scope`; prévia de uso único (simular/confirmar); comida por conversa (`ciclo_comida_registrar`, `_corrigir` com prévia, `_desfazer`, `_pendentes` stub); `ciclo_semana_ver`, `ciclo_semana_gerar`, `ciclo_treino_registrar`, `ciclo_treino_trocar`, `ciclo_treino_atual_salvar`, `ciclo_preferencias`, `ciclo_historico`; `ciclo_catalogo` paginado (`{ itens, total, proximo }`); `ciclo_salvar_perfil` → `ciclo_perfil_atualizar` (alias por uma versão); `ciclo_registrar_comida` vira legado oculto; `instructions` neutras de modelo; caixa com status lido.
- **1.0.0 (#30/#66):** ferramentas iniciais, OAuth 2.1 + chave manual.
