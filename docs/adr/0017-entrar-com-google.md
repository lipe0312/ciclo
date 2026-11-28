# ADR-0017 · Entrar com Google sem dependência
**Status:** aceito (issue #170; decisões D1 e N1 do `docs/15`)

**Contexto:** só a passkey deixa de fora quem usa Android barato ou PC sem leitor de digital. Senha própria foi descartada (N1): o PBKDF2 do Workers grátis não cabe nos 10 ms de CPU, e senha + código pode ser roubada por phishing. O Google cobre esses aparelhos, traz a verificação em duas etapas do próprio Google e não deixa senha nenhuma no Ciclo.

**Decisão:**
- **OIDC authorization code no servidor, com PKCE S256.** Nenhum script do Google na página: o app só navega para `accounts.google.com` e o Google volta para `/auth/google/callback`. **A CSP não muda.** One Tap/GIS ficam descartados (exigiriam abrir `script-src` e `frame-src`).
- **Zero dependência nova de runtime:** URL, PKCE e conferência das claims em `packages/core/src/google.ts` (WebCrypto), troca do código com `fetch` em `apps/worker/src/auth-google.ts`.
- **Escopos `openid email profile`**, `prompt=select_account` e `max_age=300`. Do perfil, só o `sub` e o e-mail ficam guardados (tabela `user_google`); **nada de foto nem perfil**. O nome do cadastro é o que a pessoa digitou.
- **A conta é presa ao `sub`, nunca ao e-mail.** Entrar procura só pelo `sub`. E-mail do Google igual ao de uma conta sem Google conectado é **recusado** ("entre com a passkey e conecte o Google em Conta"): vincular por e-mail sozinho abriria tomada de conta.
- **Assinatura do id_token dispensada; claims todas conferidas.** O `id_token` chega direto do endpoint de token do Google (`oauth2.googleapis.com`, host fixo, `redirect: "manual"`, timeout de 10 s) por TLS, então a assinatura pode ser dispensada (OIDC Core 3.1.3.7, item 6). Escolhemos isso para não buscar nem guardar o JWKS. Conferidos no core: `iss` ∈ {`https://accounts.google.com`, `accounts.google.com`}, `aud` = client id (lista só com `azp` = client id), `exp` e `iat` com folga de 60 s, `nonce` e `email_verified === true`. Se a revisão preferir, a verificação RS256 com o JWKS em cache entra depois sem mudar o fluxo.
- **state de 128 bits, nonce e code_verifier** num `auth_challenge` (kind `google`, 10 min), **gasto na leitura** (`DELETE … RETURNING`). O state fica preso ao navegador pelo cookie `__Host-ciclo-g` (`HttpOnly; Secure; SameSite=Lax; Path=/`, 10 min), apagado no retorno.
- **Três intenções:**
  - *entrar*: `GET /auth/google/inicio?intencao=entrar` (302 para o Google). Sessão `via = 'google'`.
  - **Reautenticação:** `select_account` só escolhe a conta, não pede a senha do Google de novo. Por isso o pedido leva `max_age=300` e o login com Google só marca o `reauth_at` (vale como "Face ID de novo" nas ações sensíveis) quando o `auth_time` do id_token mostra um login no Google dos últimos 5 min (com folga de 60 s). Sem `auth_time`, a pessoa entra, mas a ação sensível pede confirmação. Escolhemos `max_age` em vez de `prompt=login`, que o Google não documenta. Conferir no teste de campo (#168) se o Google manda o `auth_time`.
  - *criar*: `POST /auth/google/inicio` com o convite e o cadastro no corpo (nome, sexo e nascimento nunca vão na URL), pelo mesmo limite e Turnstile do convite. No retorno, o e-mail do Google tem de ser o do convite (`mesmoEmail`) e a conta nasce pelo **mesmo batch atômico da passkey** (teto da fase da #165, convite gasto no mesmo batch, aceite) com o `user_google`.
  - *vincular*: só `POST` (passa pela checagem de origem), com a sessão do cookie e Face ID dos últimos 5 min; no retorno, a mesma sessão. `sub` de outra conta → recusa.
- **Desconectar** (`DELETE /api/account/google`) pede Face ID e só acontece se sobrar uma passkey (conferido no mesmo `DELETE`); no mesmo batch caem as sessões abertas pelo Google, menos a atual. O **reset de acesso** pelo dono apaga o vínculo junto com sessões, passkeys e códigos.
- **Configuração:** `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` como secrets. Sem os dois, `/auth/status` diz `google: false`, as rotas `/auth/google/*` dão 404 e nenhum botão aparece. A checagem "os dois ou nenhum" no `predeploy` é da #174.
- **Limites:** o retorno conta nos 5/min por IP (`AUTH_TENTATIVAS`) e no bloqueio de 15 min; anota falha com state inválido, e-mail diferente do convite e `sub` desconhecido. O limite global no Google é da #172.
- **Log:** token, código e e-mail nunca vão para o log (teste com console capturado).

**Schema:** `user_google` nova; `sessions.via` e `auth_challenge.kind` ganham `'google'` pelo padrão "refazer tabela" da #133 (o SQLite não altera CHECK; mesmas colunas, código antigo continua entendendo o banco).

**Privacidade (nota para a L-02):** quem entra com Google faz o Google saber que usa o Ciclo e quando entrou. O Ciclo recebe do Google o identificador da conta (`sub`), o e-mail e o nome, e guarda só o `sub` e o e-mail do momento da conexão, até a pessoa desconectar ou apagar a conta (vão no export). Google entra como operador na política só para quem usar esse login.

**Alternativas descartadas:** One Tap/GIS (abre a CSP), senha própria (N1), biblioteca OIDC (dependência de runtime), vincular pelo e-mail (tomada de conta), verificar a assinatura com JWKS agora (mais rede e cache sem ganho, já que o token vem do Google por TLS).
