# Agentes: Claude Code e Codex no mesmo repositório

Objetivo: o mesmo fluxo (`next-task-full`, `next-wave`) nos dois, gastando pouco. Regras comuns: `AGENTS.md` (o `CLAUDE.md` só o importa).

## Mapa
| O quê | Claude Code | Codex CLI |
|---|---|---|
| Regras | `CLAUDE.md` → `@AGENTS.md` | `AGENTS.md` |
| Skills (`next-issue`, `next-task-full`, `next-wave`) | `.claude/skills/` | `.agents/skills/` = **links simbólicos** para os mesmos arquivos |
| Papéis | `.claude/agents/*.md` (**fonte**) | `.codex/agents/*.toml` (**gerado**: `npm run agentes:sync`) |
| Config | `.claude/settings*.json` | `.codex/config.toml` (só com o projeto confiável) |
| Contexto do subagente | `omitClaudeMd: true` + cartão | cartão (preâmbulo curto no TOML) |

`npm run check` roda `agentes:check`: falha se `.codex/agents/` ficou velho ou se um link de skill quebrou. Os skills de treinador (`dor`, `hoje`, `revisao`…) são do Claude via MCP e não vão ao Codex.

## Como o contexto ficou curto
- **Cartões** (`docs/agentes/cartao-*.md`, ~1,5 KB cada) resumem `DESIGN.md` e `03-seguranca.md` (26 KB juntos). O brief cita só os da zona; o detalhe de uma linha vem por `rtk grep -n`.
- No Claude, subagente carrega por padrão o `CLAUDE.md` inteiro (e o git status); `omitClaudeMd: true` corta isso, e o papel já traz o essencial. O checklist de segurança existe **uma vez** (cartão).
- Achar código: `graphify query "<símbolo>"` (grafo local, AST, sem LLM) antes de varrer pastas. `graphify update .` regenera em segundos; `graphify-out/` fica fora do git.

## Esforço e modelo
Padrão `medium`; `high` só em migration, auth, multiusuário, saúde ou base. No Codex o esforço do **arquivo do agente vence o do spawn**, então há um agente por nível: `implementer` (medium), `implementer-deep` (`gpt-6.2-astra` high), `implementer-leve` (`gpt-6-luna` low), `guarda-seguranca` (medium), `guarda-seguranca-deep` (astra high), `ui-reviewer` (low). Tabela completa: `.claude/skills/_shared/modelo-e-esforco.md`. O `gpt-6.2-sol` nasce em `low`; subir o padrão global para `high` multiplica o raciocínio (saída) de todo turno.

## Medidas (2026-11-29, Codex 0.172, `codex debug prompt-input "oi"` neste repositório, sem chamar o modelo)
| | Bytes | Observação |
|---|---|---|
| Antes | 87.498 | 25 skills/apps no prompt (Gmail, Agenda, PDF, apresentações…); `AGENTS.md` do Codex era só `@…/RTK.md`, que o Codex **não expande** (RTK inativo, regras do projeto não lidas) |
| Depois | 81.267 | 5 skills; já inclui o `AGENTS.md` do projeto (+4,9 KB: regras + RTK + economia). Sem ele seriam ~76,4 KB |

Isso é só o prompt-base (cacheado após o 1º turno). O ganho maior vem de esforço e de ciclos, e não se mede offline: compare `/status` do Codex e `rtk gain` antes e depois. Todo relatório final traz `Custo: <ciclos de revisão> · <reruns de gate> · <agentes>` para acompanhar.

Graphify (`graphify benchmark`, 6.142 nós): "10,9× menos tokens por consulta". A base é ler o corpus inteiro, então é otimista; o ganho real vs. `grep` é menor, mas a consulta `montarPerfilApp` achou `cadastro.ts:129` e `perfil.ts:421` de uma vez.

## Navegador (o "Claude in Chrome" do Codex)
1. **Conferir tela (`ui-reviewer`)**: Chrome headless por shell (`--screenshot`) + abrir o PNG. Zero ferramenta de navegador no contexto: o mais barato, e é o padrão.
2. **E2E**: `scripts/e2e-cenario.mjs` (já no `npm run gate`).
3. **Interativo, com o seu Chrome logado**: plugin `browser` do Codex (liga com `codex -c features.plugins=true`; a config do projeto o desliga para não pesar todo turno) ou `chrome-devtools-mcp --autoConnect`. Para muitos passos, o Playwright CLI grava o snapshot em disco em vez de despejá-lo no contexto (relatos de terceiros: ~27 mil vs ~114 mil tokens em 10 passos; números de fornecedor, confirme no seu caso). Nada disso entra no repositório (sem dependência nova).

## Mexendo nisto
- Mudou um papel: edite `.claude/agents/<x>.md` e rode `npm run agentes:sync`. Campos extras no frontmatter (`codex`, `codex_variants`) o Claude ignora.
- Config do Codex só vale com o projeto marcado como confiável (`/trust` ou `[projects."<caminho>"] trust_level = "trusted"` no `~/.codex/config.toml`).
- Pendência: o `~/.codex/AGENTS.md` global continua só com `@…/RTK.md` (sem efeito); a regra do RTK já está no `AGENTS.md` do projeto.

## Fontes
Subagentes e `[agents]`: developers.openai.com/codex/subagents · Skills: developers.openai.com/codex/skills · Config avançada e perfis: developers.openai.com/codex/config-advanced · AGENTS.md: developers.openai.com/codex/agent-configuration/agents-md · Subagentes do Claude Code: code.claude.com/docs/en/sub-agents.
