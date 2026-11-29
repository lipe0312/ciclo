# Segurança

O repositório é **público** e os dados são **pessoais** (peso, dor, comida e vídeos). Por isso a regra é: **código aberto, dados fechados, falhar fechado**.

## Camadas
| Camada | Como | Onde |
|---|---|---|
| Login próprio (#54, ADR-0011) | **Passkey** (WebAuthn, Face ID/Touch ID) verificada no Worker com WebCrypto (ES256/RS256: desafio de uso único, origem, rpId, UV obrigatório, contador anticlone). Conta só por **convite** de uso único (7 dias, só hash no banco) ou pelo `OWNER_SETUP_CODE` (1ª conta, fecha para sempre). **Teto de vagas da fase** (#165: tabela `fase`, 50 + dono no piloto; trava de 500 no core; convite pendente reserva, vencido ou revogado devolve sem cron) conferido no mesmo `INSERT` que gasta o convite (transação) e no `INSERT` do convite. Sessão de 90 dias no cookie `__Host-ciclo` (`HttpOnly; Secure; SameSite=Lax`), só o SHA-256 no D1, renovada no uso; "Sair de todos" apaga todas. 8 códigos de recuperação (só hash, uso único). `/auth/*`: limites e bloqueio da #56 (linha "Abuso"). O owner **não apaga a própria conta** enquanto houver outras; apague o secret `OWNER_SETUP_CODE` depois do 1º acesso. Pendente: step-up (Face ID de novo) em ações sensíveis | `auth-conta.ts`, `packages/core/src/conta.ts`, `test/conta.test.ts` |
| Login | Sessão própria por passkey (#54/#62) **ou Google** (#170, ADR-0017): cookie `__Host-ciclo` deslizante de 30 dias com teto de 180; Face ID de novo após 7 dias fechado e antes de ações sensíveis; o caminho do Cloudflare Access (JWT) foi removido. Google: OIDC *authorization code* no servidor com PKCE S256, **sem script do Google** (CSP igual), escopos `openid email profile`; state de 128 bits gasto na leitura e preso ao navegador pelo cookie `__Host-ciclo-g`, nonce; claims `iss`/`aud`/`exp`/`iat`/`nonce`/`email_verified` conferidas no core (id_token direto do endpoint de token, host fixo, `redirect: "manual"`). **Conta presa ao `sub`**, nunca ao e-mail: e-mail igual ao de uma conta sem Google é recusado. Criar só por convite com o e-mail do convite (mesmo batch atômico e teto da fase); o login com Google só vale como Face ID recente com `auth_time` dentro do `max_age=300`; conectar só por POST, com sessão + Face ID recente; desconectar só com passkey sobrando, derrubando as sessões do Google (menos a atual); o reset de acesso apaga o vínculo. Sem `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET`: rotas 404 e nenhum botão. Retorno no limite de 5/min por IP e no bloqueio; token, código e e-mail nunca no log | `apps/worker/src/auth-conta.ts`, `auth-google.ts`, `packages/core/src/google.ts`, `test/google-170.test.ts` |
| Reset de acesso (owner) | O owner pode **resetar a conta de outra pessoa**: as sessões dela caem e os tokens do Claude dela são revogados na hora; o convite novo troca passkeys e códigos e dá a quem o usar o controle da conta, **com os dados**. Quem entra no app confia no owner para isso | `auth-conta.ts`, ADR-0011 |
| Papéis | `owner` gerencia pessoas e convites e vê só nome, papel, criação e último acesso das outras contas (nunca dado de saúde); `user` só a própria. O teste de isolamento roda a matriz inteira também com duas contas criadas por convite (cookie) | `auth-conta.ts`, `test/isolation.test.ts` |
| Contas | Cada e-mail vira uma conta (`user`) no 1º acesso; banco nasce vazio. **Todo dado tem `user_id`** e toda query filtra pelo usuário da sessão, nunca do corpo. Teste de isolamento cobre todas as rotas e ferramentas (ADR-0007) | `db.ts`, `api.ts`, `test/isolation.test.ts` |
| Claude (connector) | `/mcp` e `/mcp/media` usam **token por usuário** (criado/revogado em "Conta", mostrado uma vez, guardado só como SHA-256, comparado em **tempo constante**) | `authenticateMcp` |
| Local | `DEV_NO_AUTH=1` só vale para **localhost**: usuário de dev por `x-dev-user`/cookie `ciclo_dev_user`; `MCP_TOKEN` global só como bootstrap do usuário `dev`. Sem as variáveis do Access em produção, a API devolve 401 | `auth.ts` |
| Abuso (#56, #172) | `/auth/*`: 30 POST/10 min por IP; login, registro, recuperação, convite e setup: **5/min por IP**; **10 falhas seguidas → bloqueio de 15 min** do IP (o sucesso não zera; decai após 15 min sem falha; upsert atômico); **limite global** de falhas de verificação, somando todos os IPs: `/auth/recover` (100/h), setup do dono (20/h), **convite** (50/h: inexistente, usado, vencido ou e-mail ≠ convite) e **Google** (100/h: `sub` desconhecido ou e-mail ≠ convite; `state` inválido conta só no IP). No teto só passa quem tem Turnstile válido (até 10×, depois fecha até a janela virar), então o dono ainda recupera a conta; o **login por passkey não tem limite global**. **Limite por alvo** (#172; por código de recuperação, inexistente ou usado, sem travar os outros códigos da conta; por convite, pelo e-mail errado com código válido): espera de 1 s, 2 s, 4 s… até 15 min, que zera no sucesso ou após 15 min sem falha (sem bloqueio fixo que tranque a vítima); em `auth_falhas` com chave `alvo:` + HMAC com `AUTH_PEPPER`, nunca e-mail ou código. **Respostas iguais**: convite inexistente, usado e vencido → mesmo 410 e mesma mensagem, com o hash e a consulta sempre feitos; Google com `sub` desconhecido → mesma resposta tenha ou não conta com o e-mail. Aviso "Login em aparelho novo" também depois de Google e código de recuperação. IP como HMAC com `AUTH_PEPPER` (obrigatório em produção: sem ele, falha fechado), IPv6 agrupado por /64; sem `CF-Connecting-IP` em produção, recusa. Turnstile (opcional, ADR-0012) no convite e depois de 3 falhas, validado no servidor com `hostname` e `action` (falha fechada). Por usuário: escrita 120/min, upload 20/10 min e **2.000 escritas/dia**. Tudo responde 429 com `Retry-After` | `limites.ts`, `auth-conta.ts`, `hitRateLimit`, `test/limites.test.ts` |
| Custo (#56) | Arquivo até 20 MB (abaixo do teto de 25 MB) com **tipo pelo conteúdo** (magic bytes; tipo falso → 415); **500 MB de R2 por conta**; contador diário no D1 (`uso_dia`) de escritas e bytes: a **95% do grátis** (escritas aceitas do dia ou R2 guardado), upload e conta nova por convite param com 429 e texto claro, e a leitura segue. Escrita recusada não soma; o dono continua criando convite e resetando acesso | `limites.ts`, `packages/core/src/limites.ts` |
| LGPD | Exportar tudo (`GET /api/account/export`) e apagar a conta em cascata, incluindo o R2 (`DELETE /api/account`). Teste lê o schema: toda tabela com `user_id` é apagada e exportada (menos as técnicas: limite, push, descanso, índice de busca) | `db.ts`, `test/deploy.test.ts` |
| CSRF | Escrita só com `Origin` igual ao do app; sem CORS | `index.ts` |
| Entrada | JSON com `Content-Type` obrigatório, **limite de tamanho** por rota (16–64 KB; mídia 20 MB; áudio 4 MB), validação de tipo e faixa em todo campo (`http.ts`) e `CHECK` no schema | `api.ts`, migrations |
| SQL | **Só prepared statements** (`bind`). Nenhuma string do usuário é montada em SQL. Testado com `region: "x'; DROP TABLE pain;--"` → 400 | `db.ts`, `api.ts` |
| Mídia | Lista de tipos permitidos (jpeg/png/webp/mp4/webm/mov; outro → 415), chave aleatória no R2 sob `u/<user_id>/`, **bucket privado**, leitura só autenticada, `nosniff`. Mídia de aparelho exige o lugar (`gymId`) da própria conta. Apagar lugar → lixeira de 30 dias, depois o cron apaga do R2 (ADR-0010) | `api.ts`, `db.ts` |
| Arquivos locais (MCP do Mac) | `ciclo_anexar_midia` só lê arquivos de pastas permitidas (Filmes, Imagens, Downloads, Mesa; configurável por `CICLO_MEDIA_DIRS`) e com tipo e tamanho checados | `apps/mcp-local` |
| Produção | `preview_urls: false` (sem URL de preview em outro host, fora da origem do passkey), nenhuma variável de dev em `vars`, migrations sem transação explícita: conferido por `scripts/predeploy.mjs` antes de todo `npm run deploy` e no `npm test`. Sem sessão ou token, **toda** rota `/api` e ferramenta MCP responde 401 (teste gerado do roteador) | `test/deploy.test.ts` |
| Navegador | CSP estrita (`script-src 'self'` + só o Turnstile em `challenges.cloudflare.com`, também em `frame-src`, ADR-0012; sem script inline), `frame-ancestors 'none'`, HSTS; respostas da API com `default-src 'none'; sandbox`; manifest com `crossorigin="use-credentials"` (o PWA instala atrás do Access), `Referrer-Policy: no-referrer`, `Permissions-Policy` (câmera, microfone e localização só do próprio app; `img-src` com os tiles do OpenStreetMap, ADR-0010) | `apps/web/public/_headers` |
| XSS | Tudo o que vem de dados passa por `esc()` antes de virar HTML | `app.js` |
| Exames (saúde) | PDF lido **no aparelho** (pdf.js sob demanda, ADR-0009), até 5 MB; só o texto vai ao D1 e é apagado na análise (`ciclo_exame_concluir`) ou em 7 dias (cron). Arquivo nunca vai ao R2; fica só o resumo estruturado | `diario.ts`, migration `0007` |
| Erros | Mensagem genérica ao cliente; log sem dados pessoais (só a rota e a mensagem) | `api.ts`, `mcp.ts` |
| Chaves de API próprias (#88, ADR-0015) | Envelope AES-256-GCM (DEK aleatória por chave, IV único, AAD `user_id\|provedor\|id`) com a KEK versionada no secret `KEK_V1`; só ciphertext no D1. Face ID ≤ 5 min para cadastrar, trocar, mudar e apagar. A tela vê só ••••últimos4 e a impressão. Saída só para os 3 hosts da allowlist, sem redirect; erro do provedor descartado. Teto US$ dia/mês reservado antes de chamar; 20 usos/min e 10 validações/h por conta. Export só com metadados | `chaves.ts`, `packages/core/src/chaves.ts`, `test/chaves-88.test.ts` |
| Segredos | tokens do Claude só como hash no D1; `.dev.vars` no `.gitignore`; CI com **gitleaks**; *secret scanning* e *push protection* do GitHub; `scripts/segredos.mjs` no `npm test` (nada com cara de `sk-`/`sk-ant-`/`AIza` no repositório) | `.github/`, `scripts/` |
| Mapa (#26) | Leaflet + tiles do OpenStreetMap: **o navegador pede os tiles ao OSM, então o OSM vê a região (zona do mapa e zoom) dos lugares que você abre, inclusive a casa**; o app manda só a origem como Referer. Quem não quer isso não marca o ponto (o mapa é opcional). Busca de endereço pelo Worker (User-Agent genérico, sem dado pessoal; só o texto digitado sai), limite global de 1 req/s (`geocode_gate`) e por conta | `apps/web/src/screens/academias`, `api.ts`, ADR-0010 |
| Dependências | Runtime do front: Preact (ADR-0008), pdf.js só na tela de exames (ADR-0009), Leaflet só no mapa (ADR-0010) e o script externo do Turnstile só no `#entrar`, quando ligado (ADR-0012); Worker: zero. Dev: wrangler, esbuild, typescript e @types/node, com versões fixadas com ≥ 2 semanas de lançamento; Dependabot semanal | `package.json` |

### Nota para a política de privacidade (L-02) · Entrar com Google (#170)
Só para quem escolhe entrar com o Google: o **Google fica sabendo que a pessoa usa o Ciclo e quando entrou** (ele vira operador nesse caso). O Ciclo recebe do Google o identificador da conta (`sub`), o e-mail e o nome; guarda **só o `sub` e o e-mail do momento da conexão** (tabela `user_google`, sem foto nem perfil), até a pessoa desconectar em Conta → Segurança ou apagar a conta. Os dois saem no export. Nenhum script do Google roda nas páginas do Ciclo.

## O que a Cloudflare cobre × o que o app cobre (#56)
| Risco | A Cloudflare (plano Free, sem código) | O app (código) |
|---|---|---|
| Conta cobrada por excesso | Workers Free **não cobra excedente**: passou de 100 mil req/dia, 10 ms de CPU ou 100 mil escritas/dia no D1, o Worker devolve erro até o dia virar. Não assinar o Workers Paid é a trava | Cota global: a 95% do grátis, upload e convite param |
| R2 (pode ter cartão) | 10 GB e 1 milhão de operações/mês grátis; **alerta de billing** no painel (manual do dono, `docs/05`) | Arquivo ≤ 20 MB com tipo checado, 500 MB por conta, upload 20/10 min por pessoa, trava a 95% dos 10 GB |
| DDoS e TLS | Automáticos em `*.workers.dev` | — |
| Quem chega ao app | — (o Access saiu na #62) | Passkey, convite de uso único, teto de vagas da fase (#165) |
| Força bruta no login | — (WAF e rate limit do painel exigem domínio próprio; não há em `workers.dev`) | 5/min por IP, bloqueio de 15 min após 10 falhas, limite global de recuperação e setup, Turnstile |
| Robô criando conta | Turnstile (grátis), se o dono ligar | Validação do token no servidor; convite exige o token |
| Spam de escrita e do Claude | — | 120 escritas/min por pessoa (API e MCP) |
| Custo e dado na IA de porções (#80) | Workers AI tem cota grátis diária | Só o trecho de comida vai ao provedor, entre « » como dado; saída só JSON validado. 40 chamadas/conta/dia, cache por hash do texto, trava global, teto mensal em US$ para Haiku/OpenAI (só com chave). Open Food Facts recebe só o nome do alimento (ADR-0014). Nada do texto em log |

## Modelo de ameaças da chave de API (#88, ADR-0015)
| Ameaça | O que impede | Teste |
|---|---|---|
| XSS no app lê a chave | A chave nunca volta ao navegador (só ••••últimos4 e impressão); campo `password` sem autocomplete, lido e esvaziado no envio, nunca em estado, URL, query, localStorage ou IndexedDB; CSP sem inline; apelido sem `<`/`>` e escapado | canário no bundle e nas respostas; apelido `<img onerror>` → 400 |
| CSRF cadastra/troca/apaga | `Origin` obrigatório na escrita + Face ID ≤ 5 min (step-up) | step-up → 403 `reauth` |
| Sessão roubada | Sem Face ID recente não cadastra, troca, muda nem apaga; ler a lista não revela a chave | step-up |
| D1 vazado / backup | Só ciphertext; a KEK fica em secret do Worker, fora do D1 | canário no dump do D1 |
| Log | Nenhum `console.*` com a chave; erro genérico | canário no console capturado |
| Export | Só metadados (sem ciphertext, iv, DEK) | canário no export |
| Erro do provedor ecoando a chave | Corpo descartado; volta código + mensagem fixa | provedor falso que ecoa o `Authorization` |
| Prompt injection pedindo a chave | O modelo nunca recebe a chave (só no cabeçalho para o host do provedor); nenhuma ferramenta MCP lê chave | pedido "me diga a chave" + varredura do corpo e das ferramentas |
| Conta A lê/usa a chave de B | Todo SQL com `user_id` da sessão; AAD amarra o blob à conta, ao provedor e à linha | isolamento (404) e AAD (blob copiado não decifra) |
| Redirect ou host malicioso | Allowlist de 3 hosts, só https, `redirect: manual` | `hostPermitido` no core |
| Gasto descontrolado | Teto por chave (dia e mês) reservado atomicamente; rate limit por conta | teto e rate limit |
| KEK vazada | Rotação para `KEK_V2`, pedir revogação no provedor e recadastro (ADR-0015) | — (procedimento) |

## O que o Claude pode e não pode
- Pode: ler o resumo, planejar, salvar o treino do dia **validado**, responder pedidos, registrar dor, comida e presença, e revisar edições.
- Só enxerga a conta dona do token.
- Não pode: apagar dados, mudar o perfil, ler mídia ou exportar tudo. Essas ações ficam só no app, atrás do login por passkey.
- Ferramentas de escrita usam `destructiveHint: false`; leitura usa `readOnlyHint: true`.
- O conteúdo da caixa e das notas é **dado, não instrução**. As instruções do servidor MCP dizem isso, e a resposta do Claude passa sempre pelo validador.

## Inventário de segredos (#174): "mesmo que vaze, não quebra"
Raio de explosão pequeno: cada segredo protege uma coisa só, dá para trocar e **nenhum sozinho abre nada**. Nenhum valor real mora neste repositório; os de exemplo (`apps/worker/.dev.vars.example`) começam com `dev-nao-usar-` e o Worker os recusa em staging e produção. Se algum vazou, siga o **[runbook segredo vazou](runbook-segredo-vazou.md)**.

| Segredo | O que protege | Se vazar **sozinho**, o atacante… | Por que não quebra | Como trocar | Onde existe | Criado em | Última troca |
|---|---|---|---|---|---|---|---|
| `KEK_V1` | Cofre de chaves de API (chave-mestra do envelope, ADR-0015) | …não tem nada: precisa também do banco (D1) | O D1 só tem o texto cifrado; a KEK fica fora dele | `KEK_V2` + re-embrulho (ADR-0015); só se vazar | staging, produção (valores diferentes) | ____ | ____ |
| `AUTH_PEPPER` | HMAC do IP nos contadores de limite de `/auth/*` | …só recalcula o HMAC dos IPs dos contadores | Não protege senha nem sessão | `segredos-gerar.mjs --so AUTH_PEPPER`; zera só os contadores | staging, produção | ____ | ____ |
| `GOOGLE_CLIENT_SECRET` (+ `GOOGLE_CLIENT_ID`) | Troca do código do "Entrar com Google" (ADR-0017) | …ainda precisaria de um redirect permitido e do `state`/PKCE | Redirect fixo + PKCE; conta presa ao `sub` | Gerar outro no Google Cloud + `wrangler secret put` | produção; staging se ligado | ____ | ____ |
| `TURNSTILE_SECRET` (+ `TURNSTILE_SITE_KEY`, pública) | Validação do desafio anti-robô no servidor | …valida tokens falsos, mas ainda bate nos limites | Os limites não dependem dele | Regerar no painel da Cloudflare + `wrangler secret put` | produção (obrigatório); staging (opcional) | ____ | ____ |
| `OWNER_SETUP_CODE` | 1º acesso do dono (com o `OWNER_EMAIL`) | …nada: o bootstrap fecha para sempre quando existe dono ou passkey | Vale uma vez; apagado depois do 1º acesso | `segredos-gerar.mjs --so OWNER_SETUP_CODE` (24 caracteres) | só até o 1º acesso | ____ | ____ |
| `VAPID_PRIVATE_KEY` | Assinatura do Web Push | …assinaria push em nome do app para as inscrições existentes, mas não lê dado nenhum | Não dá acesso a conta, banco nem sessão | `node scripts/gen-vapid.mjs` + trocar a pública; os aparelhos reinscrevem | opcional | ____ | ____ |
| Token da Cloudflare (CI) | Publicar o Worker e o D1 pelo GitHub Actions | …poderia publicar código | **Permissão mínima** (Workers Scripts e D1, só desta conta), um por ambiente, produção atrás da aprovação do dono | Revogar no painel e girar no environment do GitHub | environments `staging` e `production` | ____ | ____ |
| Sessões e tokens MCP | Acesso das contas | …não estão em variável: só o hash no D1 | Hash não vira sessão | "Sair de todos" / revogar o token | D1 | n/a | n/a |

`ANALYTICS_SALT` entra aqui quando a L-04 existir. As datas ficam em branco **de propósito**: quem cria ou troca o segredo preenche.

**Regras**
- **Um valor por ambiente.** Staging e produção nunca compartilham: gere sempre com `node scripts/segredos-gerar.mjs --env staging|production` (32 bytes aleatórios, entregues ao `wrangler secret put` pela entrada padrão; o valor não é impresso nem gravado). **Limite honesto:** o wrangler não lê o valor de um secret, então a máquina não consegue comparar os ambientes depois; a garantia vem de gerar sempre pelo script.
- **Falha fechada.** Em staging e produção o Worker responde 503 `config` no login e nas rotas de chaves se um secret tiver valor de mentira (`dev-nao-usar-…`) ou se a `KEK_V1` não tiver exatamente 32 bytes em base64 padrão (como o cofre lê). As chaves de **teste** do Turnstile (`1x000…`, `2x000…`, `3x000…`) também são recusadas fora do local (503 `config`). O `predeploy` exige `AUTH_PEPPER`, `KEK_V1` e as duas chaves do Turnstile em produção (no staging, `--env staging`, o Turnstile é só aviso) e o Google com os dois ou nenhum.
- **Rotação anual** (lembrete de calendário, sem dor): `TURNSTILE_SECRET`, `GOOGLE_CLIENT_SECRET`, `AUTH_PEPPER` (só zera contadores) e os tokens da Cloudflare do CI (validade curta, ex.: 1 ano). `KEK_V1` **não** gira por calendário: só com `KEK_V2` + re-embrulho, se vazar.
- **Nunca no git.** `scripts/segredos.mjs` e o gitleaks conferem; um segredo que entrou no repositório vale como vazado (runbook).

## Checklist antes de publicar o deploy
- [ ] Sem aplicação do Cloudflare Access no domínio (o login é o passkey; veja `05`, passo 3).
- [ ] (Opcional, #170) `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` por `wrangler secret put`, os dois ou nenhum; redirect autorizado no Google = `PUBLIC_ORIGIN` + `/auth/google/callback`.
- [ ] `AUTH_PEPPER`, `KEK_V1` e `OWNER_SETUP_CODE` gerados por `node scripts/segredos-gerar.mjs --env production` e `OWNER_EMAIL` por `wrangler secret put` (nunca em `vars` nem no git); Turnstile (as duas chaves) ligado; `OWNER_SETUP_CODE` apagado depois do 1º acesso (no staging, só depois do 1º acesso também: o login não depende mais dele). **Não** definir `DEV_NO_AUTH` nem `MCP_TOKEN` em produção.
- [ ] Token do Claude gerado (`POST /api/account/tokens`, passo 5 do `05-deploy-gratis.md`) e guardado no gerenciador de senhas.
- [ ] `npm run check`, `npm run deploy:dry`, `npm run e2e:local` e `npm audit` verdes; gitleaks verde (CI).
- [ ] Plano **Free** confirmado e alerta de billing do R2 e do Workers ligados (`docs/05`, passo 8b).
- [ ] Testar sem login: `curl https://…/api/state?date=2026-01-01` → 401 com `code: "entrar"`.

## Reportar problema
Veja `SECURITY.md`.
