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

**Dono do item quando não se sabe quem está no aparelho (#739).** Passou por entrar ou cadastro, ou nasceu sessão, e o servidor ainda não disse a conta: nada da fila sai e a última conta aberta não vira dona de registro novo. O item feito nesse intervalo sem conta na tela nasce sem dono e ganha a conta que o servidor confirmar, desde que sob a mesma sessão nova. Se só houve passagem por entrar, ou outro login depois, ele fica como "não foi salvo", sem envio nem descarte, até o Sair. A administração não faz essa confirmação (não tem treino) e segue como antes.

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
