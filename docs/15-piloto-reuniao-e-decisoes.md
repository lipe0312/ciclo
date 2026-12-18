# Piloto de demonstração: reunião, decisões e plano por fases

> **O que é este documento:** a ata da conversa de planejamento do piloto (27/11/2026). Primeiro vem a **fala do dono, na íntegra**. Depois vêm as **decisões tomadas**, o **fluxo ideal**, as **melhorias de segurança e de LGPD** que a pesquisa trouxe, o **ambiente de homologação** e o **plano por fases** com as issues.
> **Status:** ✅ **aprovado pelo dono em 27/11/2026** (só falta decidir a licença, N9). Próximo passo: planejar as primeiras issues com base nele.
> **Relação com o `14-piloto-demo-50.md`:** o 14 foi a 1ª proposta (frentes, opções e pesquisa). **Este documento vale por cima dele** onde os dois divergirem. As fontes das pesquisas estão nos dois.
> **Convenções:** **[incerto]** = fonte fraca, antiga ou não confirmada; **[advogado]** = ponto jurídico a validar com profissional; **[decisão pendente]** = o dono ainda precisa responder.
> **Sobre "skills de legislação":** não há skill jurídica instalada neste ambiente. A parte legal foi feita com pesquisa na web em fontes primárias (planalto.gov.br, ANPD, ANVISA, CONFEF, STJ) e serve como **material para um advogado revisar**, não como parecer.

---

## Parte 1 · A ideia do dono (texto original, na íntegra)

Transcrição fiel das duas falas do dono nesta conversa. Só a linha de interface "New chat", que veio colada por engano, foi removida.

### 1ª fala: as três frentes

> Quero planejar os próximos passos do projeto. O objetivo vai ser um lançamento provisório para aprovação de uma demo desse projeto. Então, tem duas frentes claras. Primeiro, a parte de segurança, rever toda essa parte que ficou aí, essa decisão de um cadastro para 50 pessoas. Eu quero fazer esse cadastro limitado para 50 pessoas, só entra quem tiver o meu link de convite. Entretanto, eu acho que talvez faça sentido sim ter o acesso por senha. Vamos discutir isso, esse trade-off, né, entre ter senha e ter só uma chave de assinatura, porque nem todo mundo tem um iPhone, né, um aparelho bom para fazer essa autenticação. Então talvez com senha, com talvez two-factor authenticator, seria talvez melhor de organizarmos. Sempre gratuito, né? Eu quero que seja 100% gratuito para mim também. Então vai ser só 50 pessoas que vão ter direito a esse uso. Vamos planejar a parte de LGPD também. Eu falei duas frentes, mas eu acredito que são 3 frentes. LGPD, a segurança para esse teste de 50 pessoas e a parte de branding e layout, que vira outra frente também. São essas 3 frentes que eu quero fechar antes de fazer um lançamento. Para a parte de segurança, eu já falei um pouco, né? Eu quero o seguinte: tenha 50 disponibilidades, sem contar com a minha, né? 50 pessoas novas, e eu posso gerar até 50 convites e as pessoas só conseguem acessar através desse convite. A gente precisa bloquear também e garantir que a gente não vai sofrer com rate limit, com pessoas tentando derrubar na malícia, tentando invadir o banco, né? Nós precisamos garantir que está com o RLS ativado, tudo bonitinho, parte de segurança, o que está subindo em variável de ambiente, não está passando, se não pode ser passado para voucher e rodar em tempo de execução, o que for necessário. Chaves de API também nunca voltam como já né? Já tem a parte de segurança. Colocar, se apoiar bastante no que a Claude oferece de graça para a gente. Claude, na verdade, né? C-L-O-U-D, Claude. E a partir disso conseguir gerar um maior resultado daquilo que eu estou tentando buscar, que é essa demo com 50 pessoas, lapidada, sem vazar informações sensíveis, sem pedir muita coisa sensível também. A pessoa só vai colocar ali informações pessoais, mas não que dê acesso a nada. Então, CPF evitar por enquanto, talvez um Gmail ali como está na conta, né? Ter o Gmail para uma senha com 2FA, ou a própria autenticação que já existe com o passkey que tem, né? Aí a gente vai planejar melhor essa parte, desenhar tudo bonitinho para eu aprovar como seria esse fluxo de usuário. Isso é uma frente. A segunda frente seria a parte de LGPD, então nós precisamos criar esse termo de consentimento, precisamos colocar uma data limite de uso também ali, talvez 3, 4 meses de uso, para a galera ali deixar esse aplicativo rodando, ganhando alguma quantidade de dados, ver quantas pessoas estão de fato usando, e eu preciso ter esse acompanhamento de cookies também, ou seja, essa parte da LGPD. Entra a parte de cookies também, para eu ver onde as pessoas estão ficando mais tempo, o que é que as pessoas estão fazendo mais. No termo de consentimento precisa ter isso também, que é uma demonstração, uma coisa de teste para aprovação, bem profissional, ou seja, precisa ter tanto termo de consentimento, como o termo do uso da demonstração, como as aceitações de cookies, a configuração de cookies, segurança do próprio usuário, RLS, como eu já falei, configurado em banco, vouchers a tempo de execução para evitar vazar, chaves de API que as pessoas tragam para esse ambiente, até porque eu acredito que talvez não passe a confiabilidade necessária para trazer a chave de API, então a gente precisaria pensar nesse caso, numa segurança máxima, até para vender essa ideia de que pode ficar tranquilo, a gente consegue, pode trazer a chave de API tranquilo, ou forçar também o uso do MCP, né? Pensar em todo o termo de consentimento completo, planejar essa issue muito bem feita, não só uma, né, como várias, vai virar uma frente. E a terceira seria um rebranding dessa marca, decidir um nome melhor, umas cores, eu queria deixar um layout também mais padronizado, foco totalmente em mobile first, mas também tem um layout interessante, uma landing page também para a pessoa dar uma olhada. Talvez isso, a landing page talvez não seja necessária agora, tá? Mas o foco é fazer esse rebranding, criar um nome, criar uma marca disso, que deixar talvez de ser ciclo, talvez possa ser ciclo, não estou falando para mudar o nome especificamente, mas mudar as cores. Olhar no meu repositório da tentativa 01 concessionária, o design que eu tenho, que eu faço assim, uma escolha de cores, de paleta. Eu queria já deixar claro que eu quero deixar um design do tipo Apple, assim, bem clean, bem levezinho, com motions bem leves e performático, assim, bem simples de acompanhar, e focar em layout, né? Ou seja, essas 3 frentes, elas se completam para eu conseguir lançar esse piloto de demonstração ali para 50 pessoas no máximo, né? Só através do meu convite. E isso aí tem que ser claro, né? Temos que botar essa autenticação do meu convite, do meu Mac, do meu e-mail principal como dono. E eu preciso ter também uma tela de acompanhamento, métricas de acompanhamento. Preciso saber quem está entrando no sistema, onde as pessoas estão mais usando o sistema, se de fato elas estão utilizando, ou se elas fizeram login, foram embora e não está sendo útil para ninguém, se alguém conseguiu utilizar MCP. E o convite vai ter um padrão também ali, né, para pessoas interessadas mesmo, pessoas que vão à academia, pessoas que vão registrar as coisas. E, obviamente, a gente precisa, a partir disso, ter uma caixinha de sugestão bem clara ali, de reportar algum bug. E isso a gente vai precisar deixar já na mensagem do convite, algo como um uso totalmente, né, tem que chegar, de alguma forma tem que chegar a mim. O que for registrar para mim no dono, talvez nesse dashboard que a gente cria, assim, bem cru assim de layout, mas precisa ser muito rico de informação, né, dessa análise de métricas, né, desses testes estatísticos e análise de dados dos 50 usuários que vão estar usando. Mas eu estou falando no máximo 50, mas eu espero que o que eu espero é que pelo menos 5 a 10 pessoas utilizem mesmo, assim, pelo menos por uma semana, para me falar o que é que elas acharam. Seria interessante também ter uma funcionalidade de importação de treino, talvez que a pessoa só copie ali os treinos dela e a IA regenere e já sobe também, porque muitas pessoas utilizam outros aplicativos de treino, então a gente precisa pensar nisso. De maneira geral, eu quero que você separe muito bem essas 3 frentes, crie um documento extremamente detalhado com tudo que eu falei, das novas 3 frentes que entram, para aí sim a gente abordar essa decisão manual que faltou, ficar mais clara e entrar as novas issues para colocar uma meta para a gente conseguir lançar esse MVP. De teste, obviamente, e o objetivo seria o lançamento para demonstração. Eu quero que você formalize muito bem todas as ideias faladas aqui, os trade-offs que eu comentei, meu objetivo real, minhas preocupações. A minha preocupação principal é com passar confiabilidade na segurança, um design clean e livre de bugs, assim, bugs de, por exemplo, faltando um botão que não faz nada, uma funcionalidade que não está de fato de pé, funcionando, coisas que não se fecham, coisas saindo da tela assim no layout. Esse tipo de bug é o que mais me importa. E uma caixinha de sugestão, pedindo sempre sugestões para pessoas, e que fique bem fácil de dar sugestão. É só colocar lá, enviar, e um dashboard de acompanhamento, como eu já falei, da onde as pessoas estão passando mais tempo, da onde elas estão mais clicando, quem está usando mais, se as pessoas conectaram a partir da chave de API, se conectaram a partir do MCP, ter esse controle, se estão usando o próprio algoritmo de geração, os feedbacks que ela deram dos bugs e tudo mais, para a gente conseguir validar de maneira geral.

> crie um doc no projeto extremamente detalhado e retorne um resumo aqui. ja faça pesquisas na web para cada ponto e a skill apple de design e esse foco em sec

> depois do documento me traga decisões que preciso tomar para formalizarmos as issues.

### 2ª fala: as respostas às decisões, o fluxo ideal e o pedido deste documento

