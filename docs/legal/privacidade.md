# Política de privacidade

**Versão:** 2026-12-22 · **Situação:** Rascunho v2 — não publicado; depende de #378, #483, #565, #616 a #622 e da tela de autorização de IA (sem issue)

## Resumo

- Guardamos o que você informa (cadastro, treino, comida, medidas, dores, exames) **para o app funcionar para você**. Sem venda, sem anúncio, sem entregar a terceiros para outros fins; só a lei ou a Justiça podem obrigar.
- Esses dados são de **saúde**, e a lei os trata como **sensíveis**: só os usamos com o seu **consentimento específico**, que você pode retirar.
- Usamos a **Cloudflare**, que guarda dados **fora do Brasil**; por isso pedimos a sua autorização específica para essa transferência.
- Você pode **ver, baixar, corrigir e apagar** seus dados no app, sem custo. Pelo contato, respondemos em até **15 dias**.
- **Não pedimos** CPF, RG, cartão do SUS nem endereço. Contato: {{CONTATO}}.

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
- **IA conectada (opcional):** a chave que você cadastrar, que o app guarda protegida e **nunca mostra inteira de volta**, e o histórico da conversa com o Chat do app.
- **Lembretes (opcional):** se você ligar, o endereço de notificação do seu aparelho.
- **Ditado por voz (só se você tocar no microfone):** o que você fala vira texto. O app não guarda o áudio.
- **Revisão de idade:** se você informar menos de 18 anos nos Primeiros passos, guardamos só a marca de que a conta está em revisão, **sem a idade**.
- **Prova do aceite:** qual documento você aceitou, a versão, o código (hash) do texto, a data e hora e o hash do IP.

