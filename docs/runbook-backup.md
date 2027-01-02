# Runbook: backup do banco e dos arquivos, e o ensaio de restauração

O Time Travel do D1 volta o **banco** a qualquer minuto dos últimos 7 dias. Ele não cobre as **fotos e os vídeos** (R2) nem a perda da conta da Cloudflare. Para isso existe `npm run backup`: uma cópia cifrada do D1 e do R2 numa pasta sua.

## Situação
> **Proibida em dado real até a decisão do dono e os textos legais atualizados.** O script recusa `producao` **e `staging`** em `criar`, `diario`, `ensaiar` e `restaurar`, e não há opção que contorne. Para liberar: decisão registrada na issue, Política e documentos da LGPD atualizados e, só então, um PR que muda `DADO_REAL_LIBERADO` em `scripts/backup.mjs`, que vale para os dois. Até lá, os comandos de staging e produção abaixo são só o roteiro.
>
> O staging trava inteiro porque recebe o espelho da sua conta de treino, que é dado real. A cópia semanal deixa marca (`espelho_conta`), mas a carregada à mão não, e desligar o espelho não apaga o que já entrou: não há como o script saber que está limpo.

O caminho local foi ensaiado de ponta a ponta (também em teste automático). O remoto (staging e produção) está escrito e testado **só com um executor falso**: depois de liberado, faça o primeiro ensaio no staging antes de contar com ele na produção.

## As regras (sugestão; decisão do dono)
| O quê | Sugestão | Por quê |
|---|---|---|
| Quando | 1 vez por semana e antes de uma migration arriscada | Entre um e outro, o Time Travel cobre o banco |
| Guarda | **7 dias, contados em horas.** Toda saída mostra "Apagar até <data e hora>" | Mesma janela do Time Travel |
| Onde | **Um só computador**, com o **FileVault ligado** (Ajustes › Privacidade e Segurança). Sem nuvem, pen drive nem Time Machine | Cada cópia a mais é uma que ninguém lembra de apagar |
| Quem abre | Só o dono. A senha é **gerada pelo gerenciador de senhas** e guardada só nele | Tem dado de saúde de todas as contas. Sem a senha, não há como abrir |
| Ensaio | 1 vez por mês e depois de mudar o backup | Backup sem ensaio é só esperança |

Prepare a pasta uma vez, e confira:
```bash
fdesetup status                                   # tem de dizer: FileVault is On
mkdir -p ~/ciclo-backups && tmutil addexclusion ~/ciclo-backups
tmutil isexcluded ~/ciclo-backups                 # tem de dizer: [Excluded]
```
O script recusa pasta do iCloud, Google Drive, Dropbox e OneDrive, também em `--para`. Ele não reconhece outro programa de sincronização nem confere o FileVault e o Time Machine: isso é com você. Evite a Mesa e Documentos, que podem estar no iCloud.

**Vencidos:** com uma cópia de mais de 7 dias na pasta, `criar` se recusa. `npm run backup -- vencidos --destino ~/ciclo-backups` lista e, depois de você digitar `apagar`, apaga. Nada é apagado sozinho, então anote o prazo no calendário. Cópia vencida também não é restaurada.

## Fazer
```bash
npm run backup -- criar --destino ~/ciclo-backups                          # local (ensaio, dados fictícios)
npm run backup -- criar --destino ~/ciclo-backups --ambiente staging       # recusado até a liberação; pede o nome do banco e a senha
npm run backup -- conferir --backup ~/ciclo-backups/ciclo-backup-<…>       # abre e confere cada arquivo
```
- Em staging e produção: antes, `npx wrangler login`. O script só lê, e só depois de você digitar o nome do banco, que vem do `apps/worker/wrangler.jsonc`. Esteja na `main` atualizada.
- A senha (12 caracteres ou mais) é perguntada na hora. Para não digitar: variável `CICLO_BACKUP_SENHA`. Nunca vai no comando.
- Junto de cada backup, uma vez por dia se puder: `npm run backup -- diario --destino ~/ciclo-backups --ambiente <o mesmo>`. É pequeno e só serve se o bucket também se perder.

