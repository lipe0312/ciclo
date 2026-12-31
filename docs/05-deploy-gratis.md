# Deploy grátis (Cloudflare) e uso no celular

## Por que Cloudflare
| | Cloudflare (escolhido) | Vercel + Turso | Supabase |
|---|---|---|---|
| App abre com o Mac desligado | ✅ | ✅ | ✅ |
| Banco | D1 (SQLite): 5 GB, 5 mi leituras e 100 mil escritas por dia | Turso: 5 GB | Postgres 500 MB, **pausa após 7 dias sem uso** |
| Vídeos | **R2: 10 GB, saída grátis** | Blob: 1 GB | 1 GB |
| Login sem senha | **Passkey** próprio (Face ID/Touch ID), conta por convite | — | Auth pronto |
| Transcrição de voz | **Workers AI Whisper** (~200 min/dia grátis) | — | — |

Sem domínio próprio: o app fica em `https://ciclo.<sua-conta>.workers.dev`.

Limite na borda (#230, ADR-0018): o binding Rate Limiting do Workers já vale no workers.dev (por origem, no login e por credencial de conta). Fase 5: WAF + regra de rate limit na zona, issue manual quando o domínio existir.

## Ambientes de teste: local → (túnel) → staging opcional → produção (#58)
Teste sempre na ordem mais barata. Tudo com dados fictícios; produção só no fim.

| Ambiente | Comando | Para quê | Dados |
|---|---|---|---|
| **Local** (padrão) | `npm run dev` → http://localhost:8791 | tudo, inclusive Face ID/Touch ID (o WebAuthn aceita `localhost`) | D1/R2 locais, fictícios |
| **Túnel** | `npm run dev:tunnel` | celular e connector do claude.ai, sem deploy | os mesmos locais, atrás de uma URL https temporária |
| **Staging** (opcional) | `npm run staging` | ensaio com Cloudflare de verdade | D1 `ciclo-db-staging` e R2 `ciclo-media-staging`, só de teste |
| **Produção** | `npm run deploy` | o app de verdade | seus dados |

**Túnel.** Precisa do `cloudflared` (`brew install cloudflared`; sem ele o comando mostra como instalar). Usa o quick tunnel: sem conta e sem deploy, a URL `https://….trycloudflare.com` muda a cada execução. O túnel força `DEV_NO_AUTH=0` e sem `MCP_TOKEN`, e passa o código por arquivo temporário (nunca na linha de comando). O comando imprime a URL, o connector (`<URL>/mcp`) e um **código de 1º acesso** novo (conta nova nessa URL). O rpId e a origem do passkey vêm do host do túnel (em produção a origem vem de `vars.PUBLIC_ORIGIN` no `wrangler.jsonc`, que o predeploy exige; local, túnel e staging usam o host). A faixa **AMBIENTE DE TESTES** aparece no topo.

**Staging.** Um comando, idempotente (pode repetir): cria o D1 e o R2 `-staging` se faltarem (e grava o `database_id` só na seção `env.staging` do `wrangler.jsonc`), aplica as migrations, roda o predeploy (`scripts/predeploy.mjs --staging`) e faz o deploy em `env.staging` (Worker `ciclo-staging`). Pré: `npx wrangler login`. `node scripts/staging.mjs --dry` mostra o plano sem executar nada. **Obrigatório depois do deploy:** `npx wrangler secret put AUTH_PEPPER --env staging --config apps/worker/wrangler.jsonc` e o mesmo com `OWNER_SETUP_CODE` (≥ 16 caracteres); sem eles o `/auth/*` do staging responde 503. O cron do staging roda de hora em hora e, no domingo às 06:00 UTC, faz a cópia semanal (#216, abaixo). A faixa **AMBIENTE DE TESTES** aparece no app.
- Nunca toca a produção: bindings e variáveis do staging são redeclarados (o wrangler não herda), e `apps/worker/test/ambiente.test.ts` falha se o staging apontar para o D1, o R2 ou o Worker de produção, ou levar variável de dev.
- Staging fica numa URL `*.workers.dev` separada, **atrás do Cloudflare Access** (o smoke da CI entra com o service token); além do Access, o login do app (passkey) continua. Dados: fictícios ou a cópia semanal da sua própria conta de treino (abaixo).
- **Cópia semanal da conta de treino (#216).** Todo domingo às 06:00 UTC o cron do staging (só o `env.staging` tem esse cron; a produção nunca) puxa `GET <produção>/api/espelho/export` com o token **espelho:ler** e troca os dados da conta-espelho do staging num batch só (tudo ou nada). Só a sua conta de treino é lida (filtro por `user_id`), sem credenciais, convites, administração, mídia, exames, conversas, memória nem texto livre, e com a identidade trocada (Dono Espelho). Nada vira arquivo nem backup: o dado só passa em trânsito (TLS). **Passo manual do dono, uma vez a cada 90 dias:**
  1. Na conta de **administração** da produção: Conta → Pessoas → ligue o espelho da sua conta de treino (Face ID).
  2. Na conta de **treino** da produção: Conta → Privacidade e dados → **Cópia semanal para o staging** → **Gerar token** (Face ID). Copie o token (`cesp_…`): ele aparece uma vez só.
  3. No Mac: `npx wrangler secret put ESPELHO_TOKEN --env staging --config apps/worker/wrangler.jsonc` e cole o token quando o wrangler pedir (nunca na linha de comando, em arquivo ou no git). A origem da produção já está em `vars.ESPELHO_ORIGEM` do `env.staging`.
  4. No staging, a conta-espelho é a única conta de treino do dono (mesmo e-mail do secret `OWNER_EMAIL`, também na produção) com o espelho ligado pela administração do staging; marca em outra conta não vale (sem nenhuma, o cron recusa com o código `destino`). Uma vez: `npx wrangler secret put OWNER_EMAIL --env staging --config apps/worker/wrangler.jsonc`.
  5. Para parar: **Revogar** no mesmo lugar (ou desligar o espelho na administração). O token vence sozinho em 90 dias: gere outro e repita o passo 3.

## Checklist final do deploy (copie e siga em ordem, ~30 min)
Tudo local já foi conferido por `npm run check`, `npm run deploy:dry` e `npm run e2e:local` (docs/09-teste-local.md). Cenários de teste e roteiros de tela: [docs/11-testar-antes-de-subir.md](11-testar-antes-de-subir.md).

**1. Conta e recursos (#1)**
```bash
npm ci
npm run check                            # verde antes de tudo
npx wrangler login                       # abre o navegador
npm run cf:setup                         # cria D1 "ciclo-db" + R2 "ciclo-media" e grava o database_id no wrangler.jsonc
```
- Se o R2 falhar: painel → **R2 Object Storage → Ativar** (plano grátis, 10 GB) e rode `npm run cf:setup` de novo.
- O `database_id` não é segredo (sem o seu login ninguém usa); pode versionar ou deixar só local.

**2. Primeiro deploy**
```bash
npm run deploy      # confere a config (scripts/predeploy.mjs) → build → migrations 0001…0011 remotas, em ordem → deploy
curl https://ciclo.<sua-conta>.workers.dev/api/health          # {"ok":true,…}
curl -i "https://ciclo.<sua-conta>.workers.dev/api/state?date=2026-01-01"   # 401: sem sessão ninguém entra
```
- O `migrations apply --remote` pergunta "Ok to proceed?": responda **y**. Ele só aplica o que falta; rodar de novo é seguro.
- **Não** crie `MCP_TOKEN` nem `DEV_NO_AUTH` em produção: o token do Claude de produção nasce no app (passo 5).

**3. Conta própria com Face ID (#54/#62)** — não há Cloudflare Access: a tela inicial do app é o login (passkey) e o cadastro é só por convite.
```bash
node scripts/segredos-gerar.mjs --env production --so OWNER_SETUP_CODE  # guarde o código exibido uma vez, para o 1º acesso
npx wrangler secret put OWNER_EMAIL --cwd apps/worker            # SEU e-mail de dono (nunca no repositório): o dono só nasce com o código E este e-mail
npx wrangler secret put CONTATO_EMAIL --cwd apps/worker          # opcional: contato do controlador em #privacidade (sem ele: "fale com quem te convidou")
node scripts/segredos-gerar.mjs --env production --so AUTH_PEPPER       # HMAC do IP no limite de /auth/*
npm run deploy                                                   # aplica as migrations que faltam (0013: cadastro, consent)
```
1. **Legado do Access (só se existir):** a conta antiga criada pelo login do Access (role=user, sem passkey, com dados herdados) sai antes do 1º acesso. `node scripts/limpar-legado.mjs --remote` lista o id da candidata; `node scripts/limpar-legado.mjs --remote --id <id>` só exporta (para `~/ciclo-legado-<data>.json`, fora do git) e, conferido o arquivo, `node scripts/limpar-legado.mjs --remote --id <id> --apagar --saida <outro.json>` exporta de novo, mostra id e contagens e pede confirmação (mesma rotina do "Apagar minha conta"; reexecutável).
2. No iPhone → app → **Primeiro acesso (dono do app)** → código de configuração e o e-mail do `OWNER_EMAIL` (sempre antes do Face ID) → nome, sobrenome, sexo, nascimento (opcional), aceite dos termos e da privacidade → Face ID → guarde os 8 códigos de recuperação. O dono nasce **vazio** (sem academia, semana ou prioridades).
3. `npx wrangler secret delete OWNER_SETUP_CODE --cwd apps/worker` logo depois.
4. Gente nova: Conta → **Pessoas e Convidar** → e-mail e nome → **Compartilhar** o link `/#convite/<código>` (uso único, 7 dias, só para aquele e-mail; teto de 10 contas no servidor). Convidar pede Face ID.
5. Se o Access ainda estiver ligado no painel: Zero Trust → Access → Applications → apague as aplicações do `ciclo.<sua-conta>.workers.dev`. Os secrets `ACCESS_*`/`ALLOWED_EMAILS` não são mais lidos pelo Worker (pode apagá-los).

Sessão: cookie `__Host-ciclo`, deslizante de 30 dias (cada uso renova), teto de 180 dias desde o login; app fechado há mais de 7 dias pede Face ID de novo sem deslogar. Ações sensíveis (cadastrar e apagar chave de API, chave do Chat, convidar, apagar conta, códigos de recuperação, sair de todos) pedem Face ID dos últimos 5 min.
Confira em aba anônima: o app abre na tela **Entrar**; `curl -i …/api/state?date=2026-01-01` → 401 `{"code":"entrar"}`; `curl …/api/health` → ok.

**4. Opcionais (podem vir depois)**
- Aviso do descanso com a tela bloqueada: `node scripts/gen-vapid.mjs` e `npx wrangler secret put VAPID_PUBLIC_KEY|VAPID_PRIVATE_KEY|VAPID_SUBJECT --cwd apps/worker` (detalhes abaixo).
- Voz pelo Whisper: descomente `"ai"` no `wrangler.jsonc` e `npm run deploy`.

**5. Token do Claude e connector (#6)** — a tela Conta ainda é provisória, então crie o token pelo console do navegador **no Mac**, com o app aberto e logado (Chrome → Ver → Desenvolvedor → Console):
```js
await (await fetch("/api/account/tokens", { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"label":"claude.ai"}' })).json()
```
O campo `token` (`ciclo_…`) aparece **uma vez**: guarde no gerenciador de senhas. (Listar: `GET /api/account/tokens`; revogar: `DELETE /api/account/tokens/<id>`; exportar tudo: abra `/api/account/export`.) Depois, claude.ai → **Configurações → Connectors → Adicionar connector personalizado**: URL `https://ciclo.<sua-conta>.workers.dev/mcp`, autenticação **No sign in**, **Request headers** → `Authorization: Bearer <token>`. Teste no app do Claude no celular: "use ciclo_estado e me diga o treino de hoje".

**6. Celular / PWA (#4)** — abra a URL → Entrar com Face ID → **Adicionar à Tela de Início** (iPhone: Safari → Compartilhar) → abra pelo ícone → permita notificação e microfone → treino de teste com modo avião no meio (as séries sobem ao voltar).

**7. Claude respondendo sozinho (#30)**
- **Rotina na nuvem** (Claude Code): `/schedule` → "a cada 3 h, das 7h às 23h: `/processar-caixa origem=rotina`" e "domingo 20h: `/revisao`", com o connector `ciclo`.
- **Vigia no Mac** ("online agora"): `CICLO_URL=https://ciclo.<sua-conta>.workers.dev CICLO_TOKEN=<token> .claude/skills/processar-caixa/vigia.sh` (para deixar ligado: `launchd` com `KeepAlive`).
- O app mostra na tela Claude o que está ligado (connector, rotina, vigia).

**8. Depois de ligado**
- Lighthouse mobile (Chrome → DevTools → Lighthouse → Mobile) em Hoje, Treino, Diário, Comida e Claude: meta ≥ 90 em performance e acessibilidade.
- `npx wrangler tail --cwd apps/worker` por alguns minutos de uso: sem erro, CPU baixa.
- Backup: o D1 tem **Time Travel** (restaurar a um minuto dos últimos dias: `npx wrangler d1 time-travel info ciclo-db`). O `d1 export` não funciona com a tabela de busca (FTS5); use o **Exportar** da tela Conta para um JSON seu. Cópia cifrada do banco **e das fotos**, com ensaio de restauração: `npm run backup`, por enquanto **proibido em dado real** (`docs/runbook-backup.md`).

**8b. Proteção de custo e robôs (#56, manual do dono)**
- Painel → **Billing → Notifications**: crie alertas de uso do **R2** e do **Workers**. Confirme que a conta está no plano **Workers Free** (sem o Paid, excesso dá erro e não cobrança).
- Turnstile (opcional): painel → **Turnstile → Add widget** (domínio `ciclo.<sua-conta>.workers.dev`, modo *Managed*) e grave as duas chaves: `npx wrangler secret put TURNSTILE_SITE_KEY --cwd apps/worker` e `npx wrangler secret put TURNSTILE_SECRET --cwd apps/worker`. Sem as duas, ele fica desligado.
- **Obrigatório:** `node scripts/segredos-gerar.mjs --env production --so AUTH_PEPPER` (gera o valor aleatório e o entrega ao `wrangler secret put` sem mostrá-lo; rode da raiz do repositório). Sem ele o login falha fechado em produção; o `predeploy` acusa.

**Transcrição (opcional):** descomente `"ai": { "binding": "AI" }` no `wrangler.jsonc` e rode `npm run deploy`. O app informa na tela Comida qual motor de voz está em uso (Whisper, navegador ou nenhum). Em dev local o binding é remoto: exige `wrangler login`; sem ele, deixe comentado e o app usa o reconhecimento do navegador (só em https ou localhost; não existe no Firefox nem em alguns navegadores de privacidade).

**Aviso do descanso com a tela bloqueada (Web Push, #25):** gere o par de chaves VAPID uma vez e guarde como secrets (a privada nunca vai para o git):
```bash
node scripts/gen-vapid.mjs                                    # imprime VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY
cd apps/worker
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
npx wrangler secret put VAPID_SUBJECT                         # opcional: mailto:você@exemplo.com (alguns serviços de push, como o da Apple, pedem)
```
Local: as mesmas linhas em `apps/worker/.dev.vars`. Sem as chaves o app funciona igual, só sem o aviso com a tela bloqueada (continua vibrando e apitando com a tela ligada).
- **Como agenda:** ao concluir a série o app avisa o servidor "o descanso acaba em N s"; o **cron de 1 minuto** (grátis, `* * * * *`) manda um push vazio quando vence, e o service worker mostra "Descanso acabou". Escolhi o cron em vez de Durable Object Alarm porque não pede classe nem migração de DO; o custo é um atraso de até ~1 min no aviso. O fechamento de treinos esquecidos continua a cada 30 min, dentro do mesmo cron.
- **Android (Chrome):** funciona no navegador e instalado; toque em "Ligar aviso" na aba Hoje (precisa de um toque para o navegador deixar pedir a permissão).
- **iPhone (iOS 16.4 ou mais novo):** o Safari só entrega push para o app **instalado na Tela de Início** (Compartilhar → Adicionar à Tela de Início, abrir pelo ícone). **Fora do PWA, no Safari comum, não existe aviso com a tela bloqueada**: o descanso vibra (quando o aparelho deixa) e apita só com a tela ligada. O app mostra esse aviso na aba Hoje.
- Segurança: o servidor só envia push para endpoints de serviços conhecidos (FCM, Mozilla, Apple, Windows), o push não leva dados pessoais e cada conta só dispara os próprios aparelhos.

## Ligar a exclusão de dados (`TITULAR_EXECUTOR`)

Quem apaga contas e categorias pedidas pela pessoa é uma rotina que **nasce desligada** em produção e no staging (só local e testes ligam sozinhos). Desligada, o app recusa o pedido com "Não dá para apagar agora: nada foi apagado". Ligue **antes de publicar os textos legais**, uma vez por ambiente, depois do deploy (as migrations 0256 e 0260 precisam estar aplicadas).

1. Confira que o bucket de arquivos (`MEDIA`) existe no ambiente: sem ele a rotina se recusa a rodar.
2. Na produção, veja em Conta → **Pessoas e Convidar** se há aviso de pedido atrasado. **Ligar apaga, na rodada seguinte (de hora em hora), as contas cujo prazo de 7 dias já venceu.**
3. No Mac, digite `1` quando o wrangler pedir o valor:
```bash
npx wrangler secret put TITULAR_EXECUTOR --env staging --config apps/worker/wrangler.jsonc   # ensaio
npx wrangler secret put TITULAR_EXECUTOR --cwd apps/worker                                    # produção
```
4. **Conferir.** `npx wrangler secret list` (com as mesmas opções) mostra que o nome existe, não o valor. A prova é o uso: numa conta fictícia do staging, Conta → Seus dados → O que o app guarda de mim → apagar **Academias**. Em Meus pedidos deve aparecer **"Apagado e conferido"**. Se vier "Não dá para apagar agora", o valor não é `1` ou falta o bucket. Na produção, repita numa categoria **vazia** da sua conta de treino (a de administração não apaga categoria; apagar não tem volta).
5. No log do Worker (`npx wrangler tail`), `titular_sem_media`, `titular_falhou` ou `titular_executor` pedem ação: `docs/18-direitos-do-titular.md`, seções 4.2 e 6.2.

Para desligar (por exemplo, antes de restaurar o banco), grave `0`. O valor `restauracao` só vale no roteiro da seção 6.2.

## Separar a conta de administração (#234, uma vez, ~5 min)
A conta `owner` deixa de ser conta de treino: ela só administra convites, pessoas, fases, reset e o espelho, e não usa treino, Chat, MCP nem chave de API. Seus dados de treino ficam onde estão; só o papel muda.
1. **Antes:** exporte a conta (Conta → Privacidade e dados → Exportar) e anote o id dela (`/api/account`).
2. **Migration:** `npm run db:migrate:remote -w @ciclo/worker` aplica `0248_234_conta_admin.sql` (coluna `espelho_autorizado`, `invites.papel` e a tabela `admin_log`; não mexe em dado). Depois, o deploy. A partir daqui a conta atual (ainda `owner`) só abre Conta → Pessoas: faça o passo 3 logo.
3. **Passo manual:** no iPhone, Conta → Pessoas e Convidar → **Separar a conta de administração**: informe **outro e-mail** (ex.: um apelido `+admin`) e gere o convite (Face ID). Abra o link no aparelho onde a passkey da administração vai ficar e crie a passkey (vale **1 hora**, uma vez; gerar outro invalida o anterior). Faça logo depois de entrar com a passkey: as ações de administração só aceitam Face ID por passkey (código de recuperação e Google não valem).
4. **Resultado** (numa transação só): a conta nova vira `owner`, vazia; a atual vira `user` com todos os dados, tokens do MCP e chaves; os convites e o log passam para a administração. Confira: na conta de treino, Hoje abre; na de administração, Pessoas mostra o registro "Conta de administração criada".
5. **Espelho (staging):** na administração, Pessoas → **Autorizar espelho** na sua conta de treino (Face ID). Sem a marca, `/api/dev/espelho` recusa.
6. A conta de treino passa a ocupar 1 vaga da fase; se a fase estiver no teto, suba o teto em 1.

**Rollback** (só se algo der errado; os dados de treino não saem do lugar). Com os ids `<treino>` e `<admin>`, rode **um comando por vez, nesta ordem** (o `wrangler d1 execute` não promete transação entre comandos; cada um é idempotente, então se parar no meio é só rodar de novo a partir do primeiro):
```
npx wrangler d1 execute ciclo-db --remote --cwd apps/worker --command "UPDATE invites SET created_by = '<treino>' WHERE created_by = '<admin>'"
npx wrangler d1 execute ciclo-db --remote --cwd apps/worker --command "UPDATE admin_log SET user_id = '<treino>' WHERE user_id = '<admin>'"
npx wrangler d1 execute ciclo-db --remote --cwd apps/worker --command "DELETE FROM invites WHERE papel = 'owner'"
npx wrangler d1 execute ciclo-db --remote --cwd apps/worker --command "UPDATE user SET espelho_autorizado = 0 WHERE id = '<treino>'"
npx wrangler d1 execute ciclo-db --remote --cwd apps/worker --command "DELETE FROM sessions WHERE user_id = '<admin>'"
npx wrangler d1 execute ciclo-db --remote --cwd apps/worker --command "UPDATE user SET role = 'user' WHERE id = '<admin>'"
npx wrangler d1 execute ciclo-db --remote --cwd apps/worker --command "UPDATE user SET role = 'owner' WHERE id = '<treino>'"
```
- A ordem importa: só pode existir um `owner` (índice único), então a administração cai para `user` antes de a conta de treino voltar a `owner`. Entre os dois últimos comandos não há owner: nada quebra, só ninguém administra até o último rodar.
- Apagar os convites `papel = 'owner'` (usados e pendentes) é o que deixa refazer a separação depois (com um usado, gerar outro dá 409 `admin_separado`). A marca do espelho volta a 0 (ligue de novo depois, se refizer). As sessões da administração caem.
- Confira: `SELECT id, role, espelho_autorizado FROM user WHERE role = 'owner' OR id IN ('<treino>', '<admin>')`. Depois apague a conta `<admin>` pela própria tela ou deixe-a como conta comum vazia. Com o código de antes da #234 de volta (reverter o deploy), a migration (colunas, índice e tabela novas) pode ficar.

## No celular (academia)
1. Abra a URL no Chrome (Android) ou no Safari (iPhone) → código no e-mail → **Adicionar à tela inicial**.
2. Permita **notificações** (fim do descanso; veja o Web Push acima, no iPhone só com o app instalado) e o **microfone** (comida e pedidos).
3. Sem sinal? O app abre do cache, e as séries entram na fila e sobem quando a conexão voltar ("Offline · N na fila" no topo).

## Claude: connector (celular e Desktop)
claude.ai → **Connectors → Adicionar connector personalizado**:
- Nome: `Ciclo` · URL: `https://ciclo.<sua-conta>.workers.dev/mcp` · autenticação: **No sign in**
- Request headers: `Authorization: Bearer <token ciclo_… do passo 5>`

Depois disso, ele funciona no app do Claude no celular, no Desktop e no Claude Code (os connectors do claude.ai aparecem lá).

## Claude Code no Mac (ponte local, com upload de arquivos)
```bash
cp .mcp.json.example .mcp.json   # edite CICLO_URL e CICLO_TOKEN (token ciclo_… do passo 5; o .mcp.json está no .gitignore)
claude                           # /mcp → "ciclo" conectado
```

## Conta de custo do piloto (50 participantes e o dono)

| Recurso | Uso no piloto | Margem no plano grátis |
|---|---|---|
| D1 | 50 × 400 = 20.000 requisições de escrita por dia, mais as do dono. Cada requisição pode escrever várias linhas e índices. | 100.000 linhas escritas/dia. O app estima 10 linhas por requisição de escrita. Entram: escritas aceitas e as recusadas por validação (400), que chegam a gravar; uploads (API e MCP) só entram depois de aceitos. Não entram: recusas por cota (429) e as linhas de `rate_limit` por conta, mesmo nas recusas. O próprio contador (1 linha em `uso_dia`) está dentro das 10. Com essa estimativa, 7.000 requisições acionam o alerta do dono e 9.500 acionam a trava de uploads e convites. As cotas individuais permitem ultrapassar o orçamento se todos as usarem por inteiro. |
| R2 | 50 × 150 MB = 7.500 MB (cerca de 7,32 GiB), mais a mídia do dono. Arquivos antigos acima da cota e itens na lixeira também ocupam espaço. | O app compara o total guardado com 10 GiB e trava novos uploads a 95%. A cota do dono depende dessa margem global. |
| Workers | A conferência periódica a cada 30 s corresponde a 120 requisições por hora de aba visível. Com 51 abas visíveis durante uma hora, são 6.120 conferências, além das retomadas e do uso interativo. | 100.000 requisições/dia e 10 ms de CPU por requisição. O cron de produção executa cerca de 1.440 vezes por dia. |

O piloto usa Workers Free. Para ajustar as cotas sem deploy, o dono com Face ID recente pode editar `cotaEscritasDia` e `cotaR2Mb` em `PATCH /api/account/fases/:id`. As contas dessa fase usam os novos valores na próxima requisição.
