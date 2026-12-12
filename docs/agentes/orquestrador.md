# Orquestrador: economia, vocabulário e sandbox

Lido pelas skills `next-*` (não vai para o prompt dos subagentes). Regras do código: `AGENTS.md`.

## Economia
1. **Orquestrador não codifica nem depura**: delega, recebe o relatório (≤ 25 linhas) e decide. Não lê código.
2. **Subagente lê só o cartão do papel** (`docs/agentes/cartao-*.md`) e a seção exata de doc que precisar (`rtk grep -n`, `sed -n a,bp`). Nunca `CLAUDE.md`, `AGENTS.md` nem doc inteiro.
3. **Esforço padrão `medium`.** `high` só em migration, auth, multiusuário, dado de saúde ou base compartilhada; `low` em texto, CSS pontual e conferência. Tabela: `.claude/skills/_shared/modelo-e-esforco.md`.
4. **Uma rodada de revisão, com dois provedores** (`.claude/skills/_shared/revisao-dupla.md`): o guarda do mesmo provedor e o revisor cruzado (`scripts/revisao-cruzada.mjs`) rodam juntos; cruzado indisponível não barra. Bloqueante (itens 1–7 do cartão de segurança, "Quebrado" da tela, A/B/C do cartão de auditoria com cenário concreto) → corrige no mesmo agente. O resto vira issue de acompanhamento (`gh issue create`), não entra no PR. Dois ciclos sem verde → pergunte ao dono.
5. **Não repita suíte.** e2e falhou? Rode só o roteiro (`npm run e2e:<nome>`); teste instável, isolado (`node --test --test-name-pattern`). Nunca a suíte inteira "para ver".
6. **Retome, não recrie**: devolva o achado ao mesmo subagente.
7. **Issue com partes de risco diferentes** (ex.: gravação de dados + tela + ilustração): proponha PRs separados, o de risco primeiro.
8. Todo relatório final termina com `Custo: <ciclos de revisão> · <reruns de gate> · <agentes: papel:esforço>`.

## Revisão jurídica (`revisor-lgpd`)
Roda **na mesma rodada** do `guarda-seguranca` (regra 4) quando o diff toca qualquer um destes: tabela `consent` ou aceite; medição de uso (eventos, analytics, `localStorage`/cookie novo); exportar ou apagar conta; texto legal (`docs/legal/`, `apps/web/src/screens/legal/`, termos, política, aviso de saúde); **serviço externo novo** (operador: provedor de IA, e-mail, analytics, fetch para domínio novo) ou **transferência internacional**, inclusive de operador já existente (dado novo ou finalidade nova indo para fora do Brasil); **dado de saúde novo** (campo, tabela, prompt ou tela de dor, exame, peso, comida); texto de interface com termo regulado (treino, exame, "prescrição"). Variante `-deep` (opus · high / Codex `revisor-lgpd-deep`) com dado de saúde ou transferência internacional.
- Entrada: `git diff origin/main...HEAD` + `docs/agentes/revisor-lgpd-checklist.md`. **Modo documento**: o brief cita o arquivo (ex.: `docs/legal/termos.md`) e ele devolve cláusula a cláusula.
- `bloqueante` volta ao mesmo implementer; `atenção` entra no PR (seção "Revisão jurídica") e, se pedir ação, vira issue `[follow-up]`. A saída (≤ 12 achados) vai no relatório do PR ao lado do guarda, com a linha `Revisão automatizada, não substitui advogado`.
- Não instale `otto` nem skill de terceiro com hook: o revisor é só este agente.

## Vocabulário: Claude Code → Codex
| Nos arquivos de `.claude/` | No Codex |
|---|---|
| `/next-task-full #N` | `$next-task-full #N` (skill em `.agents/skills/`, é o mesmo arquivo) |
| `Agent(implementer, model, effort)` | `spawn_agent` com o agente `implementer`, `implementer-deep` ou `implementer-leve` (`.codex/agents/`). O esforço vem do arquivo do agente e vence o do spawn |
| `SendMessage impl-N` | `send_input` ao mesmo agente (`resume_agent` se parou) |
| `AskUserQuestion` | pergunta no chat, até 3 opções, a recomendada primeiro |
| sonnet · medium / opus · high / haiku · low | `gpt-6.2-sol` · medium / `gpt-6.2-astra` · high / `gpt-6-luna` · low |
| Atribuição do sistema | `Co-Authored-By: <seu modelo> <noreply do provedor>`; PR com a sua linha "Generated with" |

## Sandbox do Codex
Skills e apps que o Ciclo não usa (PDF, planilha, Gmail, Agenda, navegador do Codex…) **não foram apagados**: ficam fora do prompt-base. Precisa de um? Peça ao dono para abrir `npm run codex:full` (liga tudo de volta nessa sessão).

Escrita só no workspace: aponte caches e perfil do Chrome para `/tmp`, p.ex. `CI=true CHROME_PATH=<chromium> XDG_CONFIG_HOME=/tmp/ciclo-config npm_config_cache=/tmp/ciclo-npm WRANGLER_SEND_METRICS=false npm run gate` (receita usada na #185).
