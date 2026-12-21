# Piloto de demonstração: 50 convidados, 3 frentes

> **Status:** 1ª proposta (27/11/2026). **As decisões do dono e o plano por fases estão em [`15-piloto-reuniao-e-decisoes.md`](15-piloto-reuniao-e-decisoes.md), que vale por cima deste onde divergirem.** Este fica como referência de pesquisa e opções.
> Substitui o rascunho da issue #148 (teste fechado) e o amplia. Depois das decisões da seção 3, cada item da seção 8 vira uma issue `ready`.
> Pesquisa na web feita em 27/11/2026 (fontes na seção 10). Onde a fonte era secundária ou antiga, está marcado **[incerto]**. Os itens jurídicos marcados **[advogado]** pedem revisão profissional antes do lançamento.

---

## 1. O objetivo, nas palavras do dono

Lançar uma **demonstração provisória** do Ciclo para **até 50 pessoas novas** (fora o dono), **só por convite do dono**, **100% grátis** para quem usa e para o dono, por um prazo de **3 a 4 meses**. O objetivo é **aprovar a ideia com gente real**: ver quem usa de verdade, onde passa tempo, se conectou o Claude (MCP) ou a própria chave de API, se usa o algoritmo de geração do app, e colher sugestões e bugs.

**Meta realista:** 5 a 10 pessoas usando de verdade por **pelo menos uma semana** e dando opinião.

### O que mais preocupa o dono (ordem de prioridade)
1. **Passar confiança em segurança.** Quem entra precisa sentir que pode trazer dado de saúde e até a chave de API sem medo.
2. **Zero bug de acabamento:** botão que não faz nada, funcionalidade pela metade, sheet ou modal que não fecha, conteúdo saindo da tela. É isso que mais derruba a confiança num piloto.
3. **Design clean estilo Apple:** leve, mobile first, motion suave e performático.
4. **Sugestão fácil:** escrever, tocar em enviar, pronto. Tudo chega ao dono.
5. **Painel do dono rico em informação**, mesmo que cru no visual, para validar o piloto com números.

### As 3 frentes (e o que as costura)
| Frente | Pergunta que responde | Entrega |
|---|---|---|
| **A · Segurança e acesso** | Quem entra, como entra, e o que impede abuso e vazamento? | Convites (50), login acessível, limites, segredos, isolamento, auditoria |
| **B · LGPD e consentimento** | O que a pessoa aceita, por quanto tempo, e o que medimos dela? | Termos do piloto, privacidade, consentimentos separados, cookies/medição, fim do piloto |
| **C · Marca e layout** | O app parece confiável e acabado? | Nome, paleta, tokens, revisão de todas as telas, caça a bugs de UI |
| **Transversal · Validação do piloto** | O piloto deu certo? | Caixa de sugestão/bug, painel do dono com métricas, importação de treino, texto do convite |

As três frentes fecham juntas: o login (A) mostra os termos (B) com a cara nova (C), e o painel (transversal) só pode medir o que o consentimento (B) permite.

---

## 2. O que já existe (não refazer)

Muito do que o dono pediu **já está de pé**. O piloto é sobretudo **ajuste de escala (10 → 51), lacunas e acabamento**.

