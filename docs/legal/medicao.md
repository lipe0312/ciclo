# Medição e cookies

**Versão:** 2026-12-31 · **Situação:** Rascunho v2 — não publicado; depende de #378, #483 e #616 a #620

## Resumo

- Só há cookies **necessários**: o de **sessão** (continuar logado) e, no login com Google, um **temporário de 10 minutos**.
- A medição **padrão** conta, por dia, **quantas pessoas** usaram cada tela ou botão. Durante o dia, cada conta tem um **código** que some quando o dia fecha.
- A medição **detalhada** é **opcional**, ligada só se você aceitar, e é **pseudonimizada** (não é anônima). Dura **90 dias**, e retirar o aceite **apaga** os detalhes.
- **Não usamos serviço de terceiros** de medição, nem anúncio.
- **Recusar não tira nenhuma função** do app.

## 1. Cookie e armazenamento no aparelho

- **Cookie de sessão (necessário):** guarda que você está logado. Dura até **30 dias** de uso seguido e, no máximo, **180 dias** (depois você entra de novo com Face ID). Não serve para medição nem para anúncio. Como é **necessário** para o serviço que você pediu, **não depende de consentimento**.
- **Armazenamento do navegador (necessário ao serviço, salvo a aparência):** fica só no seu aparelho ou serve para enviar o que é seu à sua conta; nada disso vai para a medição. Parte é **dado de saúde**.