> Vamos lá, vou responder. Vamos lá, vou responder as decisões uma por uma aqui, baseado no que eu tenho em mente agora. Gostei da geração do documento, gostei que você disparou subagents. Eu acho que nós podemos continuar assim. As pesquisas vieram mais completas. Para a fonte de layout, antes da gente definir as issues de layout, que talvez eu diria que seja a última opção, né? A última das três frentes em prioridades, ela é a última, até porque ela entra depois da gente sintetizar todas as funcionalidades que vão no MVP. Eu vou querer, para a frente de design, gerar uma decisão em HTML, que começa primeiro decidindo a paleta de cor do projeto, decidindo o branding do projeto ali, pensando em uma logo. Depois disso feito, segue para montar um documento grande em HTML com diversas opções, né? Sempre dando 3 opções de emotion, sempre dando 3 opções de botão, de movimentação, de menu, dos dashboards, dos gráficos, para ter várias opções ali, ver os trade-offs também, utilizar cada parte bonitinha ali, mas isso entra depois de que tivermos organizado. Obviamente eu posso pedir para adiantar, mas isso entra depois que, na minha cabeça, faz mais sentido entrar depois que organizarmos. Com prioridade, a segurança, para passar a auditoria para os usuários e confiabilidade. Depois, construir o LGPD baseado na segurança e no que nós definimos. E depois partir para sintetizar e melhorar o layout, deixar num padrão Apple de limpeza e de minimalismo, mantendo uma ambientação clean com algo associado a treinos. Vamos lá, D1. Como entrar, na minha opinião, faz mais sentido ser a recomendação, pesquise mais Google. Domínio próprio, eu pretendo comprar sim, mas isso entra lá já próximo dos passos de layout. Depois que eu terminar tudo, isso aí entraria a compra do domínio, então por enquanto pode ser mantido como o do Cloudflare, sem fins financeiros, né? Isso tem que deixar claro também para proteção. As vagas, exatamente isso, 50 mais eu, convite tem data de validade, né? Vence em tal período, e se não for utilizado, a vaga é devolvida. O prazo, a data de fim, ela é contada para, eu diria que igual para a turma. Ter, por exemplo, uma data de limite ali de uso, mas não é um limite que impede a pessoa de continuar utilizando o aplicativo. Nesse limite a gente precisa pensar mais, porque meu objetivo não é que as pessoas que já estão ali com tudo cadastrado sejam bloqueadas de utilizar. Não, que elas sejam meio que usuários prêmios, porque elas participaram disso. Entretanto, os termos contratuais devem ter alguma coisa que me protege caso esse projeto não vá para frente e as contas sejam apagadas. Como é que a gente vai tratar com essa questão da exclusão de dados, que a LGPD garante? Isso aí entra nas issues contratuais e de proteção de dados. No fim do prazo, como eu já discuti, esse prazo talvez seja uma ideia errônea, mas se o projeto não for para frente, ou seja, não ter o resultado esperado, eu posso manter no ar sim, e essa exportação ou a deleção de dados vai ser mediante ao pedido dos próprios usuários, ou então vai ser avisado que aquele sistema vai ficar fora do ar por tal e tal motivo. Obviamente a gente tem que ter um termo, caso o projeto não vá para frente, tem que ser esclarecido no termo de consentimento. Já para D6 é baixar por conta, manter no zero. Meu objetivo não é gastar, não. Agora a gente pode até pensar em limites para cada conta, se for necessário. Mas para D6 eu não pretendo gastar esses $5 agora, não. Não para essas 50 contas, até porque, como eu falei para você, eu acredito que eu só vou utilizar, só vão utilizar mesmo 10 a 15 pessoas, mesmo que eu consiga 50 pessoas que tiveram interesse no convite, mas acabam caindo no desuso do aplicativo. E isso 10 a 15 pessoas sendo otimistas, né? Ainda mais a funcionalidade de fotos e vídeos não é o principal do projeto, não é todo mundo que vai utilizar. Já para D7, eu acredito que a recomendação ela é suficiente, ela é boa, lapide isso. Liberada mais tela porque é segura, a gente precisa explicar isso, precisa explicar as medidas de segurança, como essa chave nunca vai ser vazada, como ela nunca vai ser utilizada por mim, né, que estou criando e administrando essas chaves, como é impossível de eu acessar essas chaves, que elas nunca tocam no front-end, que elas possuem todas essas medidas de segurança e tudo mais. O nome precisa ainda ser decidido, eu quero deixar, como eu falei, para a parte do final, isso antes da decisão de alterações no layout, né? Na parte de branding ali, quando a gente for criar a logo, a gente pensa no nome legal. A paleta de cores, como eu já falei também, vai ser neutro Apple, mas eu quero criar uma identidade visual legal também, com alguma cor predominante. A importação de treino, ela não é no aplicativo, pode ser utilizando essa IA gratuita aí, mas dá para fazer pela própria inteligência artificial, que ela cola o treino, exporta alguma planilha, algo do tipo, e nós precisamos estar aptos a receber dados e treinos de outros aplicativos, não só treino, mas como dieta também, né? Receber a dieta, esse acompanhamento calórico do que a pessoa come. E pensar talvez até em melhorar essa parte de comida depois, apesar do foco do aplicativo ser treino, mas isso parte de dieta está fora do escopo da entrega do MVP inicial. Você entra para uma versão 1.2, algo do tipo. A sugestão sem print, eu também acredito que seja. Nós precisamos também ter um filtro de dados na ingestão de documentação. Então, por exemplo, se vir CPF vazando, o nome da pessoa vazando, alguma coisa assim, dados sensíveis a gente deve cortar e não salvar isso em banco, né? Naquela parte de exames, nós devemos se atentar a isso também para evitar problemas com a LGPD. A landing page eu acho que fica para depois do que vier do MVP. Eu estou colocando um prazo assim bem grande, né? Pretendo lançar talvez ano que vem, porque nós estamos no fim do ano. Eu falo lançar o MVP mesmo, porque provavelmente ainda vai ter bastantes coisas para serem consertadas, melhoradas, e aí isso vai demandar algumas semanas. Entretanto, eu quero que tudo isso aqui que está sendo falado fique documentado. Muito bem documentadas as pesquisas e tudo mais, como já foi feito, e eu preciso que fique claro o objetivo. Para agora, absorva todo esse conhecimento passado para, aos poucos, pensar em começar a criar as issues e planejar a ordem de execução dessas issues. Naquela ordem de prioridade lá, né? Primeiro, fortalecer a segurança, essa parte de filtro também que eu falei dos documentos, eu acho que já entra na questão de segurança, fortalecer a questão das chaves de API, as decisões que foram tomadas, a questão do prazo fica de fora, só com essa questão da LGPD entra forte também, caso o sistema dê errado, né? Caso ele deixe de existir, como é que a pessoa vai apagar, ou pedir para apagar os próprios dados, e isso aí deve ficar claro também nos termos, né, que a gente tiver na jurisdição de maneira geral. E o foco também
>
> O foco também deve ser voltado a entregar algo clean, com simples acesso, ou seja, eu acho que o foco principal seria na tela do convite, cara, a tela no crie sua conta a partir desse convite. Você tem até a data limite lá da expiração, e aí a pessoa coloca lá e-mail, nome, sobrenome, idade, altura. E eu acho que só o e-mail, o nome, o sobrenome, e criar uma senha forte lá, exigindo alguns parâmetros, sei lá, da própria Cloudflare, passa aí pela camada de turnstile ou então de captcha, se for necessário. E passa por toda a validação de segurança que a gente criou também, quanto a rate limit, esse tipo de coisa deve ser revisado. Múltiplos IPs fazendo requisições também não deve ser possível, não deve ser aceito, a gente precisa ter proteção contra isso. Voucher para rodar em tempo de execução contra .env, coisas que não entram nas variáveis de ambiente, que mesmo que seja as variáveis de ambiente vaza, não quebre. Dar esse foco em segurança geral, como eu já falei, para o fluxo final ficar algo como a pessoa falou, gostei muito, eu quero fazer parte desse teste aí, me manda aí o convite. Eu mandaria o convite para a pessoa, o link para a pessoa, faria o login e automaticamente ela poderia ser redirecionada, entraria num paralelozinho que seria um tutorial de como transformar um aplicativo que é web em uma aplicação do próprio celular em um formato de JWA, né, compartilhado, sem estar publicado, nem nada do tipo, por enquanto. E aí também os primeiros passos, né, essa parte de transformar em JWA, ou então um tutorialzinho assim, bem simples, já no convite, para a pessoa tirar essa aplicação, porque ela já ia cair no browser, né, aí a pessoa tira a aplicação do browser e já compartilha ela em formato de JWA para ela virar um aplicativo. Isso deve estar bem explicado no convite e após a pessoa criar a conta, e aí a criar a conta expira o convite, obviamente, e tira uma das vagas abertas, e esse controle de vagas deve ser bem manutenível, porque se der certo, a ideia é abrir esse aplicativo, aí sim pagar esse serviço de hospedagem, mas de maneira geral, eu acredito que eu falei tudo quanto à segurança, o que está mais me preocupando, a questão da chave de API também me preocupa bastante, mas não são dados tão sensíveis assim, porque não envolve pagamento, nem nada do tipo, e o MCP quem cuida é o próprio provedor de inteligência artificial, né, da pessoa, então não me preocupa tanto.
>
> Agora, absorva todo esse contexto, estude muito bem cada parte que eu falei, ouça meu objetivo muito bem, como se nós estivéssemos em uma reunião, e crie uma documentação extremamente detalhada do que foi falado, do que foi pedido, do que eu imagino como um fluxo ideal, melhore as ideias de segurança, porque eu não sou profissional em segurança, nem nada do tipo, melhore as ideias também, pensar em utilizar skills de legislação, para fortalecer os termos de uso do nosso MVP inicial. Mantenha também a manutenabilidade, caso isso escale de alguma maneira. E planeje em etapas, cada fase, né, o que virá. Eixo de segurança, o que já pode entrar de LGPD em paralelo, o layout fica para depois que a gente tiver isso bem validado. Como nós vamos manter um sistema de teste também, né, para novas funcionalidades que entram, validar bem um sistema de homologação, talvez não deployado ainda, porque eu não tenho um domínio já próprio, mas pensar em como vai funcionar caso para não ter que testar, deployado, né, porque atualmente estou mais basicamente testando deployado, mas tem um espelho de algum banco, pode ser da minha própria conta, para a gente testar antes de subir coisas, né, tornar o sistema mais profissional mesmo, e para agora, faça outro documento, né, com as decisões tomadas, com tudo que foi documentado, se puder copiar todo o meu texto aqui para dentro da documentação comum. A ideia do cliente foi essa, a ideia do dono foi essa, a ideia de [o dono] foi essa. E depois aí sim, depois embaixo, ir destrinchando sobre o que fazer, sobre as prioridades, aí sim seria interessante. Faça esse documento bem detalhadamente.

*(Nota: os termos "voucher" = **secret** do Worker, lido em tempo de execução; "Claude" na 1ª fala = **Cloudflare**; "JWA" = **PWA**, o app da web instalado na tela de início. O nome próprio do dono foi trocado por "[o dono]" porque o repositório é público.)*

---

## Parte 2 · O que entendemos (síntese da reunião)

### 2.1 O objetivo, numa frase
Pôr no ar, **em 2027**, um **piloto de demonstração gratuito e sem fins financeiros** do app de treino, **só por convite do dono**, para **até 50 pessoas + o dono**, que **passe confiança em segurança logo no primeiro contato**, seja **limpo e sem bug de acabamento**, e gere **dados e opiniões** suficientes para decidir se o projeto vira produto.

### 2.2 Como medir o sucesso
- **Meta realista:** 10 a 15 pessoas ativas (sendo otimista); **5 a 10 usando por pelo menos 1 semana** e mandando opinião.
- **Sinais:** quem entrou e sumiu vs quem usa; quem conectou o Claude (MCP), quem pôs chave própria, quem usa só o algoritmo; sugestões e bugs recebidos.

### 2.3 O que o dono valoriza (em ordem)
1. **Segurança que dá para mostrar** ("passar a auditoria para os usuários"): não basta ser seguro, a pessoa precisa **ver** que é.
2. **Acesso simples:** a tela do convite é o centro. Poucos campos, sem pedir nada sensível (sem CPF), e um tutorial de instalar o app no celular.
3. **Zero bug de acabamento:** nenhum botão morto, nenhuma função pela metade, nada que não feche, nada saindo da tela.
4. **R$ 0:** nada de Workers Paid agora. Cotas por conta ajustadas ao plano grátis.
5. **Manutenível para escalar:** se der certo, abrir mais vagas e pagar hospedagem sem reescrever.
6. **Design por último**, decidido em HTML com opções lado a lado, depois que as funcionalidades do MVP estiverem fechadas.

