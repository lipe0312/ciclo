# ADR-0018 · Limite de requisições na borda com o Rate Limiting do Workers
**Status:** aceito (issue #230, parte 1; decisão do dono na #177: "sem limite na borda até a fase 5" não é aceito)

**Contexto:** em `*.workers.dev` não há WAF nem regra de rate limit do painel (exigem domínio próprio). Até aqui toda requisição chegava ao D1 (autenticação, `rate_limit`) antes de ser recusada, então um robô gastava leituras e escritas da cota grátis só de bater na porta.

**Decisão:**
- **Binding `ratelimits` do Workers**, declarado no `wrangler.jsonc` (produção e `env.staging`, namespaces separados). É configuração da plataforma, **não dependência npm** e não é segredo. O ADR-0012 descartou o binding **sozinho** para login (janelas de 10/60 s, contagem aproximada por local); aqui ele é a **primeira** camada, grosseira, e os contadores exatos do D1 (login, escrita, cotas, ADR-0012) seguem **atrás**, sem mudança.
- Três limites, janela de 60 s, aplicados em `apps/worker/src/borda.ts` no início do `fetch`, **antes de qualquer leitura no D1**:
  - `RL_IP`: por origem, todas as rotas, 120/min. Chave = `CF-Connecting-IP`, IPv6 pelo /64 (`grupoIp` do core).
  - `RL_AUTH`: por origem em `/auth/*` e `/oauth/*`, 20/min (acima do uso humano: passkey faz 2 chamadas por entrada).
  - `RL_CONTA`: por conta em `/api/*` e `/mcp*`, 300/min. A conta só sai do D1, então a chave é o **SHA-256 do cookie de sessão `__Host-ciclo` ou do Bearer** (um contador por sessão ou token, sem leitura extra). Sem credencial, vale só o limite por origem. Quem troca de sessão ganha contador novo, mas continua preso ao limite por origem; é teto de volume, não identidade.
- Estourou: **429** com `Retry-After: 60`, mensagem genérica, `code: "limite"`. Log só com categoria (`ip`, `auth`, `conta`) e as duas primeiras partes da rota; nunca IP, cookie, token ou id.
- **Falha aberta:** se o binding der erro (ou não existir), a requisição passa; cotas e limites do D1 continuam valendo. Disponibilidade do app vale mais que a camada grosseira.
- **Local e testes:** o limite só vale quando `ehProducao` (ambiente não é `development|local|test`, sem túnel de dev e fora de localhost). O e2e roda de um IP só em localhost e não é afetado; a decisão é por config e host, **nunca por cabeçalho da requisição**.
- Limites e janela são aproximados e por local de borda; servem para frear volume, não para contar exato.

**Parte 2 (fase 5, issue manual quando o domínio próprio existir):** WAF e regra de rate limit na zona, na frente do Worker. Não é criada agora.

**Alternativas descartadas:** conta real no limite por conta (exigiria ler o D1 antes, o que o limite existe para evitar), Durable Object (classe e migração a mais), limite só no D1 (gasta a cota para recusar).