Parte disso, inclusive dado de saúde, também fica guardada **no seu próprio aparelho** para o app funcionar: veja [Medição e cookies](#termos/medicao).

**O que não pedimos:** CPF, RG, cartão do SUS (CNS) ou o seu endereço residencial. Você não precisa informar nada disso.

**Filtro automático de identificadores.** Ao enviar um **exame**, uma **nota**, um **pedido** ou algo que vai para a **memória da IA**, o app tenta **remover** CPF, CNS, RG, CRM, telefone, e-mail, CEP, endereço, nome, data de nascimento, convênio, médico e número de protocolo. **Isso reduz o risco, mas não garante** que tudo seja removido: por isso, **não escreva identificadores** nesses campos.

**Dados de outras pessoas.** Não coloque no app imagem ou dado de outra pessoa. Quem apareceu numa foto ou vídeo, ou teve um dado seu colocado por outra pessoa, pode pedir a retirada pelo canal do titular.

## 3. Para que usamos e com qual base legal

| Dado | Para quê | Base legal (LGPD) |
|---|---|---|
| Convite (nome e e-mail do convidado) | Entregar o convite a você | Procedimentos preliminares ao contrato (art. 7º, V) |
| Cadastro (nome, e-mail, sexo, idade) | Criar e manter a conta, confirmar que você tem 18 anos ou mais, ajustar os cálculos do treino | Execução do contrato dos Termos (art. 7º, V) |
| Saúde e treino, fotos, vídeos e o que você ditar sobre saúde | Montar, ajustar e acompanhar o seu treino e a sua alimentação | Consentimento específico e destacado, **em aceite separado dos Termos** (art. 11, I) |
| Academias e locais | Sugerir treino com os aparelhos que você tem | Execução do contrato (art. 7º, V) |
| Passkeys, sessões, aparelhos e hash do IP | Entrar com segurança e conter abuso | Execução do contrato (art. 7º, V) e legítimo interesse na segurança (art. 7º, IX), com registro mantido pelo controlador |
| Prova do aceite | Mostrar qual texto você aceitou e quando | Obrigação de provar o consentimento (art. 8º, § 2º) |
| Marca de revisão de idade | Travar uma conta que pode ser de menor | Cumprimento de obrigação legal (art. 7º, II) |
| Medição padrão (contagens) | Saber quantas pessoas usam cada tela e botão. Durante o dia, um código da conta pseudonimizado (até cerca de 25 h) evita contar a mesma pessoa duas vezes; grupos com menos de 5 pessoas nunca são gravados; telas de saúde (Comida, Corpo, Diário, dores, como você se vê) não são medidas; nos Primeiros passos, só a abertura de cada passo é contada por semana, sem código de pessoa | Legítimo interesse (art. 7º, IX), com o registro das operações: veja [Medição e cookies](#termos/medicao) |
| Medição detalhada (opcional) | Melhorar o app | Consentimento (art. 7º, I), que você pode retirar |
| IA conectada e lembretes (opcionais) | Funcionar a IA que você ligou e enviar os lembretes que você pediu | Consentimento (art. 7º, I e art. 11, I) |
| Transferência para fora do Brasil | Hospedar o app (seção 5) | Consentimento específico e destacado (art. 33, VIII) |
| O que a lei, uma ordem ou um processo exigir | Cumprir a obrigação ou defender direitos | Obrigação legal e exercício de direitos em processo (art. 7º, II e VI; para saúde, art. 11, II, "a" e "d") |

Não usamos seus dados para **anúncio**, **venda**, **perfil comercial** nem **decisão automatizada com efeito sobre você**. As sugestões do app **organizam e sugerem**; elas não são diagnóstico.

## 4. Com quem os dados ficam (operadores)

- **Cloudflare** (sempre): hospedagem do app, do banco de dados e dos arquivos, e a verificação contra robôs (Turnstile) quando o app a pede no login. É por ela que seus dados trafegam e ficam guardados.
- **Google** (só se você entrar com a sua conta Google): para confirmar quem você é. Recebemos só o necessário para o login (e-mail e identificador).
- **Provedor de IA, com a sua chave** (só se você cadastrar uma): Anthropic, OpenAI, Google, OpenRouter ou DeepSeek, o que você escolher. A relação é **direta entre você e ele**: o que você envia passa a ser tratado por ele, com os termos dele. O mesmo vale se você ligar o **seu próprio assistente de IA** ao app.
- **Provedor de IA, com chave do controlador** (quando ele responde um pedido no Chat do app ou estima uma porção de comida que você registrou pelo Chat ou por um assistente conectado): o provedor é **operador do controlador**, que o escolhe e responde por ele perante você. Os provedores possíveis e seus países estão na seção 5.
- **Open Food Facts** (só quando o app usa IA para estimar uma porção e não acha o alimento na tabela): recebe o **nome do alimento** que você escreveu, enviado pelo servidor, sem a sua conta. Esse texto **não passa pelo filtro**: não escreva dado pessoal ao registrar comida.
- **OpenStreetMap** (só se você usar a busca de academia ou o mapa): o servidor do app consulta o serviço de busca de endereços (Nominatim) com o texto que você digitou, e o seu navegador baixa os blocos do mapa dos servidores do OpenStreetMap, que **veem o seu IP e a área mostrada**.
- **Voz** (só se você usar o microfone): a transcrição é feita pelo seu navegador, que pode mandar o áudio ao fabricante dele (por exemplo, Google ou Apple), ou pela Cloudflare, quando o app tem a transcrição própria ligada.
- **Serviço de notificação do seu aparelho** (só se você ligar lembretes).

**Chave grátis.** No nível grátis do Gemini e em modelos grátis do OpenRouter, o provedor (ou quem roda o modelo) pode **guardar e usar** o que você envia. O app avisa ao cadastrar.

**Autoridades e Justiça.** Entregamos dados quando a lei exigir, por ordem judicial ou pedido de autoridade competente, ou para nos defender num processo, **só o necessário**. Quando for permitido, avisamos você.

Não há outro serviço de terceiros no app (nem anúncio, nem medição de terceiros), e não entregamos seus dados a academia, profissional, empregador, seguradora ou plano de saúde. Se um operador novo for incluído, esta Política muda **antes**, com versão nova e novo aceite.

## 5. Para quais países os dados vão

- **Cloudflare:** seus dados **podem ser tratados fora do Brasil, inclusive nos Estados Unidos**, e em outros países onde a Cloudflare mantém centros de dados (a lista fica no [site da Cloudflare](https://www.cloudflare.com/network/) e muda com o tempo). Não afirmamos que os dados ficam no Brasil.
- **Provedores de IA (só se você conectar ou usar o Chat do app):** **Anthropic, OpenAI, Google e OpenRouter** tratam dados principalmente nos **Estados Unidos** (o OpenRouter repassa o pedido ao modelo que você escolheu, que pode ser de outra empresa); a **DeepSeek** trata dados na **China**. O local exato pode mudar: consulte a política do provedor.
- **Google (login):** Estados Unidos e outros países onde ele opera.
- **OpenStreetMap (busca de academia e mapa) e Open Food Facts (alimento):** servidores fora do Brasil.
- **Voz pelo navegador e notificações:** onde o fabricante do seu navegador opera, inclusive fora do Brasil.

Nesses países, as leis podem proteger menos que a brasileira, e autoridades de lá podem pedir acesso aos dados.

**Transferência internacional por consentimento (LGPD, art. 33, VIII).** Para usar o Myko Health, você precisa **autorizar de forma específica e destacada** a transferência dos seus dados para a **Cloudflare** (e para o **Google**, se você entrar com ele), nos países acima. O cadastro pede essa autorização **separada** dos Termos. Sem ela, **o app não consegue funcionar**, porque ele é hospedado fora do Brasil. A transferência para um **provedor de IA** é outra: só acontece se você usar um recurso de IA (seu assistente, sua chave ou o Chat do app), que é opcional, e a autorização específica para ela é pedida **antes**, na hora de ligar o recurso. Você pode retirar a autorização apagando a conta (seção 8).

## 6. Por quanto tempo guardamos

- **Enquanto a conta existir:** o cadastro, os dados de saúde e treino, as sessões, os aparelhos, o hash do IP, a marca de revisão de idade e o histórico da conversa com o Chat. Depois, eliminamos tudo como descrito na seção 8.
- **O que você apaga:** foto, vídeo ou academia fica **30 dias** na lixeira e depois é eliminado.
- **Convite não usado:** até 30 dias depois de vencer.
- **Conta sem uso por 12 meses:** pode ser apagada, **depois de um aviso com 30 dias de antecedência**, se o projeto continuar sem novidades (Termos, item 11).
- **No seu aparelho:** até você tocar em Sair, apagar a conta por ele ou limpar os dados do navegador.
- **Registros técnicos da Cloudflare:** como operadora, ela pode manter registros de acesso (como o endereço IP) para operar a rede e a segurança, pelo prazo e nos termos dela. **A regra do projeto** é não gravar dado pessoal nos registros de funcionamento do app (o log do Worker, na Cloudflare). O prazo de guarda desses registros é **a definir**.
- **Medição detalhada:** 90 dias por pessoa. Depois, ficam só totais da turma, sem grupos com menos de 5 pessoas.
- **Medição padrão:** o código do dia some quando o dia fecha (até cerca de 25 horas); ficam só os totais (pessoas e vezes), sem nada que ligue o número à sua conta. As cópias de segurança seguem a seção 8.
- **Registro do pedido de apagar** (sem nome, e-mail ou conteúdo): 90 dias, para provar que cumprimos o pedido. Isso é uma **prática do projeto**, não uma exigência de lei.
- **Registro de incidentes de segurança:** guardamos o registro de todo incidente por **5 anos**.
- **Exigência legal:** se uma obrigação legal ou ordem judicial mandar guardar algum dado, guardamos só ele, pelo tempo exigido.

<!-- [advogado] Transferência internacional: confirmar a lista de regiões da Cloudflare e se só o consentimento (art. 33, VIII) basta. Prazo do log do Worker: a definir. -->
<!-- [advogado] Prazo de 90 dias do registro do pedido: confirmar. Retenção da prova do aceite depois que a conta é apagada: ver README.md ("Perguntas para um advogado no futuro"). -->
<!-- [advogado] Bases legais do convite (art. 7º, V ou IX) e da marca de revisão de idade (art. 7º, II; ECA Digital). -->

## 7. Seus direitos

Você pode, a qualquer hora e **sem custo** (LGPD, art. 18, e os demais direitos dele): saber se tratamos seus dados e ver o que guardamos (Conta, Privacidade e dados); baixar seus dados em um arquivo aberto (JSON), inclusive os aceites (versão e hash) e a medição detalhada; corrigir seus dados na própria tela; ver com quem eles são compartilhados; apagar uma categoria (treinos, comida, dores, exames, medidas, diário, fotos e vídeos, conversas e memória da IA, academias); e desfazer o que for opcional, como a medição de uso e a IA conectada.

**Fotos e vídeos não vêm no arquivo** (só os dados deles): peça os arquivos pelo canal do titular, e respondemos em até **15 dias**.

**Retirar o consentimento.** Você pode retirar o consentimento a qualquer momento, sem custo (art. 18, IX). Como o app depende dele, retirar significa **apagar a categoria ou a conta**; o que já foi tratado antes continua válido, e o que foi apagado some como descrito na seção 8.

**Se você recusar.** Sem o consentimento para dados de saúde o app não funciona, porque é para isso que ele existe. Recusar a **medição detalhada** ou a **IA conectada** **não tira nenhuma função**.

**O que já saiu.** Apagar aqui não apaga o que você mandou para a sua própria IA ou entregou a outra pessoa: peça a quem recebeu.

**Pelo canal.** Se não consegue entrar, escreva para {{CONTATO}}, usando o e-mail do seu cadastro. Para a sua segurança pedimos uma **prova de que é você** (só o e-mail não basta). Respondemos em até **15 dias**; a espera de 7 dias da eliminação conta do dia em que recebemos o seu pedido. Se não pudermos atender na hora, dizemos o motivo.

**Representante, morte ou incapacidade.** Outra pessoa só pede por você como **representante legalmente constituído** (LGPD, art. 18, § 3º), por exemplo com procuração ou curatela. Em caso de morte, um herdeiro ou o inventariante pode pedir pelo canal que a conta seja apagada ou os dados exportados: pedimos o documento que comprove e analisamos cada caso. Família não tem acesso automático à conta.

**Reclamações.** Você pode reclamar à **ANPD** (Autoridade Nacional de Proteção de Dados) e aos órgãos de defesa do consumidor.

## 8. Apagar a conta e as cópias de segurança

**Apagar a conta.** Você confirma com Face ID e digitando "apagar". Suas sessões abertas **caem** e a conta fica **bloqueada por 7 dias**: você pode entrar de novo para baixar seus dados ou **desfazer**. Passados os 7 dias, apagamos tudo (dados, fotos e vídeos, chaves, aparelhos e passkeys) e **não há volta**. Você recebe um **código do pedido** para consultar o andamento sem precisar de conta.

**Cópias de segurança.** O banco tem uma cópia de segurança que guarda os últimos **7 dias**. Depois da eliminação, o dado some dessa cópia sozinho. No total, a eliminação da conta termina em até **15 dias** do seu pedido, inclusive cópias: **7 dias de espera + até 1 hora para executar + até 7 dias da cópia de segurança**. Esse prazo é **outro** que o de resposta ao seu pedido (também 15 dias, mas para nos manifestarmos, não para concluir a eliminação). Se for preciso restaurar o banco depois de uma falha, as exclusões já feitas são refeitas.

**O que guardamos depois.** Só o registro do pedido (um código aleatório, o tipo, as datas e contagens), **sem seu nome, e-mail ou conteúdo**, por **90 dias**, para provar que cumprimos o pedido e para você consultar; depois, só um total por mês, sem ligação com você. Se você apagar a conta, **também apagamos os registros de que você aceitou os termos**.

**Importante:** quando a conta é apagada, **não avisamos por e-mail**. Guarde o código do pedido e consulte-o em `#pedido`.

## 9. Segurança, em linguagem simples

- Você entra com **passkey (Face ID ou digital), sem senha**: não há senha para vazar.
- Os dados ficam **separados por conta**: uma pessoa não vê os dados de outra.
- A conexão é protegida (HTTPS), e ações sensíveis, como apagar a conta, **pedem o Face ID de novo**.
- **A sua parte:** proteja o aparelho e os códigos de recuperação, toque em **Sair** em aparelho de outra pessoa e avise se desconfiar de uso da sua conta.
- **Nenhuma proteção é absoluta.** Por isso o código do app é público para auditoria, e a página [Segurança](#seguranca) explica as medidas.

## 10. Incidentes

Se houver um incidente de segurança que possa causar **risco ou dano relevante** a você, avisamos a **ANPD e as pessoas atingidas em até 3 dias úteis**, dizendo o que aconteceu, quais dados foram afetados e o que fazer. O aviso vai para o e-mail do cadastro; se não der para alcançar você, fica num aviso público no app. Mantemos o registro de **todo** incidente.

## 11. Medição e cookies

Os cookies são **só necessários**: o de **sessão**, para você continuar logado, e, apenas no login com Google, um temporário de 10 minutos. A medição padrão conta quantas pessoas usam cada tela e botão, com um código do dia pseudonimizado que some em até cerca de 25 horas, e não grava grupos com menos de 5 pessoas (legítimo interesse). A detalhada é opcional. Tudo está em [Medição e cookies](#termos/medicao). **Recusar não tira nenhuma função.**

## 12. Menores de idade

O Myko Health é **só para maiores de 18 anos** e **só por convite pessoal**. Não é feito para crianças nem adolescentes (ECA Digital, Lei 15.211/2025), não tem rede social nem perfil público, e **não coletamos de propósito** dado de menor.

Se você informar menos de 18 anos nos Primeiros passos, a conta é **marcada para revisão**, guardando só essa marca, **sem a idade**, e fica **travada** até a revisão: dá para exportar e apagar. Se soubermos que uma conta é de menor de 18 anos, **suspendemos a conta e apagamos os dados**, depois de dar à pessoa ou ao responsável a chance de recebê-los. Pais e responsáveis podem escrever para o canal do titular.

## 13. Mudanças nesta Política

Cada mudança relevante gera uma **versão nova**, e você **aceita de novo** antes de continuar. O aceite de uma versão antiga não vale para o texto novo.

## 14. Histórico de versões

- **2026-12-22:** entram o convite, o ditado por voz, o Open Food Facts, o que fica no aparelho, a marca de revisão de idade, a lixeira de 30 dias, o acesso técnico do controlador, ordem legal, representante, morte e incapacidade. A IA do app passa a citar a estimativa de porção. Corrige os campos do cadastro e retira a promessa de aceite na hora de conectar uma IA.
- **2026-12-18:** a medição padrão passa a contar pessoas por dia com um código do dia pseudonimizado (até cerca de 25 horas), com base no legítimo interesse; grupos com menos de 5 pessoas nunca são gravados e telas e passos de saúde não são medidos.
- **2026-12-12:** primeira versão desta Política para o piloto.
