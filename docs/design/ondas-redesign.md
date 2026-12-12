# Ondas do redesign Myko Health

Registro oficial do que rodou. O orquestrador atualiza no fim de **cada** onda (no PR da última frente ou num commit de docs próprio). Se o contexto encher, a sessão continua daqui.

Fontes de design (a mais nova vence): `docs/design/decisao-comida.md` → `docs/design/decisao-componentes.md` → `docs/design/decisao-identidade.md` + `docs/DESIGN.md`. O brief de cada frente cita só as seções da issue.

Regras: até 6 frentes por onda, no máximo 2 opus (o resto sonnet); zonas sem arquivo em comum; merge só com "aprovado merge" do dono, um por vez, menor número primeiro.

## Plano

| Onda | Opus (pesadas) | Sonnet (leves) |
|---|---|---|
| 1 | — (#410 e #397 dependiam de #383/#396: foram para a onda 2) | core #396 → #414 → #415 · #416 · #413 · #383 (puxada) · LGPD #218 |
| 2 | #410 temas no app.css · #397 preferência por conta (migration) | #407 fontes → #408 marca · #403 Dica + Lucide · LGPD #373 (#406, #405 e #404 dependem de #401/#402/#419: onda 3+) |
| 3 | #401 motion Onda · #402 sheet | #400 níveis gráficos · #399 pílula · #398 tela de tema · #409 revisor de tela |
| 4 | #418 menu retrátil + grade · #419 gráficos | #417 10 dicas · treino em sequência #420 → #421 → #422 |
| 5 | #423 mapa de dores · #425 comida em chat | #424 evolução · #426 · #427 · #428 |
| 6 | #429 · #430 (treino) | #431 · #432 · #433 · #434 · #435 (refatorações, máx. 4 por vez) |

LGPD em paralelo, 1 frente leve por onda quando houver vaga: #218 → #373 → #374/#375 → #377. #380 e #394 em qualquer onda. #376 não roda com #433; #378 não roda com #432.

## Status

| Onda | Issue | Modelo | PR | Merge (hash) | Data | Observações |
|---|---|---|---|---|---|---|
| 0 | skill next-wave + este registro | — | #436 | a80bf88 | 2026-12-12 | |
| 1 | #416 porções de dor | sonnet high (guarda opus) | #437 | 4f4aad6 | 2026-12-12 | bloqueio por músculo na dor 2–3 |
| 1 | #396 → #414 → #415 core | sonnet high | #438 | 5032543 | 2026-12-12 | selo "PR carga" removido (só e1RM) |
| 1 | #383 tokens + #413 DESIGN.md | sonnet high + haiku low | #439 | bd57932 | 2026-12-12 | visual idêntico (48 prints); #383 puxada da onda 2 |
| 1 | #218 direitos do titular (LGPD) | sonnet high (revisor-lgpd opus) | #442 | 121c610 | 2026-12-12 | manuais: plano D1/Time Travel, identidade no canal |
| 1 | follow-up da onda | — | #443 | — | 2026-12-12 | não bloqueantes |
