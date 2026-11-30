# UX de uso, algoritmo em camadas e futuro (base para as próximas ondas)

> Origem: reunião de 2026-11-30. **Ainda sem issues**: as de layout e de algoritmo serão abertas em reuniões futuras a partir deste documento. O que já virou issue está na seção 6.

## 1. Ordem das fases (decidida pelo dono)

1. **Segurança** até o fim, com excelência: auditoria #177, incluindo um ataque controlado ao próprio sistema (bug hunter) no staging.
2. **LGPD e segurança jurídica** do piloto com até 50 pessoas (começa na #218).
3. **Layout e UX** (este documento, seções 2 e 3). **Em paralelo:** o **algoritmo de geração** (seção 4) e o **foco em dieta e comida**.
4. **Integrações** (seção 5): só depois do piloto publicado, como pesquisa.

O algoritmo tem prioridade mínima: entra depois da segurança e pode correr em paralelo ao layout. A fluidez (seção 2) entra junto com o layout.

## 2. Fluidez: a tela nunca parece travada

Hoje, ao tocar em "Gerar", nada aparece e parece que o app travou, mas ele está rodando. Falta movimento, aviso e tratamento de erro do lado do cliente. Princípios:

- **Todo toque responde em até 100 ms**: o botão muda de estado (desabilitado + indicador) na hora.
- **Geração com etapas visíveis:** "Gerando seu treino de hoje…", "Montando sua semana…", com as etapas reais do gerador ("lendo seu histórico", "conferindo o volume por músculo", "escolhendo exercícios"). Sem barra de progresso falsa.
- **Assíncrono e cancelável:** a geração roda fora da tela; a pessoa pode **parar** (o resultado parcial é descartado e nada é gravado) ou sair e voltar (o estado "gerando" continua).
- **Erro dito em português, com saída:** o que deu errado, se algo foi salvo e o botão de tentar de novo. Nunca só "Erro".
- **Registro (log) técnico sem dado pessoal** para o dono diagnosticar: id da operação, etapa, tempo e código do erro.
- **Formulários:** ao salvar com campo faltando, **rolar até o primeiro campo inválido**, focar nele e dizer o que falta. Vale para todas as telas.
- **Motion:** transições curtas (150 a 250 ms) e o esqueleto da tela enquanto carrega; respeitar `prefers-reduced-motion`. Os tokens vão para `docs/DESIGN.md` quando a onda de layout começar.

## 3. Tutorial de conexão da IA, com prints animados

- Uma sequência curta por caminho, com prints reais e uma animação leve montada com o próprio layout:
  - conectar ao **ChatGPT**;
  - conectar pelos **conectores do Claude**;
  - criar a chave de API no **Google AI Studio**.
- O aviso da home e do chat segue o estado real: depois de "terminei", ele vira "faça o primeiro uso" e some na primeira chamada. Essa parte barata já é a issue #217. O tutorial animado é da onda de layout.

## 4. Algoritmo de geração em camadas (saída sem IA)

Hoje o gerador (`packages/core/src/gerador.ts`, `gerarSemana`) gera treinos que o dono vê como **sem sentido**: ignora muita coisa. Ele precisa ser uma base boa **sem IA**: quase determinístico, mas mantendo um padrão. A IA revisa por cima, não substitui.

**Camadas (cada uma é um módulo puro do core, com teste):**
1. **Objetivo e prioridades** da pessoa: o que manda em todas as outras.
2. **Cadastro:** academias e aparelhos, dias e tempo disponível, nível.
3. **O que a pessoa já faz:** treino atual salvo e treinos gerados antes, inclusive os ajustados pela IA ou à mão. Repetir o que funciona e respeitar as edições manuais.
4. **Histórico:** cargas, presença, faltas, dores e volume real por músculo nas últimas semanas.
5. **Régua de volume:** séries por músculo e frequência de 2× por semana, a partir de uma média de exercícios por sessão.
6. **Escolha dos exercícios** com variação controlada: semente por semana, para dar variedade sem perder o padrão.
7. **Validação final:** nunca devolver uma semana inválida (teste de propriedade).

**Tempo:** até 1 a 2 minutos para a semana é aceitável; o treino do dia deve sair mais rápido. Isso pede a UX da seção 2: rodar assíncrono e mostrar as etapas.

**Novas perguntas no perfil:**
- "Você costuma aquecer antes de treinar?" → o gerador põe o aquecimento no começo do treino.
- "Faz cardio depois do treino?" → reserva o tempo. O cardio de verdade ainda está distante; por enquanto só a pergunta.

**Dieta e comida:** foco em paralelo ao layout. A pauta sai de outra reunião.

## 5. Futuro: integrações e monetização (pesquisa, ainda não é eixo)

Ideia do dono: subir automaticamente passos, calorias gastas no dia e qualidade do sono. Leitura inicial (`[incerto]`: confirmar na pesquisa):

| Fonte | Caminho provável | Observação |
|---|---|---|
| Apple Watch / iPhone | HealthKit: só pelo app iOS nativo **ou** um Atalho do iOS que lê o Saúde e envia para uma rota do Ciclo | O Atalho é o teste mais barato com o relógio do dono |
| Strava | API web com OAuth | Cabe no Worker atual |
| Garmin | Garmin Connect / Health API, com OAuth (pede cadastro de parceiro) | Cabe no Worker |
| Samsung e Android | Health Connect (Android, nativo) | Precisa de app ou de um intermediário |
| Relógios genéricos | Só se gravarem no Apple Saúde ou no Health Connect | Depois, mesmo caminho dos dois de cima |

Depois do piloto: uma pesquisa de integração (custo, permissões, LGPD de dado de saúde vindo de terceiro), uma prova com o Apple Watch e, junto, a pesquisa de mercado e de **monetização**.

## 6. O que já virou issue (reunião de 2026-11-30)

- #214 H-05M: liberar o MCP do staging no Cloudflare Access, só nos caminhos do MCP e do OAuth.
- #215 H-06: espelho completo (checkout, água, sono, medidas e comida, sem identidade).
- #216 H-07: espelho semanal automático no Mac, com fallback.
- #217 F-05: o aviso da IA vira "faça o primeiro uso".
- #218 L-01: direitos do titular e os estados de cada pedido.
- #177 ganhou o ataque controlado (bug hunter).
