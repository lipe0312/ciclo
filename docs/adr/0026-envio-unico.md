# ADR-0026 · Envio único: chave por registro e fila que não perde nem duplica

**Status:** proposto (issue #740) · **Data:** 2026-12-26

## Contexto
A pessoa registra série e refeição na academia, com sinal ruim, e o iPhone mata o app em segundo plano. A fila offline já existia, mas descartava o item em 5xx, 429 e 401, um pedido sem resposta não tinha prazo, e a resposta perdida depois de o servidor gravar virava registro duplicado.

## Decisão
1. **Chave por registro.** O aparelho cria um número aleatório com o registro e o manda em `X-Ciclo-Envio`, o mesmo em todo reenvio. Foto: a chave sai do conteúdo e do destino, então vale também se a pessoa escolher o arquivo de novo.
2. **A chave entra no mesmo lote da escrita** (tabela `envio_unico`, chave primária conta + chave). Ou ficam as duas, ou nenhuma: não há estado "em andamento" para limpar. Reenvio devolve `{ok, repetido, id}` sem gravar. Mesma chave com outro conteúdo: 422 `chave_reusada`.
3. **Só nas rotas que criam ou somam** (`ROTAS_COM_CHAVE`, no core): comida, água, cardio, dor, pedido ao Chat, refeição salva, edição do treino, memória e mídia. Série, sessão, check-in, perfil e as outras já gravam por id, dia ou estado. Um teste lê as chamadas do app: rota nova na fila tem de decidir.
4. **Sem o corpo.** Guarda só o SHA-256 (chave + rota + corpo), o id criado e a hora. Sai no export (id e hora) e na exclusão da conta.
5. **Validade de 30 dias.** O cron de hora em hora apaga as vencidas. Item parado no aparelho por mais tempo só sai se a pessoa tocar em "tentar de novo", porque o servidor já não o reconheceria.
6. **Fila** (regra pura em `core/envio-unico.ts`): o registro vai para o aparelho **antes** de sair. Sai da fila só com sucesso ou recusa definitiva.

| Resposta | O que a fila faz |
|---|---|
| Rede, prazo vencido, 408, 5xx | Guarda e tenta de novo: 2 s dobrando até 5 min; depois de 8 falhas do servidor, espera a rede, o app voltar ou o toque |
| 429 | Guarda e respeita o `Retry-After` |
| 401, 423, aceite pendente, outra conta | Guarda até a conta resolver, sem ficar perguntando |
| Outros 4xx | Avisa com o motivo e marca "não foi salva · tentar de novo"; insistiu e foi recusado de novo, sai com aviso |

Quem depende de um item parado espera atrás dele (série atrás da sessão); os independentes seguem.

## Alternativas
- **Id do registro criado no aparelho em todas as tabelas:** resolve criação, não soma (água), e mexe no contrato de cada rota.
- **Reservar a chave antes e marcar depois:** se o Worker cai no meio, ninguém sabe se gravou.
- **Guardar a resposta inteira para repetir:** seria cópia de dado de saúde fora da tabela dela.
- **Background Sync do navegador:** o Safari do iPhone não tem.

## Consequências
- Um `SELECT` e uma linha a mais por registro nessas rotas; app antigo, sem o cabeçalho, segue como antes.
- `send()` devolve `null` também em 5xx e 429 (antes, erro): a tela trata como "sem sinal". Perfil e aparência seguem com o erro na própria tela.
- Foto: a conferência usa tipo, tamanho e destino, não os bytes (a chave já nasce deles). Órfão no R2 e vaga da transcrição são da #358; itens de outra conta na fila, da #369.
- **Casca nativa:** o contrato é HTTP (cabeçalho, 422 e tabela acima) e a regra é TypeScript puro. A casca troca só o armazenamento da fila e o gancho "o app voltou" (uma função em `lib/api/fila.ts`, que passa à porta `lib/ciclo-vida` da #739).