| Pedido do dono | Situação hoje | Onde |
|---|---|---|
| Só entra com convite | ✅ Convite de uso único, 7 dias, só hash no D1, amarrado ao e-mail | ADR-0011, `auth-conta.ts` |
| Dono identificado pelo e-mail principal | ✅ Dono nasce só com `OWNER_SETUP_CODE` **e** `OWNER_EMAIL` (secrets) | ADR-0011 (#62) |
| Teto de contas | ⚠️ Existe, mas **fixo em 10** (`MAX_USERS` em `packages/core/src/conta.ts`) | precisa ir a 51 (dono + 50) |
| Login | ✅ Passkey (WebAuthn) com Face ID/digital, 8 códigos de recuperação | ADR-0011 |
| Rate limit e força bruta | ✅ 5/min por IP no login, bloqueio de 15 min após 10 falhas, limite global, Turnstile opcional, IP só como HMAC | ADR-0012, `03-seguranca.md` |
| "RLS ativado" | ✅ **Equivalente**: o D1 é SQLite e **não tem RLS**. Toda query filtra pelo `user_id` da sessão (nunca do corpo) e o teste de isolamento cobre todas as rotas e ferramentas MCP | ADR-0007, `test/isolation.test.ts` |
| Segredos fora do código | ✅ `wrangler secret put`, nada em `vars`, gitleaks no CI, `scripts/segredos.mjs` no `npm test`, `predeploy.mjs` confere | `03-seguranca.md` |
| Chave de API nunca volta | ✅ Envelope AES-256-GCM, KEK em secret, Face ID ≤ 60 s para subir teto, disjuntor de gasto, canário em respostas e export | ADR-0015 |
| Aceite LGPD versionado | ✅ Termos e privacidade com versão; mudou a versão, todos aceitam de novo | `packages/core/src/cadastro.ts` (`CONSENT_VERSAO`), tela `legal` |
| Exportar e apagar conta | ✅ Export completo e exclusão em cascata (inclusive R2) | `db.ts`, `test/deploy.test.ts` |
| Isolamento do dono | ✅ O dono vê só nome, papel, criação e último acesso das outras contas, **nunca dado de saúde** | `03-seguranca.md` |
| Caixa de sugestão, painel do piloto, prazo do piloto, cookies/medição, importação de treino | ❌ Não existem | este documento |

> **Sobre o termo "voucher":** pelo contexto, o dono quis dizer **secret** (variável cifrada lida em tempo de execução pelo Worker). É exatamente o que o `wrangler secret put` faz. Nenhum segredo vai para o bundle, para `vars` nem para o git.
> **Sobre "Claude oferece de graça":** o dono quis dizer **Cloudflare**. A seção 4.6 lista o que o plano Free dá.

---

## 3. Decisões do dono (com recomendação)

Cada decisão tem uma recomendação marcada ✅. Responder estas é o que destrava as issues.

| # | Decisão | Opções | Recomendação |
|---|---|---|---|
| **D1** | Como a pessoa entra (login) | (a) só passkey · (b) passkey + **Entrar com Google** · (c) passkey + **senha com 2FA (TOTP) obrigatório** · (d) passkey + link por e-mail | ✅ **(b)**, com (c) como plano B. Detalhes e trade-offs na seção 4.2 |
| **D2** | Domínio próprio | (a) ficar em `*.workers.dev` (R$ 0) · (b) registrar domínio (~R$ 40/ano no Registro.br) | ✅ **(a) para o piloto.** O domínio é o único custo que destrava WAF, regra de rate limit do painel e e-mail transacional. Não é necessário para 50 pessoas: a defesa já está no código |
| **D3** | Teto e vagas | (a) 50 + dono, vaga conta ao aceitar o convite, convite vencido devolve a vaga · (b) 50 convites no total, gastou acabou | ✅ **(a)** |
| **D4** | Prazo do piloto | (a) data de fim **global da turma** (ex.: 1º/12/2026 → 31/03/2027, ~4 meses) · (b) prazo por pessoa, contado do aceite | ✅ **(a)**: mais fácil de comunicar e de medir |
| **D5** | O que acontece no fim | (a) **exportar e apagar** por padrão, com aviso a 14 e 3 dias · (b) manter tudo até nova fase | ✅ **(a)**: dado de saúde sem prazo é o pior cenário LGPD |
| **D6** | Cotas com 51 contas no plano Free | (a) baixar cotas por conta (R2 500 → 150 MB; escritas 2.000 → 400/dia) · (b) assinar Workers Paid (US$ 5/mês) | ✅ **(a)**: mantém R$ 0 (conta na seção 4.7) |
| **D7** | Medição de uso (analytics) | (a) **própria, no D1**, em 2 níveis (operacional sempre, detalhada só com opt-in) · (b) Cloudflare Web Analytics · (c) ferramenta de terceiros (Plausible, Umami, PostHog) | ✅ **(a)**: nada de terceiro, nada de cookie novo, dado não sai da Cloudflare |
| **D8** | Chave de API própria no piloto | (a) liberada como está (cofre ADR-0015) · (b) **liberada com tela "Por que é seguro"** e o MCP como caminho sugerido · (c) desligada no piloto, só MCP e algoritmo | ✅ **(b)**: vende a confiança sem empurrar ninguém para a chave |
| **D9** | Nome da marca | (a) **manter "Ciclo"** e mudar só cor e acabamento · (b) nome novo (candidatos na seção 6.2) | ✅ **(a) para o piloto.** "Ciclo" é genérico demais para marca registrada, então decida o nome definitivo **depois** do piloto, com busca no INPI |
| **D10** | Direção visual | 3 direções de paleta na seção 6.3 | ✅ **Direção 1 "Neutro Apple"** |
| **D11** | Importação de treino | (a) colar texto → IA organiza → prévia → salvar · (b) só pelo Claude (MCP) · (c) fora do piloto | ✅ **(a)**, com IA da Cloudflare (Workers AI, grátis) ou a do próprio usuário |
| **D12** | Feedback com print | (a) sem print · (b) print opcional que a pessoa vê antes de enviar | ✅ **(a) no piloto**: um print pode mostrar dado de saúde. Texto + tela + versão bastam |
| **D13** | Landing page | (a) agora · (b) depois do piloto | ✅ **(b)**. No piloto, a página do convite cumpre esse papel (seção 7.4) |

---

## 4. Frente A · Segurança e acesso

### 4.1 Fluxo do convidado (de ponta a ponta)

```
DONO                                   CONVIDADO
────                                   ─────────
Conta > Pessoas > "Convidar"
  e-mail da pessoa + apelido
  (Face ID de novo: ação sensível)
  → link de uso único, 7 dias
  → contador "vagas 12/50"
Copia a mensagem pronta (7.4)
e manda por WhatsApp/e-mail ─────────► Abre o link
                                         │
                                         ├─ Está dentro do Instagram/WhatsApp webview?
                                         │    → tela "Abra no Safari/Chrome" + copiar link
                                         │
                                         ▼
                                       Página do convite (marca, o que é o piloto,
                                       prazo até 31/03, "é grátis", "é uma demo")
                                         │
                                         ▼
                                       Termos do piloto + Privacidade (resumo em
                                       5 linhas + texto completo) e consentimentos
                                       separados (seção 5.3), sem nada pré-marcado.
                                       Declaro ter 18 anos ou mais.
                                         │
                                         ▼
                                       Escolhe COMO ENTRAR (D1):
                                         [Face ID / digital (passkey)]  ← sugerido
                                         [Continuar com Google]
                                         (plano B: e-mail + senha + app autenticador)
                                         │  Turnstile invisível (anti-robô)
                                         ▼
                                       Conta criada · vaga gasta (transação)
                                       Códigos de recuperação (mostrados 1×)
                                       "Adicione um 2º jeito de entrar" (recomendado)
                                         │
                                         ▼
                                       Primeiros passos (já existe) → Hoje
                                       com a faixa "Piloto · faltam 118 dias ·
                                       Enviar sugestão"
```

**Regras do convite (mantidas e ampliadas):**
- Uso único, 7 dias, 80 bits, só o SHA-256 no banco. **Amarrado ao e-mail** informado pelo dono: o Google precisa devolver o mesmo e-mail (comparação normalizada); com passkey, o e-mail é o do convite.
- O convite gasta a vaga **na mesma transação** que cria a conta (`INSERT … WHERE (SELECT COUNT(*) …) < teto`, como hoje).
- O dono pode **revogar** convite pendente e **resetar** acesso (já existe).
- Contador `usadas / 50` e lista: pendente, aceito, vencido, revogado.
- **Turma:** cada convite pertence a uma turma com data de fim (D4).

### 4.2 Passkey, Google ou senha + 2FA: o trade-off

O dono levantou um ponto certo: nem todo mundo tem um aparelho que lida bem com passkey. A pesquisa confirma isso em parte:

| Situação | Passkey funciona? |
|---|---|
| iPhone iOS 16+ / Mac macOS 13+ | ✅ Sincroniza pelo iCloud |
| Android 9+ com Google Play Services e tela de bloqueio | ✅ Sincroniza pelo Gerenciador de Senhas do Google |
| Android 8 ou anterior | ❌ |
| Windows 11 22H2+ | ✅ (QR com o celular exige 23H2+) |
| Windows 10 / PC sem Windows Hello | ⚠️ Só com o QR do celular ou chave física **[incerto]** |
| Navegador dentro do Instagram/Facebook/TikTok/LinkedIn | ❌ O WebView do Android vem com WebAuthn desligado; no iOS, o WKWebView só vê passkeys do app hospedeiro |
| Link aberto pelo WhatsApp | ✅ costuma abrir no navegador padrão **[incerto]** |

Adoção: pelo índice da FIDO Alliance (out/2025, 9 grandes empresas), 36% das contas têm passkey e 26% dos logins já usam passkey, com 93% de sucesso. São dados de big tech, globais e não do Brasil.

**As quatro opções comparadas:**

| Critério | (a) Só passkey (hoje) | (b) + Entrar com Google ✅ | (c) + Senha com TOTP | (d) + Link por e-mail |
|---|---|---|---|---|
| Quem fica de fora | Android ≤ 8, PC sem Hello, webview | Quem não tem conta Google (raro) | Ninguém | Ninguém |
| Resistente a phishing | ✅ | ✅ (com o 2FA do Google) | ❌ senha e TOTP podem ser phishados | ⚠️ |
| Custo | R$ 0 | R$ 0 | R$ 0 | **Precisa domínio** (Resend Free: 100/dia, exige DNS próprio). O e-mail da Cloudflare no Free só envia para endereços verificados da própria conta |
| Dependência nova | — | Google (OIDC), **sem pacote**: RS256 e JWKS com WebCrypto, como o passkey | — | Provedor de e-mail |
| Esforço | — | Médio | **Alto** (ver abaixo) | Médio |
| Suporte do dono | Perdeu o aparelho → códigos de recuperação | O Google cuida da recuperação | Perdeu o celular do TOTP → códigos de recuperação | Caixa de spam |
| Privacidade | Ótima | O Google sabe que a pessoa usa o app | Ótima | Ótima |

**Por que senha própria é o ponto fraco aqui (o motivo técnico):**
- OWASP e NIST pedem hash caro de senha: Argon2id (19 MiB, t=2), scrypt, ou PBKDF2-SHA256 com **600 mil iterações**.
- O Workers Free tem **10 ms de CPU** por requisição, e o WebCrypto do Workers **recusa PBKDF2 acima de 100 mil iterações** em qualquer plano **[incerto: relato de ~1 ano na comunidade; medir]**. 600 mil é impossível e 100 mil provavelmente estoura os 10 ms. Argon2 em WASM também não cabe, e seria dependência nova (ADR).
- Saída se o dono quiser mesmo senha (opção c): **pré-hash no navegador** (PBKDF2 600 mil no aparelho, nativo, sem dependência) e, no Worker, **HMAC-SHA256 com pepper** (secret `PASSWORD_PEPPER`) do resultado. Um dump do D1 sem o pepper não serve para nada. Com o pepper, o atacante ainda paga as 600 mil iterações por tentativa. Somam-se: **TOTP obrigatório**, mínimo de 8 caracteres (NIST rev4, com MFA), máximo de 64+, sem regra de composição, checagem na base de senhas vazadas do HIBP (range API: só 5 caracteres do SHA-1 saem, com `Add-Padding`), bloqueio por conta com backoff, e mensagens genéricas sem diferença de tempo. Funciona, mas é a opção com mais código de segurança novo e a menos resistente a phishing.

**Recomendação (D1 = b):**
1. **Passkey continua o caminho sugerido** ("Entrar com Face ID ou digital"), com botão claro de "usar o celular" (QR/hybrid) para quem está no PC.
2. **Entrar com Google** como alternativa: cobre o Android barato e o PC sem Hello, traz o 2FA do Google de graça e não guarda senha. Implementação sem dependência: fluxo *authorization code* + PKCE + `state` + `nonce`; validação do `id_token` (assinatura RS256 pelo JWKS em cache, `iss`, `aud`, `exp`, `nonce`); **chave da conta = `sub`**, não o e-mail; o e-mail tem de bater com o do convite. Ressalvas a conferir: o app OAuth em modo "Testing" limita usuários de teste e expira tokens em 7 dias **[incerto]**, então publicar o app OAuth (só escopo `openid email`, sem revisão pesada) ou cadastrar os 50 e-mails como testadores. O Google bloqueia OAuth dentro de webview (`disallowed_useragent`) **[incerto]**, e a tela "Abra no navegador" resolve.
3. **Detectar webview** (user-agent `FBAN`, `FBAV`, `Instagram`, `BytedanceWebview`, `LinkedInApp`) e mostrar "Abra no Safari/Chrome" com botão de copiar o link, antes de qualquer tentativa de login.
4. **Pedir um 2º jeito de entrar** logo após o cadastro (2ª passkey, ou passkey + Google). Isso reduz o suporte do dono.
5. **Senha + TOTP (c) fica como plano B**, documentado acima, se o dono preferir não depender do Google. Vira ADR própria (ADR-0017).

**Dono:** continua só passkey (o mais forte), com `OWNER_EMAIL` em secret. O Google **não** vale para a conta do dono.

### 4.3 Proteção contra abuso (derrubar, invadir, gastar a cota)

| Ameaça | Já existe | Entra no piloto |
|---|---|---|
| Força bruta no login | 5/min por IP, bloqueio de 15 min após 10 falhas, limite global, Turnstile após 3 falhas | Mesmo limite no callback do Google e no login por senha (se D1=c); **bloqueio por conta** (NIST: ≤ 100 falhas) |
| Robô gastando convite | Turnstile no convite (opcional) | **Ligar o Turnstile em produção** (grátis, ilimitado) e tornar obrigatório no `predeploy` |
| Derrubar o app (DoS) | DDoS automático da Cloudflare em `workers.dev`; Free **não cobra excedente**, só devolve erro até o dia virar | Rotas públicas mínimas (página do convite, `/auth/*`, `/api/health`); tudo o mais pede sessão |
| Gastar a cota do Free | Trava global a 95%; 2.000 escritas/dia por pessoa | Cotas do piloto (D6); **alerta ao dono** a 70% no painel |
| Invadir o banco (SQL injection) | Só `bind`, teste com payload | Mantém; as rotas novas passam pelo `guarda-seguranca` |
| Uma conta ler a outra (IDOR) | Teste de isolamento de todas as rotas e ferramentas MCP | Estender às rotas novas (feedback, eventos, importação, convites por turma) **e** rodar a matriz com 51 contas |
| Dono ver dado de saúde | Endpoints de pessoas sem dado de saúde | **Painel do piloto só com agregados** e regra de "mínimo 5 pessoas por grupo" (seção 7.2) |
| Sessão roubada | Cookie `__Host-` HttpOnly Secure SameSite, só hash no D1, Face ID de novo em ação sensível | Mantém; "Sair de todos" visível em Conta |
| Segredo vazado no repositório público | gitleaks, push protection, `segredos.mjs`, `predeploy.mjs` | Checklist de secrets do piloto (4.5) no `predeploy` |
| XSS | CSP estrita sem inline, `esc()`, nada de `dangerouslySetInnerHTML` | O texto da sugestão e da importação é dado: escapado na tela do dono e entre « » quando vai à IA |

### 4.4 Chave de API e MCP: como "vender" a confiança

A defesa técnica já é forte (ADR-0015). O que falta é **mostrar** isso a quem chega. Entra uma tela **"Por que é seguro"**, ligada a Conta > Sua IA e ao passo de conexão:

1. **Caminho sugerido: conectar o Claude pelo MCP.** Usa a assinatura que a pessoa já tem, nenhuma chave sai do Claude, o Ciclo recebe só um token revogável a qualquer momento (OAuth com Face ID).
2. **Sem IA nenhuma:** o algoritmo do próprio app gera a semana. É grátis e não depende de nada.
3. **Chave própria (avançado), em linguagem simples:**
   - "Sua chave é trancada com criptografia AES-256 assim que chega; a chave que destranca fica fora do banco de dados."
   - "Nem nós, nem você, conseguimos ver a chave de novo pelo app. Aparece só o final (••••a1b2)."
   - "Você define um teto de gasto por dia e por mês. Subir o teto só vale 24 h depois e pede Face ID."
   - "Recomendamos criar uma chave só para o Ciclo, com limite de gasto no painel do provedor."
   - Link para a seção técnica deste repositório (o código é aberto: isso é argumento de confiança).

### 4.5 Segredos e configuração do piloto (checklist)

Todos por `wrangler secret put`, nunca em `vars`, nunca no git. O `scripts/predeploy.mjs` passa a **falhar** se faltar algum em produção:

| Secret | Para quê | Novo? |
|---|---|---|
| `OWNER_EMAIL`, `OWNER_SETUP_CODE` (apagar depois do 1º acesso) | Dono | já existe |
| `AUTH_PEPPER` | HMAC de IP e limites | já existe |
| `KEK_V1` | Cofre de chaves de API | já existe |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET` | Anti-robô | já existe, **passa a ser obrigatório** |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Entrar com Google (D1=b) | novo |
| `ANALYTICS_SALT` | Pseudônimo dos eventos (seção 5.5) | novo |
| `PASSWORD_PEPPER`, `TOTP_KEK` | Só se D1=c | novo |
| `PILOTO_FIM` (var, não secret: não é sensível) | Data de fim da turma | novo |

Mais: alerta de billing no painel da Cloudflare (R2 e Workers), **plano Free confirmado** (sem cartão no Workers Paid), `DEV_NO_AUTH` e `MCP_TOKEN` ausentes em produção (já conferido).

### 4.6 O que a Cloudflare dá de graça (e o que não dá)

| Recurso Free | Limite (conferido em 27/11/2026) | Uso no piloto |
|---|---|---|
| Workers | 100 mil req/dia, 10 ms CPU, 50 subrequisições | App + API + MCP |
| D1 | 5 mi linhas lidas/dia, **100 mil escritas/dia**, 500 MB por banco, 10 bancos | Tudo, inclusive eventos e limites |
| R2 | 10 GB, 1 mi op. classe A e 10 mi classe B/mês, egress grátis | Mídia |
| Turnstile | Verificações ilimitadas, 20 widgets | Convite e login |
| Workers AI | Cota grátis diária (10 mil "neurons") | Importação de treino (D11), porções |
| Web Analytics | Grátis, sem cookie, só páginas (sem eventos próprios) | Opcional, não recomendado (D7) |
| DDoS e TLS | Automáticos | ✅ |
| WAF custom rules (5) e rate limiting rules (1) | **Exigem domínio próprio** | ❌ em `workers.dev` (D2) |
| Envio de e-mail | No Free só para endereços verificados da conta | ❌ para convidados |
| D1 por usuário | Máximo de 10 bancos | ❌ (isolamento continua por `user_id`) |

### 4.7 Conta de custo com 51 contas (D6)

| Recurso | Grátis | Com as cotas do piloto |
|---|---|---|
| D1 escritas/dia | 100 mil (trava global a 95%) | 51 × 400 = 20,4 mil no pior caso, mais eventos (≈ 51 × 40 = 2 mil) e limites. Folga grande |
| R2 | 10 GB | 51 × 150 MB = 7,6 GB no pior caso. Folga de ~2,4 GB |
| Workers req/dia | 100 mil | A conferência de versão a cada 8 s dá ~450 req/h de aba aberta. **Entra: só conferir com a aba visível e subir o intervalo para 30 s** (≈ 120 req/h) |

---

## 5. Frente B · LGPD e consentimento

> **Aviso:** isto é planejamento técnico, não parecer jurídico. Os itens **[advogado]** devem passar por um profissional antes do lançamento.

### 5.1 Enquadramento
- **O dono é controlador.** A exceção do art. 4º, I (pessoa física, fins exclusivamente particulares e não econômicos) **não vale**: o app trata dado de 50 terceiros e pode virar produto. Planeje como se a LGPD valesse inteira.
- **Dado sensível de saúde** (art. 5º, II e art. 11): peso, dores, comida, exames, fotos e vídeos de treino. Base legal adequada: **consentimento específico e destacado** (art. 11, I). "Tutela da saúde" é só para profissionais de saúde e não serve aqui.
- **Agente de pequeno porte** (Res. CD/ANPD 2/2022): vale para pessoa natural e dispensa o encarregado (mas **exige um canal de contato**) e simplifica o registro. **Porém** não vale para tratamento de **alto risco**, e dado sensível é um dos critérios. Com 50 pessoas, "larga escala" é discutível. **[advogado]** Por segurança, faça o RIPD curto (5.7) mesmo assim.
- **Transferência internacional** (art. 33; Res. CD/ANPD 19/2024): a Cloudflare processa fora do Brasil, e a Anthropic também, se a pessoa conectar o Claude. Caminho prático no piloto: **consentimento específico para a transferência**, nomeando operadores e países, mais o DPA da Cloudflare arquivado. O prazo para adotar as cláusulas-padrão da ANPD acabou em 23/08/2025. **[advogado]** conferir se o DPA da Cloudflare cobre as CCPs.
- **Incidente** (Res. CD/ANPD 15/2024): comunicar ANPD e titulares em **3 dias úteis** quando houver risco relevante, e guardar o registro por 5 anos. Entra um modelo de comunicação pronto (5.7).
- **Menores** (art. 14): o piloto é **só para 18+**, com declaração no cadastro.

### 5.2 Documentos que a pessoa vê

| Documento | Conteúdo mínimo | Novo? |
|---|---|---|
| **Termos do piloto** (substitui "Termos de uso" durante o piloto) | É uma **demonstração para aprovação de produto**; grátis; sem garantia nem SLA; pode ter bug e perda de dado; **não substitui profissional de saúde e não é diagnóstico**; prazo (início e fim da turma); o que acontece no fim (export + exclusão em X dias); o dono pode encerrar antes, com aviso; regras de uso (mídia só de si mesmo); como mandar sugestão; contato | **novo** (adapta o atual) |
| **Política de privacidade** | Controlador e contato; dados por categoria e finalidade; base legal de cada um; operadores (Cloudflare; Anthropic/OpenAI/Google **só se** a pessoa conectar); países; retenção; direitos do art. 18 e como exercer (prazo de 15 dias); segurança em linguagem simples; incidentes; versão e data | atualizar a atual |
| **Medição e cookies** | Quais cookies existem (só os necessários: sessão `__Host-ciclo` e preferência de tema); o que é a medição de uso, o que **nunca** é medido, por quanto tempo fica e como desligar | **novo** |
| **Por que é seguro** (4.4) | Explicação simples do cofre de chaves e do MCP | **novo** |

Cada documento tem **versão e data**, histórico de versões, e o aceite registra `user_id`, documento, versão, **hash do texto** e data/hora (o hash é novo; versão e data já existem).

### 5.3 Consentimentos separados (na criação da conta)

Uma tela, itens **separados, nenhum pré-marcado**, cada um com uma linha explicando:

| # | Consentimento | Obrigatório para usar? | Revogar |
|---|---|---|---|
| 1 | Li e aceito os **Termos do piloto** | Sim | Apagar a conta |
| 2 | Concordo com o **tratamento dos meus dados de saúde** (peso, dores, comida, exames, mídia) para montar e acompanhar meu treino | Sim (sem isso o app não funciona) | Apagar a conta |
| 3 | Concordo com a **transferência internacional** (servidores da Cloudflare fora do Brasil) | Sim | Apagar a conta |
| 4 | Declaro ter **18 anos ou mais** | Sim | — |
| 5 | Quero **ajudar a melhorar o app** com a medição detalhada de uso (telas, tempo, toques; nunca dado de saúde) | **Não** (opt-in) | Conta > Privacidade, a qualquer momento |
| 6 | Ao conectar uma IA (Claude/MCP ou chave própria): aceite **na hora de conectar**, dizendo que o resumo do treino vai àquele provedor | Só para usar a IA | Desconectar a IA |

Os itens 1 a 4 podem ficar num único botão "Aceitar e continuar" **desde que** cada um apareça destacado e legível **[advogado]**. O 5 é sempre uma escolha separada, com "Agora não" tão fácil quanto "Aceitar".

### 5.4 Cookies e medição: o desenho

O app **não usa cookie de rastreamento**. Hoje há só o cookie de sessão (estritamente necessário). O pedido do dono ("onde as pessoas passam mais tempo, onde clicam") é atendido por **eventos próprios no D1**, em dois níveis:

| Nível | O que mede | Base legal | Consentimento |
|---|---|---|---|
| **Operacional** | Último acesso, dias ativos, conectou MCP (sim/não), cadastrou chave (sim/não, nunca a chave), gerou semana pelo algoritmo ou pela IA, registrou treino (contagem), mandou sugestão | Necessário para operar e avaliar o piloto, informado nos Termos **[advogado: confirmar legítimo interesse/execução para app logado]** | Não pede; está informado nos Termos e na política |
| **Detalhado** | Visita de tela, tempo por tela (via `visibilitychange`), toques em botões nomeados, funil dos Primeiros passos | Consentimento | **Opt-in** (item 5) |

**Tela "Medição e cookies"** (em Conta > Privacidade, e mostrada uma vez após o cadastro, sem bloquear o uso):
- "Necessários (sempre ligados): manter você conectado e lembrar o tema."
- "Medição detalhada de uso: [ ] ligada / desligada." Rejeitar é tão fácil quanto aceitar, e não há cookie wall: recusar não tira nenhuma função.
- "O que nunca medimos: peso, dores, comida, exames, mídia, texto que você escreve."

Por que **não** usar terceiros: Cloudflare Web Analytics não tem eventos próprios; Plausible e Umami pedem servidor próprio (Umami exige Postgres/MySQL); PostHog e GA mandam dado para fora e pedem consentimento. Fazer no D1 é coerente com "nada de dependência nova" e com o R$ 0.

### 5.5 Regras da medição (privacidade por desenho)
- **Allowlist no servidor:** só nomes de evento e propriedades conhecidas (`tela`, `acao`, `origem`); o resto é recusado com 400. Rota e tela vão **sem IDs** (`#treino/:id` vira `treino`).
- **Pseudônimo:** o evento detalhado guarda `HMAC(ANALYTICS_SALT, user_id)`, não o `user_id`. Continua sendo dado pessoal (art. 13, §4º), mas reduz o risco.
- **Agregação no envio:** o app junta os eventos e manda **1 POST a cada 60 s ou ao sair da tela**, e o Worker faz **upsert de contadores diários** (`dia × pseudônimo × tela`), em vez de 1 linha por clique. Isso cabe nas escritas do Free.
- **Retenção:** bruto/diário por pessoa **90 dias**; depois só totais da turma. **Tudo apagado no fim do piloto** (cron).
- **Painel do dono:** grupos com **menos de 5 pessoas** não aparecem detalhados (com 50 pessoas, grupo pequeno identifica alguém).
- **Revogar o opt-in** apaga os eventos detalhados daquela pessoa na hora.
- **Export** inclui os eventos da pessoa; **apagar a conta** apaga tudo (o teste do schema já cobre toda tabela com `user_id`).

### 5.6 Prazo do piloto e fim
- Data de fim da turma (D4) aparece na faixa do Hoje ("Piloto · faltam N dias") e nos Termos.
- Avisos no app a **14 e a 3 dias** (e e-mail só se houver domínio, D2).
- No fim: a conta vira **somente leitura** com dois botões, "Exportar meus dados" e "Apagar agora". Após **30 dias** de carência, o cron **apaga a conta em cascata**, inclusive o R2.
- Se o dono abrir uma 2ª fase: novos Termos (nova versão) e a pessoa escolhe continuar.
- **Backups:** o Time Travel do D1 guarda até 30 dias; a política diz isso ("a exclusão se completa nos backups em até 30 dias").

### 5.7 Papelada do dono (issue `manual`)
1. **Registro das operações** (1 tabela): dado, finalidade, base legal, operador, país, retenção.
2. **RIPD curto** (1 a 2 páginas): riscos (vazamento de saúde, acesso cruzado, chave de API) e as medidas deste documento.
3. **Canal do titular:** um e-mail dedicado (ex.: um alias do Gmail do dono) nos Termos e na política, com resposta em até 15 dias.
4. **Plano de incidente:** quem avisa, em quanto tempo (3 dias úteis), modelo de mensagem pronto para a ANPD e para os titulares.
5. **DPA da Cloudflare** baixado e arquivado (e o da Anthropic, para o MCP).
6. **Revisão do advogado** nos itens marcados.

---

## 6. Frente C · Marca e layout

### 6.1 Direção: "Apple clean"
O dono quer algo **bem clean, leve, com motion suave e performático, mobile first**. Pelo HIG da Apple e pela pesquisa, isso significa:

- **Fonte do sistema:** `system-ui, -apple-system, "SF Pro Text", "Segoe UI", Roboto, sans-serif`. No iPhone e no Mac sai a SF de graça, sem baixar nada. **Bug encontrado:** o `app.css` declara `"Inter"` como 1ª fonte, mas não há `@font-face` nem arquivo, então o app já cai no system-ui e o `DESIGN.md` mente. Correção: assumir o system-ui no token.
- **Tamanho que respeita o usuário** (Dynamic Type na web): `rem` e `clamp`, corpo de 16–17 px, inputs com 16 px (já existe), nada abaixo de 12 px.
- **Hierarquia por tamanho e peso, não por cor:** 1 número grande por cartão (já é regra), títulos 600–700, corpo 400.
- **Fundo neutro, superfícies agrupadas** (o "inset grouped" dos Ajustes do iPhone): fundo cinza muito claro, cartões brancos sem sombra pesada, raio maior (14–16 px). No escuro, preto puro de fundo e cartões cinza-grafite.
- **Uma cor de destaque só**, usada para ação principal, foco e progresso.
- **Liquid Glass (2025):** o HIG manda **não usar vidro na camada de conteúdo**, só na navegação. Na web, o `backdrop-filter` custa bateria e legibilidade. Decisão: **no máximo** na barra inferior e no topo do sheet, com fundo sólido de reserva em `prefers-reduced-transparency` e `prefers-contrast`. O resto continua sólido (o `DESIGN.md` já proíbe glassmorphism no conteúdo).
- **Motion:** só `transform` e `opacity`; 150–300 ms; entrada com ease-out ou uma curva de mola via `linear()`; **saída mais rápida que a entrada** (~70%); interrompível; `prefers-reduced-motion` troca movimento por fade em vez de cortar tudo. Toque com afundar de 0,97 em 100 ms. **Corrigir:** os pulsos `animation: pulse 1s infinite` (descanso e microfone) e as transições soltas (`.08s`, `.22s ease`) fora dos tokens.
- **Toque:** 44 px mínimo (já é regra), 8 px entre alvos, retorno visual em < 100 ms.

> A skill de design (`ui-ux-pro-max`), consultada com "fitness mobile minimal apple", sugeriu por padrão um estilo "vibrante em blocos" (laranja + Barlow). **Foi descartado** por bater de frente com o pedido "Apple, clean, leve". Da skill ficam o checklist de qualidade (seção 6.5) e a referência "Bento/Apple" (fundo `#F5F5F7`, raio 16–24, sombra quase nula).

### 6.2 Nome (D9)
Critérios: curto, fácil de falar em pt-BR, registrável no INPI (classes 9, 41 e 44), domínio livre, e que não confunda. A disponibilidade **não foi verificada**: consulte busca.inpi.gov.br e o Registro.br antes de decidir.

| Nome | A favor | Contra |
|---|---|---|
| **Ciclo** (manter) | Já existe, combina com a semana flexível, curto | Palavra comum: marca fraca no INPI, domínio difícil, confunde com app de ciclo menstrual |
| Cicla / Ciclo Fit | Mantém a ideia, mais distintivo | "Fit" é genérico |
| Série | Termo do treino, curto | Genérico, difícil de buscar |
| Carga | Direto, de academia | Ambíguo (carga elétrica, frete) |
| Pulso | Curto, evoca esforço | Muito usado em saúde |
| Ritmo | Bom para semana flexível | Genérico |

**Recomendação:** manter **Ciclo** no piloto (o convite é pessoal; marca não é o gargalo agora) e decidir o nome definitivo depois, com busca no INPI e o resultado do piloto.

> **Atualização (07/12/2026):** nome provisório **Myko Health** (curto: `myko`), **aprovado pelo dono em 21/12/2026**. O "Ciclo" colide com apps de calendário menstrual e tem todos os domínios registrados. Pesquisa completa, rodadas e domínios: `18-pesquisa-mercado-e-inovacao.md` §8.

### 6.3 Paleta: 3 direções (D10)

Base comum: os mesmos nomes de token de hoje e do sistema do dono na Tentativa01 (`--bg`, `--sup*`, `--txt`, `--sub`, `--borda`, `--borda-ctrl`, `--foco`), que já foram herdados de lá. Muda o valor, não o nome.

**Direção 1 · Neutro Apple ✅ recomendada**
| Token | Claro | Escuro |
|---|---|---|
| `--bg` | `#F5F5F7` | `#000000` |
| `--sup` / `--sup-2` / `--sup-3` | `#FFFFFF` / `#EDEDF0` / `#E3E3E8` | `#1C1C1E` / `#2C2C2E` / `#3A3A3C` |
| `--txt` / `--sub` | `#1D1D1F` / `#6E6E73` | `#F5F5F7` / `#98989D` |
| `--borda` | `#D2D2D7` | `#38383A` |
| `--acc` (destaque) | `#0A84FF` azul-sistema, **ou** manter o verde-limão só no escuro | igual |
| `--ok` / `--warn` / `--bad` | `#248A3D` / `#B25000` / `#D70015` | `#30D158` / `#FF9F0A` / `#FF453A` |

Os valores são inspirados nas cores semânticas do iOS. O contraste do texto secundário tem de ser medido (≥ 4,5:1 para texto pequeno).

**Direção 2 · Neutro + verde-limão (evolução do atual):** a paleta neutra acima, mantendo `#C6F432` como destaque, só como **fundo** de botão principal e de progresso (nunca texto sobre branco), como a Tentativa01 faz com o amarelo. É a mais barata e preserva a identidade.

**Direção 3 · Neutro + cor quente:** neutros acima e um destaque âmbar/laranja suave (`#FF9F0A`), mais "energia de academia". O risco é competir com as cores de alerta e de dor (âmbar e laranja já significam "dor média").

### 6.4 Arrumar a casa antes de redesenhar (débito de tokens)
O pesquisador e uma checagem local encontraram:
- O `DESIGN.md` promete `--sp-1…5`, `--r-btn`, `--r-chip`, `--alvo`, `--dur-1/2/3` e `--ease`, mas o `app.css` **só declara `--r` e `--font`**. `--dur-3` e `--ease` são usados sem definição (o navegador ignora, e a transição some).
- ~26 `border-radius: 10px` fixos e outros raios soltos (6, 8, 9, 16); ~60 `font-size` em px fixo; cores fixas (`#fff`, `#F97316`, `rgba(239,68,68,…)`); laranja do mapa de dor sem token.
- Bloco de cores escuras repetido (media query + `[data-theme=dark]`).
- Sem token de sombra/elevação.

**Ordem certa:** 1) declarar os tokens prometidos e trocar os valores soltos por eles (sem mudar o visual); 2) só então aplicar a paleta nova mudando os valores dos tokens. Assim, o redesenho vira uma troca de ~30 linhas e não um "procura e substitui" em 565.

