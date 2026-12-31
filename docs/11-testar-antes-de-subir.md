# Testar antes de subir (no computador, sem túnel e sem login)

Cada teste abre direto na tela que importa, num banco de cenário conhecido e fictício. Nunca toca a produção: só `--local`, num D1 próprio em `.wrangler/cenarios/<nome>` (há teste que garante isso).

## Cenários
`npm run dev:cenario -- --lista` mostra o que cada um tem.

| Cenário | O que tem | Use para |
|---|---|---|
| `vazio` | conta recém-criada (nome, sobrenome, sexo, termos e aceite de maior de 18). Sem perfil, academia, treino, comida ou dor | Primeiros passos, primeiro cadastro de coisas, Hoje vazio |
| `semi` | Perfil respondido, 1 academia, 2 semanas de treinos, check-ins, 1 dor leve, comida de 3 dias | Hoje, Semana, Treino, Diário, Comida, Corpo, gráficos |
| `dono` | o `semi` + papel de dono, 2 convites (1 pendente), 3 de 10 vagas | Conta, convites, vagas |

## Subir
```bash
npm run dev:cenario -- vazio --tela primeiros-passos/0   # abre o navegador já logado, na tela
npm run dev:cenario -- semi --tela hoje
npm run dev:cenario -- vazio --reset                     # de outro terminal: volta ao início sem derrubar o servidor
npm run dev:cenario -- vazio --com-login                 # banco vazio e login de verdade (DevTools → WebAuthn)
```
No navegador há o botão discreto "↺ cenário" (só em localhost, só neste modo). Opções: `--porta N`, `--sem-abrir`.

## Roteiro manual: primeiro acesso
Rode `npm run dev:cenario -- vazio --tela primeiros-passos/0` e confira em 390 e 1280 px:
1. Passo 1 sem nada marcado; escolha objetivo e foco; Continuar habilita.
2. Volte e avance: objetivo e foco continuam.
3. Recarregue no meio: volta no mesmo passo, com as respostas.
4. Músculos sem pré-marcação; marque 2 e a ordem fica salva.
5. Rotina, Onde, Dores, Dados básicos, Como você se vê e Comida: nada pré-marcado; cada resposta sobrevive a voltar e recarregar.
6. Pular etapa não perde o que já foi respondido.
7. Resumo mostra o objetivo e o foco escrito.
8. Gerar semana termina sem erro e o Hoje mostra o treino.
9. `--reset`, abra `primeiros-passos/0` e toque em Pular por agora: Hoje vazio com o cartão "Complete o Perfil de treino", sem erro.
10. Menu ⋯: cada item faz o que diz.
11. Console sem erro nem aviso de validação.

## Automático
```bash
npm run e2e:primeiro-acesso   # cenário vazio, roteiro acima (Chrome headless, sobe e derruba o servidor sozinho, porta 8793)
npm run e2e:pular             # cenário vazio, Pular por agora no passo 1
npm run e2e:convite-novo      # convite novo: cadastro pelo convite
npm run e2e:convite-tema      # convite: escolher o tema ou pular
npm run e2e:convite-app       # convite aberto no app
npm run e2e:instalar          # tela de instalar o app
npm run e2e:treino-atual      # treino do dia
npm run e2e:navegacao         # navegação entre as telas
npm run e2e:chat              # Chat
npm run e2e:sem-academia      # treino sem academia cadastrada
npm run e2e:teclado           # teclado e foco
npm run e2e:diario            # Diário
npm run e2e:mcp               # MCP (scripts/e2e-mcp.mjs)
npm run e2e:treino-cartao     # cartão do exercício: corrigir e desfazer série, trocar e sair salvando
npm run e2e:treino-abas       # abas do Treino: gerar, biblioteca e cardio
npm run e2e:comida            # Comida: registrar, ajustar, desfazer e apagar
npm run e2e:dores             # mapa de dores
npm run e2e:evolucao          # gráficos da Evolução
npm run e2e:conta             # Conta: tema e exportação
npm run e2e:transicao         # transição entre telas
```
Falham no primeiro passo errado e dizem qual, e qualquer erro ou aviso no console reprova o passo. Os 11 roteiros do `gate` (`primeiro-acesso`, `convite-novo`, `convite-tema`, `convite-app`, `pular`, `treino-atual`, `navegacao`, `chat`, `mcp`, `diario`, `sem-academia`) rodam no `npm run gate` (= `npm run check` + eles) e, no CI, um a um no job `e2e` (depois do `build`); o `check` roda em outro job. `instalar`, `teclado`, `treino-cartao`, `treino-abas`, `comida`, `dores`, `evolucao`, `conta` e `transicao` existem como `npm run e2e:<nome>`, fora do `gate` e do CI. O `npm run check` continua só com typecheck, testes e build (rápido, sem Chrome), para rodar a cada commit.

