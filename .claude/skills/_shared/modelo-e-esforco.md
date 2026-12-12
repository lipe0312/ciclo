# Modelo e esforço por tarefa (regra das skills next-*)

O modelo e o esforço acompanham o **risco e o impacto** da tarefa, não o tamanho. **Padrão: medium.** **Teto: high** (nunca xhigh/max). Esforço alto gasta tokens de raciocínio (saída, a parte cara) em cada turno: só onde um erro é difícil de desfazer.

| Tarefa | Claude | Codex (agente em `.codex/agents/`) |
|---|---|---|
| Docs, textos, labels, rename, ajuste de CSS pontual, dados de catálogo, imagens por script | haiku · low | `implementer-leve` (`gpt-6-luna` · low) |
| Ajuste numa tela existente, bug localizado, testes extras, componente simples | sonnet · medium | `implementer` (`gpt-6.2-sol` · medium) |
| Tela nova, regra nova no `packages/core` com teste, componente compartilhado | sonnet · high | `implementer` (medium) |
| Integração entre zonas sem schema, refactor médio | opus · medium | `implementer` (medium) |
| **Migration/schema, auth, multiusuário, dados de saúde, MCP, troca de base, qualquer coisa difícil de desfazer** | **opus · high** (teto) | **`implementer-deep`** (`gpt-6.2-astra` · high) |

Regras:
1. Use o campo `Modelo sugerido` da issue quando existir; senão, a linha mais alta que a issue toca. Mas **só a parte de risco** sobe: tela e texto da mesma issue vão em agente menor.
2. **Issue mista → divida.** A parte de risco vai num agente forte; as partes simples vão em agentes menores depois, na mesma branch, em sequência (não em paralelo no mesmo arquivo). Se o risco for muito desigual, abra PRs separados (o de risco primeiro).
3. Revisores: `guarda-seguranca` sobe para **opus · high** (Codex: `guarda-seguranca-deep`) quando o diff tem migration, auth ou dados de saúde; senão sonnet · medium. `revisor-lgpd`: sonnet · medium; **opus · high** (Codex `revisor-lgpd-deep`) com dado de saúde ou transferência internacional, inclusive por operador já existente (gatilhos: `docs/agentes/orquestrador.md`). `ui-reviewer`: sonnet · medium no Claude, **low** no Codex (é shell + imagem).
4. Claude: passe `model` e `effort` explícitos no `Agent` e escreva no chat `▶ #N · <modelo> <esforço> · motivo em 3 palavras`. Codex: o esforço **está no arquivo do agente e vence o do spawn**, então escolha o agente certo (`-deep`, `-leve`); escreva a mesma linha `▶`.
5. Agente que parou (limite, erro): **retome o mesmo** (Claude `SendMessage`, Codex `resume_agent`/`send_input`) em vez de criar outro; o trabalho fica no worktree.
6. Os agentes do Codex são **gerados** de `.claude/agents/*.md`: mude o papel lá e rode `npm run agentes:sync`.
