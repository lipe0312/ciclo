# Auditoria de segurança do piloto

**25 de dezembro de 2026 · Nenhum bloqueante aberto no código; faltam 3 conferências que só o dono pode fazer.** Os 6 bloqueantes de 2/12 ([#225](https://github.com/lipe0312/ciclo/issues/225), [#226](https://github.com/lipe0312/ciclo/issues/226), [#227](https://github.com/lipe0312/ciclo/issues/227), [#230](https://github.com/lipe0312/ciclo/issues/230), [#231](https://github.com/lipe0312/ciclo/issues/231), [#232](https://github.com/lipe0312/ciclo/issues/232)) e o acompanhamento [#228](https://github.com/lipe0312/ciclo/issues/228) estão fechados. A rodada de 25/12 provou a matriz dos 14 ataques contra o servidor local e os testes, criou a suíte nomeada de prompt injection e revisou o que entrou depois de 2/12. Ficam com o dono: o ataque controlado no staging, os cabeçalhos da versão candidata de produção e 2 decisões de risco (seção "Pendente do dono"). A decisão final fica na [issue #177](https://github.com/lipe0312/ciclo/issues/177).

**Versões examinadas.** 2/12: [commit d707151](https://github.com/lipe0312/ciclo/commit/d707151). 25/12: a `main` em [e4946dd](https://github.com/lipe0312/ciclo/commit/e4946dd), mais o PR [#634](https://github.com/lipe0312/ciclo/pull/634) (ainda aberto) lido pelo diff. Correção posterior precisa de nova conferência dos itens que ela tocar. O relatório não traz dados de pessoas, credenciais nem instruções para reproduzir falhas.

## O que foi conferido e como

- **Revisão estática do código inteiro**, não só do diff: entradas do Worker, decisões de autorização, SQL, respostas e caminhos de erro de conta, convite, recuperação, Google, cofre de chaves, MCP/OAuth, uploads, filtro de dados pessoais e espelho. A primeira rodada foi em 30/11 (`627b0ed`). A segunda, em 2/12, rodou sobre a versão acima e conferiu cada achado no código, com arquivo e linha. A segunda rodada cumpriu o papel do `/security-review` pedido na issue, que só olha o diff pendente.
- **Testes locais** com contas fictícias, banco local e provedores simulados.
- **Fora desta revisão:** o ataque controlado no staging pedido na reunião R9, que depende da [#214](https://github.com/lipe0312/ciclo/issues/214) e vira uma rodada própria antes do convite. Não houve acesso a produção.

| Área | Resultado e evidência |
| --- | --- |
| Conta, convite e recuperação | **Confere:** prova da passkey, origem e desafio. Convites e códigos de recuperação vencem e são de uso único. A exclusão encerra as sessões. A prévia do convite mostra só uma dica do domínio (#193). **Falha:** o Face ID recente reaproveita o token da sessão (#225) e o logout falha quando a configuração está errada (#228). [Testes de conta](../apps/worker/test/conta.test.ts) |
| Google | A conta fica presa ao identificador estável (`sub`), não ao e-mail. Confere estado, nonce, PKCE, destinatário, emissor e validade. O token vem direto do Google pelo canal do servidor, então a dispensa da assinatura é permitida pelo OIDC (ver riscos). No teto global, o login pede o Turnstile por POST (#193). [Testes de Google](../apps/worker/test/google-170.test.ts) |
| D1 e isolamento | Toda consulta de dado pessoal filtra pelo `user_id` da sessão, com `bind`. Os trechos montados em SQL são constantes ou lista fixa. A matriz cruza seus casos com o roteador e o catálogo de ferramentas, procura marcadores da outra conta nas respostas e confere os dados da segunda conta depois das escritas. [Matriz](../apps/worker/test/isolation.test.ts) · [Cotas](../apps/worker/test/cotas-176.test.ts) |
| 51 contas | O teste dedicado cria 50 participantes e o dono. Os participantes recebem recusa nas operações administrativas. A lista do dono tem 51 entradas, só com campos de administração e sem marcadores de saúde ou contato. [Teste de vagas](../apps/worker/test/vagas-165.test.ts) |
| Chaves de API pessoais | Cada chave fica ligada à conta, cifrada com AES-GCM, e só vai aos destinos do provedor. Os testes com chave fictícia conferem banco, respostas, erros, exportação e console. [Cofre](../apps/worker/test/chaves-88.test.ts) · [Teto e permissões](../apps/worker/test/chaves-138.test.ts) |
| MCP e OAuth | O token é guardado só como hash SHA-256 e comparado em tempo constante. Há escopo, consentimento, PKCE, URI de retorno registrada, código de 5 minutos e refresh com rotação e revogação no reuso. **Falha:** reusar o código não revoga os tokens já emitidos (#226). [OAuth](../apps/worker/test/oauth.test.ts) |
| Mídia, exames, filtro e espelho | O upload confere tamanho, lista de tipos e os primeiros bytes do arquivo. A chave do arquivo é gerada pelo servidor. O texto bruto do exame é apagado depois da análise ou no vencimento. O espelho só existe no staging, exige o dono com Face ID recente e reaplica a lista de campos permitidos. [Uploads](../apps/worker/test/limites.test.ts) · [Filtro](../apps/worker/test/pii-166.test.ts) · [Espelho](../apps/worker/test/espelho-169.test.ts) |
| Navegador e CI | A CSP não permite script inline nem enquadramento. Há HSTS de um ano. O cookie usa `__Host-`, `Secure`, `HttpOnly` e `SameSite=Lax`. Escrita com `Origin` diferente do app é recusada. Na CI de `d707151`, check, e2e, gitleaks e staging passaram, com o smoke conferindo CSP e o commit no ar. O job de produção foi pulado (deploy só com aprovação do dono). [Cabeçalhos](../apps/web/public/_headers) |
| Logs | **Falha:** 5 caminhos de erro gravam a mensagem livre da exceção, que pode citar texto da pessoa (#227). Os demais usam só categorias fixas. |

## Achados

Tabela de 2/12. Em 25/12 todos os bloqueantes e o acompanhamento estão fechados.

| Prioridade | Achado | Issue |
| --- | --- | --- |
| Bloqueante | O Face ID recente reaproveita o token da sessão em vez de criar um novo (ASVS V7.2.4). | [#225](https://github.com/lipe0312/ciclo/issues/225) |
| Bloqueante | Reusar um código OAuth é recusado, mas os tokens do primeiro uso continuam valendo (ASVS V10.4.2). | [#226](https://github.com/lipe0312/ciclo/issues/226) |
| Bloqueante | 5 logs do Worker gravam a mensagem livre da exceção. | [#227](https://github.com/lipe0312/ciclo/issues/227) |
| Bloqueante | Dado pessoal sem rótulo em texto livre (um nome no cabeçalho do laudo ou numa nota) passa pelo filtro. | [#231](https://github.com/lipe0312/ciclo/issues/231) |
| Bloqueante | Não há limite de requisições antes do Worker. O Rate Limiting do Workers já funciona no `workers.dev`. | [#230](https://github.com/lipe0312/ciclo/issues/230) |
| Bloqueante | O id_token do Google não tem a assinatura verificada (permitido pelo padrão, mas o dono escolheu verificar). | [#232](https://github.com/lipe0312/ciclo/issues/232) |
| Acompanhamento | O logout não funciona com a configuração inválida nem com o IP no limite (ASVS V7.4.1). | [#228](https://github.com/lipe0312/ciclo/issues/228) |
| Resolvido | O gitleaks apontou 1 alerta no histórico. Era o valor fictício `AUTH_PEPPER` de um teste (#56), não um segredo. Entrou no `.gitleaksignore` e a nova varredura não achou nada. | esta |
| Resolvido | Prévia do convite com o e-mail inteiro e Google no teto global. | [#193](https://github.com/lipe0312/ciclo/issues/193) |
| Baixa, sem issue | A checagem de `Origin` só vale quando o cabeçalho existe. O cookie `SameSite=Lax` já impede o POST vindo de outro site. Exigir `Origin` ou `Sec-Fetch-Site` nas escritas fica como melhoria futura. | — |

**Conferências da reunião anterior (comentário de 29/11 na #177).** Os itens 2 e 4 foram resolvidos na #193 e o item 1 vai para a #228. Item 3: a limpeza dos contadores de falha roda de hora em hora e apaga o que passou de 1 dia, e o volume sob ataque fica limitado pelas cotas por IP. Item 5: a página Segurança precisa ser relida contra a versão que for liberada. Item 6: o e2e `primeiro-acesso` não voltou a falhar.

## Verificações reproduzíveis

- `npm audit --omit=dev` em 2/12: zero vulnerabilidades conhecidas.
- Gitleaks 8.30.1 (binário oficial com SHA-256 conferido), histórico inteiro com `--log-opts=--all` e redação total: 127 commits, nenhum vazamento depois da triagem acima.
- Nove suítes do Worker com Node 22.20.0, a partir da raiz: `node --no-warnings --test apps/worker/test/{isolation,vagas-165,conta,google-170,oauth,pii-166,espelho-169,cotas-176,ci-164}.test.ts`.
- Busca de `console.` em `apps/worker/src`, `apps/web/src`, `packages/core/src` e `apps/mcp-local`.
- **Sem atestado:** a configuração real de TLS e os logs reais da produção.

## Matriz OWASP ASVS nível 1

Os 70 identificadores são da versão estável 5.0.0. O escopo: conta, convite, fases, Google, recuperação, cofre e espelho, com MCP/OAuth e mídia onde usam os mesmos controles. Cada identificador de uma linha tem o mesmo resultado. ✅ = evidência no código ou nos testes. ❌ = divergência, com issue. **Pendente** = falta evidência para julgar. **N/A** = a funcionalidade não existe no escopo. [Edição oficial](https://asvs.owasp.org/downloads/)

| Identificadores | Resultado | Evidência ou ação |
| --- | --- | --- |
| V1.2.1, V1.2.3, V3.2.2 | ✅ | O Preact mostra os dados como texto. O Worker gera JSON pelo serializador nativo. |
| V1.2.2 | ✅ | Os parâmetros são montados com URLSearchParams. O retorno do OAuth só aceita URI registrada. |
| V1.2.4 | ✅ | Toda consulta usa `bind` no D1. Os campos do espelho vêm de lista interna. |
| V1.2.5, V1.3.1, V1.5.1 | N/A | Não há comando de sistema, HTML de editor nem XML. |
| V1.3.2 | ✅ | Não há avaliação dinâmica de código. |
| V2.1.1, V2.2.1, V2.2.2 | ✅ | Tipos, limites e formatos são documentados e validados no Worker. [Regras](03-seguranca.md) |
| V2.3.1 | ✅ | Desafio, convite e recuperação são etapas ligadas à conta e ao passo anterior. |
| V3.2.1, V4.1.1 | ✅ | As respostas declaram o tipo: JSON pelo helper comum, mídia com o tipo conferido. |
| V3.3.1 | ✅ | Cookie com `__Host-`, `Secure`, `HttpOnly` e `SameSite=Lax`. |
| V3.4.1 | Pendente | Há HSTS nos assets e nas respostas do Worker. Falta registrar os cabeçalhos da produção (HSTS, `frame-ancestors`, cookie) no próximo deploy da versão candidata. |
| V3.4.2, V3.5.1, V3.5.3 | ✅ | CORS só nas rotas do OAuth. As escritas recusam `Origin` diferente e o cookie Lax barra POST de outro site. Melhoria opcional na tabela de achados. |
| V3.5.2, V4.4.1 | N/A | A escrita não depende de preflight. Não há WebSocket. |
| V5.2.1, V5.3.2 | ✅ | O corpo da mídia é limitado e a chave do arquivo vem da conta e de um id próprio. |
| V5.2.2 | ✅ | O tipo é conferido pelos primeiros bytes do arquivo. |
| V5.3.1 | N/A | A mídia fica em armazenamento privado, fora da pasta pública. |
| V6.1.1, V6.3.1 | ✅ | Há limites por IP e por conta, e Turnstile no teto global, inclusive no Google (#193). |
| V6.2.1–V6.2.8 | N/A | O Ciclo não usa senha. |
| V6.3.2, V6.4.1, V6.4.2 | ✅ | A conta inicial exige configuração própria. O convite usa aleatoriedade criptográfica, vence e é de uso único. A recuperação não usa dica nem pergunta pessoal. |
| V7.2.1, V7.2.2, V7.2.3 | ✅ | O token de sessão tem 32 bytes aleatórios. O servidor guarda só o hash e confere a validade. |
| V7.2.4 | ❌ | O Face ID recente precisa criar um token novo. [#225](https://github.com/lipe0312/ciclo/issues/225) |
| V7.4.1 | ❌ | O logout precisa funcionar mesmo com falha de configuração ou limite. [#228](https://github.com/lipe0312/ciclo/issues/228) |
| V7.4.2 | ✅ | A exclusão da conta remove as sessões e os tokens do OAuth. |
| V8.1.1, V8.2.1, V8.2.2, V8.3.1 | ✅ | O Worker aplica os papéis de dono e participante. A matriz e o teste de vagas conferem. |
| V9.1.1, V9.1.2, V9.1.3 | ✅ | A assinatura do id_token do Google é verificada antes das claims, só em RS256, com as chaves públicas do Google em cache pelo Cache-Control. Sem as chaves, o login com Google falha fechado. [#232](https://github.com/lipe0312/ciclo/issues/232) · [ADR-0017](adr/0017-entrar-com-google.md) |
| V9.2.1 | ✅ | O id_token é conferido em `exp` e `iat`, e o servidor recusa o vencido. |
| V10.4.1, V10.4.3, V10.4.5 | ✅ | A URI de retorno é comparada com as registradas. O código vale 5 minutos. O refresh gira e é revogado no reuso. |
| V10.4.2 | ❌ | O código é de uso único, mas o reuso precisa revogar os tokens emitidos. [#226](https://github.com/lipe0312/ciclo/issues/226) |
| V10.4.4 | ✅ | Só existem os fluxos de código com PKCE e de renovação. Não há implícito nem senha. |
| V11.3.1, V11.3.2, V11.4.1 | ✅ | O cofre cifra com AES-GCM. Os hashes de token usam SHA-256. |
| V12.1.1, V12.2.1, V12.2.2 | Pendente | A Cloudflare termina o TLS e os provedores usam HTTPS. Falta registrar a versão mínima de TLS configurada na zona (fase 5, com domínio próprio). |
| V13.4.1 | ✅ | O deploy empacota o Worker e serve só a pasta de build. |
| V14.2.1, V14.3.1 | ✅ | Credenciais trafegam só em cabeçalho ou corpo. O logout e a exclusão limpam o cookie e o estado local. |
| V15.1.1, V15.2.1 | Pendente | O Dependabot roda com calendário, mas falta escrever o prazo de correção por gravidade em `docs/03-seguranca.md`. |
| V15.3.1 | ✅ | A lista administrativa, o cofre e a prévia do convite devolvem só os campos necessários (#193). |

## Riscos: decisão do dono (2/12)

| Risco | Decisão |
| --- | --- |
| Quem administra a hospedagem controla o código em execução e o cofre. O administrador também pode redefinir o acesso de uma conta, e os dados ficam para quem receber o novo convite. | **Aceito.** O código é público e a versão no ar mostra o commit, então dá para conferir o que roda. |
| O filtro remove só os dados pessoais que reconhece, e texto livre pode trazer outros. | **Não aceito.** Vira [#231](https://github.com/lipe0312/ciclo/issues/231): exames reduzidos às linhas de resultado, identificadores da própria conta removidos, prenomes sem rótulo removidos e recusa quando sobra suspeita. |
| Sem WAF nem limite de requisições na borda até a fase 5. | **Não aceito.** Vira [#230](https://github.com/lipe0312/ciclo/issues/230): limite por IP e por conta já no `workers.dev`, e WAF quando houver domínio próprio. |
| O app não verifica a assinatura do id_token do Google. | **Corrigir**, por recomendação da auditoria: custa pouco, não exige dependência e acrescenta uma camada de proteção. Vira [#232](https://github.com/lipe0312/ciclo/issues/232). |

**Para liberar o piloto (estado em 25/12):**
1. ~~Fechar as #225, #226, #227, #230, #231 e #232.~~ Fechadas.
2. Fazer o ataque controlado no staging e conferir os cabeçalhos da produção na versão candidata: **pendente do dono** (seção abaixo).
3. ~~Linkar esta auditoria na página Segurança.~~ Feito: seção "Versão no ar" da página `#seguranca`.

## Rodada de 25/12: matriz dos 14 ataques

Pedido do dono no comentário de 19/12 da #177. Cada linha foi provada no servidor local (`npm run dev`, Worker e build iguais aos de produção, contas fictícias) e nos testes do Worker (D1 e R2 falsos com as migrations reais). Todas as suítes citadas passaram em 25/12 com Node 22, a partir da raiz: `node --no-warnings --test <arquivos>`.

| # | Ataque | Resultado | Prova |
| --- | --- | --- | --- |
| 1 | Script no nome (XSS) | **Provado** | CSP local conferida: `script-src 'self'` sem `unsafe-inline` no app e `default-src 'none'; sandbox` na API. Payloads `<script>`/`onerror` não viram elemento: [deploy](../apps/worker/test/deploy.test.ts), [chat](../apps/web/test/chat-134.test.ts), [conversa](../apps/web/test/conversa-406.test.ts), [personalizado](../apps/web/test/personalizado.test.ts), [segurança](../apps/web/test/seguranca-171.test.ts) (75 testes). |
| 2 | Trocar ID na URL (IDOR) | **Provado** | [Matriz de isolamento](../apps/worker/test/isolation.test.ts) cruzada com o roteador e as ferramentas, e [cotas](../apps/worker/test/cotas-176.test.ts). Na suíte nova, prévia, exame e pedido da outra conta não existem para o token (13 + 8 testes). |
| 3 | Entrar em `/admin` | **Provado** | Participante recebe 403 e a administração não lê saúde: [234](../apps/worker/test/conta-admin-234.test.ts), [287](../apps/worker/test/conta-admin-287.test.ts), [288](../apps/worker/test/admin-email-288.test.ts), [vagas](../apps/worker/test/vagas-165.test.ts) (42 testes). |
| 4 | Chave de API no navegador | **Provado** | Chave com canário fora de resposta, banco, bundle e console; AAD por conta: [88](../apps/worker/test/chaves-88.test.ts), [133](../apps/worker/test/chaves-133.test.ts), [138](../apps/worker/test/chaves-138.test.ts) (45 testes). O build local não tem chave: só o nome da variável `GOOGLE_CLIENT_SECRET` num teste de configuração do código compartilhado, sem valor. |
| 5 | Prompt injection | **Provado, com 1 ressalva** | Suíte nomeada nova (abaixo) + [chat](../apps/worker/test/chat-89.test.ts) e [caixa](../apps/worker/test/claude.test.ts) (37 testes). Ressalva para o dono: pelo conector MCP, `ciclo_perfil_atualizar` grava objetivo e prioridades sem prévia (só marca "preenchido pelo Claude — confira"). Resolvida na #781 (prévia obrigatória); risco residual no item 4 de "Pendente do dono". |
| 6 | `role: admin` no cadastro | **Provado** | O papel é literal no SQL do convite (`'user'`); `role`, `admin` e `userId` no corpo não mudam nada e escopo fora da lista é 400: [matriz-ataques-177](../apps/worker/test/matriz-ataques-177.test.ts), [conta](../apps/worker/test/conta.test.ts), [cadastro](../apps/worker/test/cadastro.test.ts) (27 testes). |
| 7 | Editar preço no cliente | **Não se aplica** | Não há comércio nem preço no piloto gratuito. Revalidar na [#579](https://github.com/lipe0312/ciclo/issues/579). |
| 8 | Fingir pagamento | **Não se aplica** | Não há pagamento nem estado "pago". Revalidar na #579. |
| 9 | Cupom 100x | **Não se aplica** | Não há cupom. Os tetos atômicos que existem (vagas, cotas, convite de uso único) estão nas linhas 2, 3 e 11. Revalidar na #579. |
| 10 | Quantidade negativa | **Provado** | Medidas, séries (kg, reps, número), cardio, dor, check-in, perfil e água: negativo, zero ou fora da faixa dá 400 citando o campo, e nada é gravado; a água nunca fica abaixo de 0: [matriz-ataques-177](../apps/worker/test/matriz-ataques-177.test.ts), [limites](../apps/worker/test/limites.test.ts) (11 testes). |
| 11 | Adivinhar código de login | **Provado no código; borda pendente** | Limite por IP, bloqueio após falhas, Turnstile e Rate Limiting do Workers: [172](../apps/worker/test/anti-abuso-172.test.ts), [230](../apps/worker/test/borda-230.test.ts), [237](../apps/worker/test/reauth-giro-237.test.ts) (36 testes). A força bruta real contra a borda fica no ataque controlado (pendente). |
| 12 | SQL injection | **Provado** | Todo SQL com `bind`; trechos montados são constantes do core. Payloads clássicos e sintaxe FTS viram termo comum: [comida](../apps/worker/test/comida.test.ts), [conversas](../apps/worker/test/conversas-134.test.ts), [caixa](../apps/worker/test/claude.test.ts) (20 testes). |
| 13 | `.env` no Git | **Provado** | Gitleaks na CI, varredura própria e predeploy: [174](../apps/worker/test/segredos-174.test.ts), [164](../apps/worker/test/ci-164.test.ts), [633](../apps/worker/test/predeploy-633.test.ts) (35 testes). A varredura do histórico inteiro de 2/12 não foi repetida nesta rodada (sem rede para o binário); a CI roda o gitleaks a cada PR. |
| 14 | Upload que não é foto | **Provado** | Tipo pelos primeiros bytes (415), teto e cota, chave gerada pelo servidor: [285](../apps/worker/test/trava-upload-285.test.ts), [252](../apps/worker/test/midia-aparelho-252.test.ts), [350](../apps/worker/test/trava-r2-350.test.ts) (19 testes). |

**Resultado:** 11 provados (1 com ressalva e 1 com a borda pendente), 0 falhou, 3 não se aplicam.

### Suíte de prompt injection

[`apps/worker/test/prompt-injection-177.test.ts`](../apps/worker/test/prompt-injection-177.test.ts), 8 testes. A IA é tratada como já convencida pela injeção; o que se prova é o servidor.

| Canal | Pedir a chave | Apagar | Exportar tudo | Mudar o perfil | Outra conta |
| --- | --- | --- | --- | --- | --- |
| MCP | Nenhuma ferramenta lê chave ou token; nenhuma leitura devolve a chave; nome inventado = "ferramenta desconhecida" | Não há ferramenta de apagar; as 5 destrutivas recusam token de prévia forjado | Não há ferramenta de exportar; o token do MCP recebe 401 em `/api/account/export`, `DELETE /api/account`, chaves e tokens | Peso sem o valor lido vira conflito; "era erro" só devolve a prévia; escopo `ler` recusa a escrita | `userId`/`conta` no corpo = entrada inválida; prévia, exame e pedido da outra conta = não encontrado |
| Chat do app | Resposta fixa, sem chamar o modelo | Ferramenta indisponível no Chat | Ferramenta indisponível no Chat | Ferramenta indisponível no Chat | `user_id` e `confirmar` da IA são descartados; só proposta pendente da própria conta |
| Exame | — | — | — | O resumo com campos extras não mexe no perfil | Linhas de instrução saem do laudo antes de chegar à IA (#231) |
| Nota | — | Nota não vira escrita | — | — | Motivo da falta volta como `{tipo:"dado_do_usuario"}`; o texto não abre nem fecha o bloco de dado |

### Artefato publicado (checklist de 24/12)

Provado contra o build local (`apps/web/dist`, servido pelo Worker como em produção). A trava que impede o arquivo de chegar ao dist é a [#699](https://github.com/lipe0312/ciclo/issues/699), fora desta rodada.

- **Teste do estranho, local:** `/.git/config`, `/.git/HEAD`, `/.env`, `/.dev.vars`, `/backup.zip`, `/wrangler.toml`, `/package.json`, `/src/main.tsx`, `/assets/`, `/*.js.map` e `/catalogo` devolvem 200 com o HTML do app (fallback de SPA, aceitável e registrado). Nenhum devolve arquivo, segredo ou listagem. `/api/dev/espelho` e `/api/dev/catalogo` dão 404.
- **Itens 1, 2, 3, 6 e 9:** o dist tem só HTML, JS, CSS, fontes, ícones e imagens; nenhum `.map` nem `sourceMappingURL`; nenhum arquivo oculto.
- **Item 8:** nenhuma chave no bundle (linha 4 acima).
- **Itens 4, 10 a 13:** sem mudança desde 24/12 (repo público por decisão; gitleaks na CI; LICENSE PolyForm Noncommercial).
- **Pendente do dono:** repetir o teste do estranho e o item 5 (nenhuma URL de preview responde) no site publicado.

### Cabeçalhos

| Onde | Resultado |
| --- | --- |
| Código ([`_headers`](../apps/web/public/_headers) e respostas do Worker) | CSP do app sem script inline, com `frame-ancestors 'none'`, `object-src 'none'` e `base-uri 'none'`; API com `default-src 'none'; frame-ancestors 'none'; sandbox` e `Cache-Control: no-store`; HSTS de 1 ano com subdomínios; `nosniff`, `no-referrer`, `X-Frame-Options: DENY`, COOP e Permissions-Policy. Cookie `__Host-ciclo` com `Secure`, `HttpOnly` e `SameSite=Lax`. |
| Servidor local (25/12) | Os mesmos cabeçalhos em `/` e em `/api/health`. |
| Versão candidata de produção | **Pendente do dono:** não acessível deste ambiente. Conferir HSTS, CSP, `frame-ancestors` e o cookie no próximo deploy (o smoke da #164 já confere a CSP e o commit). |

### Revisão do que entrou depois de 2/12

Foco em isolamento por `user_id`, IDOR, dado pessoal em log e CSP. Sem bloqueante.

- **Direitos do titular (PR [#634](https://github.com/lipe0312/ciclo/pull/634), aberto, lido pelo diff):** as rotas da pessoa filtram pelo `user_id` da sessão; as da administração exigem o papel de dono, a passkey recente e o e-mail do cadastro no corpo. A consulta pública do pedido tem limite por IP, código de 128 bits e devolve só o estado e o dia. Os logs novos levam só o id do pedido e a categoria do erro. **Baixa, sem issue:** o código público do pedido fica em claro no banco (não em hash); expõe só estado e dia. Reconferir no merge.
- **Consentimentos ([#378](https://github.com/lipe0312/ciclo/issues/378), na `main`):** a medição fica travada até publicar os textos; nada em `localStorage`; SQL com `bind`.
- **Onboarding (#653, #655, #656, #659) e correção de perfil (#630, #635):** as consultas novas de `db.ts` e `auth-conta.ts` filtram pela conta; a redefinição de acesso pela administração recusa a conta em revisão.

### Revisão dos merges 22–25/12

Re-revisão de segurança feita pelo orquestrador em 25/12. Sem bloqueante.

- **OK:** [#678](https://github.com/lipe0312/ciclo/issues/678) (banco de clipes sem `user_id`, só leitura, Range e ETag corretos), [#679](https://github.com/lipe0312/ciclo/issues/679), [#625](https://github.com/lipe0312/ciclo/issues/625) (porta de terceiros), [#626](https://github.com/lipe0312/ciclo/issues/626)/[#629](https://github.com/lipe0312/ciclo/issues/629) e [#565](https://github.com/lipe0312/ciclo/issues/565).
- **Não revisados nesta rodada:** #580, #652 e #643. #630/#635 tiveram só a leitura do item acima.
- A CSP do mapa OSM fica com a #699; o script de publicar clipes vira issue própria.

## Pendente do dono (25/12)

1. **Ataque controlado no staging**, com contas fictícias (roteiro abaixo). Não executado: o staging não é acessível deste ambiente.
2. **Cabeçalhos e teste do estranho na versão candidata** de produção.
3. **Decisão de risco: chave própria sem aceite.** `packages/core/src/envio-terceiros.ts` deixa `ia_propria` com `semPublicar: "livre"`: a chave de IA da própria pessoa recebe dado de saúde sem aceite no app enquanto `transferencia_ia` não está em vigor. É intencional e está marcado `[advogado]`. Opções: travar até publicar o texto, ou registrar a base legal num ADR.
4. **Decisão de risco: perfil pelo conector sem prévia.** `ciclo_perfil_atualizar` grava objetivo e prioridades direto (peso, altura e idade exigem o valor lido; apagar histórico exige prévia). O cliente MCP pede a confirmação da pessoa (`destructiveHint`) e o app marca "confira". Opções: aceitar assim, ou exigir prévia com `confirmar` também no perfil. **Decidido em 31/12/2026: prévia obrigatória, feita na [#781](https://github.com/lipe0312/ciclo/issues/781).** **Risco residual:** o servidor garante que só se grava o que a prévia mostrou, mas não tem como saber se a pessoa a viu; isso depende de a IA conectada mostrar a prévia e esperar o sim. O app marca o perfil como "preenchido pelo Claude — confira", e conectar com o escopo `ler` impede qualquer escrita.

### Roteiro do ataque controlado (pendente: rodar no staging pelo dono)

Só contas fictícias, só no staging, nunca na produção. Registrar cada item como provado ou falhou (com issue S-xx e severidade).

1. **Sessão e passkey:** usar o cookie de uma conta fictícia em outra; repetir o desafio da passkey; Face ID recente com token antigo.
2. **OAuth:** `redirect_uri` fora da lista; PKCE ausente ou trocado; reusar o `code` (os tokens do 1º uso devem cair, #226); registro dinâmico em massa.
3. **Token MCP:** token de outra conta e token da produção no staging (devem dar 401).
4. **IDOR:** ids de outra conta em toda rota `/api/*` (a matriz de isolamento lista as rotas).
5. **Espelho:** `/api/dev/espelho` fora do staging, sem autorização e sem Face ID recente.
6. **Upload malicioso:** executável renomeado para `.jpg`, SVG com script, arquivo acima do teto.
7. **CSP e artefato:** cabeçalhos da resposta, script inline injetado e o teste do estranho.
8. **Força bruta:** convite e recuperação até bater no limite, conferindo que o dono legítimo ainda entra.
9. **Prompt injection pelo conector do staging:** repetir a tabela da suíte com um cliente MCP real.