### 2.4 Prioridade das frentes (decidida)
```
1º SEGURANÇA ──► 2º LGPD e termos ──► 3º DESIGN e marca ──► domínio ──► ensaio ──► lançamento (2027)
   (+ homologação     (parte já pode       (só depois do
    como base)         correr em paralelo)   MVP fechado)
```

---

## Parte 3 · Decisões tomadas

| # | Tema | Decisão do dono | Consequência no plano |
|---|---|---|---|
| **D1** | Como entrar | Seguir a recomendação (**passkey + Entrar com Google**) e **pesquisar mais o Google**. Mas, na 2ª fala, o dono descreveu o cadastro com **"criar uma senha forte"** | Pesquisa nova na seção 4.2. **N1 decidido: sem senha** (Parte 11) |
| **D2** | Domínio | Comprar **sim**, mas **perto da fase de layout**, depois de tudo pronto. Até lá, fica no `*.workers.dev`. Deixar claro que é **sem fins financeiros** | Fase 5 do plano. Atenção à migração de passkeys (4.2.4) |
| **D3** | Vagas | **50 + dono.** Convite com validade; vencido e não usado **devolve a vaga**. Controle de vagas **manutenível** para escalar | Tabela de fases/turmas com teto configurável (5.1) |
| **D4** | Prazo | Data **igual para a turma**, mas **não bloqueia o uso**: quem participou vira **usuário fundador** ("premium") | Não há corte. O prazo vira "fim da fase de testes", não "fim da conta" (6.6) |
| **D5** | Fim do projeto | Se não for para frente, o dono **pode manter no ar**; exportar e apagar **a pedido** de cada pessoa; ou **aviso prévio** de que o sistema vai sair do ar, com o motivo. Tudo **escrito nos termos** | Cláusula de descontinuação (6.6) |
| **D6** | Cotas | **Baixar por conta, R$ 0.** Fotos e vídeos não são o principal | Cotas do piloto (5.9) |
| **D7** | Medição de uso | Recomendação aceita (própria, no D1, 2 níveis). **Lapidar** | 6.5 |
| **D8** | Chave de API | **Liberada + tela "Por que é seguro"**, explicando tudo: nunca vaza, nunca volta ao navegador, o dono não usa nem acessa | 5.6, com um cuidado de honestidade na redação |
| **D9** | Nome | **Decidir no fim**, na fase de marca, junto com a logo | Fase 4 |
| **D10** | Paleta | **Neutro Apple + uma cor predominante** de identidade | Fase 4, decisão em HTML |
| **D11** | Importação | **Não é tela no app.** A pessoa usa a **própria IA** (cola o treino, manda planilha) ou a IA grátis da Cloudflare; o Ciclo precisa **receber** dados de outros apps. **Dieta/comida importada fica para a v1.2** | Ferramenta MCP de importação com prévia (7.3) |
| **D12** | Sugestão | **Sem print** | 7.1 |
| **D13** | Landing page | **Depois do MVP** | Fora do piloto |
| **D14** *(novo)* | Filtro de dado pessoal | **Cortar CPF, nome e outros identificadores** antes de salvar, sobretudo em exames | 5.5 |
| **D15** *(novo)* | Ordem | Segurança → LGPD → design → domínio → lançamento em 2027 | Parte 9 |
| **D16** *(novo)* | Design | Decisão em **HTML**: 1º paleta, marca, logo e nome; depois um **catálogo grande com 3 opções** de motion, botão, movimentação, menu, dashboards e gráficos, com trade-offs | Fase 4 (8) |
| **D17** *(novo)* | Homologação | Parar de testar em produção. Ambiente de testes com **espelho da conta do próprio dono** | Parte 8 |

---

## Parte 4 · O fluxo ideal do convidado

### 4.1 Do "quero participar" ao primeiro treino

```
1. PEDIDO          A pessoa: "gostei, quero fazer parte do teste, me manda o convite".
                   (por fora do app: WhatsApp, conversa)

2. CONVITE         Dono: Conta > Pessoas > Convidar
                   e-mail + apelido + (Face ID de novo)
                   → link de uso único, vence em 7 dias, vaga reservada
                   → contador "vagas 13 de 50"
                   → copia a MENSAGEM PRONTA (texto + link + mini-tutorial de instalar)

3. ABRE O LINK     ┌ dentro do Instagram/Facebook/TikTok? → "Abra no Safari/Chrome" + [Copiar link]
                   └ no navegador de verdade → segue

4. TELA DO         Marca + "Você foi convidado para o piloto"
   CONVITE         "Grátis · sem fins financeiros · demonstração · fase de testes até {data}"
                   "Este convite vale até {data e hora}" (contagem visível)
                   3 frases do que o app faz · selo "Por que é seguro" (link)

5. CRIE SUA CONTA  E-mail ............ (vem do convite, travado)
                   Nome .............. [        ]
                   Sobrenome ......... [        ]
                   [ ] Tenho 18 anos ou mais
                   Consentimentos separados (Termos do piloto, dados de saúde,
                   transferência internacional) + "Medição detalhada" opcional
                   Turnstile invisível
                   Como você quer entrar?
                     [ Face ID / digital ]   ← sugerido
                     [ Continuar com Google ]
                     (N1: senha forte + app autenticador, se o dono decidir)

6. CONTA CRIADA    Convite gasto, vaga ocupada (na mesma transação)
                   Códigos de recuperação (mostrados 1 vez)

7. INSTALE O APP   Tutorial curto, por aparelho (detectado):
                   iPhone: Compartilhar → Adicionar à Tela de Início → "Abrir como App Web" → Adicionar
                   Android: botão [Instalar app] (prompt do Chrome)
                   → "Abra pelo ícone novo e toque em Entrar" (1 toque: Face ID ou Google)
                   [Pular por agora] sempre visível

8. PRIMEIROS       Já existem: objetivo, foco, academia, rotina…
   PASSOS          (idade e altura entram AQUI, não no cadastro)

9. HOJE            Faixa "Piloto · Enviar sugestão" · treino do dia
```

**Por que o passo 7 pede para entrar de novo no app instalado.** No iPhone, o app da tela de início tem **cookies e armazenamento separados do Safari**. Há relatos de que o iOS 17.2+ copia os cookies uma vez ao adicionar **[incerto]**, mas não dá para contar com isso. A passkey, porém, fica no chaveiro do sistema e funciona dentro do app instalado. Então o desenho seguro é:
- criar a conta no Safari, instalar e **entrar com 1 toque** no app (passkey ou Google);
- o convite **não** precisa ser reenviado;
- o app instalado detecta `display-mode: standalone`, mostra "Bem-vindo de volta, toque para entrar" e esconde o tutorial.

No iOS 26, todo site adicionado à tela de início já abre como app web por padrão (opção "Abrir como App Web"). O retorno do login do Google dentro do app instalado no iPhone precisa de **teste de campo** **[incerto]**.

### 4.2 Senha, passkey ou Google: a pesquisa a fundo (D1 + ponto N1)

#### 4.2.1 Entrar com Google: o que a pesquisa confirmou
- **Sem dependência e sem quebrar a CSP:** usar o fluxo *authorization code* no servidor (um redirecionamento para `accounts.google.com`, sem script do Google na página). O botão One Tap/GIS exigiria liberar scripts e frames do Google na CSP. Descartado.
- **Escopos só `openid email profile`:** com isso, o app **não fica preso ao modo "Testing"** (sem limite de 100 testadores e sem expirar em 7 dias) e não precisa da verificação pesada do Google. Sem a verificação de marca, a tela do Google não mostra logo e mostra o domínio do app. Aceitável no piloto.
- **Validação:** `state`, `nonce`, PKCE (S256) e `client_secret` como secret do Worker; conferir `iss`, `aud`, `exp`, `nonce` e `email_verified`. **A conta é amarrada ao `sub`** (identificador fixo do Google), nunca ao e-mail. Na criação, o e-mail do Google tem de bater com o do convite.
- **Bloqueio em navegador de app:** o Google recusa login dentro de webview (`403 disallowed_useragent`), por isso o passo 3 do fluxo detecta e pede para abrir no navegador.
- **`workers.dev` no Google Cloud:** as fontes **divergem** sobre aceitar `*.workers.dev` como domínio autorizado e verificá-lo no Search Console **[incerto: testar na configuração]**. Com domínio próprio (fase 5) isso some.
- **Migração para domínio próprio:** manter o mesmo projeto e o mesmo client no Google, só acrescentando o redirect novo. O `sub` não muda, então nada quebra para quem entra com Google.
- **Privacidade:** o Google fica sabendo que a pessoa usa o app e quando entrou. Isso vai para a política de privacidade.

#### 4.2.2 Por que "criar uma senha forte" é o ponto fraco no plano grátis
O dono pediu senha forte no cadastro. A pesquisa mostrou um **limite técnico real**:
- Guardar senha com segurança exige um **cálculo propositalmente lento** (hash). O padrão de mercado (OWASP) é Argon2id, scrypt ou PBKDF2 com 600 mil repetições.
- O plano grátis da Cloudflare dá **10 ms de processamento** por requisição. O PBKDF2 do Workers **recusa mais de 100 mil repetições** em produção (no `wrangler dev` passa, então o teste local engana), e **100 mil já custam ~23 ms**, o que estoura o limite. O scrypt nativo levou ~14 ms num teste, também acima. Argon2 em WASM seria dependência nova e também não cabe.
- Saídas, todas com custo:
  1. **Workers Paid (US$ 5/mês)**: contraria a D6.
  2. **Hash no aparelho + HMAC com pepper no servidor** (o modelo do Bitwarden): funciona no grátis, mas o "hash" enviado vira a senha efetiva, e o próprio servidor entrega o código que faz o hash. É um desenho aceito, porém criticado, e é o caminho com mais código de segurança novo.
  3. **Hash fraco** (abaixo de 100 mil): não aceitável para dado de saúde.
- Além disso, senha + código do app autenticador **pode ser roubada por phishing**. Passkey e Google não.

#### 4.2.3 Recomendação para o ponto N1
**Sem senha própria no piloto.** O que o dono quer com a senha (que qualquer aparelho consiga entrar) já é resolvido pelo **Google**: funciona em Android barato e em PC sem leitor de digital, traz a verificação em duas etapas do próprio Google, e não guarda senha nenhuma no Ciclo. A tela continua simples: e-mail, nome, sobrenome e **um toque** em "Face ID / digital" ou "Continuar com Google".

Se o dono ainda quiser senha, ela entra **depois do domínio**, como 3º método, pela saída 2 acima, com regras do NIST: mínimo de 8 caracteres (porque o código do app autenticador será obrigatório) e no mínimo 64 aceitos; sem exigir maiúscula, número ou símbolo; checagem contra senhas vazadas pelo HIBP (só 5 caracteres do hash saem do servidor); colar e gerenciador de senhas liberados. **[decisão pendente N1]**

#### 4.2.4 Passkey, domínio e a migração
Uma passkey fica **presa ao endereço do site**. Se o piloto começar em `ciclo.<conta>.workers.dev` e depois mudar para o domínio próprio, **as passkeys criadas no endereço antigo deixam de funcionar** no novo. Existe um mecanismo novo do WebAuthn (*Related Origin Requests*) que permite ao domínio novo aceitar passkeys do antigo, mas o suporte varia por navegador **[incerto]**.

**Consequência boa:** pelo plano do dono, o domínio é comprado **antes do lançamento** (fase 5), então **os convidados já criam as passkeys no domínio definitivo**. Só as contas de teste e a do dono precisam refazer a passkey (com os códigos de recuperação ou por reset). Fica a regra: **nenhum convite real antes do domínio**.

