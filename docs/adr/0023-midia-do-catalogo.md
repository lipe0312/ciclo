# ADR-0023 · Clipes do catálogo: uma tabela sem dono, arquivos no R2

**Status:** aceito (issue #678; preview aprovado pelo dono na #674) · **Data:** 2026-12-23

## Contexto
Cada exercício do catálogo ganha um clipe curto e uma capa, no tema escuro e no claro. O arquivo é o mesmo para todas as contas. A mídia que já existe (`media`, `u/<conta>/…`) é de uma pessoa: tem dono, cota, lixeira e some com a conta. Não serve para isto.

## Decisão
1. **Tabela `catalogo_midia` sem `user_id`.** É a única tabela de conteúdo assim. Não há a quem filtrar: a linha descreve um arquivo do app, não de alguém. Por isso ela fica fora de `USER_TABLES`, do export e da exclusão da conta.
2. **O que pode entrar:** só exercício do catálogo (`EXERCISE_BY_ID`), tema, formato, hash, chave e tamanho. **Nunca** dado de pessoa: nem foto, vídeo, nome ou id de quem usa ou publica, nem exercício personalizado. Conteúdo com dono vai para `media`.
3. **Arquivos no R2, não no git nem no pacote do app.** São binários gerados, cerca de 20 MB para a base toda (dos 10 GB grátis); no git, cada nova versão ficaria no histórico para sempre, e trocar um clipe pediria deploy. Usam o bucket `MEDIA`, no prefixo `catalogo/`, que a exclusão da conta (`u/<conta>/`) e a limpeza de órfãos (`orfaos/`) não alcançam (teste).
4. **O hash faz parte do nome** (`catalogo/<exercicio>/<tema>-<hash>.<formato>`): conteúdo novo é endereço novo. A chave vem sempre do índice, nunca do endereço pedido, e um `CHECK` na tabela a prende ao prefixo.
5. **Cache.** O arquivo sai com `private, max-age=31536000, immutable`: o endereço nunca muda de conteúdo, então o aparelho não pergunta de novo. É `private`, e não `public`, porque a rota exige login: um cache compartilhado entregaria o arquivo a quem não entrou e poderia guardar o cookie de sessão renovado que vai em qualquer resposta de `/api`. A lista sai com `private, no-cache` e `ETag`: sempre confere, e recebe 304 quando nada mudou.
6. **Escrita só pelo script do dono** (`npm run animacoes:publicar`). O app não tem rota de escrita. O script envia os arquivos, depois grava o índice e por fim apaga a versão trocada: o índice nunca aponta para arquivo que não existe.

## Consequências
- Tabela nova sem `user_id` quebra o teste de `catalogo-midia-678.test.ts` até ser registrada lá com o motivo.
- A conta de administração não lê os clipes (não tem telas de treino): recebe 403, como nas outras rotas de treino.
- Se o script cair entre gravar o índice e apagar a versão trocada, sobra um arquivo sem uso no R2: não aparece para ninguém e pode ser apagado no painel.
- Tirar um exercício do catálogo já o esconde da lista e da rota, mesmo com a linha e o arquivo ainda guardados.
