# P-478 · Onboarding adaptativo e Primeiros passos no layout novo

Issue #478 · fase 10 · pesquisa e planejamento (sem código) · 2026-12-13.
Convenção: toda afirmação sobre o app tem `arquivo:linha` (caminhos a partir de `apps/web/src/` quando começam com `screens/` ou `lib/`). `[a conferir]` = deduzido lendo o código, não reproduzido no app.
O "5x de conversão" do vídeo de referência é relato do vídeo sobre outro app; **não é número do Ciclo** e não entra em meta nem em copy.

## 0. Resumo (o que decide)

1. **O Ciclo já pergunta objetivo, preocupação e o que evitar.** Objetivo com "o que muda no seu treino" (`screens/primeiros-passos/index.tsx:79-97`), dor como preocupação (`index.tsx:163-173`), "Evitar" exercícios no Perfil (`screens/perfil/index.tsx:111`). Nada disso é duplicado aqui.
2. **O fluxo hoje é linear:** 12 telas fixas para todo mundo (`index.tsx:239-254`), depois de 6 telas de conta (`screens/entrar/cadastro.tsx:2-4`). Nenhuma resposta muda a tela seguinte. São 18 telas até o Hoje, e a #376 ainda acrescenta os passos do aceite.
3. **Há fricção sem retorno, e não há tela que só mostre funcionalidade.** São três casos:
   - "Como você se vê hoje?" promete ajustar "ritmo e alerta de cintura" (`index.tsx:247`), mas `bodyType` só vira texto do contexto do Chat (`packages/core/src/perfil.ts:338`). Esse texto está no ar hoje e é bloqueante (§7): a correção sai já, pela **#485**, sem esperar o redesign.
   - As 2 telas de IA vêm antes do primeiro valor, e "Configurar agora" provavelmente volta para o próprio passo. O passo leva a `#perfil/ia` (`screens/primeiros-passos/ia.tsx:30`), e o Perfil fica bloqueado até o fim (`app.tsx:89,93`; `packages/core/src/navegacao.ts:36-39`) `[a conferir]`.
   - Quem treina só em casa recebe "halteres, elástico e barra fixa" sem ter sido perguntado (`lib/store/index.ts:25`, `index.tsx:126-133`). O seletor do que a pessoa tem só aparece quando não há lugar nenhum cadastrado (`index.tsx:149`).
4. **Proposta:** a pessoa vê 8 a 10 telas no total, numa conta só (abertura + perguntas + resultado). Antes eram 12 perguntas. O caminho é este:
   - **5 universais:** objetivo, onde, rotina, experiência e dor.
   - **2 ramificações:** músculos, só quando o objetivo tem sugestão; "o que você tem em casa", só quando marcou Casa.
   - **4 postergáveis:** corpo opcional; "como você se vê", IA e comida saem do caminho até "Gerar".
   - **1 abertura** de acolhimento e **1 resultado** que devolve o que a pessoa disse em forma de efeito no treino, sem promessa.