## O caminho de uma mudança (#164, D17 e N8)
```
1. LOCAL      npm run dev:cenario -- semi · npm run check a cada commit · npm run gate antes do PR
2. PR         CI (.github/workflows/ci.yml): check + e2e (Chrome headless) + deploy-dry + gitleaks. Qualquer um vermelho = PR vermelho
3. MERGE      deploy.yml, job "staging" sozinho, depois do mesmo CI verde: confere o commit no ar → migrations no staging → deploy com APP_VERSION=<commit> → smoke
4. ENSAIO     você abre o staging (https://ciclo-staging.<conta>.workers.dev) e testa no iPhone
5. PRODUÇÃO   Actions → deploy → Run workflow (ref já na main, padrão main) → você aprova no environment production →
              anota o ponto de restauração do D1 → migrations → deploy com APP_VERSION=<commit> → smoke → confere o commit no ar
6. SE QUEBRAR rollback (abaixo)
```
- **A produção só sai pelo Actions.** O `npm run deploy` local recusa e aponta para cá. Só em emergência (Actions fora do ar): `CICLO_DEPLOY_LOCAL=1 npm run deploy`; depois, rode o deploy pelo Actions para a versão no ar voltar a ser um commit conferido.
- **Versão no ar = commit.** O CI faz `wrangler deploy --var APP_VERSION:<sha>` e o `/api/health` devolve `{ ok, version, ambiente }` (`ambiente`: `"staging"` no staging, `null` na produção). No local continua `dev`.
- **Smoke** (`node scripts/smoke.mjs <url> --sha <commit> --ambiente staging|producao`): `/api/health` 200 com o ambiente e o commit, `/` 200 com CSP, `/mcp` sem token → 401, `/api/state` sem sessão → 401. Com `CF_ACCESS_CLIENT_ID` e `CF_ACCESS_CLIENT_SECRET` no ambiente, manda o *service token* do Cloudflare Access (staging fechado, #167). A saída nunca mostra cabeçalho nem corpo.
- **O staging não volta no tempo (#756).** Merges seguidos disparam vários deploys, e a CI do mais antigo pode terminar por último. Antes das migrations, o job lê o `version` do `/api/health` do staging e compara no git (`scripts/staging-commit.mjs`). Os deploys esperam numa fila (`concurrency` com `queue: max`), um por vez.

  | Commit publicado em relação ao commit do job | O job |
  |---|---|
  | é anterior, ou é o mesmo (rerun) | publica |
  | é mais novo | **não publica** (sem migrations nem deploy) e termina verde com o aviso "commit ultrapassado" |
  | health fora do ar, sem commit válido ou staging nunca publicado | publica, com aviso |
  | fora do histórico ou de outra linha (branch) | publica, com aviso |

  Para publicar uma versão antiga de propósito, use o disparo manual (seção Rollback). "Re-run" de um run de push também é recusado se o commit dele for mais antigo que o publicado.
- **Os jobs de deploy só rodam em `lipe0312/ciclo`** (fork não publica nada) e nunca cancelam um deploy em andamento. O CI nunca usa `pull_request_target`: PR de fork roda sem segredo.

### O que cada environment do GitHub precisa (Settings → Environments; ligar é a #167)
| Nome | Tipo | `staging` | `production` |
|---|---|---|---|
| `CLOUDFLARE_API_TOKEN` | secret | token só do staging | token só da produção |
| `CLOUDFLARE_ACCOUNT_ID` | secret | id da conta | id da conta |
| `D1_DATABASE_ID` | secret | id do `ciclo-db-staging` | id do `ciclo-db` |
| `CF_ACCESS_CLIENT_ID` / `_SECRET` | secret | service token do Access (quando o Access ligar) | não usa |
| Proteção | | só a branch `main` | *required reviewer*: o dono; só a branch `main` |

Sem esses valores o job falha logo no 1º passo dizendo o que falta ("environment staging sem CLOUDFLARE_API_TOKEN: veja a issue H-02"). Nunca coloque esses segredos no nível do repositório: o token de produção só existe no environment `production`, e só é entregue depois da sua aprovação.

**`database_id` fora do git.** O repositório público fica com o placeholder `00000000-…`. No runner, `node scripts/predeploy.mjs --gerar-config <staging|production>` grava `apps/worker/wrangler.deploy.jsonc` (fora do git, só no CI) com o id do secret (secret, não variable: variable aparece no log público), e o wrangler roda com `--config` nessa cópia; o `predeploy --config <arquivo>` confere a cópia, e o log do CI nunca mostra o id. A sua mudança local do `wrangler.jsonc` com os ids reais pode ser descartada.

**Permissão mínima de cada token** (Cloudflare → My Profile → API Tokens → Create Custom Token, um por ambiente):
- *Account* → **Workers Scripts: Edit** e **D1: Edit**, só na conta do Ciclo (*Account Resources*: Include → a sua conta).
- **Sem** permissão de zona, DNS, R2 admin, Access ou usuário. Se o `predeploy` avisar que não listou os secrets, o token está sem Workers Scripts.
- Opcional: *Client IP Address Filtering* não serve (os IPs do runner mudam); prefira validade curta (ex.: 1 ano) e renovar.

## Ensaio com espelho (#169, D17)

**Só a conta de treino do dono** pode ser marcada para o espelho (22/12): é a que tem o e-mail do secret `OWNER_EMAIL`, na produção e no staging. Para outra conta o servidor responde 403 `espelho_so_dono`.
Para testar o staging com cara de uso real (meses de treino, diário, comida, semanas) sem tocar na produção, use um **espelho da sua própria conta**. O espelho leva só estrutura e números, e nada que identifique você. Decisão do dono (#215): levar os próprios números ao staging é aceito, desde que nada identifique.

**O que o espelho leva** (formato `ciclo-espelho-2`; a regra é uma allowlist em `packages/core/src/espelho.ts`: campo ou tabela que ela não conhece fica de fora e só aparece como contagem no aviso):
- **Treino:** treinos, sessões, séries, cargas, repetições, tempo, RIR, semanas, plano do dia, IDs do catálogo, aparelhos, presença, pulos (motivo é opção fixa: "dor", "ocupado"…) e cardio.
- **Check-in da manhã:** sono (horas), energia, dor muscular, estresse, comida e o peso de cada check-in.
- **Diário da noite (checkout):** treinou sim/não, água (ml), álcool sim/não, fumo e quantidade, cafeína tarde, humor, dormiu bem e o cardio do dia (tipo do catálogo, minutos, passos).
- **Medidas:** braço, cintura e ombro em cm, com a data.
- **Comida:** data, refeição, kcal, proteína, gramas de cada item, ID do alimento do catálogo, e ml e teor de cada bebida. O nome digitado ou falado vira **"Alimento N"** (o mesmo nome dá o mesmo N no arquivo inteiro); item reconhecido pelo catálogo leva o nome do catálogo. O "Não lembro (estimativa)" do app continua como está.
- **Metas de kcal** (antes, depois, ajuste, gasto estimado, tendência), **modelos de refeição** só com números (o nome vira **"Modelo N"**) e **dor** (região do mapa, intensidade 1 a 3, data de início e de melhora).
- **Perfil:** só preferências de treino (nível, prioridades, dias, minutos, aparelhos, academias por dia, objetivo e as metas em cm e kg do objetivo, cargas lembradas).
- **Identidade trocada:** nome → "Dono Espelho", e-mail → `espelho@exemplo.invalid`, academias → "Academia 1, 2…" (sem endereço nem coordenada). Os IDs da produção (sessão, cardio, comida, meta, modelo, dor) viram prefixo + número (`s1`, `f12`…) no arquivo, e o staging grava um ID derivado da conta de destino. O cardio do diário (`ck-<data>`) fica como está.
- **Cabeçalho:** formato, data em que foi gerado, versão do app e as contagens por tabela. Só isso.

**O que o espelho nunca leva:** nome, sobrenome, e-mail, nascimento, idade, sexo, altura e peso do cadastro; todo texto livre (notas do diário, motivo da falta, texto e transcrição da comida, quantidade escrita, o "antes" de uma correção, contexto e tipo da dor, motivo da meta, texto dos modelos, caixa, conversas e mensagens do Chat, memória da IA, "por quê" do plano); exames; fotos e vídeos; latitude, longitude e endereço; `profile_history`; chaves de API, tokens do MCP, passkeys, sessões, códigos de recuperação, convites e o log de administração.

**Números de corpo que o espelho leva, de propósito:** o peso de cada check-in (`checkin.weight_kg`), as medidas (`measurement`), as metas do objetivo em cm e kg (`goal.metrics`), as cargas lembradas do perfil (`remembered[].kg`) e a região e intensidade da dor. **Decisão sua:** se preferir que algum deles não vá, dá para descartá-lo no `packages/core/src/espelho.ts` (vira uma issue).

1. **Exportar na produção:** Conta > Dados > Exportar. O arquivo `ciclo-export-<data>.json` cai em Downloads.
2. **Gerar o espelho:** `npm run espelho -- ~/Downloads/ciclo-export-<data>.json`. Ele grava `.espelho/espelho.json` (pasta fora do git, arquivo só seu, permissão 600), mostra só contagens por tabela e termina com uma linha "próximo passo". Se aparecer "aviso: N campo(s) desconhecidos", tudo bem: eles ficaram de fora.
3. **Carregar no staging, sem Console:** entre no staging pelo Mac com o passkey (o login conta como Face ID, que vale por **5 min**). Em Conta → Dados aparece **Carregar espelho** (só no staging; em produção e no local o botão e a rota não existem). Escolha `.espelho/espelho.json`: a tela mostra só as contagens devolvidas. O import **substitui** os dados de treino, diário, medidas e comida da conta logada no staging. O servidor refaz a allowlist e não confia no arquivo. Espelho acima de 2 MB (ex.: 6 meses de comida e treino) vai **em lotes** pela mesma rota, um depois do outro, sozinho; se um lote falhar, carregue o arquivo de novo (o 1º lote sempre recomeça do zero). Espelho antigo (`ciclo-espelho-1`) continua entrando; formato desconhecido é recusado. Passou de 5 min desde o login? O app pede o Face ID de novo.
4. **Apagar no fim da rodada:** em Conta → Dados, **Limpar espelho do staging** (tira do staging os dados que o espelho põe). Depois `npm run espelho:limpar -- ~/Downloads/ciclo-export-<data>.json` apaga `.espelho/` e **lista** o caminho do export original: apague esse arquivo você mesmo e esvazie a Lixeira (o script nunca apaga arquivo fora do repositório).

**Rotina: quando atualizar o espelho.** O espelho é **sempre uma foto** do dia em que você exportou: nunca é sincronizado sozinho, porque seria dado real indo para o staging sem você ver. Refaça os passos 1 a 4 (a) depois de uma semana nova de treino e (b) antes de testar uma mudança de tela que dependa de histórico. Lembrete opcional: um evento recorrente no seu calendário, ex. todo domingo à noite, "Atualizar espelho do Ciclo (só se for testar no staging)". A cópia automática de domingo (abaixo) é a única exceção, e só porque você a ligou com o token.

**Rotina semanal automática (#216).** Além do espelho manual acima, o staging copia sozinho a sua conta de treino **todo domingo às 06:00 UTC** (03:00 em Brasília), pelo token **espelho:ler** (configuração única: docs/05, "Cópia semanal da conta de treino"). O que vai é o mesmo espelho 2 desta seção (mesma allowlist, mesma troca de identidade; conversas, memória da IA, exames e texto livre continuam de fora), gerado já sanitizado na produção e validado de novo no staging antes de gravar.
- **No staging:** a faixa **"Espelho de <data>"** mostra a última cópia boa. Passou de **8 dias** (ou nunca copiou), a faixa vira alerta. **Duas falhas seguidas** mandam um push para os aparelhos da conta-espelho no staging ("Espelho do staging parado").
- **O que fica registrado:** na produção, cada uso do token (quando, lote e contagens por tabela, em `espelho_uso`); no staging, cada rodada (`espelho_rodada`: quando, ok ou erro, código fixo e contagens). Nunca conteúdo. Códigos: `config` (sem `ESPELHO_TOKEN` ou origem), `destino` (nenhuma ou mais de uma conta-espelho), `rede`, `http_401` (token vencido, revogado ou errado), `http_403` (espelho desligado na administração), `http_5xx`, `lotes` (a conta mudou no meio da cópia: tenta de novo no domingo seguinte), `formato` e `banco` (o batch não gravou nada).
- **Falhou?** O staging fica como estava (a troca é tudo ou nada). O espelho manual (passos 1 a 4 acima) continua funcionando como antes. Para conferir na hora, sem esperar o domingo: `npx wrangler d1 execute ciclo-db-staging --env staging --config apps/worker/wrangler.jsonc --command "SELECT at, status, codigo FROM espelho_rodada ORDER BY id DESC LIMIT 5"` (só leitura).
- **Local:** `npm run dev` não tem esse cron; os testes `apps/worker/test/espelho-216.test.ts` sobem uma produção e um staging fictícios e rodam o cron entre eles.

Regras:
- **Nunca** use o export de outra pessoa, nem com permissão dela: o espelho é só o titular copiando os próprios dados.
- A rota `/api/dev/espelho` só existe com `ENVIRONMENT=staging`. Na produção e no local ela responde 404, como se não existisse (há teste). Ela exige a sessão de uma **conta de treino** (`role` user; a conta de administração nunca recebe espelho) com o espelho autorizado pela conta de administração (`espelho_autorizado`, #234) e Face ID recente, aceita corpo de até 2 MB por lote (espelho maior vai em lotes, o teto não sobe) e só escreve na conta da sessão. Cada lote depois do 1º só vale com o token que o lote anterior devolveu (ligado à conta, à ordem e à versão da conta): lote fora de ordem, de outra conta ou depois de uma limpeza é recusado.
- Mídia (fotos e vídeos) não vai para o staging.

## Rollback
- **Código:** `npx wrangler rollback --config apps/worker/wrangler.jsonc` (produção) ou `--env staging` (staging) volta para a versão anterior; `npx wrangler deployments list` mostra as últimas (até 100). O rollback não mexe no banco.
- **Staging, voltar para um commit:** Actions → deploy → **Run workflow** → `ambiente: staging` e `ref` = commit, tag ou branch **já na main**. Roda o `check`, as migrations que faltarem, o deploy e o smoke, sem a conferência de commit mais antigo. Antes, cancele os runs de push ainda pendentes (e não use "Re-run" neles): um commit mais novo que o `ref` escolhido conta como avanço e publica de novo o que você tirou. O próximo merge também publica o mais novo. O `ambiente` padrão é `production` (que continua pedindo a aprovação): confira antes de rodar.
- **Dados:** o job de produção anota no resumo (Actions → o run → Summary) o **ponto de restauração do D1** de antes das migrations. Para voltar: `npx wrangler d1 time-travel restore ciclo-db --bookmark=<o anotado>` (até 7 dias no plano grátis). Restaurar apaga o que foi escrito depois desse ponto: avise os convidados antes.
- **Migrações no padrão "expandir e depois contrair":** numa entrega, só acrescente (tabela, coluna, índice). `DROP` ou `RENAME` só numa entrega **seguinte**, quando nenhum código no ar usa mais o que sai. Assim o rollback do código nunca encontra um banco que ele não entende. Migração aplicada nunca é editada: corrige-se com outra.

## Segredos e primeiro acesso do dono (#174)
Gere os segredos de cada ambiente **só pelo script** (nunca `openssl` à mão: o código à mão já saiu curto demais e o botão "Primeiro acesso" sumiu sem pista). O valor vai ao `wrangler secret put` pela entrada padrão e não é impresso nem gravado.
```bash
node scripts/segredos-gerar.mjs --env staging                          # AUTH_PEPPER e KEK_V1 (só os que faltam)
node scripts/segredos-gerar.mjs --env staging --so OWNER_SETUP_CODE    # 24 caracteres, mostrado UMA vez no terminal
npx wrangler secret put OWNER_EMAIL --cwd apps/worker --env staging    # o e-mail do dono (nunca no git)
```
Produção: o mesmo com `--env production`. No app: **Primeiro acesso** → o código mostrado e o e-mail → Face ID.
- **Depois do 1º acesso**, apague o código: `npx wrangler secret delete OWNER_SETUP_CODE --cwd apps/worker --env staging`. No staging o login só exige o código enquanto não existe dono nem passkey; depois, só o `AUTH_PEPPER`.
- **O primeiro acesso não abre?** Confira o `npx wrangler tail --cwd apps/worker --env staging` (uma linha `primeiro_acesso: codigo_errado | email_errado | fechado | segredo_ausente_ou_curto`; nunca mostra o que foi digitado) e o **tamanho do código** (mínimo 16 caracteres; o script gera 24). `segredo_ausente_ou_curto` também vale para `OWNER_EMAIL` ausente ou inválido.
- O `npm run staging` e o `predeploy` conferem os nomes dos secrets (`AUTH_PEPPER`, `KEK_V1`; produção também as duas chaves do Turnstile) e avisam se o `OWNER_SETUP_CODE` ainda existe. O Worker recusa (503) login e chaves com valor de mentira ou `KEK_V1` curta. Se um segredo vazar: [runbook](runbook-segredo-vazou.md).

## Antes de subir
`npm run gate` e `npm run deploy:dry` (o CI roda os dois em todo PR; ver também [09 · Teste local](09-teste-local.md) e [05 · Deploy](05-deploy-gratis.md)). O iPhone, pelo túnel (`npm run dev:tunnel`), fica para depois do fluxo aprovado aqui.