## Ensaiar
```bash
npm run build
npm run backup -- ensaiar --backup ~/ciclo-backups/ciclo-backup-<…> --diario-de local
```
Restaura numa pasta temporária **do seu computador**, confere a contagem por tabela, o conteúdo e o hash de cada arquivo, reaplica as eliminações, abre o app (`/api/health` e a tela inicial) e apaga a pasta. `--diario-de` é de onde vem o diário: o mesmo ambiente do backup.

Se falhar, ou se você interromper (Ctrl+C, `kill`, fechar o terminal), ele encerra os processos que abriu, apaga a pasta e confere. O que ele não alcança: `kill -9`, queda de energia ou travamento. Aí procure e apague `ciclo-backup-*` em `$TMPDIR`.

Para olhar com calma um backup **local**, `restaurar … --para <pasta vazia>` deixa a pasta pronta e mostra como abrir. **Ali o dado está aberto: apague quando terminar.** Backup de staging ou de produção não vai para outro ambiente: para ele, só `ensaiar`.

## Restaurar de verdade (último recurso)
Só o banco estragou, há menos de 7 dias? Use o Time Travel (`docs/18`, 6.2), não isto.

Os nomes novos levam a data, a mesma nos dois: `ciclo-db-rAAAAMMDD` e `ciclo-media-rAAAAMMDD`. Só assim o predeploy aceita. No exemplo, 5 de janeiro de 2027. No staging, com `-staging` no fim (`ciclo-db-r20270105-staging`); lá é só ensaio: pare no passo 3 e apague os dois.

1. Desligue o executor da eliminação (`TITULAR_EXECUTOR=0`, `docs/18`, 6.2), para nada ser apagado depois da leitura do diário. Crie os dois **novos**, vazios, sem rodar as migrations: `npx wrangler d1 create ciclo-db-r20270105` e `npx wrangler r2 bucket create ciclo-media-r20270105`. Não apague os antigos: o diário das eliminações está no bucket antigo.
2. `npm run backup -- restaurar --backup <pasta> --diario-de producao --ambiente producao --banco ciclo-db-r20270105 --bucket ciclo-media-r20270105`. Antes de gravar, ele lista o que volta sem alerta e pede que você assuma, digitando, que vai avisar todas as contas. Se o bucket antigo se perdeu, troque `--diario-de producao` por `--diario <pasta do último diário>`: o que foi apagado depois dele não está coberto.
3. Se der erro, o destino volta a ficar vazio. Se a mensagem disser que não conseguiu esvaziar, ou se você interromper, apague os dois novos e recomece.
4. **Avise todas as contas, antes do deploy** (lista abaixo). Se o app antigo ainda abre, anote agora, em Pessoas, quem está **bloqueado** ou **em revisão**: depois do deploy essa tela já mostra o banco restaurado.
5. O acesso só volta com o deploy. Num PR, troque os nomes em todos os arquivos de uma vez, com a sua data:
```bash
perl -pi -e 's/\bciclo-(db|media)(-r\d{8})?(?![\w-])/ciclo-$1-r20270105/g' .github/workflows/deploy.yml apps/worker/wrangler.jsonc apps/worker/package.json scripts/animacoes-publicar.mjs scripts/cenarios/index.mjs scripts/limpar-legado.mjs scripts/setup-cloudflare.sh apps/worker/test/ambiente.test.ts apps/worker/test/catalogo-midia-678.test.ts
npx wrangler d1 info ciclo-db-r20270105 --json | node scripts/predeploy.mjs --fixar-banco
node scripts/predeploy.mjs --static
```
   No GitHub, troque o secret `D1_DATABASE_ID` do environment `production` pelo id do banco novo (`npx wrangler d1 info ciclo-db-r20270105`). O `--fixar-banco` grava no PR a impressão desse id (`scripts/banco-producao.json`; o id não vai para o git). Se o secret for esquecido, o deploy para no predeploy, antes das migrations: "o secret D1_DATABASE_ID … ainda aponta para outro banco". Depois rode o deploy de sempre, que já faz o smoke.
   **Confira logo depois do deploy:** abra o app no aparelho em que você já estava dentro. O esperado é **pedir para entrar de novo**, porque as sessões não voltam. Se entrar direto, é o banco antigo: volte ao passo 5.
6. Religue o executor (`1`; não precisa do modo `restauracao`, a ferramenta já reconciliou). `producao`, no backup, passa a ser o banco novo, porque o nome é lido do `wrangler.jsonc`.
7. Tudo conferido, apague o banco e o bucket antigos em até 7 dias. O diário já foi copiado para o bucket novo.

