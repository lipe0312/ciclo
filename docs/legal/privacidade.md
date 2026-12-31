# Política de privacidade

**Versão:** 2026-12-27 · **Situação:** Rascunho v2 — não publicado; depende de #378, #483, #565, #616 a #622, #625 e #626

## Resumo

- Guardamos o que você informa (cadastro, treino, comida, medidas, dores, exames) **para o app funcionar para você**. Sem venda, sem anúncio, sem entregar a terceiros para outros fins; só a lei ou a Justiça podem obrigar.
- Esses dados são de **saúde**, e a lei os trata como **sensíveis**: só os usamos com o seu **consentimento específico**, que você pode retirar.
- Usamos a **Cloudflare**, que guarda dados **fora do Brasil**, com a sua autorização. A **IA** é opcional e só recebe dados **se você autorizar**.
- **Medição:** contamos, sem anúncio nem terceiros, quantas pessoas abrem o app e usam cada tela e botão; a medição detalhada só acontece **se você aceitar**.
- Você pode **ver, baixar, corrigir e apagar** seus dados, sem custo, em até **15 dias** pelo contato: {{CONTATO}}. **Não pedimos** CPF, RG, cartão do SUS nem endereço.

## 1. Quem é o controlador e como falar com ele

O **controlador** (quem decide como seus dados são usados) é {{CONTROLADOR}}, pessoa física, responsável pelo Myko Health.

**Canal do titular** (para exercer seus direitos): {{CONTATO}}. Atendemos sem custo, em até **15 dias**.

O controlador opera o app sozinho e tem **acesso técnico ao banco de dados e aos arquivos**. Ele só usa esse acesso para manter e proteger o app, atender um pedido seu ou cumprir a lei.

## 2. Que dados coletamos