### 6.5 Caça a bugs de acabamento (a preocupação nº 2 do dono)
Testes automáticos que entram no `npm run e2e:local` e rodam em **todas as rotas**, com os dados de demonstração (`?demo`), em **360, 390 e 1280 px**, claro e escuro:

| Bug | Teste |
|---|---|
| **Botão morto** | Para cada `button`/`a` visível: clicar e exigir mudança de URL, de DOM ou requisição de rede; falhar em qualquer `pageerror` ou `console.error`. Botão sem função vira `disabled` com motivo, ou sai da tela |
| **Conteúdo saindo da tela** | `document.documentElement.scrollWidth <= innerWidth` em cada rota; elementos com `overflow:hidden` não podem ter `scrollWidth > clientWidth` (texto cortado); repetir com fonte em 200% |
| **Sheet/modal que não fecha** | Abrir cada sheet e fechar por `×`, scrim, Esc e arrasto; `expect(sheet).toBeHidden()`; o foco volta ao botão que abriu; fundo `inert` |
| **Foco perdido** | Tab percorre a tela com foco visível; nenhuma armadilha de foco |
| **Acessibilidade** | `@axe-core/playwright` (WCAG 2 A/AA) em claro e escuro **[ADR: dependência de dev]** |
| **Regressão visual** | `toHaveScreenshot` nas telas principais em 390 e 1280 |
| **Funcionalidade pela metade** | Varredura manual guiada: lista de toda tela e ação com estado "funciona / some / desabilitada com motivo". O que não funciona **sai do piloto** (fica atrás de uma flag) |

