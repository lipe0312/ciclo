# Agentes: Claude Code e Codex no mesmo repositório

Objetivo: o mesmo fluxo (`next-task-full`, `next-wave`) nos dois, gastando pouco. Regras do código: `AGENTS.md` (o `CLAUDE.md` só o importa). Regras do orquestrador (economia, vocabulário, sandbox): `docs/agentes/orquestrador.md`, lido só pelas skills `next-*`.

## Mapa
| O quê | Claude Code | Codex CLI |
|---|---|---|
| Regras | `CLAUDE.md` → `@AGENTS.md` | `AGENTS.md` |
| Skills (`next-issue`, `next-task-full`, `next-wave`, `reuniao`) | `.claude/skills/` | `.agents/skills/` = **links simbólicos** para os mesmos arquivos |
| Papéis | `.claude/agents/*.md` (**fonte**) | `.codex/agents/*.toml` (**gerado**: `npm run agentes:sync`) |
| Config | `.claude/settings*.json` | `.codex/config.toml` (só com o projeto confiável) |
| Contexto do subagente | `omitClaudeMd: true` + cartão | cartão (preâmbulo curto no TOML) |

`npm run check` roda `agentes:check`: falha se `.codex/agents/` ficou velho ou se um link de skill quebrou. Os skills de treinador (`dor`, `hoje`, `revisao`…) são do Claude via MCP e não vão ao Codex.

## Como o contexto ficou curto
- **Cartões** (`docs/agentes/cartao-*.md`, ~1,5 KB cada) resumem `DESIGN.md` e `03-seguranca.md` (26 KB juntos). O brief cita só os da zona; o detalhe de uma linha vem por `rtk grep -n`.
- No Claude, subagente carrega por padrão o `CLAUDE.md` inteiro (e o git status); `omitClaudeMd: true` corta isso, e o papel já traz o essencial. O checklist de segurança existe **uma vez** (cartão).
- Achar código: `graphify query "<símbolo>"` (grafo local, AST, sem LLM) antes de varrer pastas. `graphify update .` regenera em segundos; `graphify-out/` fica fora do git.

## Esforço e modelo
Padrão `medium`; `high` só em migration, auth, multiusuário, saúde ou base. No Codex o esforço do **arquivo do agente vence o do spawn**, então há um agente por nível: `implementer` (medium), `implementer-deep` (`gpt-6.2-astra` high), `implementer-leve` (`gpt-6-luna` low), `guarda-seguranca` (medium), `guarda-seguranca-deep` (astra high), `revisor-lgpd` (medium), `revisor-lgpd-deep` (astra high), `ui-reviewer` (low). Tabela completa: `.claude/skills/_shared/modelo-e-esforco.md`. O `gpt-6.2-sol` nasce em `low`; subir o padrão global para `high` multiplica o raciocínio (saída) de todo turno.

## Quem lê o quê
| Papel | Lê ao começar | Esforço (Codex) | Devolve |
|---|---|---|---|
| Orquestrador (você + skill `next-*`) | `AGENTS.md`, a skill e `orquestrador.md` | medium | bloco ≤ 9 linhas + a pergunta de merge |
| `implementer` | o papel (1,9 KB) + o brief + o cartão da zona (1–2 KB) | medium | relatório ≤ 25 linhas |
| `implementer-deep` | idem, em migration, auth, multiusuário ou saúde | high (astra) | idem |
| `implementer-leve` | idem, em texto, CSS pontual, catálogo | low (luna) | idem |
| `guarda-seguranca[-deep]` | o papel + `git diff` + `cartao-seguranca.md` | medium / high | achados `arquivo:linha`, `[bloqueante]` ou `[follow-up]` |
| `revisor-lgpd[-deep]` | o papel + `git diff` (ou o documento) + `revisor-lgpd-checklist.md`; só nos gatilhos de `orquestrador.md` | medium / high | achados `bloqueante \| atenção \| ok` com artigo e URL; não é parecer |
| `ui-reviewer` | o papel + `cartao-tela.md` + screenshots | low | ≤ 15 linhas |
| revisor cruzado (`scripts/revisao-cruzada.mjs`) | `cartao-seguranca.md` + `cartao-auditoria.md` inline + `git diff` | medium (high com `--risco`) | ≤ 12 linhas, `Veredito:`; `INDISPONIVEL` não barra |

**Revisão dupla:** todo diff de frente é revisado por dois provedores na mesma rodada (o guarda do orquestrador e o cruzado do outro). Regra, triagem e o que fazer quando o outro provedor está fora: `.claude/skills/_shared/revisao-dupla.md`.

Uma tarefa pequena lê ~6 KB (papel + brief + um cartão), contra ~26 KB antes (`CLAUDE.md` + `DESIGN.md` + `03-seguranca.md`). Se o cartão não bastar, o agente consulta **uma seção** (`rtk grep -n`) e, se o brief estiver incompleto, devolve `STATUS: BLOQUEIO` em vez de ler o repositório inteiro.

