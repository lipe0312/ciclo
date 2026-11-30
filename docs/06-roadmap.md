# Roadmap

O backlog vive nas **issues do GitHub**, por fase, com zona, migration, decisão e dependências (regras em `08-fluxo-de-desenvolvimento.md`). Para executar: `/next-issue` (mapa), `/next-task-full #N` (uma) ou `/next-wave` (onda em paralelo).

| Onda | Issues (paralelas) | Por quê nesta ordem |
|---|---|---|
| 1 | #21 contas e banco multiusuário ⛔ · #22 base em módulos + catálogo ⛔ | todo o resto depende de conta e da estrutura do front |
| 2 | #23 Primeiros passos + Perfil · #24 Semana completa · #25 modo treino | **foco no treino** |
| 3 | #26 Academias ⛔ · #27 Diário ⛔ · #28 Comida 2.0 | setores próprios; transcrição consertada |
| 4 | #29 Home de evolução · #30 Claude no app ⛔ | precisam dos dados das ondas 2 e 3 |
| 5 | #31 pronto para deploy | auditoria, performance, teste local de ponta a ponta |
| manual | #1 deploy → #3 Access → #4 PWA no celular · #6 connector | feito pelo dono, depois do #31 |

**Agora (reunião 2026-11-30):** segurança (#177) → LGPD e jurídico (#218) → layout e UX, com algoritmo em camadas e comida em paralelo → integrações (futuro). Base do layout e do algoritmo: `17-ux-algoritmo-e-futuro.md`.

⛔ = tem decisão para o dono antes de começar (a recomendação está na issue).