O axe não pega overflow nem texto cortado, então o teste de `scrollWidth` é complementar e obrigatório.

### 6.6 Landing page (D13)
Fica para depois. No piloto, a **página do convite** cumpre o papel: marca, o que é o app em 3 frases, 3 telas, prazo, "é grátis, é uma demo", e o botão de entrar.

---

## 7. Transversal · Validar o piloto

### 7.1 Caixa de sugestão e bug
- **Onde:** botão fixo "Enviar sugestão" em **Mais**, **na faixa do piloto no Hoje** e no **menu de erro** (quando algo falha, "Contar o que aconteceu").
- **Como:** um campo de texto, um seletor curto (Sugestão · Bug · Elogio) e **Enviar**. O app anexa sozinho a **tela atual (sem IDs), a versão do app, o aparelho (tipo e largura da tela)** e nada mais. Sem print (D12). Sem dado de saúde automático.
- **Depois de enviar:** "Recebido. Obrigado!" e a lista "Minhas sugestões" com o estado (recebida, lida, resolvida).
- **Lembrete leve:** a cada 2 semanas, uma pergunta opcional no Hoje: "O que mais ajudou? O que mais atrapalhou?" (fecha com um toque e não volta naquela quinzena).
- **Limites:** 10 envios por dia por pessoa, até 2.000 caracteres, texto escapado na tela do dono.
- **Para o dono:** lista com filtro por tipo e estado, e o botão "Virar issue" (copia título e corpo para colar no GitHub; sem integração automática no piloto).