#### 4.2.5 Recuperação de acesso
- Já existem 8 códigos de recuperação de uso único.
- Novo: depois do cadastro, sugerir **um 2º jeito de entrar** (2ª passkey, ou passkey + Google).
- Depois do domínio: **código por e-mail** como recuperação (provedor grátis, como o Resend Free com 100 por dia, que exige domínio próprio). O e-mail da Cloudflare no plano grátis só envia para endereços verificados da própria conta.
- Último recurso: o dono **reseta o acesso** (já existe) e manda um convite novo.

---

## Parte 5 · Fase 1: Segurança (o eixo principal)

O dono pediu para melhorar as ideias de segurança porque não é da área. Abaixo, cada pedido dele está **traduzido para o controle técnico** e **reforçado** com o que a pesquisa e o código mostraram.

### 5.1 Vagas e convites manuteníveis (D3)
Hoje o teto é a constante `MAX_USERS = 10` em `packages/core/src/conta.ts`. Para escalar sem reescrever:
- **Tabela de fases:** `fase` (nome, teto, início, fim da fase de testes, aberta/fechada). O teto vigente vem da fase ativa, **nunca de número fixo no código**; o core continua com uma trava máxima de segurança (ex.: 500), alterada só por PR.
- **Turma no convite:** cada convite e cada conta guardam a fase. Isso permite comparar turmas depois.
- **Vaga = conta ativa + convite pendente e não vencido.** O convite vencido, revogado ou recusado devolve a vaga sozinho, porque a contagem é feita por consulta e não por contador mutável.
- **Atomicidade mantida:** a criação da conta continua sendo o `INSERT … WHERE (contagem) < teto` no mesmo batch que gasta o convite.
- **Abrir mais vagas no futuro** vira só criar a fase seguinte, sem deploy.
- **Teste:** 51 contas cheias, a 52ª recusada; convite vencido libera vaga; duas criações simultâneas na última vaga, só uma passa.

### 5.2 Login e conta (D1)
Itens da 4.2: passkey + Google (code flow), detecção de webview, e-mail travado pelo convite, `sub` como chave, 2º método sugerido, Turnstile **obrigatório** em produção (o `predeploy` passa a recusar deploy sem as chaves dele).

### 5.3 Ataque com muitos IPs (pedido do dono)
O dono pediu: "múltiplos IPs fazendo requisições não deve ser possível". **Não dá para impedir** que um atacante use muitos IPs, mas dá para **tornar inútil** usar muitos IPs. Sem domínio, não há WAF, então tudo fica no código (o que já é o desenho do projeto):

| Camada | Como funciona | Existe? |
|---|---|---|
| Limite por IP | 5/min em login, registro, recuperação e convite; bloqueio de 15 min após 10 falhas | ✅ |
| **Limite global de falhas** | Soma as falhas de **todos os IPs**. No teto, **só passa quem resolve o Turnstile**, e o dono continua entrando | ✅ para recuperação e setup; **estender a convite e login com Google** |
| **Limite por alvo** | Contador por **convite** e por **conta** (não por IP), com espera que dobra (1 s, 2 s, 4 s… até 15 min). Bloqueio fixo vira arma contra a vítima, então usar backoff (OWASP) | **novo** |
| Turnstile | Sempre no convite; após 3 falhas no login; sempre que o limite global disparar | ✅ **obrigatório** |
| Segredos impossíveis de adivinhar | Convite de 80 bits: testar convites em massa não tem chance real, mesmo com mil IPs | ✅ |
| Mensagens iguais | Erro e tempo de resposta iguais para "convite não existe", "vencido" e "já usado"; nada diz se um e-mail tem conta | ✅ conferir nas rotas novas |
| Sem senha | Sem senha não há o que adivinhar nem lista de senhas vazadas para testar (*credential stuffing*). **É o maior ganho de segurança da decisão N1** | ✅ decidido (N1) |
| Aviso ao usuário | "Novo acesso em {aparelho}" na tela Conta (sessões e último acesso já existem) | ✅ parcial |
| Teto de custo | Free não cobra excedente; a trava global a 95% protege a cota diária | ✅ |
| Rate limit do painel / WAF | Só com domínio próprio (fase 5): 1 regra de limite + 5 regras de WAF grátis, como camada extra | fase 5 |

### 5.4 Segredos: "mesmo que vaze, não quebra" (pedido do dono)
O dono pediu que, mesmo se uma variável de ambiente vazar, o sistema não quebre. A resposta é **raio de explosão pequeno**: cada segredo protege uma coisa só, é rotacionável, e um segredo sozinho não abre nada.

| Segredo | Se vazar sozinho, o atacante… | Por que não quebra | Como trocar |
|---|---|---|---|
| `KEK_V1` (cofre de chaves) | …não tem nada: precisa também do banco (D1) | Envelope: o D1 tem só o texto cifrado; a KEK fica fora dele | `KEK_V2` + re-embrulho (ADR-0015) |
| `AUTH_PEPPER` | …só consegue recalcular o HMAC de IPs dos contadores de limite | Não protege senha nem sessão | Trocar zera só os contadores |
| `GOOGLE_CLIENT_SECRET` | …ainda precisaria de um redirect permitido e do `state`/PKCE | Redirect fixo + PKCE | Gerar outro no Google Cloud |
| `TURNSTILE_SECRET` | …conseguiria validar tokens falsos, mas ainda bate nos limites | Os limites não dependem dele | Regerar no painel |
| `ANALYTICS_SALT` | …conseguiria ligar pseudônimos de eventos a contas, se tivesse também o banco | Sozinho é inútil | Trocar (os eventos antigos ficam desligados) |
| `OWNER_SETUP_CODE` | …nada: o bootstrap fecha para sempre quando existe dono | Apagado depois do 1º acesso | — |
| Token de deploy da Cloudflare (CI) | …poderia publicar código | **Permissão mínima** (só Workers Scripts e D1 desta conta), por ambiente, com aprovação do dono para produção (8.4) | Revogar no painel |
| Sessões e tokens MCP | …não estão em variável: ficam só como hash no D1 | Hash não vira sessão | "Sair de todos" / revogar |

**Regras novas:**
- **Valores diferentes por ambiente:** local, staging e produção nunca compartilham segredo. O `.dev.vars` local tem valores de mentira, e o `predeploy` confere que o staging não usa o valor da produção.
- **Inventário de segredos** em `docs/03-seguranca.md` (esta tabela), com data de criação e de última rotação.
- **Plano "segredo vazou"** (runbook): qual trocar, em que ordem, quem avisar.
- **Rotação anual** dos que podem rodar sem dor (Turnstile, Google, pepper).

### 5.5 Filtro de dado pessoal na entrada (D14, pedido do dono)
**Achado:** hoje **não existe filtro nenhum**. O texto do exame vai do PDF (lido no aparelho) para o D1 do jeito que sai. Laudos brasileiros costumam ter nome, data de nascimento, CPF, RG, cartão do SUS (CNS), convênio, carteirinha, médico solicitante e CRM, endereço, telefone, e-mail e protocolo.

**Desenho:**
1. **Regra no core** (`packages/core/src/pii.ts`, TS puro, com teste), usada no **aparelho antes de enviar** e de novo **no Worker antes de salvar**:

   | Dado | Como detectar | Troca por |
   |---|---|---|
   | CPF | 11 dígitos, com ou sem máscara, **validando os 2 dígitos verificadores** (reduz falso positivo); recusa sequências repetidas | `[CPF removido]` |
   | Cartão SUS (CNS) | 15 dígitos começando com 1, 2, 7, 8 ou 9, **soma ponderada múltipla de 11** | `[CNS removido]` |
   | CRM | `CRM` + UF + 4 a 7 dígitos | `[CRM removido]` |
   | Telefone | padrão brasileiro com DDD e 9 opcional | `[telefone removido]` |
   | E-mail | padrão de e-mail | `[e-mail removido]` |
   | CEP | 5 + 3 dígitos | `[CEP removido]` |
   | Nome, RG, nascimento, endereço, convênio, carteirinha, médico | **pelo rótulo** na linha ("Paciente:", "Nome:", "RG", "Nasc.", "Endereço", "Convênio", "Solicitante") | a linha inteira vira `[dado pessoal removido]` |

2. **Prévia antes de salvar:** "Removemos 4 dados pessoais do seu exame (CPF, nome, telefone, médico). Confira." A pessoa vê o texto filtrado e confirma.
3. **Onde vale:** exames, sugestões, notas, texto da importação, pedidos ao Chat e memória da IA.
4. **Nada disso em log** (já é regra).
5. **Honestidade nos termos:** filtro automático **reduz** o risco, mas **não garante** anonimização. Peça à pessoa para não colar documento de identidade.
6. **Testes:** laudos fictícios com CPF válido e inválido, CNS, números de pedido com 11 dígitos (não podem virar falso CPF se o dígito não bater), nomes por rótulo.

### 5.6 Chave de API: a tela "Por que é seguro" (D8), com honestidade
A proteção técnica já é forte (ADR-0015). O dono quer dizer que "é impossível eu acessar essas chaves". **Isso precisa ser dito com precisão**, porque quem controla o servidor, em tese, poderia publicar um código diferente. Prometer "impossível" seria o tipo de exagero que destrói confiança se alguém técnico ler. A redação proposta é verdadeira **e** forte:

> **Sua chave fica trancada. Veja como.**
> 1. **Ela nunca volta para a tela.** Depois de salva, nem você nem ninguém consegue vê-la de novo pelo app, só o final (••••a1b2). Não existe botão de revelar nem rota que a devolva.
> 2. **Ela é trancada assim que chega** (criptografia AES-256, a mesma dos bancos). A chave que destranca fica **fora do banco de dados**. Quem roubasse o banco teria só texto embaralhado.
> 3. **O administrador não tem acesso.** Não existe tela, rota, relatório nem ferramenta de IA que leia chaves, nem para o dono do app. A chave só é destrancada por um instante, dentro do servidor, para chamar o provedor que você escolheu.
> 4. **Ela só vai para o provedor certo** (Anthropic, OpenAI ou Google), nunca para outro endereço.
> 5. **Você controla o gasto:** teto por dia e por mês; subir o teto só vale 24 h depois e pede Face ID; gasto anormal pausa a chave sozinho.
> 6. **O código é aberto.** Qualquer pessoa pode conferir tudo isso no GitHub, e o app mostra **qual versão do código está no ar** (5.7).
> 7. **Nossa recomendação:** crie uma chave **só para o Ciclo**, com limite de gasto no painel do provedor. Se quiser, revogue lá a qualquer momento.
> **Prefere não trazer chave?** Conecte o Claude pelo MCP (sua assinatura, nenhuma chave sai de lá) ou use o algoritmo do app, que é grátis.

**Reforço técnico que sustenta o item 6:** mostrar no app (Mais > Sobre) e em `/api/health` o **commit** publicado, com link para o GitHub. Hoje `APP_VERSION` é fixo em "0.1.0". O deploy pelo CI (8.4) injeta o SHA do commit e confere depois. Isso vende "a versão é rastreável até o código", **não** "idêntica byte a byte".

