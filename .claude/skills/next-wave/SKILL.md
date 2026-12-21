---
name: next-wave
description: Roda a próxima onda do backlog do Ciclo num comando — até 6 issues no Claude Code (3 no Codex) (zonas diferentes) em paralelo, um implementer por issue em worktree próprio, PR verde de cada, pergunta o merge de cada no fim, faz o squash e deixa a main local limpa. Use para "/next-wave", "roda a próxima onda", "roda em paralelo".
---
Orquestra até **6 frentes no Claude Code** e até **3 no Codex** (= `agents.max_concurrent_threads_per_session`). No Claude: **no máximo 2 frentes opus por onda**, o resto sonnet; nunca duas frentes na mesma zona tocando os mesmos arquivos (itens dependentes da mesma zona viram uma frente só, em sequência, num worktree). Cada frente segue os passos 3–8 da `next-task-full` com estas diferenças, inclusive a economia de `docs/agentes/orquestrador.md` (leia-o antes) (cartões no brief, uma rodada de revisão, gate uma vez por frente). O orquestrador não lê código.

## Entrada
`/next-wave [--frentes N] [#a #b #c]`. Sem ids: a onda 1 da `next-issue`.

## Paradas (só estas)
1. **Decisões** das issues `decisao` da onda: uma AskUserQuestion, uma pergunta por issue (a recomendada primeiro, mais `Tirar da onda`). Registre na issue.
2. **Bloqueio** de uma frente: pergunte só dela; as outras seguem.
3. **Portão final:** uma AskUserQuestion com uma pergunta de merge por frente.
4. **Próxima onda?**

## Disparo
- `SUJO_INICIAL` = `git status --porcelain` da pasta principal (nunca apague o que já estava lá).
- `node scripts/revisao-cruzada.mjs --check` uma vez: diz se o revisor do outro provedor responde nesta onda (só conferência, sem chamar o modelo).
- Para cada frente: rótulo `in-progress`, `git worktree add .claude/worktrees/feat-N -b <tipo>/N-<slug> origin/main`, `npm ci` + `npm run setup` dentro dele.
- O brief de cada frente acrescenta:
  ```text
  Paralelo: outras frentes rodam agora. Seu worktree é <abs>. Todo Bash começa com `cd <abs> && …`; Read/Edit/Write só dentro dele.
  Não toque: zonas <das outras> e as pastas delas; arquivos comuns só no trecho do seu item.
  ```
- Claude: chame todos os `Agent` (implementer, `name: impl-N`) **numa única mensagem**, em background, com `model` e `effort` de cada frente conforme `.claude/skills/_shared/modelo-e-esforco.md` (teto opus-high; frente mista vira agentes em sequência por nível).
- Codex: um `spawn_agent` por frente **na mesma resposta**, com o agente do nível (`implementer`, `implementer-deep` ou `implementer-leve`; o esforço está no arquivo do agente), e `wait_agent` nos que faltam. Cada frente que volta é tratada na hora; os revisores (`guarda-seguranca[-deep]`, `ui-reviewer`, `revisor-lgpd[-deep]` nos gatilhos de `orquestrador.md`) só abrem depois do implementer da própria frente.
- No chat: uma linha por frente (`▶ #24 semana · opus high · feat-24 · migration · revisão: guarda-deep + codex high`).

## Cada frente que volta (sem esperar as outras)
1. Pasta principal ainda igual a `SUJO_INICIAL`? Se não → ⛔ (um agente escreveu fora).
2. Commits, gate, **revisão dupla** (guarda + `ui-reviewer` se há tela + `node scripts/revisao-cruzada.mjs --wt <wt> --issue N [--risco]` em background (`--risco` na mesma regra do guarda `-deep`), regra em `.claude/skills/_shared/revisao-dupla.md`) e PR como na `next-task-full` (passos 5 e 6), sempre com `git -C <wt>` / `cd <wt> &&`. Cruzada `INDISPONIVEL` não segura a frente.
3. Uma linha: `✅ #24 · PR #40 · gate verde`.

## Portão e merge
- Um bloco ≤ 8 linhas por frente (o que passa a ver, como conferir, riscos, gate, escolhas, `Custo:`), depois a AskUserQuestion.
- Merge um por vez, a de menor número primeiro.
- Conflito → `cd <wt> && git merge --no-edit origin/main`, gate, push (sem `--force`), merge de novo. Se não resolver sozinho → `SendMessage impl-N` com os arquivos.
- Limpeza de cada frente (passo 8 da `next-task-full`). No fim: `git switch main && git pull --ff-only`, nenhum worktree ou branch seu sobrando.

## Saída (≤ 10 linhas)
- Na main: os ids e hashes de cada frente.
- Manuais pendentes.
- Próxima onda.

Se nada estiver livre, diga o que destrava, nesta ordem: issue manual, PR aberto, decisão pendente.