### 7.2 Painel do dono (cru no visual, rico em dado)
Rota só do `owner`, em Conta > Piloto. **Nunca mostra dado de saúde de outra pessoa.** Grupos com menos de 5 pessoas não aparecem detalhados.

| Bloco | Métricas |
|---|---|
| **Convites e vagas** | vagas `usadas / 50`; convites enviados, aceitos, vencidos, revogados; tempo do envio ao aceite |
| **Ativação** | % que concluiu os Primeiros passos; % que registrou o 1º treino em até 7 dias; funil convite → conta → perfil → 1º treino → 2ª semana |
| **Retenção** | ativos D1/D7/D30 por coorte de entrada; WAU por semana; **"entrou e sumiu"** (≤ 1 dia ativo) vs **"usando de verdade"** (≥ 3 dias ativos numa semana, a meta dos 5–10) |
| **Por pessoa** (nome, papel e números de uso, nunca saúde) | último acesso, dias ativos, treinos registrados (contagem), conectou MCP, tem chave própria, usou o algoritmo, mandou sugestão |
| **Onde passam tempo** (só opt-in) | top telas por tempo mediano e por visitas; toques por ação nomeada; telas com mais saída |
| **Como usam IA** | contas com MCP conectado, com chave própria, só com o algoritmo; pedidos à caixa por origem |
| **Feedback** | sugestões por tipo e estado; as mais recentes |
| **Saúde do sistema** | erros 5xx e 429 por dia; uso da cota do Free (escritas D1, R2, req) com alerta a 70% |

