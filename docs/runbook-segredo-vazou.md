# Runbook: segredo vazou

Para quando um segredo apareceu onde não devia (print, log, chat, repositório, notebook roubado). Inventário e datas: `docs/03-seguranca.md` ("Inventário de segredos"). **Regra de ouro: troque primeiro, investigue depois.** Nenhum valor real neste arquivo.

Comandos rodam na raiz do repositório. Em **staging** acrescente `--env staging` aos `wrangler` (o script de geração já recebe `--env staging|production`). Depois de qualquer troca: `node scripts/predeploy.mjs` (produção) ou `npm run staging` (staging) e `npx wrangler tail --cwd apps/worker` por alguns minutos.

**Falha fechada:** em staging e produção o Worker responde 503 `config` (login e chaves) com valor de mentira (`dev-nao-usar-…`), com `KEK_V1` que não tenha exatamente 32 bytes em base64 padrão e também com as chaves de **teste** do Turnstile (`1x000…`, `2x000…`, `3x000…`); no local segue. O log diz só o NOME do secret.

**Limite honesto:** o wrangler não lê o valor de um secret, então ninguém (nem a máquina) confere se staging e produção diferem. A garantia é gerar **sempre** com `scripts/segredos-gerar.mjs`, um ambiente por vez.

## Quem avisar
- **Só o segredo vazou e ninguém acessou dado:** registre a data no inventário. Nada mais.
- **Houve acesso a dado pessoal ou de saúde (ou não dá para descartar):** plano de incidente da L-01. Comunicação à ANPD e aos titulares quando houver risco relevante **[advogado]**. Anote hora, o que vazou, o que foi trocado.
- Convidados do piloto só são avisados se o plano de incidente mandar.

## Por segredo

### `AUTH_PEPPER`
1. `node scripts/segredos-gerar.mjs --env production --so AUTH_PEPPER`
2. **Impacto:** só zera os contadores de limite (o HMAC dos IPs muda). Ninguém é deslogado. Quem estava bloqueado por tentativas fica livre; esperar o contador encher de novo.
3. **Conferir:** login funciona; `wrangler tail` sem `config`.
4. **Avisar:** ninguém.

### `KEK_V1` (cofre de chaves de API)
Sozinha não abre nada: sem o banco (D1) é inútil. Se vazou **junto** com o D1, trate como vazamento das chaves de API cadastradas.
1. Suspeita de acesso ao D1 também: peça a cada pessoa que **revogue as chaves nos provedores** (OpenAI, Anthropic…) e cadastre de novo.
2. Rotação correta (ADR-0015): criar `KEK_V2` (novo valor), subir, **re-embrulhar** as DEKs com a V2 e só então apagar a V1. Não existe comando pronto ainda; é a issue de KEK_V2.
3. **Não** use `--substituir-kek` com chaves guardadas: elas ficam ilegíveis (o script recusa sem a flag).
4. **Impacto:** a KEK nova torna ilegíveis as chaves embrulhadas pela antiga. **Conferir:** cadastrar uma chave de teste e usá-la. **Avisar:** quem tem chave guardada; ANPD/L-01 se houve acesso ao D1.

### `GOOGLE_CLIENT_SECRET`
1. Google Cloud → Credenciais → o cliente OAuth → **gerar novo segredo**, apagar o antigo.
2. `npx wrangler secret put GOOGLE_CLIENT_SECRET --cwd apps/worker` (cole o novo na entrada).
3. **Impacto:** quem estava no meio de um "Entrar com Google" refaz; contas e sessões seguem. **Conferir:** botão "Continuar com Google" e um login de teste. **Avisar:** ninguém.

### `TURNSTILE_SECRET`
1. Painel da Cloudflare → Turnstile → o widget → **rotacionar a secret key**.
2. `npx wrangler secret put TURNSTILE_SECRET --cwd apps/worker`.
3. **Impacto:** até trocar, o desafio falha e o login pede de novo. **Conferir:** `/auth/status` com `turnstile` e um login. **Avisar:** ninguém. (A site key é pública.)

### `OWNER_SETUP_CODE`
1. `npx wrangler secret delete OWNER_SETUP_CODE --cwd apps/worker` (se o dono já existe, é só isso; ele já não abre nada).
2. Se o 1º acesso ainda não foi feito: `node scripts/segredos-gerar.mjs --env production --so OWNER_SETUP_CODE` (24 caracteres, mostrado **uma vez** no terminal; apague de novo depois do 1º acesso).
3. **Impacto:** nenhum com dono existente. **Quem avisar:** ninguém.
4. **O 1º acesso não abre:** confira `npx wrangler tail --cwd apps/worker` (linhas `primeiro_acesso: codigo_errado | email_errado | fechado | segredo_ausente_ou_curto`) e o **tamanho do código** (mínimo 16; o script gera 24). Também precisa de `OWNER_EMAIL`.
5. **No staging**, o login só exige o código **enquanto não existe dono nem passkey**; depois do 1º acesso pode apagá-lo.

### `VAPID_PRIVATE_KEY`
1. `node scripts/gen-vapid.mjs`, `wrangler secret put VAPID_PRIVATE_KEY` e atualizar `VAPID_PUBLIC_KEY`.
2. **Impacto:** os aparelhos reinscrevem o push ao abrir o app. **Avisar:** ninguém.

### Sessão ou token do Claude (MCP) vazou
Conta → Aparelhos → **Sair de todos**; Conta → Claude → **revogar** o token e gerar outro. Nada em variável de ambiente: só o hash está no D1. Se houve acesso a dado, plano L-01.

### Token da Cloudflare vazou (CI)
1. Painel da Cloudflare → My Profile → API Tokens → **revogar** o token (o do ambiente certo).
2. Criar outro com a permissão mínima (Workers Scripts: Edit e D1: Edit, só desta conta; `docs/11-testar-antes-de-subir.md`) e colar em GitHub → Settings → Environments → `staging` ou `production` → `CLOUDFLARE_API_TOKEN`.
3. **Impacto:** o deploy fica parado até girar. **Conferir:** Actions → deploy do staging verde. **Olhar:** Cloudflare → Audit Logs (alguém publicou algo?) e as versões do Worker; se publicou código não conhecido, faça rollback e trate como incidente (L-01). **Avisar:** ninguém, salvo incidente.

### Repositório recebeu um segredo (commit, issue, PR, log do CI)
1. **Gire primeiro** o segredo (seção acima): limpar o histórico não desfaz quem já copiou.
2. Só depois remova do repositório (reescrever o histórico ou apagar a issue/PR/log) e confira que o gitleaks e o `node scripts/segredos.mjs` ficam verdes.
3. Marque no inventário a data da troca. Se o segredo protegia dado pessoal, plano L-01.

## Depois de qualquer troca
- Preencha "Última troca" no inventário (`docs/03-seguranca.md`).
- Rotação anual (sem vazamento): `TURNSTILE_SECRET`, `GOOGLE_CLIENT_SECRET`, `AUTH_PEPPER` e os tokens do CI. A `KEK_V1` só gira por `KEK_V2`.
