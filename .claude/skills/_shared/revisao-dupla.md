# Revisão dupla: dois provedores em toda frente (regra das skills next-*)

Todo diff de frente passa por **dois revisores de provedores diferentes** na **mesma rodada**:

| Revisor | Quem | O que olha |
|---|---|---|
| **Mesmo provedor** (obrigatório, como sempre) | Claude: `guarda-seguranca[-deep]` (+ `ui-reviewer` se há tela) · Codex: os mesmos agentes em `.codex/agents/` | `cartao-seguranca.md` (+ `cartao-tela.md`) |
| **Cruzado** (outro provedor) | `node scripts/revisao-cruzada.mjs` (Claude orquestra → Codex revisa; Codex orquestra → Claude revisa) | `cartao-seguranca.md` **+** `cartao-auditoria.md`: critério não cumprido, bug de corretude, teste que não prova, bordas, simplificação, custo |

## Quando
- **Sempre que o implementer foi sonnet, haiku ou o Codex medium/low** (`implementer`, `implementer-leve`): obrigatória.
- Implementer opus/`-deep`: também roda, com `--risco` (o cruzado sobe para high).
- Não roda em PR só de docs/texto feito por haiku-low **se** o diff não toca código (`git diff --stat` só com `.md`); anote "Revisão cruzada: só docs".

## Como (o orquestrador, depois do `npm run check` verde e do commit)
```bash
node scripts/revisao-cruzada.mjs --wt <wt> --issue N [--risco] > /tmp/ciclo-N-cruzada.log 2>&1   # em background, junto do guarda
head -1 /tmp/ciclo-N-cruzada.log     # REVISAO_CRUZADA: OK | INDISPONIVEL | SEM_DIFF
```
`--risco` quando o diff tem migration, auth, multiusuário ou dado de saúde (a mesma regra que sobe o guarda para `-deep`). No Codex, o script detecta o ambiente e chama o `claude -p` em modo só leitura.

## Nunca barra o fluxo
O script sai com 0 e imprime `INDISPONIVEL motivo=<nao-instalado|login|cota|rede|tempo-esgotado|modelo|desligada|…>` quando o outro provedor não responde (sem conta, sem cota, fora do ar). Aí:
- siga com a revisão do mesmo provedor, que continua obrigatória;
- escreva no PR `Revisão cruzada: indisponível (<motivo>)` e na linha `Custo:`;
- não tente de novo na mesma frente; avise o dono uma vez no portão se o motivo for `login` ou `cota`.
Para desligar de propósito: `CICLO_REVISAO_CRUZADA=off`.

## Triagem (o orquestrador decide, sem ler código)
1. Junte os achados dos dois revisores numa lista só; achado repetido conta uma vez.
2. **Bloqueante** = item 1–7 do cartão de segurança, "Quebrado" da tela, ou A/B/C do cartão de auditoria **com cenário concreto**. O cruzado costuma marcar demais: confira se o cenário contradiz a issue (ex.: a issue pede o comportamento apontado) antes de devolver. Na dúvida, devolva ao implementer com a pergunta "procede? se sim, corrija".
3. Bloqueantes dos dois revisores vão ao **mesmo** implementer numa mensagem só (`SendMessage impl-N` / `send_input`). O resto vira **uma** issue de acompanhamento por frente.
4. Depois da correção, não rode a dupla de novo: reconfira só o que foi bloqueante (o `ui-reviewer` curto, ou o teste novo no check). Dois ciclos sem verde → pergunte ao dono.

## No PR e no portão
- PR: `**Revisão:** <mesmo provedor> · cruzada <provedor> (<OK, N bloqueantes, M corrigidos> | indisponível (<motivo>))`.
- `Custo:` ganha `cruzada:<provedor>:<esforço>` ou `cruzada:indisponível`.