**Estatística com 50 pessoas:** o painel mostra **números absolutos com o percentual** ("7 de 23, 30%"), nunca percentual sozinho. Comparações (ex.: retenção de quem conectou o MCP vs quem não conectou) vêm com **intervalo de confiança** (Wilson, que funciona bem com n pequeno) e o aviso "amostra pequena". Teste exato de Fisher para tabelas 2×2. A regra fica no core (`packages/core`), com teste.

**Export do painel:** CSV dos agregados, para análise fora do app.

### 7.3 Importação de treino (D11)
Muita gente vem de outro app (Hevy, Strong, planilha, foto do personal).

1. **Mais > Importar treino:** um campo "Cole aqui o seu treino" (texto livre, até 8 mil caracteres) e o exemplo "Segunda: supino 4x8 60kg…".
2. **Quem organiza:** (a) a IA da pessoa, se tiver MCP ou chave; (b) senão, **Workers AI** (grátis, já usado nas porções). O texto vai **entre « » como dado**, e a saída é **só JSON validado**: os exercícios são casados com o **catálogo** (IDs só do catálogo, regra 2) e o que não casar vira "não reconhecido, escolha um".
3. **Prévia obrigatória:** dias, exercícios, séries e cargas; a pessoa corrige e confirma. Nada é salvo sem confirmar.
4. **Salva** como "treino atual" (o que a pessoa já faz tem prioridade na geração da semana, regra já existente).
5. **Limites:** 5 importações por dia; o texto colado **não fica guardado** depois de importado.
6. **Fase 2 (fora do piloto):** importar CSV exportado do Hevy/Strong (formato fixo, parser determinístico no core, sem IA).

