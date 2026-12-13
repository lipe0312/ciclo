# Medição e cookies

**Versão:** 2026-12-12 · **Situação:** Rascunho v1 — entra em vigor com L-05, L-06 e #218

## Resumo

- Só há cookies **necessários**: o de **sessão** (continuar logado) e, no login com Google, um **temporário de 10 minutos**.
- A medição **padrão** é uma **contagem agregada que não identifica ninguém** (por isso não é dado pessoal).
- A medição **detalhada** é **opcional**, ligada só se você aceitar, e é **pseudonimizada** (não é anônima). Dura **90 dias**, e retirar o aceite **apaga** os detalhes.
- **Não usamos serviço de terceiros** de medição, nem anúncio.
- **Recusar não tira nenhuma função** do app.

## 1. Cookie e armazenamento no aparelho

- **Cookie de sessão (necessário):** guarda que você está logado. Dura até **30 dias** de uso seguido e, no máximo, **180 dias** (depois você entra de novo com Face ID). Não serve para medição nem para anúncio. Como é **necessário** para o serviço que você pediu, **não depende de consentimento**.
- **Armazenamento do navegador**, item a item: a **aparência** que você escolheu (**preferência**); o **caminho de telas** para o botão Voltar, os **rascunhos** do treino em andamento e uma **cópia do próprio app** para abrir mais rápido (**necessários** ao serviço). Nada disso é enviado para medição.
- **Cookie do login com Google (necessário, só nesse login):** chamado `__Host-ciclo-g`, guarda o estado do login por **10 minutos** e depois some. Só existe se você escolher entrar com o Google.
- **Não há outro cookie.** Nenhum cookie de anúncio ou de terceiros.

## 2. Medição padrão: contagem agregada

Para saber se o app funciona, contamos **quantas vezes cada tela foi aberta no total**, sem registrar quem abriu. É uma **contagem agregada que não identifica ninguém**, e por isso **não é dado pessoal**. Ela não depende de aceite e **não coleta** peso, dor, comida, exame, foto, vídeo nem texto digitado. Como a Cloudflare hospeda o app, ela vê o endereço IP de cada acesso para operar a rede: isso é da operação dela (veja a [Política de privacidade](#privacidade)) e **não entra** na nossa contagem.

## 3. Medição detalhada: opcional

Se **você aceitar**, o app registra também: a **tela vista**, o **tempo por tela**, **toques em botões**, **onde você parou no Perfil de treino** e **contagens por pessoa**, como o último acesso, os dias ativos e o número de treinos registrados (que podem revelar dado de saúde, por isso só com o seu aceite). Regras:

- **Está desligada até você aceitar.** Nada vem marcado, e "Agora não" é tão fácil quanto "Aceitar".
- É **pseudonimizada**: os registros ficam ligados a um **código** gerado a partir da sua conta, não ao seu nome. **Isso não é anonimização**: o código identifica a sua conta e, por isso, **continua sendo dado pessoal**, e os seus direitos valem para ela.
- **Nunca** coleta peso, dor, comida, exame, mídia nem texto que você digitou. O servidor **recusa** o que não estiver numa lista fechada de eventos, e endereços de telas com número de treino ficam só como o nome da tela.
- **Dura 90 dias** por pessoa. Depois, ficam **só totais da turma**.
- **Retirar o aceite apaga na hora** os detalhes da sua conta (Conta, Privacidade e dados). Os grupos com menos de 5 pessoas **não aparecem** em separado para o controlador.
- **Não usa serviço de terceiros.** O envio é para o próprio Myko Health.

## 4. Recusar não tira função

Se você recusar a medição detalhada, **nada deixa de funcionar**. Não há "cookie wall" nem função bloqueada por causa da sua escolha.

## 5. Base legal

- Cookie de sessão, cookie do login com Google e armazenamento necessário: **necessários ao serviço** que você pediu (execução do contrato, LGPD art. 7º, V). Veja a [Política de privacidade](#privacidade).
- Preferência de aparência: guardada só no seu aparelho, a seu pedido (execução do contrato, art. 7º, V).
- Medição padrão: não trata dado pessoal.
- Medição detalhada: **consentimento** (art. 7º, I), que você pode retirar a qualquer momento.

<!-- [advogado] Base legal para contagem por pessoa (derivada de dado de saúde): docs/15 §6.5 e README, pergunta 15. -->

## 6. Histórico de versões

- **2026-12-12:** primeira versão deste texto para o piloto.