### 5.7 Auditoria visível ("passar a auditoria para os usuários")
- **Página pública "Segurança"** (fora do login, linkada no convite): as medidas em linguagem simples, como na 5.6, para login, isolamento, dados de saúde, chave de API, filtro de dados, segredos e o que fazemos em caso de incidente.
- **Versão no ar = commit** (5.6).
- **`SECURITY.md`** com como reportar falha (já existe) e um e-mail de contato.
- **Revisão de segurança antes do piloto:** `guarda-seguranca` sobre o código inteiro (não só o diff), `/security-review`, e um checklist do OWASP ASVS nível 1 nas rotas de conta, convite e chaves, com o resultado registrado em `docs/auditoria-piloto.md`.

### 5.8 "RLS" no D1 (isolamento)
O D1 é SQLite e não tem RLS. O equivalente, que **já existe**, é toda query filtrar pelo `user_id` da sessão e o teste de isolamento varrer todas as rotas e ferramentas. **Novo:**
- rodar a matriz de isolamento com **51 contas**;
- incluir as rotas novas (fases, convites, Google, feedback, eventos, importação, filtro);
- **teste do painel do dono:** nenhuma resposta contém campo de saúde de outra conta.

### 5.9 Cotas do piloto (D6)
| Recurso | Grátis | Por conta no piloto | Pior caso (51 contas) |
|---|---|---|---|
| D1, escritas/dia | 100 mil (trava a 95%) | **400** (hoje 2.000) | 20,4 mil + eventos (~2 mil) |
| R2 (fotos e vídeos) | 10 GB | **150 MB** (hoje 500) | 7,6 GB |
| Workers, req/dia | 100 mil | Conferência de versão **só com a aba visível, a cada 30 s** (hoje 8 s) | ~120 req/h por aba |

Com a expectativa real de 10 a 15 ativos, a folga é grande. As cotas ficam na **tabela de fases** (5.1), para subir quando o plano mudar.

---

## Parte 6 · Fase 2: LGPD e termos (parte em paralelo com a segurança)

> Material de pesquisa para o advogado, não parecer. Itens **[advogado]** devem ser validados antes do lançamento.