### 7.4 O convite (texto e padrão)
Mensagem pronta que o dono copia na tela do convite:

> Oi, {apelido}! Estou testando o **Ciclo**, um app de treino de academia que organiza a sua semana mesmo quando ela muda, e queria você no piloto fechado (só 50 pessoas, por convite).
> É **grátis**, é uma **demonstração** e vai até **{data de fim}**. Para valer a pena, o pedido é: **use por pelo menos 1 semana**, registrando seus treinos, e me conte o que achou pelo botão **"Enviar sugestão"** no app. Bug, ideia, crítica, tudo ajuda.
> Seu convite (uso único, vale 7 dias): {link}
> Abra no Safari ou no Chrome (não dentro do Instagram).

Critério de quem convidar: pessoas que **vão à academia com frequência** e topam **registrar** o treino. O dono anota a origem (amigo, academia, trabalho) no apelido, se quiser.

---

## 8. Issues propostas

Zonas, schema e dependências seguem `docs/08-fluxo-de-desenvolvimento.md`. O modelo sugerido segue `.claude/skills/_shared/modelo-e-esforco.md`. Os números `P-NN` viram números de issue reais na criação.

### Marco: **"Piloto demo v0"**

| ID | Frente | Título | Zona | Schema | Depende de | Modelo |
|---|---|---|---|---|---|---|
| P-01 | A | Teto de 50 + dono, turmas com data de fim, vagas que voltam no convite vencido, isolamento testado com 51 contas | `conta` | ✅ | D3, D4 | opus high |
| P-02 | A | Entrar com Google (OIDC sem dependência, amarrado ao convite, `sub` como chave), ADR-0017 | `conta` | ✅ | P-01, D1 | opus high |
| P-02b | A | *(só se D1 = c)* Senha com pré-hash no aparelho + HMAC com pepper + TOTP obrigatório + HIBP, ADR-0017 | `conta` | ✅ | P-01, D1 | opus high |
| P-03 | A | Página do convite + detecção de webview ("Abra no navegador") + "adicione um 2º jeito de entrar" | `web-entrar` | — | P-01 | sonnet |
| P-04 | A | Endurecimento do piloto: Turnstile obrigatório, bloqueio por conta, cotas do piloto (D6), conferência de versão só com aba visível a 30 s, alerta de cota a 70%, `predeploy` exige os secrets da 4.5 | `worker-db` | — | D6 | opus high |
| P-05 | A | Tela "Por que é seguro" (cofre de chaves, MCP, algoritmo) e o MCP como caminho sugerido | `web-conta` | — | D8 | sonnet |
| P-06 | B | Termos do piloto, privacidade nova, consentimentos separados com hash do texto, 18+, fluxo de aceite | `conta` | ✅ | P-01 | opus high |
| P-07 | B | Medição de uso: eventos operacionais + detalhados (opt-in), allowlist, pseudônimo, contadores diários, retenção 90 d, tela "Medição e cookies" | `metricas` (nova) | ✅ | P-06, D7 | opus high |
| P-08 | B | Fim do piloto: faixa "faltam N dias", avisos 14/3 d, somente leitura, export, exclusão em 30 d pelo cron | `conta` | — | P-01, P-06, D5 | opus high |
| P-09 | C | Tokens de verdade: declarar os prometidos no DESIGN.md, trocar valores soltos, system-ui, motion nos tokens, sem pulso infinito | `web-base` | — | — | sonnet |
| P-10 | C | Paleta e marca nova sobre os tokens (D10), ícones/PWA, DESIGN.md atualizado | `web-base` | — | P-09, D9, D10 | sonnet |
| P-11 | C | Caça a bugs automatizada: botão morto, overflow em 360/390/1280, sheets fecham, foco, axe (ADR de dependência de dev) | `e2e` | — | P-09 | opus high |
| P-12 | C | Varredura manual tela a tela: funciona, some ou fica desabilitada com motivo; corrigir o que achar | várias (quebrar por tela) | — | P-10, P-11 | sonnet |
| P-13 | T | Caixa de sugestão e bug (app + lista do dono) | `feedback` (nova) | ✅ | P-06 | sonnet |
| P-14 | T | Painel do piloto do dono (agregados, mínimo 5, Wilson/Fisher no core, CSV) | `metricas` | — | P-07, P-13 | opus high |
| P-15 | T | Importar treino colado (IA → JSON validado → catálogo → prévia → treino atual) | `treino` | — | — | opus high |
| P-16 | manual | Papelada LGPD (registro, RIPD, canal, plano de incidente, DPAs, advogado), Google OAuth app, Turnstile, secrets, texto final do convite | — | — | D1–D13 | — |
| P-17 | manual | Ensaio geral: 3 amigos de confiança entram por convite em staging, checklist de lançamento (seção 9) | — | — | todas | — |

