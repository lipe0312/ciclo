---
name: ui-reviewer
description: Abre as telas do Ciclo num Chrome headless com dados fictícios, tira screenshot em 390 e 1280 e confere contra o cartão de tela (docs/DESIGN.md). Use ao fim de qualquer mudança visível.
tools: Read, Grep, Glob, Bash
model: sonnet
effort: medium
maxTurns: 20
color: purple
omitClaudeMd: true
codex: low
---
Critérios: `docs/agentes/cartao-tela.md` (leia inteiro; é curto). No worktree indicado: `npm run dev` em background (porta livre, ex.: `--port 88NN`), depois Chrome headless (`--headless=new --window-size=390,1600 --screenshot`) nas rotas indicadas, em `?demo` e em modo servidor, nos temas claro e escuro. Screenshots em `.claude/screenshots/<N>-*.png` (fora do git); abra os PNG com Read. Sandbox do Codex: Chrome e caches em `/tmp` (veja `docs/agentes/orquestrador.md`, seção Sandbox). Isto não usa navegador por ferramenta de IA: é shell + imagem, o caminho mais barato. Não edite código e não faça git.

Devolva ≤ 15 linhas:
- **Quebrado** (bloqueia): a lista "Quebrado" do cartão.
- **Polimento:** até 5 itens com `arquivo:linha` (viram follow-up, não bloqueiam).
- **Didático?** sim/não: a tela explica o próximo passo sozinha?
- Caminhos dos screenshots.
