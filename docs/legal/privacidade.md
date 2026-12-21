# Política de privacidade

**Versão:** 2026-12-18 · **Situação:** Rascunho v1 — entra em vigor com L-05, L-06 e #218

## Resumo

- Guardamos o que você informa (cadastro, treino, comida, medidas, dores, exames) **só para montar e acompanhar o seu treino**. Sem venda, sem anúncio, sem compartilhar com terceiros para outros fins.
- Esses dados são de **saúde**, e a lei os trata como **sensíveis**: só os usamos com o seu **consentimento específico**, que você pode retirar.
- Usamos a **Cloudflare**, que guarda dados **fora do Brasil**; por isso pedimos a sua autorização específica para essa transferência.
- Você pode **ver, baixar, corrigir e apagar** seus dados no app, sem custo. Pelo contato, respondemos em até **15 dias**.
- **Não pedimos** CPF, RG, cartão do SUS nem endereço. Contato: {{CONTATO}}.

## 1. Quem é o controlador e como falar com ele

O **controlador** (quem decide como seus dados são usados) é {{CONTROLADOR}}, pessoa física, responsável pelo Myko Health.

**Canal do titular** (para exercer seus direitos): {{CONTATO}}. Atendemos sem custo, em até **15 dias**.

## 2. Que dados coletamos

- **Cadastro:** nome, sobrenome, e-mail, sexo e data de nascimento.
- **Saúde e treino (dado sensível):** o seu corpo (peso, altura e o que está no item "Seu corpo", logo abaixo), medidas, dores, resultados e resumo de exames, comida e bebida, treinos e cargas, presença, humor, sono e notas que você escrever.
- **Seu corpo (parte de saúde e treino, dado sensível):** peso, altura, "como você se vê" (o tipo de corpo que você escolhe) e "onde acumula gordura". Somados, dizem algo sobre a sua saúde, por isso entram no consentimento específico de saúde (seção 3), e não só no cadastro. Peso, altura e "como você se vê" vão para o resumo de contexto que a IA que você conectar ou o Chat do app lê (seção 4); "onde acumula gordura" não vai para a IA. Sem IA, esses dados não vão para nenhum provedor de IA.
- **Fotos e vídeos:** só os que você mesmo enviar, dos seus exercícios.
- **Academias e locais de treino:** o nome e a localização que você informar.
- **Conta e segurança:** suas passkeys (chave pública, nunca sua biometria), códigos de recuperação (guardados só em forma de hash), sessões abertas, aparelhos, e um **hash do IP** (nunca o IP puro) no registro do aceite e nos limites contra abuso. O hash do IP **continua sendo dado pessoal**.
- **IA conectada (opcional):** a chave que você cadastrar, que o app guarda protegida e **nunca mostra inteira de volta**, e o histórico da conversa com o Chat do app.
- **Lembretes (opcional):** se você ligar, o endereço de notificação do seu aparelho.
- **Prova do aceite:** qual documento você aceitou, a versão, o código (hash) do texto, a data e hora e o hash do IP.

**O que não pedimos:** CPF, RG, cartão do SUS (CNS) ou o seu endereço residencial. Você não precisa informar nada disso.

**Filtro automático de identificadores.** Ao enviar um **exame**, uma **nota**, um **pedido** ou algo que vai para a **memória da IA**, o app tenta **remover** CPF, CNS, RG, CRM, telefone, e-mail, CEP, endereço, nome, data de nascimento, convênio, médico e número de protocolo. **Isso reduz o risco, mas não garante** que tudo seja removido: por isso, **não escreva identificadores** nesses campos.

## 3. Para que usamos e com qual base legal