- **Convite (antes de você ter conta):** o nome e o e-mail informados por quem convidou. Um convite não usado é apagado **30 dias depois de vencer**.
- **Cadastro:** nome, sobrenome e e-mail. O **sexo** (você pode preferir não dizer) e a **idade ou data de nascimento** entram se você informar.
- **Saúde e treino (dado sensível):** o seu corpo (peso, altura e o que está no item "Seu corpo", logo abaixo), medidas, dores, resultados e resumo de exames, comida e bebida, treinos e cargas, presença, humor, sono, notas que você escrever e o que você marcar no perfil sobre saúde (como gestação ou pós-parto).
- **Seu corpo (parte de saúde e treino, dado sensível):** peso, altura, "como você se vê" (o tipo de corpo que você escolhe) e "onde acumula gordura". Somados, dizem algo sobre a sua saúde, por isso entram no consentimento específico de saúde (seção 3), e não só no cadastro. Peso, altura e "como você se vê" vão para o resumo de contexto que a IA que você conectar ou o Chat do app lê (seção 4); "onde acumula gordura" não vai para a IA. Sem IA, esses dados não vão para nenhum provedor de IA.
- **Fotos e vídeos:** só os que você mesmo enviar, dos seus exercícios.
- **Academias e locais de treino:** o nome e a localização que você informar.
- **Conta e segurança:** suas passkeys (chave pública, nunca sua biometria), códigos de recuperação (guardados só em forma de hash), sessões abertas, aparelhos, e um **hash do IP** (nunca o IP puro) no registro do aceite e nos limites contra abuso. O hash do IP **continua sendo dado pessoal**.
- **Respostas opcionais dos Primeiros passos:** o que mais atrapalha o seu treino, o que você quer cuidar além dele (comida, sono, água, medidas) e se você usa IA (qual, como, ou se quer testar grátis). Nenhuma é obrigatória: dá para seguir sem responder. As duas primeiras são tratadas como dado de saúde e vão no resumo lido pela IA que responde os seus pedidos, a sua ou a do app (seção 4). Se você usa IA, e qual, **não vai** nesse resumo: serve para mostrar como ligar a sua e para escolher qual delas o Chat usa primeiro. Em "Outra", guardamos o nome que você escrever.
- **IA conectada (opcional):** a chave que você cadastrar, que o app guarda protegida e **nunca mostra inteira de volta**, e o histórico da conversa com o Chat do app.
- **Lembretes (opcional):** se você ligar, o endereço de notificação do seu aparelho.
- **Ditado por voz (só se você tocar no microfone):** o que você fala vira texto. O app não guarda o áudio.
- **Revisão de idade:** se você informar menos de 18 anos (nos Primeiros passos, em Conta, Perfil, ou pela IA conectada), guardamos a marca de que a conta está em revisão e, no registro do administrador, a abertura, a liberação, a manutenção e a exclusão, com a data e **sem a idade**.
- **Uso e administração:** a data do seu último acesso e o registro do que o administrador fez na sua conta (a ação, nunca o conteúdo).
- **Relato de erro:** quando o app quebra no seu aparelho, ele manda o tipo do erro, o nome da tela (telas de saúde aparecem como "outro"), a versão do app e se é web ou aplicativo. **Nunca** a mensagem do erro, o que você digitou nem o endereço da página. Veja [Medição e cookies](#termos/medicao).
- **Prova do aceite:** qual documento você aceitou, a versão, o código (hash) do texto, a data e hora e o hash do IP.

Parte disso, inclusive dado de saúde, também fica guardada **no seu próprio aparelho** para o app funcionar: veja [Medição e cookies](#termos/medicao).

**O que não pedimos:** CPF, RG, cartão do SUS (CNS) ou o seu endereço residencial. Você não precisa informar nada disso.

**Filtro automático de identificadores.** Ao enviar um **exame**, uma **nota**, um **pedido** ou algo que vai para a **memória da IA**, o app tenta **remover** CPF, CNS, RG, CRM, telefone, e-mail, CEP, endereço, nome, data de nascimento, convênio, médico e número de protocolo. **Isso reduz o risco, mas não garante** que tudo seja removido: por isso, **não escreva identificadores** nesses campos.

**Dados de outras pessoas.** Não coloque no app imagem ou dado de outra pessoa. Quem apareceu numa foto ou vídeo, ou teve um dado seu colocado por outra pessoa, pode pedir a retirada pelo canal do titular.

## 3. Para que usamos e com qual base legal

**Base legal** é o motivo que a lei aceita para usar um dado. **Legítimo interesse** é uma delas: a lei permite usar sem pedir aceite, para um fim legítimo e com limites.

| Dado | Para quê | Base legal (LGPD) |
|---|---|---|
| Convite (nome e e-mail do convidado) | Entregar o convite a você | Legítimo interesse em entregar o convite (art. 7º, IX), com registro |
| Cadastro (nome, e-mail, sexo, idade) | Criar e manter a conta, confirmar que você tem 18 anos ou mais, ajustar os cálculos do treino | Execução do contrato dos Termos (art. 7º, V) |
| Saúde e treino, fotos, vídeos e o que você ditar sobre saúde | Montar, ajustar e acompanhar o seu treino e a sua alimentação | Consentimento específico e destacado, **em aceite separado dos Termos** (art. 11, I) |
| O que atrapalha o treino e o que você quer cuidar (opcionais) | Adaptar as perguntas, a tela Hoje e o resumo que a IA lê | Consentimento específico de saúde, o mesmo da linha acima (art. 11, I) |
| Se você usa IA e qual (opcional) | Mostrar como ligar a sua IA, escolher qual o Chat usa primeiro, ou não oferecer se você não usa | Execução do contrato (art. 7º, V) |
| Academias e locais | Sugerir treino com os aparelhos que você tem | Execução do contrato (art. 7º, V) |
| Passkeys, sessões, aparelhos e hash do IP | Entrar com segurança e conter abuso | Execução do contrato (art. 7º, V) e legítimo interesse na segurança (art. 7º, IX), com registro mantido pelo controlador |
| Prova do aceite | Mostrar qual texto você aceitou e quando | Obrigação de provar o consentimento (art. 8º, § 2º) |
| Marca e data da revisão de idade | Travar e revisar uma conta que pode ser de menor | Cumprir a regra de 18 anos dos Termos e proteger menores (art. 7º, V e IX) |
| Último acesso e registro do administrador | Segurança, contagem de pessoas ativas e prestar contas do que foi feito | Legítimo interesse (art. 7º, IX), com registro |
| Relato de erro e registros técnicos do app | Achar e corrigir defeito e conter abuso | Legítimo interesse (art. 7º, IX), com registro |
| Medição padrão (contagens) | Saber quantas pessoas abrem o app e usam cada tela e botão. Durante o dia, um código da conta pseudonimizado (até cerca de 25 h) evita contar a mesma pessoa duas vezes; quando o dia fecha, grupos com menos de 5 pessoas não entram no total; telas e passos de saúde (Comida, Corpo, Diário, dores, como você se vê) não são medidos; nos Primeiros passos, contamos por semana, sem código de pessoa, só a abertura dos passos que não são de saúde | Legítimo interesse (art. 7º, IX), com o registro das operações: veja [Medição e cookies](#termos/medicao) |
| Medição detalhada (opcional) | Melhorar o app | Consentimento (art. 7º, I), que você pode retirar |
| IA conectada e lembretes (opcionais) | Funcionar a IA que você ligou e enviar os lembretes que você pediu | Consentimento (art. 7º, I e art. 11, I) |
| Transferência para fora do Brasil | Hospedar o app (seção 5) | Consentimento específico e destacado (art. 33, VIII) |
| O que a lei, uma ordem ou um processo exigir | Cumprir a obrigação ou defender direitos | Obrigação legal e exercício de direitos em processo (art. 7º, II e VI; para saúde, art. 11, II, "a" e "d") |

Não usamos seus dados para **anúncio**, **venda** nem **perfil comercial**. O app calcula sugestões de forma automática, e você pode ignorá-las. A única trava automática da sua conta por causa de um dado seu é a de quem informa menos de 18 anos: **uma pessoa revisa**, e você pode contestar (Termos, item 10). Há também limites de uso e de tentativas de entrada, que protegem o app. As sugestões **não são diagnóstico**.

## 4. Com quem os dados ficam (operadores)

**Operador** é a empresa que trata os dados a nosso pedido.

- **Cloudflare** (sempre): hospedagem do app, do banco de dados e dos arquivos, e a verificação contra robôs (Turnstile) quando o app a pede no login. É por ela que seus dados trafegam e ficam guardados.
- **Google** (só se você entrar com a sua conta Google): para confirmar quem você é. Recebemos só o necessário para o login (e-mail e identificador).
- **Provedor de IA, com a sua chave** (só se você cadastrar uma): Anthropic, OpenAI, Google, OpenRouter ou DeepSeek, o que você escolher. A relação é **direta entre você e ele**: o que você envia passa a ser tratado por ele, com os termos dele. O mesmo vale se você ligar o **seu próprio assistente de IA** ao app. Pela chave ou pelo assistente, essa IA pode receber dados de saúde: dores e lesões, peso, altura e tipo de corpo, medidas, exames, comida e bebida, treinos e cargas, presença, sono, energia, estresse, humor, água, álcool, fumo, cafeína, cardio, avisos de saúde como gestação, o que atrapalha o seu treino, o que você quer cuidar e as suas notas.
- **Provedor de IA por conta do controlador** (quando o app responde um pedido de treino ou estima uma porção de comida com a chave dele, ou pela IA da Cloudflare): no pedido de treino, a **OpenAI**; na porção, a **Anthropic**, a **OpenAI** ou a **IA da própria Cloudflare**. No pedido de treino vão também as suas academias e os aparelhos delas e, se você respondeu, o que atrapalha o seu treino e o que você quer cuidar. O provedor é **operador do controlador**, que o escolhe e responde por ele perante você. Se passarmos a usar outro, esta Política muda antes.
- **Open Food Facts** (só quando o app usa IA para estimar uma porção e não acha o alimento na tabela): recebe o **nome do alimento** que você escreveu, enviado pelo servidor, sem a sua conta. Esse texto **não passa pelo filtro**: não escreva dado pessoal ao registrar comida.
- **OpenStreetMap** (só se você usar a busca de academia ou o mapa): o servidor do app consulta o serviço de busca de endereços deles com o texto que você digitou, e o seu navegador baixa os blocos do mapa dos servidores do OpenStreetMap, que **veem o seu IP e a área mostrada**.
- **Voz** (só se você usar o microfone): a transcrição é feita pelo seu navegador, que pode mandar o áudio ao fabricante dele (por exemplo, Google ou Apple), ou pela Cloudflare, quando o app tem a transcrição própria ligada.
- **Serviço de notificação do seu aparelho** (só se você ligar lembretes).

**Uso grátis.** No nível grátis do Gemini, em modelos grátis do OpenRouter e no uso grátis de um assistente de IA, o provedor (ou quem roda o modelo) pode **guardar e usar** o que você envia. O app avisa antes: ao cadastrar a chave, ao escolher o teste grátis e no guia para ligar o assistente.

**Autoridades e Justiça.** Entregamos dados quando a lei exigir, por ordem judicial ou pedido de autoridade competente, ou para nos defender num processo, **só o necessário**. Quando for permitido, avisamos você.

Não há outro serviço de terceiros no app (nem anúncio, nem medição de terceiros), e não entregamos seus dados a academia, profissional, empregador, seguradora ou plano de saúde. Se um operador novo for incluído, esta Política muda **antes**, com versão nova e novo aceite.

## 5. Para quais países os dados vão

- **Cloudflare:** seus dados **podem ser tratados fora do Brasil, inclusive nos Estados Unidos**, e em outros países onde a Cloudflare mantém centros de dados (a lista fica no [site da Cloudflare](https://www.cloudflare.com/network/) e muda com o tempo). Não afirmamos que os dados ficam no Brasil.
- **Provedores de IA (só se você conectar uma IA ou usar um recurso de IA):** **Anthropic, OpenAI, Google e OpenRouter** tratam dados principalmente nos **Estados Unidos** (o OpenRouter repassa o pedido ao modelo que você escolheu, que pode ser de outra empresa); a **DeepSeek** trata dados na **China**. O local exato pode mudar: consulte a política do provedor.
- **Google (login):** Estados Unidos e outros países onde ele opera.
- **Open Food Facts, OpenStreetMap e ditado por voz** (pelo fabricante do seu navegador ou pela Cloudflare) também recebem dados fora do Brasil. Cada um é opcional: na primeira vez, o app diz o que vai, para quem e para qual país, e só envia **se você autorizar**.
- **Notificações:** onde o fabricante do seu navegador opera, inclusive fora do Brasil.

Nesses países, as leis podem proteger menos que a brasileira, e autoridades de lá podem pedir acesso aos dados.

**Transferência internacional por consentimento (LGPD, art. 33, VIII).** Para usar o Myko Health, você precisa **autorizar de forma específica e destacada** a transferência dos seus dados para a **Cloudflare** (e para o **Google**, se você entrar com ele), nos países acima. O cadastro pede essa autorização **separada** dos Termos. Sem ela, **o app não consegue funcionar**, porque ele é hospedado fora do Brasil. A transferência para um **provedor de IA** é outra: só acontece se você usar um recurso de IA (seu assistente, sua chave, o Chat do app ou a IA por conta do controlador), que é opcional, e a autorização específica para ela é pedida **antes**, na hora de ligar o recurso. Para retirar a autorização da **Cloudflare**, desfaça em Conta: como o app não funciona sem ela, a conta fica bloqueada, e dá só para baixar os seus dados, apagar a conta ou aceitar de novo. Até você apagar a conta, os dados já guardados **continuam na Cloudflare**. Para retirar a de um **recurso opcional** (como a IA), basta desligar o recurso em Conta: a sua conta e os seus registros continuam.

## 6. Por quanto tempo guardamos

- **Enquanto a conta existir:** o cadastro, os dados de saúde e treino, as sessões, os aparelhos, o hash do IP, o último acesso e o histórico da conversa com o Chat. Depois, eliminamos tudo como descrito na seção 8.
- **Marca de revisão de idade:** some quando a conta é liberada ou apagada.
- **Registro do administrador:** continua como histórico do que foi feito; quando a sua conta é apagada, ele perde a ligação com você.
- **O que você apaga:** foto, vídeo ou academia fica **30 dias** na lixeira e depois é eliminado.
- **Controle de reenvio:** para não gravar duas vezes o que o aparelho manda de novo, guardamos por **30 dias** a hora do envio, o código do registro criado, quando há, e códigos calculados a partir do que foi enviado (o registro ou o arquivo), sem o conteúdo. Continua sendo dado pessoal. Se você apagar o registro antes, esse controle fica até o prazo; se apagar a conta, sai com ela.
- **Convite não usado:** até 30 dias depois de vencer.
- **Conta sem uso por 12 meses:** pode ser apagada, **depois de um aviso com 30 dias de antecedência**, se o projeto continuar sem novidades (Termos, item 11).
- **No seu aparelho:** até você tocar em Sair, apagar a conta por ele ou limpar os dados do navegador. O rascunho, com o que você escreveu e ainda não salvou e os outros campos do mesmo formulário, mesmo já salvos (pode ter dado de saúde), fica ligado à sua conta, **sem cifra própria**, por até **48 horas desde a última mudança** (o vencido é apagado na abertura seguinte do app) e sai antes quando você salva, descarta ou outra conta entra no aparelho.
- **Registros técnicos:** a Cloudflare pode manter registros de acesso (como o endereço IP) para operar a rede e a segurança, pelo prazo e nos termos dela. Os registros de funcionamento do app (inclusive o relato de erro) ficam na Cloudflare por até **7 dias**. O app não grava neles seu nome, e-mail, IP, o endereço da página nem o que você digitou, e o registro automático de cada pedido fica desligado. A Cloudflare pode juntar dados técnicos do pedido a cada linha. Para se opor ao relato de erro, escreva para {{CONTATO}}.
- **Medição detalhada:** 90 dias por pessoa. Depois, ficam só totais da turma, sem grupos com menos de 5 pessoas.
- **Medição padrão:** o código do dia some quando o dia fecha (até cerca de 25 horas); ficam só os totais (pessoas e vezes), sem nada que ligue o número à sua conta. As cópias de segurança seguem a seção 8.
- **Registro do pedido de apagar** (sem nome, e-mail ou conteúdo): 90 dias, para provar que cumprimos o pedido. Isso é uma **prática do projeto**, não uma exigência de lei.
- **Registro de incidentes de segurança:** guardamos o registro de todo incidente por **5 anos**.
- **Exigência legal:** se uma obrigação legal ou ordem judicial mandar guardar algum dado, guardamos só ele, pelo tempo exigido, mesmo depois de um pedido de exclusão (seção 8).

<!-- [advogado] Transferência internacional: confirmar a lista de regiões da Cloudflare e se só o consentimento (art. 33, VIII) basta. Log do Worker: 7 dias é o da documentação da Cloudflare; confirmar no painel. -->
<!-- [advogado] Prazo de 90 dias do registro do pedido: confirmar. Prazo proposto de 90 dias da linha do histórico do canal sem ligação com a conta: confirmar. Retenção da prova do aceite depois que a conta é apagada: ver README.md ("Perguntas para um advogado no futuro"). -->
<!-- [advogado] Bases legais do convite (art. 7º, IX) e da marca de revisão de idade (art. 7º, V e IX; ECA Digital). -->

## 7. Seus direitos

Você pode, a qualquer hora e **sem custo** (LGPD, art. 18, e os demais direitos dele): saber se tratamos seus dados e ver o que guardamos (Conta, Privacidade e dados); baixar seus dados em um arquivo aberto (JSON), inclusive os aceites (versão e hash) e a medição detalhada; corrigir seus dados na própria tela; ver com quem eles são compartilhados; apagar uma categoria (treinos, comida, dores, exames, medidas, diário, fotos e vídeos, conversas e memória da IA, academias); e desfazer o que for opcional, como a medição de uso e a IA conectada.

**Fotos e vídeos não vêm no arquivo** (só os dados deles): peça os arquivos pelo canal do titular, e respondemos em até **15 dias**.

**Retirar o consentimento.** Você pode retirar a qualquer momento, sem custo (art. 18, IX). No que é **opcional** (IA, lembretes, medição detalhada), basta desligar. No consentimento de **saúde**, do qual o app depende, retirar bloqueia a conta: dá só para baixar os seus dados, apagar a conta ou aceitar de novo. Para eliminar o que está guardado, apague a categoria ou a conta. O que foi feito antes continua válido.

**Se você recusar.** Sem o consentimento para dados de saúde o app não funciona, porque é para isso que ele existe. Recusar a **medição detalhada** não tira nenhuma função. Sem **IA**, você fica só sem o que depende dela (como o Chat), e o resto do app continua funcionando.

**O que já saiu.** Apagar aqui não apaga o que você mandou para a sua própria IA ou entregou a outra pessoa: peça a quem recebeu.

**Pelo canal.** Se não consegue entrar, escreva para {{CONTATO}}, usando o e-mail do seu cadastro. Para a sua segurança pedimos uma **prova de que é você** (só o e-mail não basta). Respondemos em até **15 dias**; a espera de 7 dias da eliminação conta do dia em que recebemos o seu pedido, e a conta só é apagada pelo menos **48 horas depois da nossa resposta** a você. Antes da resposta não há data marcada, e a conta não é apagada. Se não pudermos atender na hora, ou se passarmos do prazo, dizemos o motivo. Respondemos sempre ao **e-mail do seu cadastro**, com a data, o código do pedido e como desfazer, mesmo quando outra pessoa pediu por você.

**O que o canal faz.** Ele pode registrar o pedido para **apagar a conta** ou para **bloqueá-la por 30 dias** (renovável uma vez). No bloqueio o uso fica parado, nada é apagado e a conta volta sozinha no fim. Nos dois casos você pode entrar, baixar os seus dados e **desfazer ou liberar antes**, com a passkey, com um código de recuperação ou entrando de novo com o Google. Para apagar só uma categoria, o canal devolve o seu acesso e você apaga no app.

**Contra pedidos falsos.** Depois que você desfaz um pedido, ou que um bloqueio acaba, o canal espera **30 dias** para registrar outro igual. O pedido que você fez no app só aparece para quem administra ao atender o canal, depois de digitar o e-mail do seu cadastro. Isso não limita o que você faz no app. Guardamos que o pedido veio pelo canal, o **tipo da prova** (outro contato seu, procuração ou representante legal) e, se for para apagar, o dia em que chegou. **Não guardamos o documento** nem o texto do seu e-mail no app.

**Representante, morte ou incapacidade.** Outra pessoa só pede por você como **representante legalmente constituído** (LGPD, art. 18, § 3º), por exemplo com procuração ou curatela, e você é avisado no e-mail do cadastro. Em caso de morte, um herdeiro ou o inventariante pode pedir pelo canal que a conta seja apagada ou os dados exportados: pedimos o documento que comprove e analisamos cada caso. Família não tem acesso automático à conta.

**Reclamações.** Você pode reclamar à **ANPD** (Autoridade Nacional de Proteção de Dados) e aos órgãos de defesa do consumidor.

## 8. Apagar a conta e as cópias de segurança

**Apagar a conta.** Você confirma com a sua passkey (Face ID ou digital), usada no último minuto, e digitando "apagar"; apagar uma categoria pede a mesma confirmação. Entrar com o Google ou com código de recuperação não basta: se você não tem passkey, crie uma ou, para apagar a conta, peça pelo canal. Por segurança, passkey criada depois de entrar com o Google só confirma a eliminação, da conta ou de uma categoria, **24 horas** depois de criada. **Categoria** é apagada logo depois da confirmação, sem espera e sem volta; se nada for apagado em até **2 horas** por uma falha nossa, o pedido expira, os dados continuam lá e você precisa confirmar de novo. Suas sessões abertas **caem** e a conta fica **bloqueada por 7 dias**: você pode entrar de novo para baixar seus dados ou **desfazer**. Passados os 7 dias, apagamos tudo (dados, fotos e vídeos, chaves, aparelhos e passkeys) e **não há volta**. Você recebe um **código do pedido** para consultar o andamento sem precisar de conta. Se você desfizer, o registro do pedido deixa de ter ligação com você, e o código passa a responder "cancelado". Se o pedido veio pelo canal, o histórico da administração (abaixo) continua ligado à sua conta. A data que valia também fica na conta até passar, para que outro pedido pelo canal não a adiante.

**Cópias de segurança.** O banco tem uma cópia de segurança que guarda os últimos **7 dias**. Depois da eliminação, o dado some dessa cópia sozinho. No total, no prazo normal, a eliminação da conta termina em até **15 dias** do seu pedido, inclusive cópias: **7 dias de espera + até 1 hora para executar + até 7 dias da cópia de segurança**. Esse prazo é **outro** que o de resposta ao seu pedido (também 15 dias, mas para nos manifestarmos, não para concluir a eliminação). Se uma eliminação falhar, tentamos de novo e avisamos do atraso pelo contato da conta, se ele ainda existir. Se for preciso restaurar o banco depois de uma falha, as exclusões registradas são refeitas, mas um pedido muito recente pode não estar na cópia; nesse caso, avisamos todas as pessoas e podemos precisar que você refaça o pedido.

**Exceção: ordem judicial ou obrigação legal.** Se uma delas mandar guardar algum dado, ele fica guardado pelo tempo exigido e usado só para isso; todo o resto é apagado nos prazos acima. Quando for permitido, avisamos você.

**O que guardamos depois.** Fora essa exceção, ficam o histórico do que o administrador fez, já sem ligação com você, e o registro do pedido (um código aleatório, o tipo, as datas e contagens), **sem seu nome, e-mail ou conteúdo**, por **90 dias**, para provar que cumprimos o pedido e para você consultar; depois, só um total por mês, sem ligação com você. Se você apagar a conta, **também apagamos os registros de que você aceitou os termos**.

**Histórico da administração.** Cada pedido aberto, desfeito ou respondido pelo canal deixa uma linha com a ação, o assunto, a data e o tipo da prova, sem texto. Essa linha fica **ligada à sua conta até ela ser apagada**: serve para prestar contas e para barrar pedidos falsos repetidos, e aparece no arquivo dos seus dados. Quando a conta é apagada, a ligação some. A linha que sobra, sem dizer de quem é, sai **90 dias** depois do registro, ou junto com a conta se ela durar mais.

**Importante:** quando a conta é apagada, **não avisamos por e-mail**. Guarde o código do pedido e consulte-o em `#pedido`.

## 9. Segurança, em linguagem simples

- Você entra com **passkey (Face ID ou digital), sem senha**: não há senha para vazar.
- Os dados ficam **separados por conta**: uma pessoa não vê os dados de outra.
- A conexão é protegida (HTTPS), e ações sensíveis, como apagar a conta, **pedem o Face ID de novo**.
- **A sua parte:** proteja o aparelho e os códigos de recuperação, toque em **Sair** (com internet) em aparelho de outra pessoa e avise se desconfiar de uso da sua conta.
- **Nenhuma proteção é absoluta.** Por isso o código do app é público para auditoria, e a página [Segurança](#seguranca) explica as medidas.

## 10. Incidentes

Se houver um incidente de segurança que possa causar **risco ou dano relevante** a você, avisamos a **ANPD e as pessoas atingidas em até 3 dias úteis**, dizendo o que aconteceu, quais dados foram afetados e o que fazer. O aviso vai para o e-mail do cadastro; se não der para alcançar você, fica num aviso público no app. Mantemos o registro de **todo** incidente.

## 11. Medição e cookies

Os cookies são **só necessários**: o de **sessão**, para você continuar logado, e, apenas no login com Google, um temporário de 10 minutos. A medição padrão conta quantas pessoas abrem o app no dia e usam cada tela e botão, com um código do dia pseudonimizado que some em até cerca de 25 horas; quando o dia fecha, não guarda no total grupos com menos de 5 pessoas (legítimo interesse). Ela só é ligada depois que esta Política e a página de Medição forem publicadas e aceitas de novo. A detalhada é opcional. Tudo está em [Medição e cookies](#termos/medicao). **Recusar não tira nenhuma função.**

## 12. Menores de idade

O Myko Health é **só para maiores de 18 anos** e **só por convite pessoal**. Não é feito para crianças nem adolescentes (ECA Digital, Lei 15.211/2025), não tem rede social nem perfil público, e **não coletamos de propósito** dado de menor.

Se você digitar menos de 18 anos nos Primeiros passos e não confirmar, a idade não é guardada nem enviada, e você não segue sem responder. Fica só **no seu aparelho**, ligada à sua conta, a marca de que falta responder. Ela some quando você informa 18 ou mais ou confirma a idade, toca em Sair, apaga a conta neste aparelho ou limpa os dados do navegador. Junto dela pode estar o rascunho dos Primeiros passos, com outras respostas ainda não enviadas e os valores de peso, altura e idade que já estavam salvos na sua conta.

Se você informar menos de 18 anos (nos Primeiros passos, em Conta, Perfil, ou pela IA conectada), a conta é **marcada para revisão**, guardando a marca e a data em que a revisão abriu, **sem a idade**, e fica **travada**. Desde que a revisão abre, você vê o prazo e pode **exportar os seus dados ou pedir uma cópia**. A administração **decide em até 7 dias** e só pode **apagar a conta depois desses 7 dias**, confirmando que **não há cópia pedida e não entregue**. Se a decisão atrasar, a conta segue travada, sem uso dos dados. Você pode apagar a conta quando quiser, e **nada é apagado automaticamente**. A marca de revisão some quando a conta é liberada ou apagada.

Se soubermos por outro caminho que uma conta é de menor de 18 anos, **encerramos o acesso**, e a pessoa ou o responsável tem 7 dias para pedir uma cópia, que entregamos antes de apagar os dados. Pais e responsáveis podem escrever para o canal do titular.

## 13. Mudanças nesta Política

Cada mudança relevante gera uma **versão nova**, e você **aceita de novo** antes de continuar. O aceite de uma versão antiga não vale para o texto novo.

## 14. Histórico de versões

- **2026-12-27:** o prazo "No seu aparelho" passa a dizer o que vale para o rascunho do que foi escrito e não salvo.
- **2026-12-27:** entra o relato de erro do app (seções 2 e 3) e o prazo de até 7 dias dos registros técnicos, sem o registro automático de cada pedido (seção 6).
- **2026-12-26:** entra o controle de reenvio, guardado por 30 dias (seção 6).
- **2026-12-23:** entram as respostas opcionais dos Primeiros passos (o que atrapalha o treino, o que você quer cuidar e se você usa IA) e quais delas a IA lê (seções 2, 3 e 4); o aviso de uso grátis passa a valer também para assistentes (seção 4); a marca, só no aparelho, de idade sem resposta (seção 12); e qual empresa recebe cada pedido feito com a chave do app (seção 4).
- **2026-12-23:** o ditado por voz pode ir ao fabricante do seu navegador ou à Cloudflare (seção 5), e a seção 4 lista os dados de saúde que a IA que você ligar pode receber. A seção 8 diz quando uma passkey nova pode confirmar a eliminação e o que acontece se uma categoria não for apagada.
- **2026-12-22:** entram o convite, o último acesso, o registro do administrador, o ditado por voz, o Open Food Facts, o que fica no aparelho, a revisão de idade, a lixeira de 30 dias, o acesso técnico do controlador, ordem legal, representante, morte e incapacidade. A IA por conta do controlador passa a incluir a estimativa de porção. Explica como retirar cada autorização, deixa claro que a autorização para IA é pedida ao ligar o recurso, diz quando a medição padrão é ligada e corrige os campos do cadastro.
- **2026-12-18:** a medição padrão passa a contar pessoas por dia com um código do dia pseudonimizado (até cerca de 25 horas), com base no legítimo interesse; grupos com menos de 5 pessoas não entram no total do dia e telas e passos de saúde não são medidos.
- **2026-12-12:** primeira versão desta Política para o piloto.
