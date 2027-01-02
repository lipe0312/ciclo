# ADR-0026 · Envio único: chave por registro e fila que não perde nem duplica

**Status:** proposto (issue #740) · **Data:** 2026-12-26

## Contexto
A pessoa registra série e refeição na academia, com sinal ruim, e o iPhone mata o app em segundo plano. A fila offline já existia, mas descartava o item em 5xx, 429 e 401, um pedido sem resposta não tinha prazo, e a resposta perdida depois de o servidor gravar virava registro duplicado.

## Decisão
1. **Chave por registro.** O aparelho cria um número aleatório com o registro e o manda em `X-Ciclo-Envio`, o mesmo em todo reenvio. Foto: a chave sai do conteúdo e do destino, então vale também se a pessoa escolher o arquivo de novo.
2. **A chave entra no mesmo lote da escrita** (tabela `envio_unico`, chave primária conta + chave). Ou ficam as duas, ou nenhuma: não há estado "em andamento" para limpar. Reenvio devolve `{ok, repetido, id}` sem gravar. Mesma chave com outro conteúdo: 422 `chave_reusada`.
3. **Só nas rotas que criam ou somam** (`ROTAS_COM_CHAVE`, no core): comida, água, cardio, dor, pedido ao Chat, refeição salva, edição do treino, memória e mídia. Série, sessão, check-in, perfil e as outras já gravam por id, dia ou estado. Um teste lê as chamadas do app: rota nova na fila tem de decidir.
4. **Sem o corpo e sem a chave como veio.** Guarda o SHA-256 de conta + chave, o SHA-256 de chave crua + rota + corpo (na foto, dos bytes que chegaram ao servidor; a chave crua não é gravada, então a linha sozinha não permite testar palpites; exceção: a chave da foto nasce do arquivo, e quem já tem a mesma foto conseguiria confirmar o envio), o id criado quando há (água e edição do treino não têm) e a hora. Continua dado pessoal: sai no export (id e hora) e na exclusão da conta. É linha própria: apagar uma comida não apaga a linha do envio dela, que fica, sem o conteúdo, até vencer.
5. **Validade de 30 dias.** O cron de hora em hora apaga as vencidas. Item parado no aparelho por mais tempo só sai se a pessoa tocar em "tentar de novo", porque o servidor já não o reconheceria.
6. **Fila** (regra pura em `core/envio-unico.ts`): o registro vai para o aparelho **antes** de sair. Sai da fila só com sucesso ou quando a pessoa descarta o que foi recusado.

| Resposta | O que a fila faz |
|---|---|
| Rede, prazo vencido, 408, 5xx | Guarda e tenta de novo: 2 s dobrando até 5 min; depois de 8 falhas seguidas do item, marca "não foi salva" e espera a rede, o app voltar ou o toque |
| 429 | Guarda e respeita o `Retry-After` |
| 401, 423, aceite pendente, outra conta | Guarda até a conta resolver, sem ficar perguntando |
| Outros 4xx | Avisa com o motivo e marca "não foi salva · tentar de novo", com "descartar" em 2 toques ao lado. Fica até dar certo ou a pessoa descartar (exceções: aparência e plano trocado em outro aparelho, que têm tela própria) |

Quem depende de um item parado espera atrás dele (série atrás da sessão); os independentes seguem. A tela conta e o toque mexe só no que é da conta aberta. Duas abas juntam a fila pelo id do item: uma não apaga o que a outra guardou nem reenvia o que ela já mandou. Depois de Sair, nada do que estava no ar volta para o aparelho.

### A hora da escrita (#772, #646)

Vale a hora em que a pessoa fez a mudança, no relógio do servidor, e não a de quando ela chegou. A regra é uma só, em `core/envio-unico.ts`.

1. Toda resposta de `/api` traz `X-Ciclo-Agora`. O app guarda a diferença para o relógio do aparelho e, no toque, carimba a escrita. Ela vai em `X-Ciclo-Feita: <hora>.<espera>`. A hora nunca é menor que a da escrita anterior no mesmo endereço, mesmo com o relógio acertado para trás no meio. Resposta em que o relógio andou mais que o contador da página (o celular dormiu) não acerta a diferença.
2. O servidor usa a menor entre agora, a hora e agora menos a espera. Relógio sempre errado se anula. Se ele mudou no meio, vale o lado mais antigo: na dúvida a escrita é recusada à vista da pessoa e fica na fila, nunca traz de volta o que foi apagado. Recusada por estar com o relógio errado já no toque, a escrita vai de novo uma vez com a hora certa; se o relógio mudou depois do toque, não vai.
3. Apagar uma categoria grava `categoria_corte` no mesmo lote. Escrita de antes do corte: 409 `categoria_apagada`; se só parte dela é da categoria, o resto entra e `X-Ciclo-Apagado` diz o que ficou de fora. No perfil inteiro, que é uma cópia, vale a hora em que o app leu o servidor (`lidoEm`). Aí, se a mudança é de agora e a tela é que era antiga, o aviso diz isso (`;tela` no cabeçalho). O campo que sai não é gravado vazio: fica o valor salvo. Se só sobra a data, é 409. O pedido à caixa é da categoria da ação dele. Foto e exame, que demoram a subir, são conferidos de novo no lote que grava.
4. App de antes desta versão não manda a hora: segue como era e só é barrado (409 `app_antigo`) no que traria de volta uma categoria apagada. O perfil inteiro sem `lido` também, e o peso e a altura do cadastro sem a hora ou sem `de`.

### Dono do item e o que sai (#739)

A **marca** (`cache-conferir`) diz que o aparelho ainda não sabe de quem é. Ela é uma **sessão** (entrar com passkey, código, cadastro, `/autorizar` ou Google cria uma nova, que substitui a anterior) ou só **1** (passou por `#entrar` ou `#convite`: isso nunca substitui a marca de uma sessão). Face ID de novo mantém a sessão da marca (sem nenhuma, cria uma); aceite e revisão não mexem nela. Junto há um **número de sessão** (`cache-sessao`), que só cresce: é o relógio da entrada, apagado no Sair e renascido maior. Resposta do `/api/state` pedida sob número antigo é descartada. Sem conseguir gravar a marca ou o número (armazenamento cheio), o app apaga os caches de conta e tenta de novo. A **conta confirmada** é a que o servidor disse a esta página, sem marca e sem sessão nova depois.

Como o item nasce:

| Situação da página | Dono |
|---|---|
| Há conta na tela | essa conta |
| Sem conta, sem marca, nenhuma sessão nova desde que abriu | a última conta confirmada (A sem rede continua A) |
| Sem conta, sem marca e nenhuma conta conhecida no aparelho | sem dono, 1 |
| Sem conta, com marca, nenhuma sessão nova desde que abriu | sem dono, com a marca do momento (sessão ou 1) |
| Sem conta, houve sessão nova em outra aba desde que abriu | sem dono, 1 |

Sem retenção nem sessão nova, a escrita feita com rede vai direto, mesmo sem conta conhecida: quem responde é a sessão de agora. O dono desta tabela pesa no que fica na fila.

O que acontece com cada item:

| Linha | Dono do item | Marca | Conta confirmada | Resultado |
|---|---|---|---|---|
| T1 | conta X | 1 ou sessão | (retido) | espera |
| T2 | conta X | nenhuma | X, ou nenhuma (aberto sem sinal) | sobe como X; o servidor recusa se o cookie for de outra |
| T3 | conta X | nenhuma | Y diferente de X | espera X voltar; **nunca** entra na pergunta |
| T4 | sem dono, sessão S | S | nenhuma | espera |
| T5 | sem dono, sessão S | S, confirmada agora | Y | sobe sozinho como Y |
| T6 | sem dono, sessão S | outra (sessão ou 1) | (retido) | espera |
| T7 | sem dono, sessão S que não foi a confirmada | nenhuma | Y | **pergunta** |
| T8 | sem dono, 1 | 1 ou sessão | (retido) | espera |
| T9 | sem dono, 1 | nenhuma | Y | **pergunta** |
| T10 | sem dono | qualquer | nenhuma (sem sinal, ou página de antes de uma sessão nova) | espera |
| T11 | sem dono | qualquer | administração | espera: não sobe nem pergunta |
| T12 | antigo, sem conta e sem o campo | como hoje | como hoje | retido espera; sem marca, **pergunta** (#619: não ganha dono por suposição; perfil e aparência saem da fila) |
| T13 | sem dono, 1, nascido sem marca e sem conta conhecida | nenhuma | Y | **pergunta** (nunca sobe sozinho para quem entrar) |

A **pergunta** fica logo abaixo do cabeçalho: só quantidade e tipo, nunca o conteúdo; tipos que contariam algo da saúde (dor, medidas, Chat, perfil e o que não estiver na lista comum) aparecem como "outros registros". Ela avisa que o enviado entra na conta de quem toca e que Descartar apaga de vez. Três respostas:

- **Enviar** dá aos itens a conta confirmada (passam a T2, mesma chave de envio, uma vez só).
- **Não são meus** só esconde a pergunta para essa conta, também depois de recarregar; nada sai nem é apagado. Outra conta que entrar é perguntada; registro novo sem dono volta a perguntar (só ele). O toast oferece Desfazer.
- **Descartar** apaga, em 2 toques, o que a pergunta mostrava.

Sem resposta os itens ficam guardados, sem segurar o app nem o resto da fila (a exceção é o que depende deles e também não tem conta, como a série de um treino começado sem dono); **Sair** apaga tudo. Um `PUT` sem dono cujo mesmo endereço recebeu depois um registro salvo fica marcado como coberto **pela conta que salvou**: para ela não conta, não é perguntado nem enviado; para outra conta segue valendo. Entre abas, dono, coberto e "Não são meus" se somam antes de qualquer resposta.

A retenção sai quando uma página nova lê o `/api/state`, quando o servidor diz outra conta, ou, na aba já logada que só passou por `#entrar`/`#convite` (marca 1), quando o servidor confirma a mesma conta da tela.

## Alternativas
- **Id do registro criado no aparelho em todas as tabelas:** resolve criação, não soma (água), e mexe no contrato de cada rota.
- **Reservar a chave antes e marcar depois:** se o Worker cai no meio, ninguém sabe se gravou.
- **Guardar a resposta inteira para repetir:** seria cópia de dado de saúde fora da tabela dela.
- **Background Sync do navegador:** o Safari do iPhone não tem.

## Consequências
- Um `SELECT` e uma linha a mais por registro nessas rotas; app antigo, sem o cabeçalho, segue como antes.
- `send()` devolve `null` também em 5xx e 429 (antes, erro): a tela trata como "sem sinal". Perfil e aparência seguem com o erro na própria tela.
- Foto com chave já usada: o servidor lê o arquivo de novo para conferir os bytes antes de responder "já enviado". Órfão no R2 e vaga da transcrição são da #358; itens de outra conta na fila, da #369.
- **Casca nativa:** o contrato é HTTP (cabeçalho, 422 e tabela acima) e a regra é TypeScript puro. A casca troca só o armazenamento da fila e o gancho "o app voltou" (uma função em `lib/api/fila.ts`, que passa à porta `lib/ciclo-vida` da #739).