### O que volta sem alerta (é isto que você avisa)
O backup desfaz o que cada pessoa fez depois dele. O diário só registra eliminação de conta e de categoria; o resto ninguém tem como saber:
- **Passkey removida**, código de recuperação trocado, conta Google e chave de IA desligadas: voltam a valer. Peça para conferirem em Conta.
- **Consentimento retirado:** os opcionais voltam todos como **não aceitos** e o app pergunta de novo (a linha de retirada tem a hora da restauração e o controle `reaceite`). Os obrigatórios voltam como estavam no backup.
- **Conta bloqueada a pedido ou em revisão por idade depois do backup:** volta **liberada**. E a que foi liberada depois volta travada. Compare com a lista do passo 4, logo depois do deploy:
  - Bloqueio: abra de novo em Pessoas, com a mesma prova. Os 30 dias contam de novo desse momento.
  - Revisão por idade: **o app não tem como a administração marcar a conta de novo** (só a própria pessoa, ao declarar a idade). Se alguma conta da lista estava em revisão, não faça o deploy antes de decidir o caso dela.
- **Item apagado um a um** (foto, treino, refeição, medida, conversa): volta.
- O que foi registrado depois do backup se perdeu.

Não voltam: sessões, conectores (MCP e OAuth), desafios, inscrições de aviso, token do espelho e a medição detalhada. Convites por usar vencem. Cada pessoa entra de novo com a passkey.

### Mensagens
- **"N eliminações foram pedidas e feitas depois deste backup":** o diário não diz de quem são (de propósito), então o app não consegue reapagar. Prefira um backup mais novo. Se não houver, siga o passo 4 de `docs/18`, 6.2 e repita com `--aceitar-sem-pedido N`.
- **"tinha(m) falhado e vencido no app":** a pessoa confirmou apagar uma categoria, o app falhou por 2 h e desistiu. A restauração apaga o que havia **até o fim daquele dia** e deixa o que veio depois. Avise a pessoa.
- **"registro feito depois do pedido, que ficou":** o antigo saiu, mas o app não dá o pedido por provado enquanto houver linha nova. Ele aparece como "falhou".
- **"não terminou":** esperar não resolve. A espera entre tentativas (10 min, 50 min ou 23 h no app) é ignorada na restauração. Há um erro ao apagar: corrija e repita com o mesmo backup, dentro dos 7 dias.

## Até que tamanho funciona
O banco é lido num lote só, para ser uma foto de um instante. O lote conta como **uma** chamada, então o número de tabelas não pesa. O que pesa é o D1 devolver no máximo **50 MB por consulta** e dar **30 s para o lote inteiro**. Por isso `criar` se recusa com o banco acima de **50 MB**, antes de ler, e diz o tamanho. Um banco menor ainda pode passar dos 30 s ou da memória: aí falha com o erro do D1. Nos dois casos não fica cópia pela metade. O tamanho aparece em `npx wrangler d1 info <banco>`. Os arquivos do R2 vão um a um e não entram nessa conta.

## Quanto gasta do plano grátis
| Passo | R2 classe A (1 milhão/mês) | R2 classe B (10 milhões/mês) | D1 |
|---|---|---|---|
| `criar` | 1 a cada 1.000 arquivos | 1 por arquivo | lê cada linha uma vez (5 milhões/dia) |
| `diario`, `--diario-de` | 2 | 0 | 0 |
| `ensaiar`, `--para` | 0 (é local) | 0 | 0 |
| `restaurar` no remoto | 1 por arquivo, mais as listagens | 1 por arquivo | grava cada linha e cada índice dela (**100 mil/dia**) |

Exemplo: 5.000 arquivos = 6 operações A e 5.000 B por backup. O script mostra o gasto do R2 no fim de `criar`. Banco grande pode não caber num dia de gravação do plano grátis: aí a restauração falha inteira e o destino volta a ficar vazio. Limites da Cloudflare mudam: confira no painel.

## O que o backup não leva
- Segredos do Worker (`AUTH_PEPPER`, KEK, VAPID…): ficam só na Cloudflare e no seu gerenciador. Sem a mesma KEK, as chaves de IA guardadas não abrem.
- As linhas das tabelas de limite de tentativas (`rate_limit`, `auth_rate_limit`, `auth_falhas`).