## Medidas (2026-11-29, Codex 0.172, `codex debug prompt-input oi` neste repositório, sem chamar o modelo)
| | Bytes | Observação |
|---|---|---|
| Antes | 87.498 | 25 skills/apps no prompt (Gmail, Agenda, PDF…); o `AGENTS.md` do Codex era só `@…/RTK.md`, que o Codex **não expande** (RTK inativo, regras do projeto não lidas) |
| Orquestrador, depois | 79.161 | 5 skills; já inclui o `AGENTS.md` do projeto (2,7 KB: regras + RTK + graphify) |
| Subagente, depois | ~77.700 | sem lista de skills, apps, plugins nem memória (`[features]`/`[skills]` nos TOML) |

O resto do prompt (~56 KB) é o sistema e as ferramentas do próprio Codex, que não dá para cortar. O ganho grande vem de esforço e de ciclos de revisão/gate, e não se mede offline: compare `/status` e `rtk gain` antes e depois. Todo relatório final traz `Custo: <ciclos de revisão> · <reruns de gate> · <agentes>`.

**Nada foi apagado.** Skills e apps do Codex (PDF, planilha, Gmail, Agenda, navegador…) só ficam fora do prompt-base **deste projeto**; `npm run codex:full` abre o Codex com tudo ligado quando precisar.

Verificado: os 6 agentes aparecem na definição de `spawn_agent` com modelo e esforço travados; a confiança do projeto é herdada do repositório principal. **Não verificado ao vivo:** um `spawn_agent` real (a cota do Codex acabou).

Graphify (`graphify benchmark`, 6.142 nós): "10,9× menos tokens por consulta". A base é ler o corpus inteiro, então é otimista; a consulta `montarPerfilApp` achou `cadastro.ts:129` e `perfil.ts:421` de uma vez.

## Navegador (o "Claude in Chrome" do Codex)
1. **Conferir tela (`ui-reviewer`)**: Chrome headless por shell (`--screenshot`) + abrir o PNG. Zero ferramenta de navegador no contexto: o mais barato, e é o padrão.
2. **E2E**: `scripts/e2e-cenario.mjs` (já no `npm run gate`).
3. **Interativo, com o seu Chrome logado**: plugin `browser` do Codex (`npm run codex:full`; a config do projeto o tira do prompt-base) ou `chrome-devtools-mcp --autoConnect`. Para muitos passos, o Playwright CLI grava o snapshot em disco em vez de despejá-lo no contexto (relatos de terceiros: ~27 mil vs ~114 mil tokens em 10 passos; números de fornecedor, confirme no seu caso). Nada disso entra no repositório (sem dependência nova).

## Mexendo nisto
- Mudou um papel: edite `.claude/agents/<x>.md` e rode `npm run agentes:sync`. Campos extras no frontmatter (`codex`, `codex_variants`) o Claude ignora.
- Config do Codex só vale com o projeto marcado como confiável (`/trust` ou `[projects."<caminho>"] trust_level = "trusted"` no `~/.codex/config.toml`).
- Pendência: o `~/.codex/AGENTS.md` global continua só com `@…/RTK.md` (sem efeito); a regra do RTK já está no `AGENTS.md` do projeto.
- O e2e roda na CI do PR; localmente só o roteiro da área (`npm run e2e:<nome>`).

## Fontes
Subagentes e `[agents]`: developers.openai.com/codex/subagents · Skills: developers.openai.com/codex/skills · Config avançada e perfis: developers.openai.com/codex/config-advanced · AGENTS.md: developers.openai.com/codex/agent-configuration/agents-md · Subagentes do Claude Code: code.claude.com/docs/en/sub-agents.

## Skills de terceiros (vendorizadas em `.claude/skills/`)
- `security-audit` (Cloudflare, MIT, commit `b76cf16`): auditoria geral e caça a bugs de segurança do repositório inteiro, em fases com verificador independente. Complementa o `guarda-seguranca` (que olha só o diff do PR). Uso: "faça uma auditoria de segurança deste código". Relatório sai fora do repo; não testa endpoint em produção. O `deps/scan-deps.cjs` só usa rede (OSV, registries) com `--yes`.
- `impeccable` (pbakaus, Apache-2.0, v4.13.8, commit `d5d8b75`): revisão final de design UX/UI quando a issue mexe em tela (`/impeccable audit` ou `critique`), depois do `ui-reviewer`. Instalada sem o hook de projeto do instalador. O launcher baixa o motor do GitHub Releases na 1ª vez, conferido pelo sha256 de `scripts/engine-checksums.txt`. O nosso `docs/DESIGN.md` continua sendo a fonte dos tokens.

Limite: `sandbox_mode`/`approval_policy` nos TOML dos revisores são a intenção declarada; o Codex pode fazer o subagente herdar o sandbox da sessão pai e ignorá-los (não verificado ao vivo). A garantia real vem do `tools` do Claude Code e da sessão pai em read-only.
- Sugestão (#597, não aplicada): o `revisor-lgpd` em modo documento tem `Read` amplo; para limitá-lo, `permissions.deny` em `.claude/settings.json` com `Read(./.dev.vars)`, `Read(./.mcp.json)`, `Read(./**/.wrangler/**)` e `Read(./.env*)`.
