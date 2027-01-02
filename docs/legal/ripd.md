# Relatório de impacto à proteção de dados (RIPD), versão curta

> **Documento interno, rascunho v1.** Não é parecer de advogado. Feito por precaução: o piloto talvez esteja dispensado (pequeno porte), mas trata **dado de saúde**, que é sensível (LGPD, art. 5º, II e art. 11). O RIPD descreve o tratamento, os riscos e as medidas (art. 38, parágrafo único). **Não contém dado de ninguém.** Base: [registro das operações](registro-das-operacoes.md). Data: 2026-12-12. Revisar a cada marco do piloto e a cada dado, operador ou país novo.

## 1. O que é tratado e por quê
Myko Health, app de treino, comida e acompanhamento, **só por convite, 18+**, até **51 pessoas** (o dono e até 50 convidados). Trata cadastro, treino, comida, medidas, dores, humor e sono, resumo de exame, fotos de exercício, conversa com a IA e dados de acesso, **só** para montar e acompanhar o treino da própria pessoa. Sem venda, anúncio, perfil comercial nem decisão automatizada com efeito sobre a pessoa. Base: consentimento específico e destacado (art. 11, I). Detalhe por dado, operador, país e prazo: registro das operações.

## 2. Riscos e medidas

| # | Risco para a pessoa | Medida que já existe | Onde |
|---|---|---|---|
| 1 | Pessoa ver dado de outra | **Isolamento por `user_id`** em toda consulta (SQL só com `bind`), tabelas com `ON DELETE CASCADE`, teste que cobre exportar e apagar | `docs/03-seguranca.md`, ADR-0007 |
| 2 | Vazar a chave de API da pessoa | **Cifra em envelope** (AES-256-GCM, DEK por chave, KEK em secret versionado); a chave nunca volta inteira ao navegador | ADR-0015 |
| 3 | Identificador sobrar em texto livre (exame, nota, pedido, memória da IA) | **Filtro de PII** (CPF, CNS, RG, nome, telefone, e-mail, endereço…), lista de permitidos no exame, recusa 422 se sobrar nome; **não garante**, e a Política diz isso | core `pii.ts` |
| 4 | Roubo de conta | **Passkey** (sem senha para vazar), códigos de recuperação em hash, sessão com teto, **Face ID de novo** em ato sensível (apagar, chaves, admin), Turnstile no login; **registro de segurança** por 180 dias (`conta_evento`, #779): a pessoa vê em Conta > Segurança as entradas, as tentativas e o que mudou no acesso. **Resta:** ela só percebe se abrir a lista; as horas de entrada mostram um pouco da rotina (sem IP nem local) | ADR-0011, ADR-0012, [registro](registro-das-operacoes.md) seção 3.1 |
| 5 | Abuso, raspagem e custo fora de controle | **Cotas** por conta e globais, limite na borda, teto de bytes e de POST | ADR-0018, ADR-0020 |
| 6 | Dado real vazar por ambiente de teste | **Staging pseudonimizado**: o espelho leva só números, sem nome nem e-mail, por allowlist, e só com a marca explícita da conta | ADR-0020 |
| 7 | Exame guardado além do necessário | PDF lido **no aparelho**, só linhas de resultado vão ao servidor, texto apagado na análise ou em 7 dias | ADR-0009 |
| 8 | Dado ir a terceiro sem a pessoa saber | Política nomeia operadores e países; **transferência internacional por consentimento específico** (art. 33, VIII), **que ainda não existe no fluxo atual**: hoje o cadastro aceita só Termos e Privacidade, e o aceite internacional destacado é entrega da L-05 (**sem ela o piloto não abre**, e este relatório não conta esse consentimento como obtido); IA do usuário é relação direta dele; nada de anúncio nem medição de terceiros | Política seções 4 e 5 |
| 9 | Não conseguir exercer direitos | Exportar em JSON e corrigir na tela **(existem hoje)**; apagar com carência de 7 dias e "desfazer", canal do titular na tela e resposta em 15 dias **(#218 ainda não existe: hoje o apagar é imediato e sem volta)** | `docs/18-direitos-do-titular.md` (parte ainda a implementar na #218) |
| 10 | Incidente sem resposta | Plano com papéis, meta interna de **3 dias úteis** (a validar com advogado), registro por 5 anos, runbook de segredo | [plano-de-incidente.md](plano-de-incidente.md), `docs/runbook-segredo-vazou.md` |
| 11 | Menor de idade entrar | Convite pessoal e caixa 18+ no cadastro (a data de nascimento é opcional); idade abaixo de 18 nos Primeiros passos **trava Continuar, Pular e Gerar** até a pessoa informar 18 ou mais ou confirmar, também depois de recarregar (#659: no aparelho fica só a marca, sem a idade; sair e entrar de novo a solta); confirmada ali, ou informada em Conta, Perfil ou pela IA conectada, a conta fica travada em **revisão**, com decisão em até 7 dias (#565); a idade é **declarada, não verificada**; suspensão é manual (não há função) | Política seção 12, Termos item 10, [matriz](matriz-de-casos.md) |
| 12 | Tratamento de IA induzir decisão de saúde | Sugestão **organiza e propõe**, não diagnostica; Aviso de saúde próprio, aceito à parte; o resumo de exame é informativo | `saude.md` |
| 13 | Lesão por treino sugerido ou ajuste por dor | Aviso de saúde, risco em destaque nos Termos, exercícios da região dolorida saem do treino; **gestação e doença não mudam o treino** e não há triagem | Termos itens 4 e 5, `saude.md` |
| 14 | Dado ir a provedor de IA, ao ditado, ao Open Food Facts ou ao mapa sem aceite | **#625:** porta única no servidor, um aceite por operador conferido a cada chamada, sem seguir redirecionamento; textos em rascunho = desligado; teste acusa saída nova fora da porta. **Resta:** a IA da própria pessoa segue sem aceite próprio até o item valer (só aviso de destino, país e dado de saúde), base em aberto **[advogado]**; Open Food Facts e porção pela Anthropic ou Cloudflare ainda sem tela de pedido (não podem entrar em vigor) | `apps/worker/src/terceiros.ts`, [operadores](operadores.md) |
| 15 | Saúde exposta no navegador | Sair e apagar limpam o aparelho; sessão vencida não limpa; sem cifra local; rascunho de tela (inclusive a mensagem do Chat não enviada e a nota de dor; o texto do formulário de exame nunca) ligado à conta, com prazo de 48 h desde a última mudança, apagado quando outra conta entra e fora de vista com a conta parada | Medição seção 1 |

## 3. Risco residual (o que sobra, dito sem enfeite)
- **Dado de saúde é sensível por natureza:** um vazamento causaria dano de privacidade e constrangimento. As medidas reduzem a chance e o tamanho, **não zeram**.
- **Cloudflare e provedores de IA ficam fora do Brasil.** O consentimento cobre a lei, mas a pessoa não controla o que o operador faz; DeepSeek trata na China. A premissa de que o DPA da Cloudflare não traz cláusulas-padrão **não foi conferida**.
- **O filtro de PII falha às vezes**; texto livre pode carregar um nome ou número.
- **Uma pessoa só** opera, desenvolve e responde pelo app: sem segregação de funções, sem plantão. A meta de 3 dias úteis depende de o dono ver o aviso.
- **Backup do D1** guarda os últimos 7 dias (a confirmar no plano real), então "apagar" leva até 15 dias no prazo normal (mais, se a execução falhar); um pedido muito recente pode não estar numa cópia restaurada.
- **Enquadramento incerto:** se o piloto crescer ou o impacto for tido como significativo, o regime de pequeno porte cai (Res. 2/2022, art. 4º, II, d; inciso a conferir) e valem as regras gerais.
- **Avaliação do dono do projeto, não parecer jurídico e não conclui conformidade:** risco **moderado**, tolerado para um piloto fechado de até 50 convidados com o que está medido acima. **Não** é base para abrir ao público sem refazer este relatório e ouvir um advogado.
- **Leis citadas fora da checklist** (LGPD arts. 5º, 38; art. 7º): **não conferidas** em fonte primária neste rascunho.

## 4. Pendências que mudam este relatório
Carência de apagar de 7 dias (#218), medição detalhada (L-06), aceites separados e hash do texto (L-05), prazo do log do Worker, plano real do D1, DPA da Cloudflare arquivado.

## Histórico
- 2026-12-31: risco 4, com o registro de segurança da conta (#779).
- 2026-12-23: risco 11, com a revisão da conta (#565) e a trava dos Primeiros passos (#659).
- 2026-12-23: risco 14 (#625).
- 2026-12-22: riscos 11 (corrigido) e 13 a 15, a partir da [matriz de casos](matriz-de-casos.md) (#624).
- 2026-12-12: primeira versão (#374).
