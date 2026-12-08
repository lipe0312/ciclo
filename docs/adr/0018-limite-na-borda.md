# ADR-0018 · Limite de requisições na borda com o Rate Limiting do Workers
**Status:** aceito (issue #230, parte 1; decisão do dono na #177: "sem limite na borda até a fase 5" não é aceito)

**Contexto:** em `*.workers.dev` não há WAF nem regra de rate limit do painel (exigem domínio próprio). Até aqui toda requisição chegava ao D1 (autenticação, `rate_limit`) antes de ser recusada, então um robô gastava leituras e escritas da cota grátis só de bater na porta.

**Decisão:**
- **Binding `ratelimits` do Workers**, declarado no `wrangler.jsonc` (produção e `env.staging`, namespaces separados; `predeploy` e `deploy.test.ts` exigem os quatro, com os valores abaixo, e recusam `ENVIRONMENT` development/local/test). Configuração da plataforma, **não dependência npm**, não é segredo. O ADR-0012 descartou o binding **sozinho** para login (janelas de 10/60 s, contagem aproximada por local); aqui é a **primeira** camada, grosseira, e os contadores exatos do D1 (login, escrita, cotas) seguem **atrás**, sem mudança. Janela de 60 s, aplicada em `apps/worker/src/borda.ts` no início do `fetch`, **antes de qualquer leitura no D1**.
- **Por rota:**
  - `/api/*`: `RL_IP` (por origem, 120/min) e `RL_CONTA` (300/min) pelo **cookie de sessão `__Host-ciclo`**, só se o formato for válido.
  - `/mcp` e `/mcp/*`: **só `RL_CONTA`**, pelo **Bearer** de formato válido (`ciclo_<16 hex>_<64 hex>`, o mesmo do OAuth). A credencial é escolhida pela rota: o cookie nunca vale no `/mcp` (que só autentica por Bearer) e o Bearer nunca vale no `/api`; assim cookie aleatório não escapa do limite e a sessão A não gasta a cota do token B. Sem Bearer válido: `RL_IP`.
  - `/auth/*` e `/oauth/authorize|decidir|pedido/*` (navegador): `RL_IP` e `RL_AUTH` (por origem, 20/min; passkey usa 2 chamadas por entrada).
  - `/oauth/token|register|revoke` e `/.well-known/*` (servidor a servidor): **só `RL_SRV`** (por origem, 600/min). Claude, ChatGPT e Cursor chamam do servidor deles, de poucos IPs, para todos os usuários; 120 ou 20 por minuto derrubaria o piloto. O 600 é um teto de inundação, não de uso.
  - Resto: `RL_IP`.
- **Origem:** `CF-Connecting-IP`, IPv6 pelo /64 (`grupoIp` do core). Em produção, sem IP válido, todos dividem a chave `sem-origem` (falha fechada de leve; a Cloudflare sempre manda o cabeçalho).
- **Chave sem dado em claro:** HMAC com `AUTH_PEPPER` do IP (ou /64), do cookie e do Bearer (regra do `docs/03-seguranca.md`). Sem o pepper o limite **não falha**: usa SHA-256 simples (o pepper é obrigatório no deploy; o fallback só cobre o ambiente mal configurado).
- **Por conta = por credencial válida, não por pessoa.** A conta só sai do D1 e o limite existe para não ler o D1: duas sessões da mesma pessoa são dois contadores, e quem troca de sessão ganha contador novo. Credencial de formato inválido **não cria contador** (só entra no limite por origem). No `/api`, o limite por origem segue valendo sobre tudo, então é teto de volume, não identidade. Limite aceito: no `/mcp`, quem gera Bearers aleatórios de formato válido não passa por limite de borda (o IP não conta ali, pelos conectores) e cada um custa uma leitura de token no D1; o corte é a cota do D1 e a proteção do Cloudflare contra DDoS. A Parte 2 (WAF) fecha isso.
- **Estourou:** 429 com `Retry-After: 60` e mensagem genérica. Em `/oauth/*` o corpo é o do OAuth (RFC 6749): `{"error":"temporarily_unavailable","error_description":"…"}` (com CORS nas rotas de servidor). **Log só com o limite (`ip`, `auth`, `conta`, `servidor`) e uma categoria fixa** (`api`, `mcp`, `auth`, `oauth`, `outra`), nunca texto da URL, IP, cookie ou token.
- **Falha aberta:** se o binding der erro (ou não existir), a requisição passa; cotas e limites do D1 continuam valendo.
- **Local e testes:** o limite só vale quando `ehProducao` (ambiente não é `development|local|test`, sem túnel de dev, fora de localhost). O e2e em localhost não é afetado; a decisão é por config e host, **nunca por cabeçalho da requisição** (testado com `X-Forwarded-*`, `CF-Connecting-IP: 127.0.0.1` e `Host`).
- **Assets estáticos:** `run_worker_first` cobre só os prefixos do Worker. Os arquivos estáticos (`/`) não passam pelo limite, não tocam o D1 e são servidos pela plataforma: aceito.
- Limites e janela são aproximados e por local de borda; servem para frear volume, não para contar exato.

**Parte 2 (fase 5, issue manual quando o domínio próprio existir):** WAF e regra de rate limit na zona, na frente do Worker. Não é criada agora.

**Alternativas descartadas:** conta real no limite por conta (exigiria ler o D1 antes, o que o limite existe para evitar), `RL_IP` também no `/mcp` e no `/oauth/token` (conectores dividem poucos IPs), Durable Object (classe e migração a mais), limite só no D1 (gasta a cota para recusar).