| O que fica no aparelho | Para quê |
|---|---|
| Aparência, menu lateral e jeito dos gráficos (**preferência**) | Mostrar o app como você escolheu |
| Avisos já vistos e o código da última conta aberta | Não repetir aviso e não misturar contas |
| Caminho de telas | Botão Voltar |
| Treino em andamento, rascunhos e últimas cargas (**saúde**, inclusive a resposta sobre dor articular ao concluir o treino: essa cópia sai na primeira abertura do app num dia seguinte; o que ainda não foi enviado segue na fila, linha abaixo) | Não perder o treino |
| Fila de **todo registro** até o servidor confirmar (treino, comida, dores, medidas: **saúde**), sem cifra própria. Depois de **30 dias** parado, só sai se você tocar em **tentar de novo**; o que o servidor recusar fica até dar certo ou você descartar. Depois de um login, nada sai antes de o servidor confirmar a conta. O que foi registrado sem se saber de quem era o aparelho fica sem dono: se não puder ser ligado sozinho à conta que entrou, o app mostra só quantos são e de que tipo (o que contaria algo da sua saúde aparece como "outros registros") e pergunta se são seus: **Enviar** (entram na sua conta), **Não são meus** (só esconde a pergunta para você) ou **Descartar** (apaga de vez). Sem resposta, ficam guardados; **Sair** apaga tudo | Não perder nem gravar em dobro o que você registrou |
| Rascunho dos Primeiros passos, `ciclo:pp-rascunho` (saúde): respostas ainda não enviadas e os valores já salvos de peso, altura e idade; e o passo onde você parou, `ciclo:pp` | Não perder respostas antes do envio e não gravar por cima do que mudou em outro lugar |
| Marca de idade sem resposta, `ciclo:pp-idade`, por conta e **sem a idade** | Pedir a idade de novo se você digitou menos de 18 nos Primeiros passos e não confirmou |
| Passo da entrada, `ciclo:v1:entrar`: em que passo você parou, a tela para onde voltar e, ao criar a conta, **e-mail, nome e sobrenome**. Só **nesta aba**, até **30 minutos** depois da última mudança. Não guarda código, convite nem aceite, só um resumo que não permite descobrir o convite | Não recomeçar do zero se a página recarregar enquanto você entra ou cria a conta |
| Cópia da tela **Hoje** (treino, peso e medidas, água, sono e comida: **saúde**), uma por dia | Abrir mais rápido e sem sinal |
| Cópia da tela **Semana** (o treino da semana: **saúde**), uma por semana | Abrir mais rápido e sem sinal |
| Rascunho de tela, `ciclo:v1:rascunhos`, ligado à sua conta e **sem cifra própria**: o que você escreveu e ainda não salvou no check-in, no checkout, no resumo do período, na comida e na bebida (com **saúde**: sono, dor muscular, humor, peso, álcool, fumo e notas), a mensagem do Chat que ainda não enviou (com o código da conversa e a posição da tela) e a nota de dor que ainda não salvou (**saúde**; o texto do formulário de exame nunca é guardado no aparelho, mas texto de exame que você colar no Chat fica nele por até 48 horas, como qualquer mensagem não enviada) e, em academias, nome, tipo, dias, aparelhos e horários de lotação, e os outros campos do mesmo formulário, mesmo já salvos (nunca endereço nem ponto no mapa). Fica até **48 horas desde a última mudança** (o vencido é apagado na abertura seguinte do app) e sai antes quando você salva, envia, descarta, apaga a categoria, toca em **Sair**, apaga a conta ou outra conta entra, neste aparelho | Não perder o que você escreveu se o app for interrompido |
| Marcas de quem é o que está guardado: `ciclo:v1:cache-conta` (o código da conta), `ciclo:v1:cache-conferir` (o aparelho passou pela tela de entrar ou abriu uma sessão nova) e `ciclo:v1:cache-sessao` (número da última entrada, sem dado seu) | Não mostrar a uma conta o que a outra deixou no aparelho |
| Marca dos defeitos já relatados nesta aba, `ciclo:v1:erros-relatados` (classe do erro, tela e ponto no código, **sem texto seu**) | Não mandar o mesmo [relato de erro](#termos/medicao) duas vezes; some ao fechar a aba |
| Cópia do próprio app (sem dado seu) | Abrir mais rápido e sem sinal |

O que está na tabela, menos a cópia do próprio app, é apagado quando você toca em **Sair** ou apaga a conta **neste aparelho**. O passo da entrada some antes: quando você termina de entrar, ao fechar a aba ou no prazo dele; se o app ficou parado, ou se você entrou pelo Google, a sobra vencida não é mais usada e é apagada na próxima vez que a tela de entrada abrir. Se a sessão só vencer, ou se a conta for apagada por outro aparelho, pode continuar até você sair ou limpar os dados do navegador. Em aparelho compartilhado, **toque em Sair com internet**: sem sinal, o aparelho é limpo, mas a sessão pode continuar aberta.

- **Cookie do login com Google (necessário, só nesse login):** chamado `__Host-ciclo-g`, guarda o estado do login por **10 minutos** e depois some. Só existe se você escolher entrar com o Google.
- **Não há outro cookie.** Nenhum cookie de anúncio ou de terceiros.

## 2. Medição padrão: contagem agregada

Para saber se o app funciona, contamos, **por dia**, quantas **pessoas** e quantas **vezes** usaram cada item de uma lista fechada: a **tela aberta** (só o nome da tela, como "Treino", sem número de treino nem data), alguns **botões** (como iniciar ou concluir o treino, trocar exercício, gerar a semana, abrir o Chat ou instalar o app). Também podemos contar se há **IA conectada** (um conector ou uma chave ativa; só sim ou não) e de onde veio a **semana gerada**. E guardamos **quantas pessoas abriram o app** no dia, calculado do último acesso.

- **Primeiros passos:** contamos, **por semana** e **sem código de pessoa**, quantas vezes foi aberto cada um destes passos: início, objetivo, onde você treina, rotina, experiência e resumo. **Nunca a resposta.** Os passos de dores e de corpo, e os que só aparecem por causa de uma resposta, **não são contados**. Este total é gravado mesmo quando é pequeno, e o painel esconde números e diferenças menores que 5.
- **Durante o dia**, para não contar a mesma pessoa duas vezes, cada conta tem um **código próprio**, derivado dela e de um segredo do servidor. Esse código é **dado pseudonimizado** (LGPD art. 12): não traz o seu nome, mas ainda se liga à sua conta.
- **Quando o dia fecha** (em até cerca de **25 horas**), sobram **só os dois números** (pessoas e vezes) e os códigos são **apagados**: a partir daí **não guardamos nada que ligue o número à sua conta**. As cópias de segurança do banco seguem o prazo da [Política de privacidade](#privacidade). Apagar a conta apaga também o código do dia.
- Quando o dia fecha, um item usado por **menos de 5 pessoas** não entra no total com o nome dele: ou entra junto com outros itens pequenos numa linha "outros" (se juntos somarem 5 pessoas), ou é descartado.
- **Telas e passos de saúde não são medidos**: Comida, Corpo, Diário, dores e como você se vê ficam de fora, assim como botões como registrar dor ou comida.
- **Quando começa:** a contagem só é ligada depois que este texto e a Política de privacidade forem publicados e aceitos de novo.
- A contagem **não tem um aceite só dela** (a base é o legítimo interesse) e **não coleta** peso, dor, comida, exame, foto, vídeo nem texto digitado. Como a Cloudflare hospeda o app, ela vê o endereço IP de cada acesso para operar a rede: isso é da operação dela (veja a [Política de privacidade](#privacidade)) e **não entra** na nossa contagem.

## 3. Medição detalhada: opcional

Se **você aceitar**, o app registra também, **por dia e ligado a um código da sua conta**: **quais telas você abriu** (só o nome da tela), **quantas vezes** e **quantos segundos** ficou em cada uma. Nos Primeiros passos, também os toques em pular e voltar e o passo onde você parou, nunca a resposta. Os demais botões ficam só na contagem padrão. Telas e passos de saúde também ficam de fora aqui: se você parou num passo de dores, de corpo ou que só aparece por causa de uma resposta, isso não é registrado. Regras:

- **Está desligada até você aceitar.** Nada vem marcado, e "Agora não" é tão fácil quanto "Aceitar".
- É **pseudonimizada**: os registros ficam ligados a um **código** gerado a partir da sua conta, não ao seu nome. **Isso não é anonimização**: o código identifica a sua conta e, por isso, **continua sendo dado pessoal**, e os seus direitos valem para ela.
- **Nunca** coleta peso, dor, comida, exame, mídia nem texto que você digitou. O servidor **recusa** o que não estiver numa lista fechada de eventos, e endereços de telas com número de treino ficam só como o nome da tela.
- **Dura 90 dias** por pessoa. Depois, ficam **só totais da turma**.
- **Retirar o aceite apaga na hora** os detalhes da sua conta (Conta, Privacidade e dados). **Apagar a conta** também apaga. Se o segredo que gera o código for trocado, **todos** os detalhes são apagados.
- Os relatórios **não mostram grupos com menos de 5 pessoas**.
- **Não usa serviço de terceiros.** O envio é para o próprio Myko Health.

## 4. Recusar não tira função

Se você recusar a medição detalhada, **nada deixa de funcionar**. Não há "cookie wall" nem função bloqueada por causa da sua escolha.

## 5. Relato de erro

Quando o app quebra num aparelho com a sua sessão, ele manda ao servidor um **relato** para o defeito ser corrigido. **Não é medição de uso**: só sai quando há erro.

- **Vão só quatro coisas, de listas fechadas:** o tipo do erro (por exemplo, `TypeError`), o nome da tela, a versão do app e se é web ou aplicativo. **Nunca** a mensagem do erro, o que você digitou, o endereço da página ou o seu nome. Telas de saúde (Comida, Corpo, Diário, dores, como você se vê) aparecem como "outro".
- **A linha que o app grava não leva nada que identifique você:** vira uma linha no registro técnico do app na Cloudflare, guardado por até **7 dias**. No banco fica só um contador, para limitar a quantidade, ligado a um código derivado da sua conta, apagado do banco em horas e das cópias de segurança em até **7 dias**.
- A Cloudflare, que hospeda o app, pode manter registros próprios de rede (como o endereço IP).

<!-- [advogado] Relato de erro: legítimo interesse (art. 7º, IX) para corrigir defeito, sem dado de saúde; confirmar e incluir na LIA. Prazo de 7 dias é o da documentação da Cloudflare: confirmar no painel. -->

## 6. Base legal

- Cookie de sessão, cookie do login com Google e armazenamento necessário: **necessários ao serviço** que você pediu (execução do contrato, LGPD art. 7º, V). Veja a [Política de privacidade](#privacidade).
- Preferência de aparência: guardada só no seu aparelho, a seu pedido (execução do contrato, art. 7º, V).
- Medição padrão: **legítimo interesse** (art. 7º, IX; a lei permite usar o dado sem pedir aceite, para um fim legítimo e com limites), **com o registro das operações**, para saber se o app funciona. O código do dia é pseudonimizado e some quando o dia fecha. O controlador tem **acesso técnico ao banco** em que esses dados ficam. Não concorda com a contagem padrão? Escreva para {{CONTATO}}: analisamos e respondemos em até 15 dias.
- Medição detalhada: **consentimento** (art. 7º, I), que você pode retirar a qualquer momento.
- Relato de erro: **legítimo interesse** (art. 7º, IX), para achar e corrigir defeito do app.

<!-- [advogado] Base legal da medição padrão (legítimo interesse, art. 7º, IX e art. 10) e a avaliação de legítimo interesse (LIA) a fazer; contagem por pessoa derivada de dado de saúde: docs/15 §6.5 e README, pergunta 15. -->

## 7. Histórico de versões

- **2026-12-31:** a lista do que fica no aparelho inclui a mensagem do Chat ainda não enviada (com a conversa e a posição da tela, inclusive texto de exame colado nela) e a nota de dor ainda não salva.
- **2026-12-27:** a lista do que fica no aparelho inclui o rascunho de tela (o que foi escrito e não salvo, por até 48 horas) e as marcas de qual conta é dona do que está guardado; a fila só sai depois de o servidor confirmar a conta.
- **2026-12-27:** entram o relato de erro do app (seção 5) e a marca dos defeitos já relatados na lista do que fica no aparelho.
- **2026-12-26:** a fila do aparelho passa a guardar todo registro até o servidor confirmar, não só o feito sem sinal, e diz o que acontece depois de 30 dias.
- **2026-12-26:** a lista do que fica no aparelho inclui o passo da entrada (passo, tela de volta, e-mail, nome e sobrenome, só nesta aba e por até 30 minutos).
- **2026-12-23:** a lista do que fica no aparelho detalha o rascunho dos Primeiros passos e inclui a marca de idade sem resposta, sem a idade.
- **2026-12-22:** a lista do que fica no aparelho passa a ser completa (inclusive o rascunho dos Primeiros passos, com dado de saúde) e diz quando é apagado; os passos dos Primeiros passos que não são de saúde passam a ser contados por semana, sem código de pessoa, com botões e ponto de parada só na medição detalhada; diz quando a contagem padrão começa e como reclamar dela.
- **2026-12-18:** a medição padrão passa a contar pessoas por dia com um código do dia (pseudonimizado, apagado quando o dia fecha); grupos com menos de 5 pessoas não entram no total do dia; telas e passos de saúde não são medidos; a base legal da medição padrão passa a ser o legítimo interesse.
- **2026-12-12:** primeira versão deste texto para o piloto.