| Dado | Para quê | Base legal (LGPD) |
|---|---|---|
| Cadastro (nome, e-mail, sexo, nascimento) | Criar e manter a conta, confirmar que você tem 18 anos ou mais, ajustar os cálculos do treino | Execução do contrato dos Termos (art. 7º, V) |
| Saúde e treino, fotos e vídeos | Montar, ajustar e acompanhar o seu treino e a sua alimentação | Consentimento específico e destacado, **em aceite separado dos Termos** (art. 11, I) |
| Academias e locais | Sugerir treino com os aparelhos que você tem | Execução do contrato (art. 7º, V) |
| Passkeys, sessões, aparelhos e hash do IP | Entrar com segurança e conter abuso | Execução do contrato (art. 7º, V) e legítimo interesse na segurança (art. 7º, IX), com registro mantido pelo controlador |
| Prova do aceite | Mostrar qual texto você aceitou e quando | Obrigação de provar o consentimento (art. 8º, § 2º) |
| Medição padrão (contagens por dia) | Saber quantas pessoas usam cada tela e botão. Durante o dia, um código da conta pseudonimizado (até cerca de 25 h) evita contar a mesma pessoa duas vezes; grupos com menos de 5 pessoas nunca são gravados; telas e passos de saúde (Comida, Corpo, Diário, dores, como você se vê) não são medidos | Legítimo interesse (art. 7º, IX), com o registro das operações: veja [Medição e cookies](#termos/medicao) |
| Medição detalhada (opcional) | Melhorar o app | Consentimento (art. 7º, I), que você pode retirar |
| IA conectada e lembretes (opcionais) | Funcionar a IA que você ligou e enviar os lembretes que você pediu | Consentimento (art. 7º, I e art. 11, I) |
| Transferência para fora do Brasil | Hospedar o app (seção 5) | Consentimento específico e destacado (art. 33, VIII) |

Não usamos seus dados para **anúncio**, **venda**, **perfil comercial** nem **decisão automatizada com efeito sobre você**. As sugestões do app **organizam e sugerem**; elas não são diagnóstico.

## 4. Com quem os dados ficam (operadores)

- **Cloudflare** (sempre): hospedagem do app, do banco de dados e dos arquivos, e a verificação contra robôs (Turnstile) quando o app a pede no login. É por ela que seus dados trafegam e ficam guardados.
- **Google** (só se você entrar com a sua conta Google): para confirmar quem você é. Recebemos só o necessário para o login (e-mail e identificador).
- **Provedor de IA, com a sua chave** (só se você cadastrar uma): Anthropic, OpenAI, Google, OpenRouter ou DeepSeek, o que você escolher. A relação é **direta entre você e ele**: o que você envia passa a ser tratado por ele, com os termos dele. O mesmo vale se você ligar o **seu próprio assistente de IA** ao app.
- **Provedor de IA, no Chat do app** (quando ele usa uma chave do controlador): o provedor é **operador do controlador**, que o escolhe e responde por ele perante você. Os provedores possíveis e seus países estão na seção 5.
- **OpenStreetMap** (só se você usar a busca de academia ou o mapa): o servidor do app consulta o serviço de busca de endereços (Nominatim) com o texto que você digitou, e o seu navegador baixa os blocos do mapa dos servidores do OpenStreetMap, que **veem o seu IP e a área mostrada**.
- **Serviço de notificação do seu aparelho** (só se você ligar lembretes).

Não há outro serviço de terceiros no app (nem anúncio, nem medição de terceiros). Se um operador novo for incluído, esta Política muda **antes**, com versão nova e novo aceite.

## 5. Para quais países os dados vão

- **Cloudflare:** seus dados **podem ser tratados fora do Brasil, inclusive nos Estados Unidos**, e em outros países onde a Cloudflare mantém centros de dados (a lista fica no [site da Cloudflare](https://www.cloudflare.com/network/) e muda com o tempo). Não afirmamos que os dados ficam no Brasil.
- **Provedores de IA (só se você conectar ou usar o Chat do app):** **Anthropic, OpenAI, Google e OpenRouter** tratam dados principalmente nos **Estados Unidos** (o OpenRouter repassa o pedido ao modelo que você escolheu, que pode ser de outra empresa); a **DeepSeek** trata dados na **China**. O local exato pode mudar: consulte a política do provedor.
- **Google (login):** Estados Unidos e outros países onde ele opera.
- **OpenStreetMap (busca de academia e mapa):** servidores fora do Brasil.

**Transferência internacional por consentimento (LGPD, art. 33, VIII).** Para usar o Myko Health, você precisa **autorizar de forma específica e destacada** a transferência dos seus dados para a **Cloudflare** (e para o **Google**, se você entrar com ele), nos países acima. O cadastro pede essa autorização **separada** dos Termos. Sem ela, **o app não consegue funcionar**, porque ele é hospedado fora do Brasil. A transferência para um **provedor de IA** é outra: ela só acontece se você conectar uma IA ou usar o Chat do app, com aviso e aceite próprios **na hora de conectar**. Você pode retirar a autorização apagando a conta (seção 8).

## 6. Por quanto tempo guardamos

- **Enquanto a conta existir:** o cadastro, os dados de saúde e treino, as sessões, os aparelhos, o hash do IP e o histórico da conversa com o Chat. Depois, eliminamos tudo como descrito na seção 8.
- **Conta sem uso por 12 meses:** pode ser apagada, **depois de um aviso com 30 dias de antecedência**, se o projeto continuar sem novidades (Termos, item 9).
- **Registros técnicos da Cloudflare:** como operadora, ela pode manter registros de acesso (como o endereço IP) para operar a rede e a segurança, pelo prazo e nos termos dela. **A regra do projeto** é não gravar dado pessoal nos registros de funcionamento do app (o log do Worker, na Cloudflare). O prazo de guarda desses registros é **a definir**.
- **Medição detalhada:** 90 dias por pessoa. Depois, ficam só totais da turma, sem grupos com menos de 5 pessoas.
- **Medição padrão:** o código do dia some quando o dia fecha (até cerca de 25 horas); ficam só os totais do dia (pessoas e vezes), sem nada que ligue o número à sua conta. As cópias de segurança seguem a seção 8.
- **Registro do pedido de apagar** (sem nome, e-mail ou conteúdo): 90 dias, para provar que cumprimos o pedido. Isso é uma **prática do projeto**, não uma exigência de lei.
- **Registro de incidentes de segurança:** guardamos o registro de todo incidente por **5 anos**.

<!-- [advogado] Transferência internacional: confirmar a lista de regiões da Cloudflare e se só o consentimento (art. 33, VIII) basta. Prazo do log do Worker: a definir. -->
<!-- [advogado] Prazo de 90 dias do registro do pedido: confirmar. Retenção da prova do aceite depois que a conta é apagada: ver README.md ("Perguntas para um advogado no futuro"). -->

## 7. Seus direitos

Você pode, a qualquer hora e **sem custo** (LGPD, art. 18, e os demais direitos dele): saber se tratamos seus dados e ver o que guardamos (Conta, Privacidade e dados); baixar tudo em um arquivo aberto (JSON); corrigir seus dados na própria tela; ver com quem eles são compartilhados; apagar uma categoria (treinos, comida, dores, exames, medidas, diário, fotos e vídeos, conversas e memória da IA, academias); e desfazer o que for opcional, como a medição de uso e a IA conectada.

**Retirar o consentimento.** Você pode retirar o consentimento a qualquer momento, sem custo (art. 18, IX). Como o app depende dele, retirar significa **apagar a categoria ou a conta**; o que já foi tratado antes continua válido, e o que foi apagado some como descrito na seção 8.

**Se você recusar.** Sem o consentimento para dados de saúde o app não funciona, porque é para isso que ele existe. Recusar a **medição detalhada** ou a **IA conectada** **não tira nenhuma função**.

**Pelo canal.** Se não consegue entrar, escreva para {{CONTATO}}, usando o e-mail do seu cadastro. Para a sua segurança pedimos uma **prova de que é você** (só o e-mail não basta). Respondemos em até **15 dias**; a espera de 7 dias da eliminação conta do dia em que recebemos o seu pedido. Se não pudermos atender na hora, dizemos o motivo. **Outra pessoa só pede por você com procuração.**

**Reclamações.** Você pode reclamar à **ANPD** (Autoridade Nacional de Proteção de Dados) e aos órgãos de defesa do consumidor.

## 8. Apagar a conta e as cópias de segurança

**Apagar a conta.** Você confirma com Face ID e digitando "apagar". A conta fica **bloqueada por 7 dias**: você ainda entra, baixa seus dados e pode **desfazer**. Passados os 7 dias, apagamos tudo (dados, fotos e vídeos, chaves, aparelhos e passkeys) e **não há volta**. Você recebe um **código do pedido** para consultar o andamento sem precisar de conta.

**Cópias de segurança.** O banco tem uma cópia de segurança que guarda os últimos **7 dias**. Depois da eliminação, o dado some dessa cópia sozinho. No total, a eliminação da conta termina em até **15 dias** do seu pedido, inclusive cópias: **7 dias de espera + até 1 hora para executar + até 7 dias da cópia de segurança**. Esse prazo é **outro** que o de resposta ao seu pedido (também 15 dias, mas para nos manifestarmos, não para concluir a eliminação).

**O que guardamos depois.** Só o registro do pedido (um código aleatório, o tipo, as datas e contagens), **sem seu nome, e-mail ou conteúdo**, por **90 dias**, para provar que cumprimos o pedido e para você consultar; depois, só um total por mês, sem ligação com você. Se você apagar a conta, **também apagamos os registros de que você aceitou os termos**.

**Importante:** quando a conta é apagada, **não avisamos por e-mail**. Guarde o código do pedido e consulte-o em `#pedido`.

## 9. Segurança, em linguagem simples

- Você entra com **passkey (Face ID ou digital), sem senha**: não há senha para vazar.
- Os dados ficam **separados por conta**: uma pessoa não vê os dados de outra.
- A conexão é protegida (HTTPS), e ações sensíveis, como apagar a conta, **pedem o Face ID de novo**.
- **Nenhuma proteção é absoluta.** Por isso o código do app é público para auditoria, e a página [Segurança](#seguranca) explica as medidas.

## 10. Incidentes

Se houver um incidente de segurança que possa causar **risco ou dano relevante** a você, avisamos a **ANPD e as pessoas atingidas em até 3 dias úteis**, dizendo o que aconteceu, quais dados foram afetados e o que fazer. Mantemos o registro de **todo** incidente.

## 11. Medição e cookies

Os cookies são **só necessários**: o de **sessão**, para você continuar logado, e, apenas no login com Google, um temporário de 10 minutos. A medição padrão conta, por dia, quantas pessoas usam cada tela e botão, com um código do dia pseudonimizado que some em até cerca de 25 horas, e não grava grupos com menos de 5 pessoas (legítimo interesse). A detalhada é opcional. Tudo está em [Medição e cookies](#termos/medicao). **Recusar não tira nenhuma função.**

## 12. Menores de idade

O Myko Health é **só para maiores de 18 anos** e **só por convite pessoal**. Não é feito para crianças nem adolescentes (ECA Digital, Lei 15.211/2025), não tem rede social nem perfil público, e **não coletamos de propósito** dado de menor. Se soubermos que uma conta é de menor de 18 anos, **suspendemos a conta e apagamos os dados**.

## 13. Mudanças nesta Política

Cada mudança relevante gera uma **versão nova**, e você **aceita de novo** antes de continuar. O aceite de uma versão antiga não vale para o texto novo.

## 14. Histórico de versões

- **2026-12-18:** a medição padrão passa a contar pessoas por dia com um código do dia pseudonimizado (até cerca de 25 horas), com base no legítimo interesse; grupos com menos de 5 pessoas nunca são gravados e telas e passos de saúde não são medidos.
- **2026-12-12:** primeira versão desta Política para o piloto.
