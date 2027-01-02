# Runbook: pedidos, falhas e restauração (direitos do titular)

Passo a passo do **dono**. As regras e o porquê estão em [18-direitos-do-titular.md](18-direitos-do-titular.md). Não é parecer jurídico.

**Nunca** apague nem corrija dado de alguém com SQL em produção. **Não copie** a saída de log para issue, chat ou IA.

## Por onde começar

| O que aconteceu | Vá para |
|---|---|
| Chegou um e-mail pedindo algo | [1. Pedido pelo contato](#1-pedido-pelo-contato) |
| Pessoas mostra "atrasado", ou o log mostra `titular_falhou` | [3. Pedido que falhou ou atrasou](#3-pedido-que-falhou-ou-atrasou) |
| Conta em revisão por idade, ou acesso a encerrar | [4. Idade e acesso encerrado](#4-idade-e-acesso-encerrado) |
| O banco estragou | [5. Restaurar o banco](#5-restaurar-o-banco) |

## Prazos

| O quê | Prazo |
|---|---|
| Responder a um pedido pelo contato | até **15 dias** |
| Carência da exclusão | **7 dias** |
| Exclusão pelo contato | **48 h ou mais** depois do seu "Já respondi" |
| Rotina que apaga | 1 vez por hora |
| Decidir revisão de idade | em até **7 dias** |
| Concluir revisão de idade | em até **15 dias** |
| Bloqueio a pedido | **30 dias**, renovável uma vez |
| Última cópia do dado (Time Travel) | 7 dias no plano grátis |

## 0. Antes de abrir o piloto (uma vez)

1. **Ensaie no staging** o desfazer de um pedido aberto pelo contato, com uma conta Google de verdade, sua e de teste. Ligue o executor no staging (passo 2), abra o pedido (seção 1), entre de novo com o Google e toque em **Desfazer a exclusão**. Deve aparecer que o pedido foi desfeito. Se não desfizer, não ligue a produção e abra uma issue.
2. **Ligue o executor** no staging e depois na produção: siga ["Ligar a exclusão de dados"](05-deploy-gratis.md#ligar-a-exclusão-de-dados-titular_executor). É obrigatório. Desligado, **nenhuma conta é apagada**.
3. **Confira** como diz aquele roteiro. Em Meus pedidos deve aparecer **"Apagado e conferido"**. Se aparecer "Não dá para apagar agora", o valor não é `1` ou falta o bucket de arquivos.
4. **Grave `OWNER_EMAIL` no staging**, igual ao e-mail da sua conta de treino (só você roda):
   ```bash
   npx wrangler secret put OWNER_EMAIL --env staging --config apps/worker/wrangler.jsonc
   ```
   Sem ele, a cópia semanal para e a antiga sai em 14 dias.
5. **Confira o contato:** abra `[ENDEREÇO DO APP]/#privacidade`. Deve aparecer o seu e-mail de contato. Se aparecer "Fale com quem te convidou", grave o secret `CONTATO_EMAIL`.
6. **Confira o plano do banco** no painel da Cloudflare. O app conta com **7 dias** de Time Travel. Se o número for outro, abra uma issue: a Política e a rotina usam 7.
7. **IA do app: deixe desligada.** Rode `npx wrangler secret list --cwd apps/worker`. Não devem aparecer `ANTHROPIC_API_KEY` nem `OPENAI_API_KEY`. No `apps/worker/wrangler.jsonc`, a linha `"ai"` segue comentada. A trava de autorização (#625) já existe, mas ligar é decisão sua, com os textos legais antes.
8. **Quem assume se você ficar impedido:** escreva **fora do git** o nome ([NOME DE QUEM ASSUME]), o contato e como essa pessoa chega à Cloudflare, ao contato e à conta de administração. No app, isso **ainda não existe** (#792).

## 1. Pedido pelo contato

### 1.1 Ao chegar

1. Anote **o dia em que chegou**. Os 15 dias contam dele.
2. Guarde o e-mail recebido e, depois, a sua resposta, com as datas, **fora do git**. Guarde por [PRAZO A DEFINIR].
3. Peça que a pessoa **entre no app** e faça sozinha. É o caminho preferido. Use o modelo A.
4. Ela entrou e o pedido **tem botão** no app? Então o app cuida dele. Bloqueio, arquivos de mídia e medição operacional **não têm botão**: siga a tabela.

| Pedido | Onde a pessoa faz | Se ela não consegue entrar |
|---|---|---|
| Saber o que o app guarda | Conta → Seus dados → O que o app guarda de mim | Devolva o acesso (1.5) |
| Cópia ou portabilidade | Conta → Seus dados → Exportar | Devolva o acesso (1.5) |
| Corrigir | Na própria tela | Devolva o acesso (1.5) |
| Apagar uma categoria | O que o app guarda de mim → Apagar | Devolva o acesso (1.5). Pelo contato não abre |
| Apagar a conta ou anonimizar | Conta → Seus dados → Apagar minha conta | Seção 1.3 |
| Bloquear | Não há botão para ela | Seção 1.3 |
| Desligar IA, conector ou medição | Na Conta | Devolva o acesso (1.5) |
| Não contar na medição operacional | **Ainda não existe** botão (#792) | Abra uma issue sem dado da pessoa e avise o prazo |

Quem pede para **anonimizar** é atendido com a exclusão. Diga isso na resposta.

Quem pede os **arquivos** de fotos e vídeos: o Exportar traz só os dados. Ferramenta para você baixar os arquivos **ainda não existe** (#792). Abra uma issue e avise a pessoa do prazo.

### 1.2 Prova de identidade

Só o e-mail **não basta**. Escolha uma:

- **E-mail do cadastro e outro contato** que você já tinha com a pessoa antes do pedido.
- **Representante com procuração**, que você conferiu.
- **Representante legal** (curador, herdeiro ou inventariante), que você conferiu.

Não guarde documento. Sem prova, responda com o modelo C.

### 1.3 Apagar ou bloquear pelo contato

Precisa da conta de **administração**, com a passkey.

1. Conta → **Pessoas e Convidar** → **Pedido pelo contato** → **Abrir um pedido**.
2. Escolha a conta. Confira nome e datas.
3. Digite o **e-mail do cadastro** e toque em **Conferir a conta**. Se disser que não confere, nada foi feito: veja se é a conta certa.
4. Escolha o pedido, como conferiu a identidade e, na exclusão, o **dia em que chegou**.
5. Toque em **Ver o que vai acontecer**. Leia a data.
6. Confirme (**Marcar para apagar** ou **Bloquear a conta**). Os aparelhos da pessoa saem na hora.
7. Toque em **Copiar resposta**. Envie ao **e-mail do cadastro**, mesmo que outra pessoa tenha pedido.
8. Só depois de enviar, toque em **Já respondi**. Sem isso a conta **não é apagada**.

Faça os passos 1 a 8 no mesmo dia. Demorar pode estourar os 15 dias: aí o texto pronto pede o motivo do atraso.

Se não abrir:

| O que a tela diz | O que fazer |
|---|---|
| "não dá para apagar agora", executor desligado | Ligue o executor (seção 0). Nada foi travado nem apagado (#774) |
| "esta conta não tem e-mail no cadastro" | Use **Resetar acesso**: a pessoa entra e pede no app |
| "A pessoa desfez uma exclusão" ou "já teve um bloqueio" | Espere a data mostrada, ou devolva o acesso |
| "o pedido tem mais de 15 dias" | Confirme com a pessoa e use o dia da nova resposta |
| "a conta está em revisão" | O uso já está parado. Veja a seção 4 |

**Renovar o bloqueio:** mesmo caminho, opção **Renovar o bloqueio por mais 30 dias**. Só uma vez.

### 1.4 Desfazer para quem não consegue

1. Mesmo caminho da 1.3, até **Conferir a conta**.
2. Escolha **Desfazer a exclusão** ou **Liberar o bloqueio** e a prova.
3. Confirme. Deve aparecer "Exclusão desfeita" ou "Bloqueio encerrado".
4. Se a exclusão **já começou**, não tem volta. Diga isso à pessoa.

### 1.5 Devolver o acesso (Resetar acesso)

1. **Antes de tudo, confirme a identidade** por um dos três caminhos da [1.2](#12-prova-de-identidade). Sem prova, **não resete**: responda com o modelo C.
2. Conta → Pessoas e Convidar → na linha da pessoa, **Resetar acesso** (toque duas vezes).
3. Precisa de **duas passkeys** na conta de administração.
4. Na hora saem os aparelhos, o Google e os conectores. Os dados ficam.
5. Envie o link de convite **só** ao e-mail do cadastro ou ao contato que você conferiu. Quem tem o link entra como a pessoa.
6. Não há Resetar acesso em conta em revisão.

### 1.6 Quem apagou quer saber o andamento

Mande abrir `[ENDEREÇO DO APP]/#pedido` e digitar o **código do pedido**. Sem o código, não há como localizar: o registro não diz de quem é.

## 2. Modelos de resposta

Troque o que está entre colchetes. Não cite dado de saúde no e-mail. Na exclusão e no bloqueio, use o **texto pronto do app**.

**A. Recebemos**
> Olá! Recebemos em [DATA] o seu pedido sobre [ASSUNTO]. Respondemos até [DATA + 15 DIAS]. Se você ainda entra no app, dá para fazer agora em Conta → [CAMINHO].

**B. Acesso devolvido**
> Olá! Este link devolve o seu acesso: [LINK]. Ele vale uma vez. Depois de entrar, vá em Conta → [CAMINHO].

**C. Não dá para atender ainda**
> Olá! Ainda não podemos atender porque [MOTIVO]. Para seguir, precisamos de [O QUE FALTA]. Você também pode reclamar à ANPD e aos órgãos de defesa do consumidor.

**D. Atraso**
> Olá! O seu pedido de [DATA] ainda não foi concluído porque [MOTIVO]. A nova previsão é [DATA]. Sem custo para você.

**E. Banco restaurado (para todas as contas)**
> Olá! Em [DATA] precisamos voltar o app para como estava em [DATA E HORA]. O que você registrou depois disso se perdeu. Se você pediu para apagar, bloquear ou desligar algo depois dessa hora, **faça o pedido de novo** ou responda este e-mail; contamos o prazo da data original. Confira em Conta: passkeys, aparelhos, conectores, IA ligada e consentimentos.

**F. Recusa definitiva**
> Olá! Não vamos atender o seu pedido de [DATA] porque [MOTIVO]. Você pode reclamar à ANPD e aos órgãos de defesa do consumidor. Se tiver informação nova, responda este e-mail.

**O app não manda e-mail.** Todo aviso de atraso e de restauração é você quem envia.

## 3. Pedido que falhou ou atrasou

Você vê em Conta → Pessoas e Convidar, no topo: "[N] pedido(s) de exclusão atrasado(s)". Não diz de quem. **Não há botão para refazer**: a rotina tenta sozinha (de hora em hora nas 5 primeiras vezes, depois 1 vez por dia).

1. Há "Falta responder" na tela? Envie a resposta e toque em **Já respondi** (1.3). Pode ser só isso.
2. Regrave o executor (só você roda). Antes, leia o aviso:
   > **Gravar `1` apaga sem volta, na próxima hora cheia, o que já venceu.** **Não faça isto durante a seção 5.** Confira antes: não há restauração em curso; você não gravou `0` ou `restauracao` de propósito; não há "Falta responder" nem pedido que a pessoa queira desfazer.

   Digite `1`:
   ```bash
   npx wrangler secret put TITULAR_EXECUTOR --cwd apps/worker
   ```
3. Veja o log: Cloudflare → Workers & Pages → `ciclo` → Logs. Procure `titular`. Os registros somem em até 7 dias.

| No log | Quer dizer | O que fazer |
|---|---|---|
| `titular_sem_media` | falta o bucket de arquivos | Confira o bucket `ciclo-media` e faça o deploy de novo |
| `titular_falhou <id>` | o pedido falhou ou uma categoria venceu sem apagar | Siga os passos 4 e 5 |
| `titular_executor <id>` | erro ao apagar | Siga os passos 4 e 5 |
| `titular_diario_sem_pedido <n>` | há pedidos que o banco não conhece (pós-restauração) | Envie o modelo E |
| `titular_restauracao_ha_mais_de_24h` | o executor ficou em `restauracao` | Grave `1` (passo 2) |

4. Espere passar a próxima hora cheia e olhe de novo. Em falha antiga, espere um dia.
5. Não resolveu em um dia? Abra uma issue só com o **id do pedido** e o nome do erro. Nada sobre a pessoa.
6. Vai passar dos 15 dias? Se souber quem pediu, envie o modelo D **antes** do prazo.

Categoria que falhou: a pessoa pode pedir de novo, em Meus pedidos.

### Cópia no staging (espelho)

O staging só copia a **sua** conta de treino. Quando ela é apagada na produção, a rotina de domingo apaga a cópia.

Se a rotina falhar, ou se você carregou uma cópia **à mão** (ela não vence sozinha):

1. Entre no **staging** com a conta que recebeu a cópia.
2. Conta → Seus dados → Espelho de testes → **Limpar espelho do staging** → **Confirmar limpeza**. Não tem volta.
3. Deve aparecer "Dados do espelho apagados do staging". Se disser que o espelho não foi autorizado, autorize na conta de administração do staging e repita.
4. No Mac, rode `npm run espelho:limpar`.

## 4. Idade e acesso encerrado

### Conta em revisão por idade

Entra em revisão quando a própria pessoa informa menos de 18. Decida em até 7 dias e conclua em até 15.

1. Conta → Pessoas e Convidar. A conta aparece como **em revisão**.
2. A pessoa diz que errou e confirma ter 18 ou mais: **Liberar**. Não peça documento.
3. Falta informação: **Manter em revisão**.
4. Para apagar, espere "Pode apagar a partir de [DATA]" (7 dias da abertura).
5. A pessoa pediu cópia? Ela exporta na tela de revisão. **Só apague depois de entregue.** O app não sabe disso: quem confere é você.
6. Marque "Conferi: não há cópia dos dados pedida e não entregue."
7. **Apagar conta** (dois toques e Face ID). **Não tem volta.** Antes, confira o nome e as datas.
8. Se disser "a exclusão não terminou", toque de novo mais tarde. Se disser "não dá para apagar agora", ligue o executor.

Se a pessoa não consegue entrar para exportar: ferramenta para você exportar a conta de outra pessoa **ainda não existe** (#792). Não apague.

### Encerrar o acesso por outro motivo

Botão para suspender ou encerrar o acesso **ainda não existe** (#792). **Resetar acesso não encerra**: a passkey antiga continua entrando até o link novo ser usado. Também não há como você marcar uma conta como menor.

Se os Termos pedirem o encerramento: abra uma issue sem dado da pessoa. Quando houver como encerrar, a pessoa tem **7 dias** para pedir cópia, e a exclusão só se abre **depois de a cópia ser entregue**.

## 5. Restaurar o banco

**Último recurso.** Só o dono roda. Restaurar **apaga tudo o que veio depois** da hora escolhida e traz de volta o que foi revogado depois dela.

Estragou há menos de 7 dias e os arquivos estão lá: use o Time Travel, abaixo. Fora disso, veja [runbook-backup.md](runbook-backup.md). **Hoje o backup está travado para dado real** (#785).

Rode os comandos `d1` na **raiz** do repositório. Troque `[NOME_DO_BANCO]` pelo `database_name` de produção (o primeiro, fora de `env.staging`) em `apps/worker/wrangler.jsonc`, na `main` atualizada. Depois de uma restauração pela cópia ele muda para `ciclo-db-rAAAAMMDD`.

O app **fica aberto** durante a restauração. Modo de manutenção **ainda não existe** (#792).

### 5.1 Antes

1. Anote, em Pessoas, quem está **bloqueado**, **em revisão** ou com **exclusão pedida**. Anote também os nomes de todas as contas.
2. Anote o que foi apagado **depois da hora boa**. Isso volta e, em regra, **não é reapagado**:
   - Contas: a lista de nomes do passo 1 já não tem quem foi apagado. O Registro de administração não diz o nome.
   - Categorias: no painel da Cloudflare, bucket `ciclo-media`, pasta `titular-diario/`, nomes com `.eliminar_categoria.`. Não dizem de quem.
3. Anote a **hora boa** (antes do estrago), com fuso. Exemplo: `[AAAA-MM-DDTHH:MM:SS-03:00]`.
4. Comece **logo depois de uma hora cheia**.
5. Desligue o executor. Digite `0`:
   ```bash
   npx wrangler secret put TITULAR_EXECUTOR --cwd apps/worker
   ```
   Deve aparecer "Success". Se não, **não restaure**.
6. Anote o **bookmark atual**. É o único jeito de voltar atrás da restauração:
   ```bash
   npx wrangler d1 time-travel info [NOME_DO_BANCO]
   ```
   Se não aparecer um bookmark, pare. Faça `npx wrangler login` e confira o nome.

### 5.2 Restaurar

> **Apaga dado de produção.** Confira o nome do banco e a hora antes de confirmar.

```bash
npx wrangler d1 time-travel restore [NOME_DO_BANCO] --timestamp=[HORA BOA]
```

Deve aparecer que o banco foi restaurado, com o bookmark anterior. Guarde-o. Para desfazer: `npx wrangler d1 time-travel restore [NOME_DO_BANCO] --bookmark=[BOOKMARK ANOTADO]`.

### 5.3 Marcar e publicar o código bom

1. **Já**, antes da próxima hora cheia, grave `restauracao` (mesmo comando do 5.1, passo 5). Com `0`, a rodada da hora cheia expira pedidos ainda não confirmados naquele ponto, e eles não são reapagados.
2. Envie o modelo E a **todas** as contas. Acrescente: "Não use o app até o nosso próximo aviso".
3. Escolha o **commit bom**: GitHub → Actions → deploy → última execução de produção anterior ao estrago → no resumo, "Produção: commit". **Não use `main` sem conferir**: ela pode ter o código ou a migration que estragou.
4. Actions → deploy → **Run workflow**. Em `ref`, cole o commit bom (vale commit, tag ou branch que já esteja na `main`; o padrão é `main`). Em ambiente, `production`. Aprove.
5. Espere ficar verde. O deploy aplica de novo, no banco restaurado, as migrations **desse commit** que faltarem. Se a migration ruim está nele, escolha um commit anterior a ela.
6. Antes do próximo deploy de produção, tire o erro da `main` por um PR.

### 5.4 Reapagar (a restauração ainda não acabou)

Em `restauracao` a rotina **só marca**. **Nada é apagado.**

1. Espere passar uma hora cheia. Quem tinha exclusão marcada pelo diário passa a ficar travado. Categorias seguem visíveis.
2. Olhe o log (seção 3). Anote o número de `titular_diario_sem_pedido`, se aparecer: esses não são reapagados.
3. No bucket, pasta `titular-diario/`, conte os nomes com `.executando.`. Divida por 5, arredonde para cima e some 1. É só uma estimativa das rodadas: a prova é o passo 6.
4. Grave `1`. **Apaga sem volta**, 5 pedidos por hora, a partir da próxima hora cheia. Não deixe em `restauracao` por mais de 24 h.
5. Espere essas rodadas **e mais 2 horas**. O aviso de atrasados só aparece 2 h depois do vencimento.
6. Só está feito se, em Pessoas, **não há** "pedido(s) de exclusão atrasado(s)" e o log, desde o passo 4, **não tem** `titular_falhou`, `titular_executor` nem `titular_sem_media`. Se tiver, siga a seção 3 e espere mais.
7. Contador do que foi reapagado **ainda não existe** (#792).

### 5.5 Conferir e encerrar

1. Em Pessoas, compare com a lista do 5.1:
   - Bloqueio que sumiu: abra de novo (1.3).
   - Revisão que sumiu: **não há como marcar de novo**. Decida o caso fora do app.
   - Nome que **não estava** na lista do 5.1: é conta apagada que voltou. Se voltou em revisão, apague de novo (seção 4). Se não, peça que a pessoa refaça o pedido, ou abra pelo contato com a prova da 1.2.
   - Pedido pelo contato sem resposta: responda e marque **Já respondi**.
2. Categorias apagadas depois da hora boa: responda a quem pedir de novo. Conte o prazo da data original.
3. Avise todas as contas que já pode usar. Peça para refazer o que pediram depois da hora boa.

Volta sem alerta: sessões, conectores, passkeys removidas, Google e chave de IA desligados, consentimentos retirados e itens apagados um a um. Botão para você derrubar as sessões de todos **ainda não existe** (#792).

### 5.6 Ensaio (sem tocar em produção)

Depois de mudar a exclusão, e antes de abrir o piloto:

```bash
node --no-warnings --test --test-name-pattern="restauração" apps/worker/test/titular-executor-618.test.ts
```

Deve terminar com `fail 0`. Ele prova, num banco local com dados fictícios, que a conta apagada é reapagada, o desfeito continua desfeito e a carência volta inteira. **Não** ensaia os comandos `time-travel`, que só existem na Cloudflare.