### Ondas sugeridas (até 3 em paralelo, zonas diferentes)
| Onda | Issues | Por quê |
|---|---|---|
| 0 | **Decisões D1–D13** | Destrava tudo |
| 1 | P-01 (`conta`) · P-09 (`web-base`) · P-15 (`treino`) | Base de contas, base visual e uma feature independente |
| 2 | P-06 (`conta`) · P-04 (`worker-db`) · P-11 (`e2e`) | Termos, endurecimento, rede de testes |
| 3 | P-02 (`conta`) · P-10 (`web-base`) · P-13 (`feedback`) | Login alternativo, marca, sugestão |
| 4 | P-07 (`metricas`) · P-03 (`web-entrar`) · P-05 (`web-conta`) | Medição e as telas de entrada e confiança |
| 5 | P-08 (`conta`) · P-14 (`metricas`) · P-12 | Fim do piloto, painel, varredura final |
| manual | P-16 em paralelo desde a onda 1; P-17 no fim | — |

A #148 vira o **épico** do marco: o corpo dela passa a apontar para este documento e para as issues P-01…P-17.

---

## 9. Checklist de lançamento (o "pode convidar")
- [ ] D1–D13 respondidas e P-01…P-15 fechadas como concluídas.
- [ ] `npm run check`, `npm run e2e:local` (com a caça a bugs da 6.5), `npm audit` e gitleaks verdes.
- [ ] `guarda-seguranca` sem bloqueante e `ui-reviewer` sem pendência em todas as telas.
- [ ] Teste de isolamento verde com 51 contas; o painel do dono não mostra dado de saúde (teste).
- [ ] Secrets da 4.5 em produção; `OWNER_SETUP_CODE` apagado; Turnstile ligado; plano Free e alertas de billing conferidos.
- [ ] Termos, privacidade e "Medição e cookies" publicados com versão; revisão do advogado feita; canal do titular funcionando.
- [ ] Ensaio geral (P-17) com 3 pessoas: convite → conta → 1º treino → sugestão → painel do dono mostra tudo.
- [ ] Teste com Android barato (Android 9–11) e um PC Windows 10, pelo Google ou pelo QR.
- [ ] Nenhum botão morto, nenhum overflow, todo sheet fecha (relatório da P-11 anexado).
- [ ] Plano de incidente impresso/salvo; data de fim da turma configurada.

---

## 10. Fontes

**Autenticação e segurança**
- Suporte a passkeys por sistema: https://passkeys.dev/device-support/
- Passkeys em navegadores de apps: https://www.corbado.com/blog/passkeys-in-app-browsers · https://mojoauth.com/blog/in-app-browser-login-passkeys-oauth-magic-links
- FIDO Passkey Index (out/2025): https://fidoalliance.org/wp-content/uploads/2025/10/FIDO-Passkey-Index-October-2025.pdf · State of Passkeys 2026: https://fidoalliance.org/the-state-of-passkeys-2026-global-consumer-and-workforce-report/
- NIST SP 800-63B rev4: https://pages.nist.gov/800-63-4/sp800-63b.html
- OWASP Authentication: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html · Password Storage: https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
- HIBP Pwned Passwords (range API): https://haveibeenpwned.com/API/v3#PwnedPasswords
- Teto de PBKDF2 no Workers **[incerto]**: https://community.cloudflare.com/t/configure-pbkdf2-iteration-cap/848334
- Google OIDC: https://developers.google.com/identity/openid-connect/openid-connect
- Limites Workers: https://developers.cloudflare.com/workers/platform/limits/ · D1: https://developers.cloudflare.com/d1/platform/limits/ · https://developers.cloudflare.com/d1/platform/pricing/ · R2: https://developers.cloudflare.com/r2/pricing/
- WAF custom rules: https://developers.cloudflare.com/waf/custom-rules/ · Rate limiting rules: https://developers.cloudflare.com/waf/rate-limiting-rules/ · Binding de rate limit: https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/
- Turnstile (planos): https://developers.cloudflare.com/turnstile/plans/ · Secrets: https://developers.cloudflare.com/workers/configuration/secrets/
- Email Service da Cloudflare: https://developers.cloudflare.com/email-service/platform/limits/ · Resend: https://resend.com/pricing

**LGPD**
- LGPD (Lei 13.709/2018): https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm
- Guia orientativo de cookies da ANPD (18/10/2022): https://www.gov.br/anpd/pt-br/documentos-e-publicacoes/guia-orientativo-cookies-e-protecao-de-dados-pessoais.pdf · resumos: https://lefosse.com/noticias/alerta/anpd-publica-guia-orientativo-sobre-o-uso-de-cookies/ · https://www.soutocorrea.com.br/client-alerts/anpd-lanca-guia-orientativo-sobre-cookies-e-protecao-de-dados-pessoais/
- Res. CD/ANPD 19/2024 (transferência internacional) e fim do prazo das CCPs: https://www.mayerbrown.com/pt/insights/publications/2025/08/end-of-grace-period-implementation-of-brazils-standard-contractual-clauses-in-international-transfers-of-personal-data · https://lefosse.com/noticias/alerta/transferencia-internacional-de-dados-prazo-para-adocao-das-clausulas-padrao-da-anpd-se-encerra-em-23-de-agosto/
- Res. CD/ANPD 2/2022 (pequeno porte): https://www.mayerbrown.com/-/media/files/perspectives-events/publications/2022/02/regulation-for-the-application-of-the-general-data-protection-law-lgpd-for-small-business-data-processing-agents/legal-update--regulamento-agentes-de-pequeno-porte.pdf

**Design**
- Apple HIG, Materials (Liquid Glass): https://developer.apple.com/design/human-interface-guidelines/materials · WWDC25: https://developer.apple.com/videos/play/wwdc2025/219/
- HIG, tipografia, cor, motion, tab bars, sheets: https://developer.apple.com/design/human-interface-guidelines/
- Safe areas no iPhone: https://webkit.org/blog/7929/designing-websites-for-iphone-x/
- Animações performáticas: https://web.dev/articles/animations-guide
- Gentler Streak (referência de app calmo): https://developer.apple.com/news/?id=3m0ht22s
- Playwright + axe: https://dev.to/veduis/playwright-axe-core-accessibility-testing-ci-guide-1k2b
- Sistema de design do dono: `../../Tentativa01_Concessionaria/DESIGN.md` e `src/app/globals.css`
