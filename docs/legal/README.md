# Textos legais do piloto (v2, RASCUNHO)

> **Situação: rascunho, não publicado** (decisão do dono). O app continua exibindo os textos antigos (`apps/web/src/screens/legal/antigos.tsx`, `CONSENT_VERSAO` em `packages/core/src/cadastro.ts` sem mudança): as telas já leem os textos daqui, mas só os mostram depois de publicados (#633). A v2 (#624) descreve o app **como ele deve estar ao publicar**: depende de **#378, #483, #565, #616 a #622, #625, #626 e #633**. O que já é verdade hoje e o que falta, caso a caso: [matriz de casos](matriz-de-casos.md).

**Não é parecer de advogado.** Nesta fase (piloto de até 50 convidados) **não há advogado**: os textos saem daqui, revisados pelo agente `revisor-lgpd` (checklist em `docs/agentes/revisor-lgpd-checklist.md`), com redação **conservadora** (na dúvida, a opção que mais protege o titular). Plano das cláusulas: `docs/15-piloto-reuniao-e-decisoes.md` §6. Direitos do titular e prazos: `docs/18-direitos-do-titular.md`.

## Índice

<!-- hashes:inicio -->
| Documento | Tela | Versão | SHA-256 do arquivo |
|---|---|---|---|
| [Termos do piloto](termos.md) | `#termos` | 2026-12-22 | `32183fec7edaec3e4b070eb063436f4b7e5c28c35b82b5746fe6a6016bc73205` |
| [Política de privacidade](privacidade.md) | `#privacidade` | 2026-12-27 | `bb9b35d6c3fc33e685ee0bab8fd40d0e7801488d9d56b965573434bc446b6d28` |
| [Aviso de saúde](saude.md) | `#termos/saude` | 2026-12-22 | `1cbe9cf4756704921df6eb57987ff3a40673f754996249ee2ce3f4a6b5682bc0` |
| [Medição e cookies](medicao.md) | `#termos/medicao` | 2026-12-27 | `80b0ba18057aaab8b114c816d2a397f845c1a0aa3bc6d1c321585fdc1a18dfcd` |
<!-- hashes:fim -->

O hash da tabela é **conferência**: o módulo `docs/legal/gerado/textos.gerado.ts` (versão, situação, resumo, blocos e hash de cada texto; as telas legais só mostram o que foi publicado) é gerado por `node docs/legal/gerar.ts`, que também atualiza a tabela acima. O teste `apps/web/test/legal-373.test.ts` falha se a tabela ou o módulo estiverem velhos. O repositório é público: **nenhum nome nem e-mail do dono** nos textos. O controlador e o contato entram pelos marcadores `{{CONTROLADOR}}` e `{{CONTATO}}` (preenchidos pela tela com `/auth/legal`; e-mail em `CONTATO_EMAIL`, fora do git). O nome do serviço nos textos é um só: **Myko Health**.

## Papelada interna da LGPD e da licença (#374, rascunho v1)

Documentos **do dono**, sem dado de ninguém e **fora do hash e do aceite** (não são texto ao titular): [registro das operações](registro-das-operacoes.md) (modelo simplificado da ANPD; é de onde a tela "O que o app guarda de mim" deve ler), [RIPD](ripd.md), [plano de incidente](plano-de-incidente.md), [operadores](operadores.md) e [registro do programa no INPI](inpi.md) (opcional). A licença do código e a troca da MIT: [ADR-0021](../adr/0021-licenca-do-codigo.md). O endereço do canal do titular **nunca** é fixo: vem de `CONTATO_EMAIL`.

## Como versionar (uma regra só)

1. **Mudou uma letra de um texto = versão nova.** A linha do topo do arquivo é `**Versão:** AAAA-MM-DD · **Situação:** …` (hoje: Rascunho v2) e a seção "Histórico de versões" ganha uma linha.
2. Rode `node docs/legal/gerar.ts`: ele lê os 4 `.md`, calcula o **SHA-256** e regera `textos.gerado.ts` (resumo de exatamente 5 itens; só o subconjunto de Markdown que o gerador entende; link só `#rota` ou `https://`).
3. **Ao publicar** (L-05): troque as datas em `CONSENT_VERSAO` (`packages/core/src/cadastro.ts`) para as dos textos. Isso faz **todo mundo aceitar de novo** (aceite antigo não vale para texto novo). Hoje a constante **não** muda.
4. O mesmo comando já atualiza a tabela acima e, com o texto publicado (passos em "Para publicar"), copia o texto para `arquivo/<documento>-<versão>.md` e regera `gerado/arquivo.gerado.ts`, que mantém a versão aceita legível depois do próximo texto. `packages/core/src/assinaturas.ts` guarda a assinatura de tudo o que já valeu (`doc@versão` e `item@versão`): a lista **só cresce**, e o teste falha se uma cópia ou frase for alterada, apagada ou arquivada fora dela.
5. Mudou operador, país, dado coletado ou prazo? Atualize **Política e registro das operações no mesmo PR** (checklist item 13) e peça nova revisão do `revisor-lgpd` em modo documento.

O aceite deve guardar `user_id`, documento, **versão**, **hash do texto**, data e hora (LGPD art. 8º, § 2º).

## Pendências da L-05 (e L-06, #218) antes de publicar

- **Hash do aceite:** gravar na `consent` o SHA-256 do texto aceito (o módulo gerado já o traz). Mover **versão + hash para o core** (hoje estão em `docs/legal/gerado/`, fora do alcance do worker).
- **Aceites separados** (docs/15 §6.4): Termos; **Aviso de saúde** (documento **próprio**, aceito à parte, "li e entendi"); tratamento dos dados de saúde; transferência internacional (art. 33, VIII); 18 anos; e a medição detalhada como opt-in. A futura `CONSENT_DOCS` deve **amarrar os 4 documentos** (termos, privacidade, saúde, medição), cada um com versão e hash.
- **Controlador e contato (#633):** o cadastro, o re-aceite e o ligar da medição buscam os dois em `/auth/legal`. Com texto publicado, sem nome e contato (ou se a busca falhar) o aceite não é concluído: a tela mostra "Tentar de novo".
- **Feito (#633):** as telas `#termos`, `#privacidade`, `#termos/saude` e `#termos/medicao` mostram o texto em vigor (regra em `packages/core/src/textos-vigentes.ts`); publicado, aparecem versão, "Em 5 linhas" e o texto gerado, e `?v=AAAA-MM-DD` abre a versão aceita. Falta, se quiser: índice com âncoras e código do texto na tela.
- Os textos descrevem a **medição** (L-06), o **apagar em 7 dias** (#218) e os **aceites separados**: só valem quando o app os cumprir.

## Como o servidor guarda a prova (#375, mecanismo pronto e DESLIGADO)

- Core: `packages/core/src/consentimento.ts` (catálogo dos itens, `TEXTOS_LEGAIS` com versão, SHA-256 e as 5 linhas "o que mudou", e `OPERADORES_TRANSFERENCIA`, que nomeia cada operador e país, **Open Food Facts incluído**). O aceite de cada item é selado: `SELOS_CONSENT` guarda o SHA-256 de rótulo + operadores + versão por `item@versão`, e o teste falha se o rótulo ou os operadores mudarem sem versão nova. O teste `consentimento-375.test.ts` compara `TEXTOS_LEGAIS` com `docs/legal/gerado/`: **rodou `gerar.ts`, atualize a tabela do core** (versão, `sha256`, `resumo`).
- **Transferência por item (#375).** `transferencia_internacional` nomeia só a Cloudflare (o que o app usa sempre). Google, IA (Anthropic, OpenAI, OpenRouter, DeepSeek), Open Food Facts e OpenStreetMap são itens **opcionais e desligados** (`transferencia_google`, `transferencia_ia`, `transferencia_off`, `transferencia_osm`), pedidos só na hora de ligar o recurso (`aoLigar`). #625: a IA que o app usa por conta dele e o ditado têm **um item por operador** (`transferencia_app_openai`, `_anthropic`, `_cloudflare`; `transferencia_voz_navegador`, `_cloudflare`), com título e "O que vai" dentro do selo. A rotina do cron só manda dado ao provedor de IA com `saude_dados`, `transferencia_internacional` e `transferencia_ia` aceitos (se estiverem em vigor). **[advogado]** confirmar se separar as transferências assim atende o art. 33, VIII, e se um item só para a IA basta para quatro provedores.
- **Revogar não pede Face ID** (basta a sessão viva); item que deixa a conta só lendo, exportando e apagando pede `confirmar: true`, e a resposta mostra a consequência e o prazo de eliminação (**15 dias**, Política seção 8). **[advogado]** conferir o texto da consequência e o prazo.
- **Trava de publicação:** `pendenciasDePublicacao()` (core) lista o que impede publicar: texto publicado cuja Situação diga "rascunho" ou "não publicado", resumo com marcador `{{...}}` que a tela não preenche (ela preenche `{{CONTATO}}` e `{{CONTROLADOR}}`) e operador com país "a conferir" ou "fora do Brasil" em item em vigor (hoje: Open Food Facts e OpenStreetMap). #625: também recusa IA ou ditado em vigor sem `saude_dados` e `transferencia_internacional` em vigor e sem o texto daquela versão publicado, e item sem tela que peça o aceite (`transferencia_off`, `transferencia_app_anthropic`, `transferencia_app_cloudflare`). O `predeploy` de produção para quando há pendência.
- O corpo antigo do aceite (`aceite: true`) só vale enquanto só termos, privacidade e 18+ são exigidos (`legadoPermitido`).
- Itens novos (`aviso_saude`, `saude_dados`, `transferencia_internacional`, `medicao_detalhada`) estão `vigente: false`; `relogio` e `relogio_transferencia` são tipos previstos, sem tela nem texto. Desligado = o servidor não pede, não aceita e não bloqueia ninguém. `CONSENT_VERSAO` **não mudou**.
- **Para publicar** (junto de L-06/#218), nesta ordem:
  1. Em cada `.md`: tirar "rascunho" e "não publicado" da **Situação**, conferir a **Versão** e a linha do histórico.
  2. `node docs/legal/gerar.ts` e copiar versão, SHA-256, situação e as 5 linhas para `TEXTOS_LEGAIS`.
  3. Em `TEXTOS_LEGAIS` preencher `publicadoEm`; em `cadastro.ts` pôr `CONSENT_VERSAO` nas datas dos textos; em `CATALOGO` pôr `vigente: true` nos itens novos e as versões novas, com o selo em `SELOS_CONSENT` e a frase em `frases-aceitas.ts`.
  4. Acrescentar no fim de `assinaturas.ts` as linhas dos textos (o passo 5 as imprime) e das frases novas.
  5. `node docs/legal/gerar.ts` de novo: cria as cópias em `arquivo/`. Ele recusa texto que ainda diga rascunho.
  6. Configurar `CONTATO_EMAIL` e o nome de quem administra: sem os dois, ninguém conclui o aceite de texto publicado.
  7. Revisar `operadores.md`, a Política e a [matriz de casos](matriz-de-casos.md), seção 6; `npm run check`; o `predeploy` roda a trava de publicação. Quem já tem conta cai em re-aceite (a API devolve o resumo); o aceite só vira prova com hash depois de `publicadoEm`.
- Aceite = linha de INSERÇÃO em `consent` (item, versão, hash, UTC do servidor, controle `cadastro`/`reaceite`/`privacidade`/`na_hora`, HMAC do IP); revogar = outra linha. Apagar a conta apaga tudo (ADR-0022).

## Antes de publicar (manual do dono)

- Só publicar com as funções da [matriz](matriz-de-casos.md), seção 6, prontas; senão o texto promete o que o app não faz.
- Conferir quais chaves de IA do controlador estão definidas em produção (a Política diz que o provedor é operador dele).
- Confirmar o **plano real do D1** e o número de dias do Time Travel (a Política diz **7 dias** e **15 dias no total** da eliminação). Se mudar, mudar a Política (versão nova).
- Definir `CONTATO_EMAIL` (canal do titular) no ambiente.
- **Ligar quem apaga:** `TITULAR_EXECUTOR` = `1` na produção (e antes no staging, para ensaiar). Nasce desligado de propósito: sem ele, apagar conta ou categoria é recusado com aviso e a Política promete o que o app não faz. Passo a passo e como conferir: [deploy](../05-deploy-gratis.md#ligar-a-exclusão-de-dados-titular_executor).
- Os 90 dias de retenção do registro do pedido de apagar e da medição detalhada são **prática do projeto**, não exigência de lei. O prazo do log do Worker é o da documentação da Cloudflare (até 7 dias, plano grátis e pago), **a confirmar no painel**.
- Conferir a lista de regiões da Cloudflare citada na Política e o provedor de IA usado no Chat do app (a Política diz que o provedor é operador do controlador).

## Perguntas para um advogado no futuro

Não travam nada. Servem de roteiro para quando houver advogado.

1. O CDC se aplica, dada a promessa de usuário fundador? Que redação de limitação de responsabilidade resiste?
2. Tratar dado de saúde como pessoa física ou abrir empresa antes? Que tipo e quando? (Pela pesquisa, MEI **não** pode desenvolver software **[incerto]**: ME ou SLU.)
3. O enquadramento de pequeno porte vale com dado de saúde? Precisa de encarregado ou RIPD?
4. O consentimento de saúde e de transferência internacional está bem desenhado? E as cláusulas-padrão da ANPD?
5. Sugerir e ajustar treino individual esbarra na Lei 9.696 e no CONFEF?
6. O resumo de exame foge do "bem-estar" da RDC 657/2022? E o **ajuste de treino a partir de dor informada** (P&R perguntas 10 e 11)? O Aviso de saúde já diz que o app ajusta o treino.
7. A cláusula de encerramento (aviso, exportação, prazo dos backups) está boa?
8. Que logs guardar e por quanto tempo?
9. Vale um seguro de responsabilidade civil?
10. Como fica a responsabilidade pelo dado que a pessoa manda à própria IA (MCP ou chave)?
11. **Transferência internacional só por consentimento** (art. 33, VIII), sem cláusulas-padrão: basta? Quem recusa fica sem o app: isso é válido?
12. **ECA Digital** (Lei 15.211/2025): o 18+ por declaração e data de nascimento, com convite pessoal, é suficiente?
13. **Retenção da prova do aceite** depois que a conta é apagada: guardar (art. 7º, VI e art. 16) ou apagar junto? Hoje os textos dizem que apagam.
14. **CONFEF 542/2024**: o que vale para o anúncio de um app que sugere treino com IA?
15. **Base legal para contagem por pessoa** (último acesso, dias ativos, treinos registrados): só consentimento, ou há outra base, dado que é derivada de saúde?
16. O registro do pedido de apagar por 90 dias, sem nome, cabe em "exercício regular de direitos"?
17. A redação do item 5 dos Termos basta em contrato de adesão (CDC, art. 54, § 4º)?
18. O controlador pode suspender a conta em contrato de adesão (CDC, art. 51, XI)? A saída livre e a contestação bastam?
19. O que fazer com o pedido de herdeiro, e com os dados se o controlador morrer ou ficar incapaz?
20. A marca de conta por idade abaixo de 18 cabe em art. 7º, V e IX? E o convite (nome e e-mail de quem ainda não tem conta) em legítimo interesse?

## Pontos que os textos deixam marcados

Trechos entre `<!-- [advogado] ... -->` dentro dos `.md` não aparecem na tela e ficam no hash: são os pontos de decisão jurídica (transferência e log na Política, 90 dias e prova do aceite, MP 2.200-2/2001 art. 10, § 2º nos Termos (citação **não conferida**, por isso fora do texto visível), dor no Aviso de saúde, contagem por pessoa na Medição).

## O que o dono faz depois do merge

1. Criar o e-mail do canal do titular e pô-lo em `CONTATO_EMAIL` (secret, fora do git).
2. Baixar o PDF do DPA vigente da Cloudflare e guardá-lo **fora do git**, anotando versão e data em `operadores.md`.
3. (Opcional) enviar o registro do programa no INPI, seguindo `inpi.md`: **só esta etapa opcional pede assinatura** (Declaração de Veracidade com certificado ICP-Brasil); as etapas 1 e 2 não pedem.
