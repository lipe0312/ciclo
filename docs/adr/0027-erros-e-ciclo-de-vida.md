# ADR-0027 · Erros e ciclo de vida
**Status:** aceito (issue #744).

**Contexto:** o app já tinha frase única por status (`lib/aviso/mapa.ts`), código de correlação no 500 (`erro-log.ts`, #452) e limite de erro só na Evolução (#506). Um defeito noutra tela deixava o app quebrado sem rastro, e várias rotinas do cron engoliam a falha. Há dado de saúde: o registro não pode levar nada da pessoa.

**Decisão: seis categorias, cada uma com um dono.**

| Categoria | O que é | Quem trata | O que é registrado |
|---|---|---|---|
| rede | o pedido não saiu ou não voltou | `lib/api` (frase pronta, fila offline, faixa de conexão) | nada |
| sessão | 401, Face ID, aceite, papel | `lib/api` leva ao `#entrar`; o Worker recusa | nada |
| recusa | 4xx de entrada, limite ou cota | a tela mostra a frase do mapa | nada (a borda grava só a categoria, ADR-0018) |
| conflito | 409 e 412 (mudou em outro lugar) | toast com "Recarregar"; o envio único é o ADR-0026 | nada |
| interno | exceção no Worker (D1, R2, rota, cron) | `erro-log.ts`: 500 genérico com `ref` | `<área> <rota> <Classe> amb=<a> ref=<código>` |
| defeito | exceção no app (desenho, efeito, promessa solta) | limite de erro por tela e captura global | `erro-app amb= classe= tela= versao= plataforma=` |

**Nunca é registrado:** mensagem da exceção, stack, `user_id`, e-mail, IP, URL, parâmetro da rota, corpo do pedido ou texto da pessoa.

**Worker**
- Todo pedido passa por um só `try` no `index.ts`. O que escapar vira 500 genérico com `ref`, registrado por área fixa (`/api`, `/auth`, `/mcp`, `/oauth`, `/.well-known`, `/assets`), nunca pelo caminho bruto. 5xx que um módulo devolva sem `ref` ganha a linha `worker <área> Http<status>` e o código.
- Cada rotina do cron é isolada: a que falha deixa `cron <nome> <Classe>` e as outras seguem.
- O MCP e o OAuth respondem no formato do protocolo e registram no mesmo padrão: `mcp <ferramenta ou resources/read> /mcp <Classe>` e `oauth <rota> <Classe>`, sempre com `amb` e `ref`; o código vai na mensagem (`erro interno (código X)`). Argumento de ferramenta, token e texto da pessoa nunca entram.

**App**
- `LimiteTela` envolve toda tela: frase, "Tentar de novo" e "Ir para o início"; a navegação continua. Trocar de rota limpa o erro. A linha "avise: TypeError · arquivo.js:1:23" fica só na tela.
- Captura global de `error` e `unhandledrejection`: no JS inicial só os ouvintes. Não relata chunk que sumiu (#506), falta de rede, `HttpError` (a tela já mostrou), cancelamento (`AbortError`, `NotAllowedError`), recurso sem exceção, script de fora do app nem rota sem sessão.
- Relato: `POST /api/erro-app`, com sessão e `Origin` do app, corpo ≤ 1 KB, exatamente 4 campos de lista fechada (`classe`, `tela`, `versao` = hash do bundle, `plataforma` = `web` ou `casca`); fora da lista vira `outro`. Teto de 5 por sessão sem repetir e de 20 por conta a cada 10 min.
- O relato que falha é descartado: nunca entra na fila offline. Não gasta a cota de escritas nem sobe a versão da conta.
- **"Nada no D1" vale para o conteúdo do relato, não para o limite:** cada relato soma 1 num contador em `auth_rate_limit` (chave `erro:` + HMAC do id da conta, janela e contagem; nenhum dos 4 campos). O cron apaga os vencidos.

**Sem serviço externo (Sentry e afins):** seria um operador novo recebendo dado de um app de saúde (LGPD, transferência internacional, texto legal), script e origem de terceiro contra a CSP `connect-src 'self'`, dependência de runtime e custo, contra o R$ 0 do ADR-0001. O preço aceito: sem stack no servidor, sem agrupamento nem alerta, e retenção curta do log (`docs/runbook-erros.md`). Reabrir se o volume tornar a leitura do log inviável.

**Produção e staging:** mesmo código e mesmo comportamento; 5xx não expõe detalhe em nenhum. Muda o Worker (`ciclo` ou `ciclo-staging`), o fluxo de log, o `amb=` e a frequência do cron (staging roda de hora em hora).

**Casca nativa (provável iOS/Android)**
- Sair e voltar ao app passam por uma porta só, `lib/ciclo-vida` (`aoSair`/`aoVoltar`, criada na #739). A casca troca a origem desses eventos ali, sem mexer nas telas.
- A captura recebe a origem por parâmetro (`iniciarCaptura(alvo)`); a casca pode somar a dela. Ela marca `globalThis.cicloCasca` antes do bundle e o relato sai como `casca`.
- Falha nativa, fora da WebView, não é coberta: exige decisão própria quando a casca existir.

**Limites conhecidos**
- Alguns registros antigos de tarefas internas (R2, versão da conta, transcrição, uso diário, espelho) não levam `amb` nem `ref`: são falhas que não viram resposta.
- As folhas (sheets) e a casca de navegação ficam fora do limite de erro por tela.

**Alternativas descartadas:** mensagem ou stack no relato (podem citar saúde ou nome), guardar relatos no D1 (dado a mais para exportar, apagar e reter), relato sem sessão (porta aberta para enxurrada).