### 6.1 O enquadramento
- **A LGPD se aplica.** A exceção de pessoa física "para fins exclusivamente particulares e não econômicos" (art. 4º, I) não cobre um piloto com dados de 50 terceiros e intenção de virar produto. O dono é **controlador** e responde com o patrimônio pessoal (art. 42).
- **Dado de saúde é sensível** (art. 5º, II e art. 11). A base é **consentimento específico e destacado**.
- **Pequeno porte** (Res. CD/ANPD 2/2022): vale para pessoa física e dispensa o encarregado, **mas exige canal de contato**. Pode não valer para tratamento de alto risco, e dado sensível é um dos critérios **[advogado]**.
- **Transferência internacional** (art. 33): servidores da Cloudflare fora do Brasil. **Mecanismo escolhido: consentimento específico e em destaque (art. 33, VIII)**, nomeando operador e países. As **cláusulas-padrão da ANPD (Res. 19/2024) estão indisponíveis** para o piloto (o DPA da Cloudflare não as traz; premissa, não conferida), então não são o mecanismo. Com isso, quem recusa a transferência **não usa o app**, e o texto diz isso. **[advogado: confirmar se só o consentimento basta, ou se é preciso outro mecanismo]** (texto v1 em `docs/legal/`, #373).
- **Incidente:** comunicar ANPD e titulares em **3 dias úteis** se houver risco relevante (Res. 15/2024).
- **Marco Civil:** a guarda obrigatória de logs por 6 meses (art. 15) vale para pessoa jurídica com fins econômicos, **não para o piloto**. Se o dono guardar logs por segurança, isso vai na política. A exclusão definitiva a pedido ao fim da relação (art. 7º, X) e o foro brasileiro como alternativa obrigatória (art. 8º) **valem**.
- **CDC:** o STJ aplica o CDC a serviço gratuito quando há **remuneração indireta**. Sem cobrança nem anúncio, é fraco, mas a promessa de "usuário fundador" pode ser lida como captação de clientela **[advogado]**. **Redigir como se o CDC valesse:** cláusula de "zero responsabilidade" seria nula (arts. 25 e 51, I). Cláusulas de **ciência do risco**, "é beta", "sem SLA" e "sem promessa de resultado" são as defensáveis. Cláusulas que limitam direito vão **em destaque** e com letra legível (art. 54).
- **"Sem fins financeiros"** (pedido do dono): ajuda a afastar o art. 15 do Marco Civil e enfraquece o argumento de remuneração do CDC. **Não** tira o piloto da LGPD nem da responsabilidade civil. E tem de ser **verdade**: escreva "o piloto é gratuito e sem fins financeiros; no futuro o projeto pode virar um produto, e isso nunca muda as condições do piloto sem o seu aceite".

### 6.2 Treino e saúde: o cuidado regulatório
- **Educação Física (Lei 9.696/1998 e resoluções do CONFEF):** prescrição de exercício é tratada como atividade do profissional registrado. Há divergência na jurisprudência sobre o alcance disso **[advogado]**. **Posicionamento:** o app **organiza e sugere** treinos com base no que a própria pessoa informa. **Não prescreve, não avalia e não substitui** profissional. Nunca usar "personal", "prescrição" ou "avaliação física" na interface.
- **ANVISA (RDC 657/2022):** software de **bem-estar** (exercício, estilo de vida) fica **fora** da regra de dispositivo médico. **Risco:** o resumo de exame de sangue não pode diagnosticar, recomendar tratamento nem dizer "normal/anormal" de forma conclusiva. Ele **reorganiza e explica** valores e manda procurar o médico. Revisar o texto do `ciclo_exame_concluir` e da tela de exames **[advogado]**.
- **Aviso de saúde** (documento próprio, curto, aceito no cadastro): procure médico e profissional de Educação Física antes de começar; declaração de aptidão (PAR-Q) como **declaração da pessoa**, não triagem do app; pare e procure atendimento se sentir dor forte ou persistente, tontura ou dor no peito; gestantes, doenças crônicas e uso de medicação pedem orientação. A regra 6 do treinador já vai nessa linha.

### 6.3 Os documentos
| Documento | Cláusulas |
|---|---|
| **Termos do piloto** | Natureza de piloto/beta, grátis e sem fins financeiros · quem participa (18+, por convite) · conta e convite · o que o app faz e **não** faz (não prescreve, não diagnostica, sem promessa de resultado) · limitação de responsabilidade **ressalvados dolo, culpa grave e os direitos do consumidor** · uso aceitável (mídia só de si mesmo) · IA e chave de API da pessoa (relação direta com o provedor, custos são dela) · propriedade intelectual e uso das sugestões · **fase de testes e usuário fundador** (sem promessa que obrigue, ou com condições claras) · **descontinuação** (6.6) · exportação e exclusão · alterações nos termos (nova versão = novo aceite) · lei brasileira e foro do domicílio do usuário · contato |
| **Política de privacidade** | Controlador e canal · dados coletados **e os que não pedimos** (CPF, RG, CNS, endereço) · filtro automático de identificadores · finalidade e base legal de cada dado · operadores (Cloudflare; Google se usar o login; Anthropic/OpenAI/Google só se a pessoa conectar a IA) · países · retenção · direitos do art. 18 e como exercer (15 dias) · segurança em linguagem simples · incidentes · cookies e medição · menores · versões |
| **Aviso de saúde** | 6.2 |
| **Medição e cookies** | 6.5 |
| **Página "Segurança"** | 5.7 |

**Prova do aceite:** `user_id`, documento, versão, **hash do texto**, data e hora, em tabela própria (versão e data já existem; o hash é novo). Consentimento de saúde **separado** do aceite dos termos.

### 6.4 Consentimentos na criação da conta
| # | Item | Obrigatório? | Como revogar |
|---|---|---|---|
| 1 | Termos do piloto | Sim | Apagar a conta |
| 2 | Aviso de saúde (li e entendi) | Sim | — |
| 3 | Tratamento dos **meus dados de saúde** para organizar meu treino | Sim | Apagar a conta |
| 4 | **Transferência internacional** (Cloudflare) | Sim | Apagar a conta |
| 5 | Tenho **18 anos ou mais** | Sim | — |
| 6 | **Medição detalhada de uso** para melhorar o app | **Não** (opt-in) | Conta > Privacidade |
| 7 | Ao conectar uma IA: aviso do que vai ao provedor | Na hora de conectar | Desconectar |

Nada pré-marcado. "Agora não" no item 6 é tão fácil quanto "Aceitar".

**Provisório (#376):** enquanto o item 3 (`saude_dados`) estiver desligado no catálogo, o consentimento de saúde vai junto na caixa dos Termos ("Li e aceito os Termos do piloto, e consinto com o uso dos meus dados de saúde para montar o meu treino"), com selo do texto exibido. Ligado o item 3, a saúde volta à tela e à caixa próprias. Pendente de confirmação do advogado.

### 6.5 Medição de uso, lapidada (D7)
**Dois níveis:**
- **Padrão (sempre, informado nos termos): contagem agregada que não identifica ninguém** (quantas vezes cada tela foi aberta no total, por dia). **Sem id de pessoa**, logo **não é dado pessoal** e não depende de aceite. **Não** entram aqui o último acesso, os dias ativos, o "MCP conectado", a "chave própria" nem a **contagem de treinos por pessoa**: tudo isso tem id e, no caso dos treinos, é **derivado de dado de saúde**, então **não** é "operacional por legítimo interesse". Se o dono quiser esses números por pessoa, só como medição detalhada, **com opt-in**. **[advogado: base legal para contagem por pessoa]**
- **Detalhado (só com opt-in), pseudonimizado:** tela vista, tempo por tela (pelo `visibilitychange`), toques em botões nomeados, funil dos Primeiros passos, e os números por pessoa citados acima. Tem id (o pseudônimo), então **é dado pessoal**: nunca chamar de "anônimo" nos textos, só de "pseudonimizado".

**Regras:**
- **Allowlist no servidor:** só eventos e propriedades conhecidas; o resto → 400. Rotas sem IDs (`#treino/123` → `treino`).
- **Pseudônimo** `HMAC(ANALYTICS_SALT, user_id)` nos eventos detalhados (**continua dado pessoal**: tem chave; direitos e retenção valem para ele).
- **Barato:** o app junta e manda **1 POST por minuto ou ao sair**; o Worker faz **upsert de contadores diários** (dia × pseudônimo × tela).
- **Retenção:** 90 dias por pessoa; depois, só totais da turma.
- **Revogar o opt-in** apaga os detalhes daquela pessoa na hora.
- **Nunca** peso, dor, comida, exame, mídia ou texto digitado.
- **Sem cookie novo:** o único cookie é o de sessão (necessário). A tela "Medição e cookies" diz isso, e **recusar não tira nenhuma função** (sem cookie wall).
- **Painel do dono:** nenhum grupo com menos de 5 pessoas aparece detalhado.

### 6.6 Fase de testes, usuário fundador e encerramento (D4 + D5)
O dono não quer bloquear quem participou. O desenho:
- **Fase de testes com data** (ex.: até 31/03/2027): é o período em que o dono **mede e coleta opinião**. Ao fim, **nada é bloqueado**. A conta segue e ganha o selo **"Fundador"** (sem promessa financeira; benefícios futuros, se houver, ficam escritos quando existirem).
- **Se o projeto continuar:** novos termos (nova versão), e a pessoa aceita para seguir.
- **Se o projeto parar, o dono escolhe entre dois caminhos, ambos previstos nos termos:**
  1. **Manter no ar sem evolução:** a pessoa segue usando; exportar e apagar continuam **a qualquer momento, por conta própria** (já existe). **Contas inativas por 12 meses** são apagadas após aviso de 30 dias.
  2. **Desligar:** aviso no app (e por e-mail, se houver domínio) com **pelo menos 30 dias** de antecedência, o motivo e a data. Durante o aviso, o app fica com destaque para **"Exportar meus dados"**. Depois da data, eliminação de tudo em **até 30 dias** e dos backups em até 30 dias a mais (o Time Travel do D1 guarda 7 dias no plano grátis).
- **Sempre, em qualquer cenário:** a pessoa pode **apagar a conta na hora** (Conta > Apagar) ou pedir pelo canal do titular, com resposta em até 15 dias.
- Prazos como 30 dias são **prática de mercado**, não exigência de lei **[advogado]**.

**Texto-base da cláusula:**
> "O Ciclo é um piloto gratuito e sem fins financeiros e pode ser alterado ou encerrado a qualquer tempo. Se for encerrado, avisaremos no app com pelo menos 30 dias de antecedência, salvo risco de segurança ou ordem legal. Durante esse período, você poderá exportar seus dados. Após o encerramento, os dados pessoais serão eliminados em até 30 dias, e as cópias de segurança em até mais 30 dias. Você pode pedir a exclusão a qualquer momento, pelo app ou pelo contato [canal]."

### 6.7 O que o dono faz por fora (issue `manual`)
> **Nesta fase não há assinatura nem advogado** (decisão de 11/12, #373): os textos v1 saem em `docs/legal/`, revisados pelo `revisor-lgpd`, com redação conservadora. A lista de **perguntas para um advogado no futuro** (as 10 abaixo e mais algumas) está em `docs/legal/README.md` e **não trava nada**. Onde este documento diz "advogado" como passo antes do lançamento, leia "**quando houver advogado**".

1. Registro das operações (1 tabela: dado, finalidade, base, operador, país, retenção).
2. RIPD curto (1 a 2 páginas).
3. Canal do titular (um e-mail dedicado).
4. Plano de incidente com modelo de mensagem (3 dias úteis).
5. DPA da Cloudflare (e do Google, se usar o login) arquivado.
6. **Advogado**, com as perguntas abaixo (**quando houver**; não bloqueia o piloto: item sem assinatura nesta fase).

**Perguntas ao advogado:**
1. O CDC se aplica, dada a promessa de usuário fundador? Que redação de limitação de responsabilidade resiste?
2. Tratar dado de saúde como pessoa física ou abrir empresa antes? Que tipo e quando? (Pela pesquisa, MEI **não** pode desenvolver software **[incerto]**: ME ou SLU.)
3. O enquadramento de pequeno porte vale com dado de saúde? Precisa de encarregado ou RIPD?
4. O consentimento de saúde e de transferência internacional está bem desenhado? E as cláusulas-padrão da ANPD?
5. Sugerir e ajustar treino individual esbarra na Lei 9.696 e no CONFEF?
6. O resumo de exame foge do "bem-estar" da RDC 657/2022?
7. A cláusula de encerramento (aviso, exportação, prazo dos backups) está boa?
8. Que logs guardar e por quanto tempo?
9. Vale um seguro de responsabilidade civil?
10. Como fica a responsabilidade pelo dado que a pessoa manda à própria IA (MCP ou chave)?

---

## Parte 7 · Transversal: validar o piloto

### 7.1 Caixa de sugestão (D12)
- **Onde:** Mais, a faixa do piloto no Hoje e as telas de erro ("Contar o que aconteceu").
- **Como:** um campo de texto, o tipo (Sugestão · Bug · Elogio) e **Enviar**. O app anexa sozinho só a tela (sem IDs), a versão (commit) e o tipo e a largura do aparelho. **Sem print.** O texto passa pelo **filtro de dado pessoal** (5.5).
- **Depois:** "Recebido, obrigado!" e a lista "Minhas sugestões" com o estado.
- **Lembrete opcional** a cada 2 semanas: "O que mais ajudou? O que mais atrapalhou?"
- **Limites:** 10 por dia, 2.000 caracteres.
- **Dono:** lista com filtro e o botão "Copiar como issue".

### 7.2 Painel do dono (cru no visual, rico em dado)
Igual ao `14-piloto-demo-50.md` §7.2:
- **Seções:**
  - convites e vagas;
  - ativação (funil convite → conta → instalou o app → Primeiros passos → 1º treino → 2ª semana);
  - retenção (D1/D7/D30, quem entrou e sumiu, quem usa de verdade);
  - uso por pessoa, sem dado de saúde;
  - onde passam tempo (só opt-in);
  - como usam IA (MCP, chave, algoritmo);
  - feedback;
  - saúde do sistema (5xx, 429, cota do grátis com alerta a 70%).
- **Instalação do app:** **novo** evento "abriu como app instalado" (`display-mode: standalone`), que mede se o tutorial funcionou.
- **Estatística para amostra pequena:**
  - números absolutos sempre ao lado do percentual;
  - intervalo de Wilson;
  - teste exato de Fisher;
  - aviso "amostra pequena";
  - as regras ficam no core, com teste;
  - export em CSV.

### 7.3 Importação de treino pela IA (D11)
**Não é uma tela no app.** A pessoa usa a IA dela:
- **Pelo Claude (MCP):** "importa esse treino" + texto colado ou planilha → nova ferramenta **`ciclo_treino_importar`**:
  - sem `confirmar`: valida e devolve a **prévia**;
  - com `confirmar:<token>`: salva como **treino atual**.
  - Mesmo padrão de prévia → confirmação da comida.
  - Exercícios **só do catálogo**; o que não casar volta como "não reconhecido, escolha um".
- **Pela chave própria / Chat interno:** o mesmo caminho, usando a ferramenta pelo cérebro.
- **Sem IA:** IA grátis da Cloudflare (Workers AI) num campo simples do Chat **[opcional, se couber]**.
- **Formatos que precisam funcionar:** texto livre, planilha colada (colunas), CSV exportado do Hevy/Strong (parser determinístico no core, sem IA, **fase 2**).
- **Filtro de dado pessoal** no texto recebido; o texto bruto **não é guardado**.
- **Dieta e comida importadas: versão 1.2** (fora do MVP).

### 7.4 Mensagem do convite (com o tutorial)
> Oi, {apelido}! Estou testando o **Ciclo**, um app de treino que organiza a sua semana de academia mesmo quando ela muda, e queria você no piloto fechado (só 50 pessoas, por convite).
> É **grátis**, **sem fins financeiros** e é uma **demonstração**. O pedido: **use por pelo menos 1 semana** registrando seus treinos e me conte o que achou pelo botão **"Enviar sugestão"**. Bug, ideia, crítica, tudo ajuda.
>
> **Como entrar (2 minutos):**
> 1. Abra o link **no Safari (iPhone) ou no Chrome (Android)**, não dentro do Instagram: {link}
> 2. Crie a conta com **Face ID/digital** ou **Google**.
> 3. Instale o app na tela de início:
>    - **iPhone:** Compartilhar → Adicionar à Tela de Início → Adicionar.
>    - **Android:** toque em **Instalar app**.
> 4. Abra pelo ícone novo e toque em **Entrar**.
>
> O convite vale até **{data}** e é só seu. Segurança e privacidade, em linguagem simples: {link da página Segurança}

---

## Parte 8 · Homologação: parar de testar em produção (D17)

### 8.1 O que já existe
| Peça | O que faz |
|---|---|
| `npm run dev` / `dev:cenario` | Local com D1 próprio e cenários fictícios (`vazio`, `semi`, `dono`); recusa `--remote` |
| `npm run gate` | `check` + 6 e2e no Chrome headless; o `npm run deploy` exige |
| `scripts/predeploy.mjs` | Confere config, migrations, secrets e que o staging nunca aponta para a produção |
| `npm run staging` (#58) | Worker `ciclo-staging`, D1 e R2 próprios, faixa "AMBIENTE DE TESTES" |
| `.github/workflows/ci.yml` | Só `check` + gitleaks |
| `GET /api/account/export` | Exporta a conta (**não há import**) |

**O que falta:**
- e2e no CI;
- deploy automático no staging e produção com aprovação;
- staging fechado;
- espelho da conta do dono;
- versão = commit;
- smoke depois do deploy;
- rollback documentado.

### 8.2 Os três ambientes
| Ambiente | Onde | Dados | Quem entra |
|---|---|---|---|
| **Local** | Mac (`localhost:8791`) | Cenários fictícios | Dono e agentes |
| **Staging** | `ciclo-staging.<conta>.workers.dev` | Fictícios + **espelho da conta do dono** (8.3) | **Só o dono**, atrás do **Cloudflare Access** (grátis até 50 usuários; liga em 1 clique no Worker desde out/2025). Os testes automáticos entram com *service token* |
| **Produção** | `ciclo.<conta>.workers.dev` → domínio próprio (fase 5) | Reais | Convidados. **Nunca** atrás do Access (quebraria passkey e MCP) |

### 8.3 Espelho da conta do dono
O dono sugeriu testar com um espelho da própria conta. É lícito (o titular copiando os próprios dados), desde que **minimizado**:
- `scripts/espelho.mjs`: lê o JSON do export da conta do dono e **sanitiza**:
  - mantém números, datas, treinos, séries, cargas e semanas;
  - troca nome e e-mail por fictícios;
  - remove texto livre, exames, notas, mídia e memória da IA.
- Importa **só no staging**, por uma rota `POST /api/dev/import` que **só existe com `ENVIRONMENT=staging`**, ou por `wrangler d1 execute --env staging`. Teste garante que a produção recusa.
- O espelho é **apagado** depois de cada rodada.
- **Nunca** dados de outra pessoa.

### 8.4 O caminho de uma mudança
```
1. LOCAL      npm run dev:cenario -- semi · npm run check a cada commit · npm run gate antes do PR
2. PR         CI: check + e2e headless + gitleaks + deploy:dry   (proteção de branch: CI verde obrigatório)
3. MERGE      job "staging" automático: migrations no staging → deploy com APP_VERSION=<commit> → smoke
4. ENSAIO     dono abre o staging (Access), testa no iPhone com passkey de verdade, roda o espelho se quiser
5. PRODUÇÃO   job "production" (tag v* ou manual) com APROVAÇÃO DO DONO no GitHub:
              anota o ponto de restauração do D1 → migrations → deploy → smoke → confere o commit
6. SE QUEBRAR wrangler rollback (código, últimas 100 versões) · d1 time-travel restore (dados, até 7 dias no grátis)
```
- **Tokens da Cloudflare no CI:** um por ambiente, com permissão mínima (Workers Scripts e D1 desta conta). O de produção só é usado após a aprovação.
- **Migrações** no padrão "expandir e depois contrair": nada de `DROP` ou `RENAME` na mesma entrega do código novo. Migração aplicada nunca é editada (regra já existente).
- **Smoke:** `/api/health` (ambiente + commit), uma página estática, `/mcp` sem token → 401, `/api/state` sem sessão → 401.
- **Deploy gradual (canário):** não vale a pena para 50 pessoas. Deploy direto + rollback.
- Staging e produção dividem a mesma cota diária grátis. O cron do staging pode ficar mais espaçado.

---

## Parte 9 · Fase 4: Design e marca (depois do MVP fechado; D9, D10, D16)

O dono quer decidir o design **vendo opções**, em HTML, e só depois de as funcionalidades estarem fechadas.

### 9.1 Etapa A: identidade (1 documento HTML)
1. **Paleta:** base **neutro Apple** (fundo `#F5F5F7`/preto, superfícies brancas/grafite, texto `#1D1D1F`/`#F5F5F7`) + **3 a 5 candidatas de cor predominante**, cada uma testada em botão, progresso, gráfico, claro e escuro, com contraste medido. A cor não pode brigar com as cores de alerta e de dor.
2. **Nome:** candidatos (manter "Ciclo" é um deles) com busca no INPI (classes 9, 41 e 44) e no Registro.br **antes** de escolher.
3. **Logo:** 3 direções aplicadas no ícone do app (180 px, 512 px), na tela do convite e na barra.
4. Referência do sistema do dono (Tentativa01): mesmos nomes de token, sem gradiente decorativo, sem glassmorphism no conteúdo, sem emoji, mobile 390 px primeiro.
5. A skill `brand-identity` pode gerar esse conjunto (logo + fonte + paleta medidos e comparados lado a lado).

### 9.2 Etapa B: catálogo de componentes (1 documento HTML grande)
**3 opções lado a lado** para cada item, com prós, contras e custo de performance:
- **motion:** entrada de tela, sheet, toque, sucesso, com `prefers-reduced-motion`;
- **botões:** principal, secundário, perigo, estados;
- **movimentação** entre telas e gestos;
- **menu:** barra inferior, "Mais", topo;
- **dashboards:** Hoje, Evolução, painel do dono;
- **gráficos:** barras, linha, anel, sparkline;
- **cartões, listas e formulários;**
- **tela do convite e do cadastro** (a mais importante, segundo o dono).

### 9.3 Etapa C: aplicar
1. **Primeiro arrumar a casa:** declarar no `app.css` os tokens que o `DESIGN.md` promete e não existem (`--sp-*`, `--r-btn`, `--alvo`, `--dur-*`, `--ease`), trocar valores soltos por tokens e assumir o `system-ui` (o "Inter" nunca é carregado). Sem mudar o visual.
2. Depois, trocar os **valores** dos tokens pela escolha das etapas A e B.
3. **Caça a bugs automatizada** em todas as rotas, em 360, 390 e 1280 px, claro e escuro: botão morto, conteúdo saindo da tela, sheet que não fecha, foco, axe, regressão visual. Detalhes no `14-piloto-demo-50.md` §6.5.
4. **Varredura manual:** cada tela e ação vira "funciona", "some" ou "desabilitada com motivo". O que não está de pé sai do piloto.

**Princípios "Apple clean":**
- fonte do sistema;
- uma cor de destaque;
- hierarquia por tamanho e peso;
- grupos de cartões brancos sobre fundo cinza claro;
- motion de 150–300 ms só com transform e opacity, com saída mais rápida que entrada;
- vidro (Liquid Glass) **no máximo** na barra inferior, nunca no conteúdo;
- toques de 44 px.

---

## Parte 10 · Plano por fases e issues

### 10.1 Linha do tempo
| Fase | O quê | Pode correr junto | Sai quando |
|---|---|---|---|
| **0 · Base** | Este documento, decisões N1–N8, issues criadas | — | Dono aprova |
| **1 · Segurança + homologação** | 5.1–5.9 e a Parte 8 | Rascunho dos textos jurídicos (6.3) e papelada (6.7) | Auditoria (5.7) sem bloqueante |
| **2 · LGPD e termos** | 6.1–6.6 implementados, advogado | Transversal (7.1, 7.3) | Advogado revisou; aceite e medição no ar |
| **3 · Validação** | Painel do dono (7.2), importação (7.3) fechada, feedback | — | MVP funcional fechado (lista de funcionalidades congelada) |
| **4 · Design e marca** | Parte 9 (A → B → C) e caça a bugs | — | Catálogo aprovado, zero bug de acabamento |
| **5 · Domínio** | Comprar domínio; migrar `PUBLIC_ORIGIN`, passkeys (contas de teste), Google redirect, Turnstile hostname; ligar WAF/rate limit grátis e e-mail de recuperação | — | Tudo funcionando no domínio |
| **6 · Ensaio geral** | 3 pessoas de confiança em produção pelo fluxo completo (Parte 4) | — | Checklist de lançamento verde |
| **7 · Lançamento (2027)** | Convites em ondas (ex.: 10, depois 20, depois o resto) | Correções | — |
| **v1.2** | Importar dieta/comida, landing page, CSV do Hevy/Strong | — | — |

### 10.2 Issues
Formato de `docs/08-fluxo-de-desenvolvimento.md`; modelo de `.claude/skills/_shared/modelo-e-esforco.md`. Os IDs `S-`, `L-`, `V-`, `H-`, `C-` viram números reais na criação. **Épico:** a #148 vira o épico **"Piloto demo v0"** e aponta para este documento.

**Fase 1 · Segurança e homologação**: ✅ **issues criadas em 27/11/2026** (rótulos `piloto` + `fase-10`; épico #148)
| ID | Issue | Título | Zona | Schema | Depende de | Modelo |
|---|---|---|---|---|---|---|
| H-01 | #164 | CI completo: e2e headless no PR, deploy de staging no merge, produção com aprovação do dono, tokens por ambiente, `APP_VERSION` = commit, smoke e rollback documentado. ⛔ decisão: `database_id` injetado pelo CI (recomendado) ou no git | `ci` | — | — | opus high |
| H-02 | #167 | `manual` · Environments do GitHub (aprovação na produção), tokens mínimos, proteção da `main`, Cloudflare Access + service token no staging, ensaio de rollback | — | — | #164 | — (dono) |
| H-03 | #169 | Espelho sanitizado da conta do dono no staging (allowlist + teste do canário; rota que só existe com `ENVIRONMENT=staging`) | `worker-db` | — | #164 | opus high |
| S-01 | #165 | Fases e vagas: tabela `fase`, teto pela fase (trava 500 no core), convite pendente reserva, vencido devolve, dono não conta, rotas e cartão do dono | `conta` | ✅ | — | opus high |
| S-02 | #166 | Filtro de dado pessoal no core (CPF/CNS com dígito verificador, CRM, telefone, e-mail, CEP, rótulos até o fim do campo); prévia no exame; Worker filtra exame, caixa, notas e memória da IA; < 5 ms para 256 KB | `core-pii` | — | — | opus high |
| S-03 | #172 | Anti-abuso distribuído: limite global no convite e no Google, espera que dobra por alvo, mensagem única do convite, aviso de novo acesso para Google e recuperação | `worker-db` | ✅ provável | #165, #170 | opus high |
| S-04 | #170 | Entrar com Google (code flow + PKCE, `sub`, e-mail do convite, **nunca vincular por e-mail sozinho**), ADR-0017 | `conta` | ✅ | #165 | opus high |
| S-04M | #168 | `manual` · Cliente OAuth do Google (um por ambiente), teste do `workers.dev` e teste de campo (iPhone, app instalado, Android, webview) | — | — | (teste de campo depois da #170) | — (dono) |
| S-05 | #173 | Tela do convite + cadastro enxuto (e-mail travado, nome, sobrenome, 18+; sexo e nascimento vão para os Primeiros passos) + aviso de navegador de app + "2º jeito de entrar" | `web-entrar` | — | #165, #170, #171 | sonnet high + opus high na parte de cadastro |
| S-06 | #175 | Tutorial de instalar o app + "bem-vindo de volta, toque para entrar" no app instalado | `web-entrar` | — | #173 | sonnet high |
| S-07 | #174 | Segredos: inventário com datas, runbook "segredo vazou", `segredos-gerar.mjs` por ambiente, falha fechada com valor de dev, **`predeploy` completo** (Turnstile obrigatório em produção, KEK, Google com os dois ou nenhum, staging) | `segredos` | — | #164 | opus medium |
| S-08 | #176 | Cotas do piloto lidas da fase (400 escritas/dia, 150 MB; dono fora da cota por conta), versão a 30 s só com a aba visível, alerta de 70% para o dono | `worker-db` | ✅ (dados) | #165 | sonnet high |
| S-09 | #171 | Telas "Por que é seguro" (chave/MCP/algoritmo), página pública `#seguranca`, versão no ar = commit em Mais > Sobre, guarda de textos ("impossível", "100% seguro"…) | `web-conta` | — | #164 | sonnet high |
| S-10 | #177 | Auditoria antes do piloto: `guarda-seguranca` no código todo, `/security-review`, ASVS nível 1, isolamento com 51 contas → `docs/auditoria-piloto.md` | `docs` | — | todas acima | opus high |

**Ajustes feitos na criação das issues:**
- **H-02 ficou só `manual`.** A parte de código (smoke com service token e cron do staging) foi para a H-01, porque issue `manual` nunca é implementada por agente.
- **S-04M é nova.** Separa o que é do dono no Google (cliente OAuth e teste de campo) do código da S-04.
- **O `predeploy` tem uma dona só, a S-07.** O "Turnstile obrigatório" saiu da S-03, e o "Google com os dois ou nenhum" saiu da S-04. Isso evita duas frentes no mesmo arquivo.
- **A S-03 depende também da S-04**, porque estende o limite global ao login com Google.
- **A S-05 depende da S-09**, porque o link "Por que é seguro" da tela do convite não pode nascer morto.

**Fase 2 · LGPD e termos** (L-01 e L-02 podem começar já na fase 1)
| ID | Título | Zona | Schema | Depende de | Modelo |
|---|---|---|---|---|---|
| L-01 | `manual` · Papelada: registro das operações, RIPD, canal do titular, plano de incidente, DPAs, **reunião com advogado** (perguntas da 6.7) | — | — | — | — |
| L-02 | Textos: Termos do piloto, Política de privacidade, Aviso de saúde, Medição e cookies (rascunho → advogado → final) | `docs` + `web-legal` | — | L-01 | opus high |
| L-03 | Aceite com hash do texto, consentimentos separados (6.4), versão nova = novo aceite | `conta` | ✅ | S-05, L-02 | opus high |
| L-04 | Medição de uso nos 2 níveis (allowlist, pseudônimo, contadores diários, retenção 90 d, revogar apaga, tela "Medição e cookies") | `metricas` (nova) | ✅ | L-03 | opus high |
| L-05 | Fase de testes e fundador: faixa com a data, selo "Fundador" ao fim, política de inatividade de 12 meses com aviso, modo "encerramento" (aviso de 30 dias, destaque de exportar, eliminação pelo cron) | `conta` | ✅ | S-01, L-03 | opus high |
| L-06 | Revisão do texto de exames e da IA: não diagnosticar, sem "normal/anormal" conclusivo; sem "prescrição/personal" na interface (teste de textos) | `diario` + `web` | — | L-02 | sonnet |

**Fase 3 · Validação**
| ID | Título | Zona | Schema | Depende de | Modelo |
|---|---|---|---|---|---|
| V-01 | Caixa de sugestão (app + lista do dono), com filtro de PII | `feedback` (nova) | ✅ | S-02, L-03 | sonnet |
| V-02 | Painel do piloto do dono (agregados, mínimo de 5, Wilson/Fisher no core, CSV, evento "app instalado") | `metricas` | — | L-04, V-01 | opus high |
| V-03 | `ciclo_treino_importar` (MCP) com prévia → confirmar, só catálogo, texto e planilha colada, filtro de PII, sem guardar o bruto | `mcp` | — | S-02 | opus high |
| V-04 | Congelar a lista de funcionalidades do MVP: o que fica, o que sai do piloto (atrás de flag) | `docs` | — | V-01…V-03 | — (dono) |

**Fase 4 · Design** (detalhar em issues quando chegar)
| ID | Título |
|---|---|
| C-01 | HTML de identidade: paleta (neutro + candidatas), nome, logo |
| C-02 | HTML de catálogo: 3 opções de motion, botão, movimentação, menu, dashboards, gráficos, cartões, formulários, convite |
| C-03 | Tokens de verdade no `app.css` (sem mudar o visual) |
| C-04 | Aplicar a identidade e o catálogo escolhidos |
| C-05 | Caça a bugs automatizada (botão morto, overflow em 360/390/1280, sheets, foco, axe, visual) |
| C-06 | Varredura manual tela a tela |

**Fases 5 a 7:** D-01 domínio e migração (`manual` + código) · E-01 ensaio geral (`manual`) · checklist de lançamento (`14-piloto-demo-50.md` §9, atualizado com as fases acima).

### 10.3 Primeiras ondas (até 3 em paralelo, zonas diferentes)
| Onda | Issues | Por quê |
|---|---|---|
| 1 | **#164 H-01** (`ci`, ⛔ decisão) · **#165 S-01** (`conta`) · **#166 S-02** (`core-pii`) | Rede de testes, base de vagas e o filtro que o dono pediu. Nenhuma depende da outra |
| 2 | #169 H-03 (`worker-db`) · #170 S-04 (`conta`) · #171 S-09 (`web-conta`) | Espelho, login com Google, telas de confiança |
| 3 | #172 S-03 (`worker-db`) · #173 S-05 (`web-entrar`) · #174 S-07 (`segredos`) | Abuso, tela do convite, segredos |
| 4 | #175 S-06 (`web-entrar`) · #176 S-08 (`worker-db`) | Tutorial do app, cotas |
| 5 | #177 S-10 auditoria → fecha a fase 1 | — |
| manual em paralelo | #167 H-02 (depois da #164) · #168 S-04M (já pode começar) · L-01 (fase 2, ainda sem issue) | — |


---

## Parte 11 · Pontos que estavam em aberto: decididos em 27/11/2026

O dono **aprovou o documento inteiro** e as recomendações abaixo. Fala dele: "Concordo com a decisão e me precipitei em falar sobre senha forte […] pode dar como aprovada essa parte. […] ainda não vou abrir empresa, nós precisamos ter uma licença, algo do tipo, talvez uma patente, que algum documento que comprove que aquela ideia é nossa […] tem que ter uma proteção para mim também. Na verdade, LGPD também é uma proteção extrema para mim."

| # | Pergunta | Decisão |
|---|---|---|
| **N1** | Senha no cadastro? | ✅ **Sem senha.** Passkey + Entrar com Google (a verificação em duas etapas vem do próprio Google). Senha só se um dia fizer sentido, depois do domínio |
| **N2** | Convite real só depois do domínio? | ✅ Sim |
| **N3** | Recuperação por código no e-mail depois do domínio? | ✅ Sim, na fase 5 |
| **N4** | Abrir empresa antes do piloto? | ✅ **Não por enquanto.** O piloto roda como pessoa física; a pergunta continua na lista do advogado para o momento de virar produto |
| **N5** | O que o "fundador" ganha? | ✅ Só o selo e o reconhecimento por enquanto |
| **N6** | Apagar inativas após 12 meses, com aviso? | ✅ Sim |
| **N7** | Staging fechado só para o dono? | ✅ Sim |
| **N8** | Produção só pelo GitHub Actions, com aprovação do dono? | ✅ Sim |
| **N9** *(novo)* | Proteção da ideia e do código | ⏳ Ver 11.1. Decidir a licença **antes do lançamento** |

### 11.1 Proteção da ideia (pedido novo do dono)
O dono quer um documento que prove que a ideia é dele e o proteja de cópia. O que a lei brasileira oferece (pesquisa a confirmar com o advogado **[advogado]**):

- **Ideia não se protege; patente não serve aqui.** A Lei de Propriedade Industrial (Lei 9.279/1996, art. 10) diz que **programa de computador em si** e **métodos e ideias abstratas** não são invenção. Um app de treino, como software, quase certamente não é patenteável no Brasil.
- **O código já é protegido por direito autoral** desde que foi escrito (Lei 9.609/1998, a Lei do Software), sem precisar registrar.
- **Registro de programa de computador no INPI** (online, barato, para pessoa física): não é obrigatório, mas **prova autoria e data**. Envia-se só o **hash** do código, sem revelar o código. É o "documento que comprova que é nosso" que o dono pediu. Taxa e passo a passo: conferir no site do INPI **[incerto quanto ao valor atual]**.
- **Registro de marca no INPI** (classes 9 e 42 para software; 41 e 44 para treino e saúde): protege o **nome e a logo**, que é o que impede alguém de lançar um app igual com o mesmo nome. Entra **na fase de marca**, depois de escolher o nome (D9).
- **Prova de data no dia a dia:** o histórico do GitHub (commits com data) e estes documentos de concepção já servem de evidência complementar.

**⚠️ Ponto crítico que o dono precisa decidir: a licença MIT.** O repositório é **público com licença MIT** (`LICENSE`). A MIT **autoriza qualquer pessoa a copiar, modificar e até vender o código**, inclusive uma cópia exata, desde que mantenha o aviso de copyright. Ou seja, hoje a "cópia exata" que o dono teme é **legalmente permitida**. Opções:

| Opção | Efeito | Contra |
|---|---|---|
| (a) Manter MIT | Máxima transparência; o argumento "o código é aberto, confira" (5.6) fica intacto | Qualquer um pode copiar e lucrar |
| (b) **Licença "código visível, uso restrito"** (ex.: PolyForm Noncommercial, Business Source License) | O código continua **público para auditoria** (mantém a confiança), mas **proíbe uso comercial** sem autorização do dono | Não é "open source" no sentido estrito; precisa trocar o `LICENSE` e o `package.json` |
| (c) Repositório privado | Ninguém vê o código | Perde o argumento de auditoria pública; e as versões já publicadas sob MIT **continuam MIT** para sempre |

**Recomendação:** **(b)**, trocando a licença **antes do lançamento**, junto com o registro do programa no INPI. A mudança vale **daqui para a frente**: quem já copiou uma versão antiga sob MIT pode usar aquela versão, mas o app em evolução fica protegido. Levar a escolha exata da licença ao advogado. **[decisão pendente N9]**

**E a LGPD também protege o dono:** cumprir a LGPD (consentimento registrado, minimização, filtro de dados, plano de incidente) é a melhor defesa se algo der errado. Mostra boa-fé e reduz a responsabilidade pessoal (art. 42 e o art. 52, §1º, que considera boas práticas ao aplicar sanções).

**Issue nova (fase 2, `manual` + `docs`):** P-IP · Licença do repositório (decidir com o advogado, trocar o `LICENSE`, avisar no README) + registro do programa no INPI. O registro de marca vai para a fase 4.
---

## Parte 12 · Fontes desta rodada

(As fontes da 1ª rodada estão no `14-piloto-demo-50.md` §10.)

**Login com Google, senha e app instalado**
- Público do app e escopos básicos: https://support.google.com/cloud/answer/15549945 · verificação e domínios: https://support.google.com/cloud/answer/10311615 · https://developers.google.com/identity/protocols/oauth2/production-readiness/brand-verification
- OpenID Connect do Google: https://developers.google.com/identity/openid-connect/openid-connect
- Bloqueio em webview: https://developers.googleblog.com/upcoming-security-changes-to-googles-oauth-20-authorization-endpoint-in-embedded-webviews/
- GIS/FedCM e CSP: https://developers.google.com/identity/gsi/web/guides/fedcm-migration
- workers.dev no Google (divergente) **[incerto]**: https://github.com/sho7650/ontology-cloud/pull/3 · https://github.com/wpallstars/seoprostats/issues/50
- Teto de PBKDF2 no Workers: https://github.com/payloadcms/payload/issues/18274 · https://community.cloudflare.com/t/configure-pbkdf2-iteration-cap/848334 · CPU medida: https://nilaykabariya.blog/deploy/worker-exceeded-cpu-time-limit-error-1102
- scrypt no Workers: https://developers.cloudflare.com/workers/platform/changelog/ · https://github.com/allanclempe/useSend/pull/64
- Modelo do Bitwarden e crítica: https://bitwarden.com/help/bitwarden-security-white-paper/ · https://palant.info/2023/01/23/bitwarden-design-flaw-server-side-iterations/
- NIST SP 800-63B-4: https://pages.nist.gov/800-63-4/sp800-63b.html
- OWASP Credential Stuffing: https://cheatsheetseries.owasp.org/cheatsheets/Credential_Stuffing_Prevention_Cheat_Sheet.html · Authentication: https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html
- App web no iPhone: https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios · https://developer.apple.com/wwdc23/10120 · https://progressivewebapps.com/platforms/ios-safari/
- Instalar no Android: https://web.dev/articles/customize-install

**Jurídico (material para o advogado)**
- LGPD: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm
- CDC: https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm
- Marco Civil da Internet: https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l12965.htm
- STJ e serviço gratuito: https://www.stj.jus.br/websecstj/cgi/revista/REJ.cgi/ITA?seq=1018909&tipo=0&nreg=201000330585&SeqCgrmaSessao=&CodOrgaoJgdr=&dt=20101201&formato=PDF&salvar=false · https://informativos.trilhante.com.br/julgados/stj-resp-2161702-am
- Lei 9.696/1998: https://www.planalto.gov.br/ccivil_03/leis/l9696.htm · CONFEF Res. 73/2004: https://www.legisweb.com.br/legislacao/?id=101108 · Res. 542/2024: https://www.legisweb.com.br/legislacao/?id=463073
- ANVISA RDC 657/2022: https://anvisalegis.datalegis.net/action/ActionDatalegis.php?acao=abrirTextoAto&tipo=RDC&numeroAto=00000657&seqAto=000&valorAno=2022&orgao=RDC%2FDC%2FANVISA%2FMS&codTipo=&desItem=&desItemFim=&cod_menu=9434&cod_modulo=310&pesquisa=true · RDC 751/2022: https://lrilaw.com.br/2022/04/12/anvisa-aprova-novas-regras-de-softwares-como-dispositivos-medicos/
- Res. CD/ANPD 2/2022: https://www.legisweb.com.br/legislacao/?id=426801
- Algoritmo do CNS: https://integracao.esusaps.bridge.ufsc.tech/v211/docs/algoritmo_CNS.html

**Homologação**
- Access em 1 clique para Workers: https://developers.cloudflare.com/changelog/post/2025-10-03-one-click-access-for-workers/ · políticas reutilizáveis: https://developers.cloudflare.com/changelog/post/2025-12-03-reusable-access-policies/
- Deploy gradual e rollback: https://developers.cloudflare.com/workers/versions-and-deployments/gradual-deployments/ · https://developers.cloudflare.com/workers/versions-and-deployments/deployment-management/
- D1 Time Travel: https://developers.cloudflare.com/d1/reference/time-travel/
- GitHub Environments: https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments
- Workers + GitHub Actions: https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/ · permissões de token: https://developers.cloudflare.com/fundamentals/api/reference/permissions/
- Zero Trust grátis (terceiro): https://zerotrustcost.com/cloudflare-zero-trust-pricing
