# ADR-0022 · Retenção da prova do aceite depois de apagar a conta

**Status:** aceito para o piloto (issue #375; critério "na dúvida, a opção que guarda menos") · **Data:** 2026-12-13 · Não é parecer de advogado: a pergunta 13 da lista em `docs/legal/README.md` segue aberta para quando houver advogado.

## Contexto
O aceite por clique vale; o ponto fraco é a **prova** (LGPD art. 8º, § 2º: o controlador prova que o consentimento foi dado). Cada aceite guarda conta, item, versão, hash do texto, data em UTC, controle acionado e o HMAC do IP (tabela `consent`, só inserção). A dúvida: quando a pessoa **apaga a conta**, a prova some junto ou fica?

## Opções
| Opção | Guarda depois de apagar | A favor | Contra |
|---|---|---|---|
| **A. Apagar tudo (escolhida)** | nada | É o que Política e Termos v1 dizem ("apagamos tudo"); o titular apagou, a sobra é zero; nenhum dado de saúde nem pseudônimo fica | Sem a prova, o dono não consegue mostrar o aceite de quem já saiu, se houver disputa depois |
| B. Guardar só `HMAC(user_id)` + item + versão + hash + datas por 5 anos | pseudônimo sem outro dado | Responde a disputa (exercício regular de direitos, art. 7º, VI; art. 16, I) | Ainda é dado pessoal (tem chave); a Política v1 teria de dizer que sobra; exige o advogado confirmar prazo e base |
| C. Guardar a linha inteira | tudo do aceite | Prova máxima | Contradiz o "apagar" ao titular; guarda IP em HMAC; maior risco |

## Decisão
**Opção A no piloto (até 50 convidados, sem advogado):** apagar a conta apaga **todas** as linhas de `consent` da conta (`deleteAccount` percorre `USER_TABLES`, que inclui `consent`, e a FK tem `ON DELETE CASCADE`). É a única exceção ao "só inserção": nenhum UPDATE em lugar nenhum e nenhum DELETE fora desse caminho (teste varre o código). A tabela `texto_legal` (versão e hash de cada texto, **sem** `user_id`, sem dado de ninguém) **fica**: prova qual texto existia em cada versão, sem identificar quem aceitou.

## Se o dono ou o advogado preferirem B no futuro
1. Antes de apagar, copiar para uma tabela `prova_aceite` **só** `HMAC-SHA256(user_id, PEPPER)`, item, versão, hash, acao e `aceito_em` (nenhum IP, nenhum e-mail, nenhum nome) e purgar o que passar de 5 anos no cron.
2. Atualizar a Política (seção 8) e o registro das operações **no mesmo PR**, e subir a versão do texto (todos aceitam de novo).
3. `revisor-lgpd` em modo documento antes de publicar.

## Consequências
- Nada muda no que a pessoa vê: apagar continua apagando tudo.
- Quem disputar o aceite depois de sair não terá prova no servidor; o risco é aceito pelo piloto (convite pessoal, 50 pessoas conhecidas).
- A decisão não afeta o **histórico enquanto a conta existe**: ele fica completo (aceite, revogação, re-aceite) e sai no export com o hash.

## Selo por item e eliminação ao revogar (#375) [advogado]
- O hash gravado em `consent.hash` é o **selo do item** (SHA-256 de rótulo + operadores + versão), não o do documento; o hash do documento fica em `texto_legal`. Mudar rótulo ou operadores exige versão nova do item (teste).
- Revogar saúde ou transferência de base deixa a conta só lendo, exportando e apagando; o app mostra antes a eliminação total em até **15 dias** (Política, seção 8) e o caminho `DELETE /api/account`. **[advogado]** confirmar se manter a conta em modo leitura após a revogação é aceitável, ou se a revogação deve levar à eliminação.
