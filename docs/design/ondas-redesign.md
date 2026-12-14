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
| 2 | #397 preferência por conta (migration 0253) | opus high | #445 | eccb77f | 2026-12-12 | manual: aplicar 0253 local/remoto |
| 2 | #403 Dica + Lucide | sonnet medium | #446 | 1b7f708 | 2026-12-12 | |
| 2 | #399 pílula de navegação | sonnet high | #447 | 0d679c7 | 2026-12-12 | arrasto/gestos carregam à parte (orçamento de JS) |
| 2 | #410 → #407 → #408 temas, fontes, marca | sonnet high | #448 | 3a2433e | 2026-12-12 | Reishi escuro padrão mesmo com SO claro |
| 2 | #373 textos legais v1 (LGPD) | sonnet high (revisor-lgpd opus) | #449 | 0703c98 | 2026-12-12 | rascunho, sem publicar (decisão do dono) |
| 2 | follow-up da onda | — | #450 | — | 2026-12-12 | não bloqueantes; JS 129,4/130 KB |
| 3 | #394 revisor LGPD nas pesquisas | opus (revisor) + sonnet | #456 | 831d03f | 2026-12-13 | decisões do dono aceitas; fotos → #460 |
| 3 | #374 papelada LGPD + PolyForm | sonnet | #457 | 0f41181 | 2026-12-13 | manual: CONTATO_EMAIL, DPA Cloudflare |
| 3 | #453 D-04 desenho do Diário | opus | #458 | c490b88 | 2026-12-13 | opções A aceitas (#434) |
| 3 | #398 tema + #400 parcial | sonnet | #459 | 755dbe4 | 2026-12-13 | #400 aberta até #401 |
| 3 | follow-up da onda | — | #461 | — | 2026-12-13 | não bloqueantes; JS 129,9/130 KB |
| 4 | #409 revisor de tela | sonnet | #463 | 7d2167e | 2026-12-13 | teste de classes antigas → #455 |
| 4 | #461 follow-up da onda 3 | sonnet | #464 | c3114c1 | 2026-12-13 | |
| 4 | #460 fotos fora da produção | sonnet | #465 | cb9b551 | 2026-12-13 | #460 aberta: trocar por CC BY-SA |
| 4 | #380 linguagem que protege | sonnet (revisor-lgpd opus) | #466 | 813c282 | 2026-12-13 | |
| 4 | #401 Onda + #402 folha (fecha #400) | opus | #467 | acace24 | 2026-12-13 | e2e sem WebGL; JS 129,8/130 KB |
| 4 | follow-up da onda | — | #468 | — | 2026-12-13 | não bloqueantes |
| 5 | #326 folga do JS (sideEffects:false) | sonnet | #477 | 08e8426 | 2026-12-13 | 129,8 → 121,9 KB |
| 5 | #405 faixa de anéis | sonnet | #470 | 0cbf11a | 2026-12-13 | |
| 5 | #375 prova forte do aceite | sonnet (guarda + revisor-lgpd opus) | #473 | 9a901b1 | 2026-12-13 | migration 0254; mecanismo desligado |
| 5 | #406 chat clean | sonnet | #474 | 613661a | 2026-12-13 | lib/conversa |
| 5 | #452 erro/aviso/vazio (lib/aviso) | sonnet | #476 | a6fcb43 | 2026-12-13 | |
| 5 | correção de import pós-merge | — | #486 | 1713f79 | 2026-12-13 | lib/estado → lib/aviso |
| 5 | #417 10 dicas em lib/dicas | opus | #472 | 8fb25ca | 2026-12-13 | |
| 5 | #418 lateral retrátil | opus | #475 | 9777958 | 2026-12-13 | #419 fica para a onda 6 |
| 5 | follow-up da onda | — | #487 | — | 2026-12-13 | disco cheio no meio; JS 122,6/130 KB |
| 6 | #485 texto no ar (LGPD) | haiku (revisor-lgpd sonnet) | #489 | 35fc48e | 2026-12-14 | follow-up #490: bodyType + peso + altura pode ser dado de saúde |
| 6 | #404 boxes de métrica de vidro na Hoje | sonnet high | #491 | 7527493 | 2026-12-14 | anel e barras locais (`met-grafico.tsx`) até trocar por lib/grafico |
| 6 | #432 Conta, Perfil e Mais | sonnet medium | #492 | 0f37060 | 2026-12-14 | perigo em 2 toques; export segue link; ícones no sprite, não Lucide |
| 6 | #423 mapa de dores | opus medium (guarda opus) | #493 | b36bd34 | 2026-12-14 | dado de saúde; `e2e:dores`; histórico por local depende do Worker |
| 6 | #425 Comida como conversa do dia | sonnet high (guarda opus) | #494 | d61cfc5 | 2026-12-14 | `e2e:comida`; resumo, colunas e abas ficam para #426/#427 |
| 6 | #420 modo treino em cartão | sonnet high | #495 | 23636e8 | 2026-12-14 | `e2e:treino-cartao`; sem figura do exercício (P-01) |
| 6 | #419 gráficos Sólido em lib/grafico | sonnet high | #496 | fb35d9c | 2026-12-14 | `e2e:evolucao`; JS 124,1/130 KB |
| 6 | follow-up da onda | — | #497 | — | 2026-12-14 | trocar `met-grafico.tsx` por lib/grafico; pendências por tela |


**Desde a onda 3:** issues de tela seguem também `docs/design/principios-ui.md` (M1–M13, L1–L5, P1–P10) e a "Constraint global do redesign" (layout novo em 100%, erros pela #452). Novas: #452 erros, #453 Diário, #454 telas soltas, #455 varredura, #460 fotos.

**Lições da onda 6:** 7 frentes na mesma onda deu certo porque as zonas não se tocavam, mas todas editaram `scripts/e2e-cenario.mjs` e `package.json` (um roteiro `e2e:<nome>` por frente) e conflitaram a cada merge: reservar o `ROTEIROS` e a linha do script antes de disparar, ou deixar o orquestrador adicioná-los no fim. Rode `node --check scripts/e2e-cenario.mjs` depois de resolver conflito nele (o `check` não o cobre). Implementer e revisores batem 80 e 15–20 turnos sem relatório: peça "entregue agora via SubagentHandback" ao reenviar. O `ui-reviewer` mediu o DOM e quase não abriu os PNGs nem comparou com o preview: o brief dele deve mandar abrir com `Read` e comparar com `myko-design-preview/*/shots`. `e2e:navegacao` passo 30 (elástico na Comida) falhou sem causa no diff e passou ao repetir: instável. Rodar e2e local com outro worktree no ar dá "Address already in use" (use `CENARIO_PORTA`). Frente que depende de outra ainda não mergeada (#404 sobre #419) monta peças locais atrás de uma interface pequena e a troca vira acompanhamento.

**Onda 7 (restante):** #426 · #427 (Comida), #428 (proposta do Chat), #424 (Evolução por músculo), #421 · #422 (treino: descanso no anel e e1RM ao vivo), #429 · #430 (treino), #431 (Hoje), #434 (Diário), #435 (Semana), #454 (telas soltas), #455 (varredura final), #433 (depende da #376) e a troca de imports da #404 por lib/grafico (#497).

**Lições da onda 5:** no máximo 2 frentes na mesma zona de base; conferir teto de JS e disco antes de disparar; depois de cada merge, atualizar os PRs restantes com a main e rodar o check; ui-reviewer em 390 só com emulação de dispositivo.