5. **Ordem de execução, 5 issues novas** (a #485 veio da revisão LGPD):
   0. **#485**, troca já o texto que promete ajuste inexistente (bloqueante LGPD, no ar hoje);
   1. **#480**, core do caminho (pode rodar já);
   2. **#481**, Primeiros passos adaptativos, depois da #433;
   3. **#482**, próximos passos no Hoje, depois da #431;
   4. **#483**, funil agregado, depois da #377 e da #378.

   Nenhuma duplica a #433: ela entrega a casca e os componentes, e as novas mudam a estrutura em cima disso.

## 1. Mapa do fluxo atual

```
CONTA (zona web-entrar, #433 partes 1-2, #376 aceite)                 PRIMEIROS PASSOS (#433 parte 3)
/#convite/<c> → [1 Convite] → [2 Conta+aceite+18+ +Face ID] → [3 Códigos]   app.tsx:89 gate: tudo → #primeiros-passos
   cadastro.tsx:147     cadastro.tsx:183-212       cadastro.tsx:223          [1 Objetivo]→[2 Músculos]→[3 Experiência]→[4 Rotina]
→ [4 Tema "Passo 2 de 3"] → [5 2º jeito] → [6 Instalar*] → #hoje          →[5 Onde]→[6 Dores]→[7 Corpo]→[8 Como você se vê]
   tema.tsx:36-53          segundo-jeito.tsx:30  instalar.tsx (*se não     →[9 Comida]→[10 Qual IA]→[11 Como usa]→[12 Resumo/Gerar]
   (barra "Passo 1 de 3" cadastro.tsx:142)        instalado)               contador "N de 12" (index.tsx:318), não "Passo 3 de 3"
```

| # | Tela (id) | Pergunta | Grava | Quem usa depois | Trava? |
|---|---|---|---|---|---|
| 1 | objetivo | 10 objetivos + foco em texto (≤140) | `goal` (id, frase, metas, `since` no retorno) `index.tsx:71-77`, `objetivos.ts:53-56` | volume, cardio e proteína do método (`packages/core/src/contexto-metodo.ts:154-166`), frase do plano (`perfil.ts:362`) | sim (`index.tsx:315`) |
| 2 | musculos | até 5 grupos; "Usar sugestão" do objetivo | `subPriorities` (`perfil.ts:481`) | prioridades do treino (`packages/core/src/treino-atual.ts:154`, `perfil.ts:316`) | não |
| 3 | experiencia | 4 níveis | `level` | séries e nível do gerador (`packages/core/src/semana-gerador.ts:18,44`; `treino-atual.ts:155,173`) | não, mas falta para gerar (`perfil.ts:503`) |
| 4 | rotina | dias + 45/60/75/90 min | `daysUsual`, `daysTarget`, `minutes` (`index.tsx:113-122`) | semana flexível (`perfil.ts:316`; `contexto.ts:131`); `daysLeft` no fim (`index.tsx:272`) | sim |
| 5 | onde | Academia / Casa (os dois) | `places` + academias padrão e `dayGym` (`index.tsx:126-143`) | academia do dia (`packages/core/src/mcp.ts:125-129`), aparelhos do gerador | sim |
| 6 | dores | "Nenhuma dor" ou articulações + leve/média/forte | linha em `/api/pains` (`index.tsx:157-161`; `apps/worker/src/api.ts:591`) | gerador (`packages/core/src/gerador.ts:132,273`), Mapa de dores (`screens/corpo/index.tsx:69`) | não |
| 7 | corpo | sexo, idade, altura, peso | `sex age heightCm weightKg` (`perfil.ts:485`) | sexo: volume e repetições (`gerador.ts:74-90`); peso: proteína (`contexto-metodo.ts:162`); idade e altura: só texto do Chat e completude (`perfil.ts:338,385`). O subtítulo do passo ("Calibra o ritmo de ganho e as metas", `index.tsx:246`) promete mais do que isso: a #485 troca por "Idade e altura vão para o resumo que a sua IA lê" | não |
| 8 | comovoce | 8 tipos de corpo | `bodyType` | **só texto do Chat** (`perfil.ts:338`) | não |
| 9 | comida | Nada / Leve / Detalhado | `diet.mode` | rótulo da Comida (`screens/comida/index.tsx:18`), texto do Chat (`perfil.ts:339`) | não |
| 10-11 | ia, iaacesso | qual IA e como usa | `ia` (`ia.tsx:11-14`) | Perfil → Sua IA | não |
| 12 | resumo | prévia do 1º treino + "Gerar" | perfil completo, academias, treino de hoje, `onboarding=concluido` (`index.tsx:262-287`; `api.ts:103-106`) | Hoje (`screens/hoje/index.tsx:97`) | valida (`perfil.ts:510`) |

**O que o worker guarda:**
- **Conta:** nome e sobrenome, mais as linhas de `consent` de termos, privacidade e `maior18` (`packages/core/src/cadastro.ts:136-142`). O re-aceite vai por `POST /api/account/consent` (`apps/worker/src/auth-conta.ts:1240`).
- **Perfil:** `PATCH /api/profile` com mescla (`api.ts:179-180`).
- **Fim:** `user.onboarding_done_at` (`api.ts:103-106`). O MCP também conclui (`apps/worker/src/mcp.ts:103`).

O **check-in** não lê nada dos Primeiros passos: o peso dele é próprio (`screens/diario/checkin.tsx:24,38`).

**Voltar, pular e retomar já existem e funcionam:**
- **Rascunho:** fica no aparelho e no servidor a cada toque (`index.tsx:39-62`). O passo atual fica em `ciclo:pp` (`index.tsx:27-30,307`).
- **Navegação:** "Voltar", "Pular etapa" e "Pular por agora" (`index.tsx:317-331`). "Pular por agora" marca `checkup: "pulado"` (`index.tsx:290-298`).
- **Hoje:** traz "Continuar de onde parei" (`screens/hoje/index.tsx:51-58`), a faixa "Complete para aprofundar" (`lib/faixa-checkup/index.tsx:18-29`) e o começo vazio (`screens/hoje/index.tsx:40-46`).

**Onde a pessoa se perde:**
- **Contador que reinicia:** "Passo 1 de 3", depois "Passo 2 de 3", depois "1 de 12".
- **Experiência:** sem ela, só se descobre na hora de gerar (`index.tsx:315` não a trava).
- **Botão desabilitado:** em objetivo, rotina e onde ele explica embaixo (`index.tsx:331`), o contrário do que pede P9.
- **Objetivos demais:** 10 num grupo só (L2 Miller: ≤ 7).
- **Laço da IA:** descrito no §0.3.

## 2. Classificação das perguntas

| Pergunta | Classe | Por quê (o que alimenta) |
|---|---|---|
| Objetivo (+ foco) | **universal, obrigatória** | método inteiro; trava "Gerar" (`perfil.ts:502`) |
| Onde | **universal, obrigatória** | aparelhos e academia do dia; trava (`perfil.ts:506`). Vem cedo porque decide uma ramificação |
| Rotina (dias + duração) | **universal, obrigatória** | semana flexível; trava (`perfil.ts:504-505`) |
| Experiência | **universal, obrigatória** | volume; trava (`perfil.ts:503`). Passa a travar o Continuar como as outras |
| Dor | **universal, 1 toque** ("Nenhuma") | a preocupação; alimenta gerador e Mapa de dores |
| Músculos | **adaptativa** | entra só se `goalPreset(objetivo)` não é vazio (`perfil.ts:89-102`; vazio em `constancia` e `retorno`). Abre com a sugestão do objetivo para confirmar ou ajustar |
| O que você tem em casa | **adaptativa** | entra quando `places` inclui casa; nada marcado = peso corporal (`screens/perfil/equipamentos.tsx:1-3`). Corrige o halter assumido |
| Intensidade da dor | **adaptativa, na mesma tela** | só aparece para a região marcada (já é assim, `index.tsx:170-172`) |
| Corpo | **postergável, opcional no caminho** | sexo e peso mudam número; idade e altura não. Fica com "Pular etapa" e texto honesto |
| Como você se vê | **sai do caminho** | não calcula nada; o texto promete o que não faz (LGPD art. 9º, §1º, ver §7). A revisão LGPD prefere que **saia do app**, apagando o `bodyType` já gravado. Se ficar no Perfil, a Política precisa de versão nova (decisão do dono, #481) |
| Comida | **sai do caminho** | só rótulo e contexto; perguntar no 1º uso, pelo cartão do Hoje (§5) |
| Qual IA e como usa | **sai do caminho** | configuração, não valor; o "Configurar agora" não funciona antes do fim. Volta como próximo passo no Hoje |

Regras para não criar caminho morto:
- Toda ramificação é decidida por uma resposta anterior **e** o core recalcula o caminho a cada mudança. Exemplo: desmarcou Casa → a tela de casa some; voltar nunca cai numa tela que saiu.
- Toda tela que saiu do caminho continua no Perfil. `PASSOS_PP` e `patchDoPasso` seguem aceitando os ids antigos, porque Perfil e MCP usam (`perfil.ts:464-490`).
- Link velho `#primeiros-passos/<número>` cai no passo de mesmo id. Isso vale para "Faltando" (`index.tsx:220`), `passoParaMontarTreino` (`packages/core/src/comeco.ts:7-10`) e o Hoje (`screens/hoje/index.tsx:52`).

## 3. Fluxo proposto por caminho

```
ABERTURA "Passo 3 de 3" (só conta nova) → universais e ramificações → RESULTADO → GERANDO (etapas reais) → HOJE
Caminho A · braços e ombros, academia, sem dor (9 telas, ~1 min 40 s)
 [0 Abertura]→[1 Objetivo: Braços e ombros]→[2 Músculos: confirmar sugestão]→[3 Onde: Academia]→[4 Rotina]
 →[5 Experiência]→[6 Dor: Nenhuma]→[7 Corpo (pular ok)]→[8 Resultado + Gerar]
Caminho B · tem dor no ombro (9 telas; a intensidade abre na própria tela 6)
 ... [6 Dor: Ombro → leve | média | forte] ─ forte → aviso "profissional" na mesma tela (já existe, index.tsx:172)
 Resultado (eco neutro): "Ombro → registrado no seu Mapa de dores; dor forte pede um profissional"
Caminho C · sem academia, constância (9 telas; sem Músculos, com Casa)
 [0]→[1 Objetivo: Constância]→(Músculos pulado: sem sugestão)→[3 Onde: Casa]→[3b O que você tem em casa: nada]
 →[4 Rotina]→[5 Experiência]→[6 Dor]→[7 Corpo]→[8 Resultado: "treino com o peso do corpo"]
Mais longo: objetivo com sugestão + Casa = 10 telas. Mais curto: sem sugestão + só academia = 8 telas.
```

## 4. Orçamento de fricção

| Medida | Hoje | Teto proposto | Como |
|---|---|---|---|
| Telas da conta | 6 (+ passos da #376) | não muda aqui | #433/#376; acolhimento **não** vira tela extra na conta |
| Telas dos Primeiros passos | 12 fixas | **8 a 10** (abertura + resultado incluídos) | caminho do core |
| Tempo até "Gerar" | "~10 telas, ≤ 2 min" (`index.tsx:1`) | **mediana ≤ 2 min**; ~10 s por toque, 20 s no objetivo e no corpo | medido no e2e com relógio, não em pessoa |
| Decisões por tela | 1 a 4 | 1 (rotina e corpo: 2 campos curtos) | L2/Hick |
| Progresso | reinicia ("1 de 12") | "Passo 3 de 3" fixo + "pergunta N de M", em que M só muda até a tela Onde | P5 |
| Voltar / pular / retomar | existem | mantêm-se; "Pular etapa" visível; desabilitado explica (P9) | §1 |

Por que **não** subir para 20+ telas como no vídeo: o Ciclo não vende nada no fim (piloto por convite, sem preço). O "momento de consciência" aqui é o resultado (o que muda no seu treino), e cada tela a mais é uma pergunta de saúde a mais (minimização, LGPD art. 6º, III).

## 5. Acolhimento, resultado e primeiros passos depois

- **Abertura (nova, só conta nova):** o que vai acontecer, quanto leva, que dá para pausar. Absorve as notas de "Preenchido pelo Chat" e "instalar" que hoje ficam no passo 0 (`index.tsx:322-323`).
- **Eco do objetivo:** já existe ("O que muda no seu treino", `index.tsx:84`, texto de `objetivos.ts:15-35`). Mantém-se: descreve o que o app faz, não o resultado no corpo.
- **Resultado:**
  - até 3 linhas "você disse → o treino faz", geradas no core a partir das respostas, sem número de meta;
  - a prévia do 1º treino (hoje: `index.tsx:229-233`);
  - "Gerar minha semana".
- **Gerando:**
  - **Etapas reais**, ligadas a cada `await` do `concluir` (`index.tsx:277-283`): salvando suas respostas → seus lugares → treino de hoje → sua semana.
  - **Sem barra falsa.** Se a D-02 (#382, tela "Gerando seu treino") fechar um estilo, segue ele.
- **Depois (Hoje):**
  - **Cartão de boas-vindas** (`screens/hoje/inicio.tsx:25-30`): vira "Seus próximos passos", com **no máximo 3 itens que dependem das respostas**. Os itens possíveis são "Conectar a sua IA" (se não respondeu), "Conferir os aparelhos da academia" (se ficou o padrão), "Como quer registrar a comida?" (se `diet.mode` vazio, numa sheet com as 3 opções de `lib/perfil-dados.ts:12`) e "Completar o Perfil de treino" (se pulou).
  - **O resto já existe:** o caminho de marcos (`packages/core/src/home-inicio.ts:50-51,73`) e a faixa de quem pulou.
- **Sem pedir de novo:**
  - Semana flexível, Mapa de dores, Comida e Chat leem o mesmo perfil e a mesma `pains`.
  - O check-in continua independente.
  - Nada do que sai do caminho é perguntado duas vezes: o cartão some quando a resposta existe.

### Wireframes (390 px, copy pt-BR)

```
┌ Abertura ─────────────────────────┐ ┌ Músculos (ramificação) ───────────┐ ┌ Resultado ────────────────────────┐
│ ← Voltar           Pular por agora│ │ ← Voltar           Pular por agora│ │ ← Voltar           Pular por agora│
│ PASSO 3 DE 3  ▓▓▓▓▓▓▓▓▓▓▓▓░░░     │ │ Passo 3 de 3 · pergunta 2 de 8    │ │ Passo 3 de 3 · pergunta 8 de 8    │
│                                   │ │ Para braços e ombros, sugerimos   │ │ Sua semana, do seu jeito          │
│ Agora, a sua semana               │ │ começar por:                      │ │ ┌───────────────────────────────┐ │
│ Algumas perguntas rápidas, cerca  │ │ ┌───────────────────────────────┐ │ │ │ Você disse → o treino faz     │ │
│ de 2 minutos. Cada resposta muda  │ │ │ ✓ Ombro lateral               │ │ │ │ Braços e ombros → mais séries │ │
│ o treino que o Ciclo organiza     │ │ │ ✓ Bíceps                      │ │ │ │   de ombro, bíceps e tríceps  │ │
│ para você.                        │ │ │ ✓ Tríceps                     │ │ │ │ 4 dias, 60 min → séries       │ │
│  ⓘ Dá para pausar: o que você     │ │ └───────────────────────────────┘ │ │ │   espalhadas nesses dias      │ │
│    responder fica salvo.          │ │ ⓘ O resto do corpo fica em        │ │ │ Ombro → registrado no seu     │ │
│                                   │ │   manutenção. Ajuste quando quiser│ │ │   Mapa de dores               │ │
│                                   │ │                                   │ │ └───────────────────────────────┘ │
│                                   │ │ [ Ajustar no mapa ]               │ │ Primeiro treino · prévia          │
│                                   │ │                                   │ │ Ombro e braço A · 6 exercícios    │
│ ┌───────────────────────────────┐ │ │ ┌───────────────────────────────┐ │ │ ┌───────────────────────────────┐ │
│ │          Começar →            │ │ │ │      Usar estes 3 →           │ │ │ │   Gerar minha semana  →       │ │
│ └───────────────────────────────┘ │ │ └───────────────────────────────┘ │ │ └───────────────────────────────┘ │
└───────────────────────────────────┘ └───────────────────────────────────┘ └───────────────────────────────────┘
 Um .pri de 56 px no terço de baixo (dica 7, P1); voltar à esquerda (L4); ícone + texto na dica (D-01 §6); nada pré-marcado:
 a sugestão aparece como sugestão e só vira resposta no toque (#71, comeco.ts).
```

## 6. Métricas (sem dado novo de pessoa; corrigido pela revisão LGPD)

O nível A da #377 promete só "quantas vezes cada tela foi aberta no total" (`docs/legal/medicao.md` §2). Toques em botões e "onde parou no Perfil de treino" são **nível B**, com opt-in e pseudônimo (`medicao.md` §3; docs/15 §6.5). Usa o coletor da #378 e o painel da #379.

- **Conclusão (nível A):** `primeiros_passos` só com os passos que **todo mundo** vê (`abertura`, `objetivo`, `onde`, `rotina`, `experiencia`, `dores`, `corpo`, `resumo`) e `semana_gerada` com a origem `primeiros_passos`.
  - O total é gravado **por semana** já no servidor.
  - `musculos` e `casa` **ficam fora**: ver esses passos já revela a resposta.
  - Dor e respostas **nunca** viram evento.
- **Abandono por tela:** vistas do passo N menos vistas do passo N+1, por semana. O painel esconde célula **e diferença** abaixo de 5, para não dar para achar alguém por subtração.
- **Pular e voltar:** `acao pp_*` só no **nível B (opt-in)**, ou no nível A depois de uma versão nova de `medicao.md` e docs/15 §6.5, com novo aceite.
- **Tempo até o 1º valor e ativação:** sem id não há tempo por pessoa. Sem "taxa diária". Use o marco "1º treino" já contado pelo servidor (`home-inicio.ts:50`). Duração em faixas é extensão da #377 e não está neste plano.
- **Painel:** nunca diz "anônimo" nem "não identifica ninguém"; diz "contagem da turma por semana".
- Com até 50 pessoas, o funil é indicativo. Não serve para teste A/B.

## 7. Revisão LGPD do texto

Primeiro apliquei o cartão do `revisor-lgpd` eu mesmo. Depois o agente de verdade revisou este doc e as issues #480 a #483, e as correções dele já estão aqui. A fonte é a `docs/agentes/revisor-lgpd-checklist.md`.
- `index.tsx:247` (sub do "Como você se vê") — **bloqueante para manter como está** — itens 5 e 6 (art. 6º, III; art. 9º, §1º). Promete "ritmo e alerta de cintura", mas o código não usa `bodyType` para isso. Está no ar hoje: a **#485** troca o texto já, independente da #481/#433. Tirar do caminho ou apagar o dado fica na #481 (a revisão prefere apagar). https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm
- Passo dor + eco "o treino leva a dor em conta" — **atenção** — item 24 (ANVISA RDC 657/2022 P&R, perguntas 10 e 11). O eco é neutro ("Ombro → registrado no seu Mapa de dores; dor forte pede um profissional"). O subtítulo da dor perde "fortalecimento". Palavras proibidas em toda a copy (#480): `corrig|proteg|fortalec|previn|recuper|reabilit` e as do item 22. A pergunta 6 de `docs/legal/README.md` segue **[advogado]**. https://www.gov.br/anvisa/pt-br/assuntos/noticias-anvisa/2022/software-como-dispositivo-medico-perguntas-e-respostas/perguntas-respostas-rdc-657-de-2022-v1-01-09-2022.pdf/@@download/file
- Resultado e abertura — **atenção** — item 22 (Lei 9.696/1998). Use "organiza", "sugere" e "o treino faz"; nunca "personal", "prescrição", "avaliação" nem "seu plano garante". Meta numérica (`objetivos.ts:39-50`) não aparece como promessa. https://www.planalto.gov.br/ccivil_03/leis/l9696.htm
- Dor e corpo antes do consentimento de saúde separado — **atenção** — item 2 (art. 11, I). Os Primeiros passos só rodam depois da tela de saúde da #376. Sem aceite de saúde vigente (versão e hash), dor e corpo não gravam, nem pela tela nem pelo MCP/Chat (critério da #481). URL da LGPD acima.
- Idade — **atenção** — item 15 (art. 14). O mínimo é 18 (`perfil.ts:193,196`), mas idade menor é descartada em silêncio. A #481 mostra "O Ciclo é só para maiores de 18" e marca a conta para revisão. Contas antigas seguem na #344.
- Rascunho `ciclo:pp` e `rascunhoPP` no aparelho — **atenção** — item 16 (Guia ANPD de cookies). É necessário ao serviço pedido, mas contém resposta de saúde; deve sumir ao sair da conta e na troca de conta (critério da #481). https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia_orientativo_cookies_e_protecao_de_dados_pessoais
- Métricas — **bloqueante corrigido** — itens 5, 10 e 17. Toques em botão saíram do nível A; `musculos`/`casa` saíram; totais por semana; diferença < 5 escondida (§6, #483).
- **Pré-requisito:** a Política (`privacidade.md`) e a Medição (`medicao.md`) precisam de **versão nova**, com revisão do `revisor-lgpd` em modo documento, **antes** da #481 e da #483.

Revisão automatizada, não substitui advogado. Itens [advogado] de docs/15 seguem abertos. A #481 e a #483 rodam o `revisor-lgpd` de novo no diff.

## 8. Novo layout: o que depende do quê

| Peça | Vem de | Regra |
|---|---|---|
| Casca do passo (cabeçalho com Voltar e Pular, "Passo 3 de 3", barra, rodapé com `.pri` 56 px), linhas, chips e steppers | **#433 parte 3** | as issues novas **usam**; não redesenham |
| Erro, carregando e offline do salvar e do gerar | #452 (`lib/aviso`) | nada de padrão próprio |
| Pulsar no toque, máscara ao revelar a intensidade, cascata nas opções | #417 (`lib/dicas`) | M1, M10, dica 1, dica 5 |
| Sheet "Ajustar no mapa" e "Como quer registrar a comida" | #402 (`lib/folha`, já na main) | cresce do botão (dica 2) |
| Seletor de dor do corpo | #423 | se já entrou, a tela de dor oferece "Marcar no corpo"; senão mantém as articulações (#416) |
| Tela "Gerando" | #382 / F-14 #390 | etapas reais; sem barra falsa |
| Aceite e saúde separados | #375 → #376 | Primeiros passos depois deles |

**Pode andar antes:** o core do caminho (zona `core`, sem tela).
**Não pode ser construído no layout antigo:** abertura, ramificações, resultado e "Seus próximos passos". Por isso a issue web espera a #433 e a do Hoje espera a #431. Mesma zona `web-entrar`: #376, #433 e a issue web nunca rodam juntas (a regra "#376 não roda com #433" se estende).

## 9. Riscos

1. **Caminho que muda no meio:** a barra anda para trás. As ramificações são decididas até a tela Onde, e o core testa que M não muda depois dela.
2. **Manutenção das ramificações:** a regra mora só no core (uma função, testada). A tela não decide nada.
3. **Perder resposta ao tirar telas do caminho:** os ids antigos seguem no `patchDoPasso` e no Perfil. A exceção é `bodyType`: se o dono escolher a opção recomendada pela revisão, ele é **apagado** do perfil e do export (#481, decisão 1).
4. **#388 (zona `onboarding`):** usa `screens/primeiros-passos/ia.tsx`. Se a IA sai do caminho, o item 5 da #388 passa a valer para o cartão do Hoje. Combinar no PR de quem rodar por último.
5. **Copy que promete:** é o risco principal num app de saúde. Por isso as frases do resultado saem do core, com teste de palavras proibidas.
6. **Comida com `diet.mode` vazio:** o rótulo fica "modo " sem nada (`screens/comida/index.tsx:18`). Vai como nota para a #426.
7. **Texto do Chat:** diz "homem" quando o sexo não foi respondido (`perfil.ts:338`) `[a conferir]`, porque depende de quem monta `p`. Vira follow-up se confirmar.

## 10. Issues criadas (ordem sugerida)

| Ordem | # | Zona | Depende de | Modelo |
|---|---|---|---|---|
| 0 | #485 texto no ar: "Como você se vê" e "Seus dados básicos" (trocar já) | `web-entrar` | — (só texto) | haiku-low + `revisor-lgpd` |
| 1 | #480 core: caminho por respostas, ids na rota e eco do resultado | `core` | — (roda já) | sonnet-medium |
| 2 | #481 tela: abertura, ramificações, dor, resultado e gerando | `web-entrar` | #480, #485, #433 (parte 3), #376, #452; Política com versão nova | sonnet-high + `revisor-lgpd` |
| 3 | #482 Hoje: "Seus próximos passos" (até 3) | `home` | #431, #481 | sonnet-medium |
| 4 | #483 funil agregado por passo | `metricas` | #377, #378, #379, #481; Medição e Política com versão nova | sonnet-medium + `revisor-lgpd` |

Escopo da #433: a parte 3 entrega a casca e os componentes; não precisa redesenhar por tela o "Como você se vê" nem as 2 telas de IA, que saem do caminho na #481 (comentado na #433).
