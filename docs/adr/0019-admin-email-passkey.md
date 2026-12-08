# ADR-0019 · Trocar o e-mail da administração por passkey e endurecer a conta de administração
**Status:** aceito (issue #288; decisão do dono em 2026-12-08: sem envio de e-mail, a prova é a passkey com Face ID e a troca desassocia o antigo por completo)

**Contexto:** a conta de administração (`role = owner`, #234) controla convites, pessoas, fases, reset de acesso e o espelho. Nasceu com um e-mail provisório e o e-mail nasce no convite. O app não tem mensageria, então "confirmar a caixa nova" não existe. A passkey (ADR-0011) já é o fator mais forte que temos: chave presa ao aparelho, com verificação do usuário (UV).

**Decisão:**
- **Troca do e-mail** só pela administração, em Conta → Segurança: `POST /api/account/email/opcoes` cria um desafio WebAuthn **só desta ação** (`mode = troca_email`, preso à conta e à sessão que pediu, 5 min, uso único); `POST /api/account/email { challengeId, credential, email, confirmacao }` verifica a assinatura **na mesma requisição**. A janela de 5 min do Face ID, o código de recuperação, o Google e a sessão antiga não valem. O desafio da troca não vira login, nem o de login/Face ID vira troca.
- E-mail novo digitado duas vezes, formato do core (`validarTrocaEmail`), diferente do atual. "Outra conta" e "convite pendente" são conferidos **depois** da passkey (uma sessão roubada não vira oráculo de e-mails). Mensagens nunca repetem o e-mail.
- **Uma transação** (batch D1), valendo só se esta requisição mudou o e-mail e não houve troca nos últimos 7 dias: `user.email` novo; apaga `user_google` (sub e `email_no_vinculo`); zera `invites.email` dos convites usados por esta conta ou com o antigo; apaga `auth_challenge` da conta ou que cite o antigo; apaga **todas** as sessões da administração (inclusive a atual); `admin_log` `email_trocado` sem alvo. O teste varre todas as tabelas e colunas do banco atrás do antigo.
- **1 troca a cada 7 dias** (data no próprio `admin_log`) → 429 com `Retry-After`, conferido antes de pedir o Face ID. Na entrada seguinte, a Conta mostra "E-mail da administração trocado em <data>" (sem o antigo) por 7 dias.
- **Administração só por passkey:** o Google já não entra nem se conecta nela (#234). A sessão aberta por código de recuperação (ou um Google antigo) só vê a conta e os aparelhos, sai e recadastra a passkey (`ROTAS_ADMIN_SEM_PASSKEY`); o Face ID por passkey nessa sessão libera o resto. Código roubado não apaga passkey nem gera códigos.
- **Duas passkeys** (aparelho principal + reserva) antes de convidar e de resetar acesso (409 `duas_passkeys`). O reset da própria administração continua manual (runbook).
- **Sessão curta:** a da administração vence 12 h depois do login e com 30 min sem uso (último uso gravado a cada minuto; não renova). A de treino segue como na #62.
- **Face ID por passkey em toda escrita da administração** (inclui perfil, apagar conta, passkeys e códigos). Exceções fixas no core (`ROTAS_ADMIN_ESCRITA_SEM_FACEID`): encerrar um aparelho, aceitar os termos e pedir o desafio da troca. Um teste varre o roteador.
- **Log:** `login`, `email_trocado`, `passkey_adicionada` e `passkey_removida` entram no `admin_log` (só ação e data). A migration `0250_288` refaz a tabela para alargar o `CHECK` (mesmas colunas, padrão da #133/#170).

**Modelo de ameaça:**
| Ameaça | O que segura |
|---|---|
| Aparelho roubado **desbloqueado** com a sessão aberta | A sessão vence com 30 min parada e em 12 h; cada escrita pede Face ID por passkey dos últimos 5 min, e a troca de e-mail pede a passkey na hora. Sem o rosto/dedo, nada muda. O dono encerra a sessão pelo outro aparelho (a reserva). |
| Aparelho roubado **com** a biometria do dono (coagido) | Fora do alcance de software; o log registra entrada, troca e passkeys, e a troca derruba todas as sessões (o dono percebe na próxima entrada). |
| **Sessão roubada** (cookie) | Não troca e-mail (falta a passkey), não convida nem reseta (Face ID), não descobre e-mails cadastrados (a checagem vem depois da passkey) e morre em até 30 min parada / 12 h. |
| **E-mail antigo comprometido** | O e-mail não é fator de login (só passkey). Depois da troca, nada guarda o antigo: o Google vinculado a ele sai e nenhum convite, desafio ou log o cita. |
| Código de recuperação vazado | Só recadastra uma passkey (gera `passkey_adicionada` no log); não administra, não apaga passkey nem gera códigos sem o Face ID por passkey. |

**Fora do escopo:** envio de e-mail e verificação de caixa (volta com a mensageria, issue nova); troca de e-mail das contas de treino.

**Manual do dono no dia da troca:** `OWNER_EMAIL` (produção e staging, `wrangler secret put`), `CONTATO_EMAIL` e `SECURITY.md` (#244) se usarem o mesmo e-mail; staging e produção trocam separadamente (contas e passkeys diferentes).
