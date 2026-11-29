# Modelo de issue do Ciclo (o mesmo das S-xx, H-xx, F-xx)

**Título:** `<PREFIXO>-<NN> · <o que muda, na língua do dono>`. Prefixo pela frente: `S` segurança, `L` LGPD, `H` homologação, `F` funcionalidade/bug, `D` design. Continue a numeração existente (`gh issue list --search "S-" …`). Acompanhamento de outra issue: sufixo `b` (`S-03b`).

**Rótulos:** `fase-N` · `zona:<nome>` (uma só) · e, se valer: `schema` (migration) · `decisao` (pergunta no corpo) · `manual` (só o dono faz) · `bug` · `piloto`.

**Corpo:**
```markdown
**Fase N · <nome>** · zona `<zona>` (`caminho/arquivo.ts`, `outro/` novo) · Modelo sugerido: <haiku-low|sonnet-medium|sonnet-high|opus-medium|opus-high> (revisão `guarda-seguranca[-deep]`[, `ui-reviewer`])
Depende de: #N, #M   (ou "—")
Origem: reunião de AAAA-MM-DD (R1, R4). Épico: #N (se houver)

## Por quê
O problema e o objetivo, ligados ao produto (braços/ombros, semana flexível, piloto). 2 a 4 frases.

## Como é hoje
- Comportamento atual, com `arquivo:linha` quando o estudo achou.

## O que entra
1. **Item testável.** Detalhe suficiente para um agente sem a ata: regra, tela, rota, dado.
2. …

## Fora do escopo
- O que fica para outra issue (cite o número) e o que não fazer.

## Decisão (só com rótulo `decisao`)
Pergunta · opções · **recomendação** e por quê.

## Testes
- Teste no `packages/core/test` antes da regra; e2e da área se toca fluxo; canário de dado pessoal se toca entrada/saída.

## Critérios de aceite
- [ ] Verificável pelo dono, um por linha.
```

**Checklist antes de criar:** autossuficiente (sem "ver a ata") · sem dado pessoal · uma zona · dependências com número real · cada R citado em `Origem` aparece em "O que entra" ou "Fora do escopo".
