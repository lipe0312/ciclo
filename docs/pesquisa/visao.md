# Pesquisa P-02 · Visão no celular: repetições e amplitude, comida e aparelho por foto

Issue #385 · fase 10 · zona `visao` · 2026-12-11. Só pesquisa: nada disto está no app.
Spike **fora do repositório** em `../myko-design-preview/p02-pose/` (ver "Spike" abaixo). ADR rascunho: `docs/adr/rascunho-385-visao-pose.md`.

Convenção: cada afirmação externa tem link para a fonte oficial; `[incerto]` marca o que não achei em fonte oficial ou não medi.

## Resumo para o dono

1. **Dá para contar repetições no navegador do celular, sem nada sair do aparelho**, com MediaPipe Pose Landmarker Lite (Apache-2.0). No computador, o spike contou **20 de 20** repetições de rosca direta e elevação lateral a 15 fps (**17 de 17** nos clipes rodados também com a CPU 4× mais lenta), mas nesses clipes a câmera estava **de frente**. Na **rosca de perfil** (como a issue pede) contou 4 para 3 claras (1 a mais numa meia repetição no fim). No **tríceps de perfil** o spike **errou** (7 contadas para 4 reais a 15 fps; 5 para 4 em tempo real): o critério de 90 % só passa para rosca e elevação lateral. Falta medir no **iPhone** (roteiro abaixo); é o que decide se vira código.
2. **Amplitude** sai em graus, mas é **relativa** (compara a pessoa com ela mesma), não goniometria: na rosca filmada de frente o modelo achata o ângulo do cotovelo.
3. **Comida por foto e aparelho por foto: o caminho mais barato é a IA da própria pessoa** (Claude/ChatGPT com o MCP do Ciclo). Comida por foto **já funciona hoje** sem código: a pessoa manda a foto no app da IA dela, a IA estima e chama `ciclo_comida_registrar` com prévia. Modelo próprio de comida não vale a pena (erro de 43–55 % nas kcal, ver abaixo).
4. Ordem de custo recomendada: (a) texto/guia do MCP para comida por foto → (b) ferramenta de aparelhos da academia no MCP (#253) → (c) foto no chat do app (chave própria) → (d) contador por câmera no modo treino, **só se o iPhone passar** no roteiro.

## 1. Modelos de pose (Hugging Face, Kaggle, GitHub)

| Modelo | Licença | Tamanho | fps relatado (fonte) | Onde roda no navegador | Observação |
|---|---|---|---|---|---|
| **MediaPipe Pose Landmarker Lite** (BlazePose GHUM, 33 pontos 3D) | Apache-2.0 ([card no HF](https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite)) | 5,78 MB `.task` (idem) | ≈ 44 fps CPU / ≈ 49 fps GPU no **Pixel 3, nativo** (idem). Navegador de iPhone: **nenhum número oficial** `[incerto]` | WASM (CPU, XNNPACK) ou WebGL (GPU) via [`@mediapipe/tasks-vision`](https://www.npmjs.com/package/@mediapipe/tasks-vision) (Apache-2.0) | Uso previsto no card: "fitness, repetition counting"; fora do escopo: mais de uma pessoa, > 4 m, cabeça fora do quadro (idem). **Escolhido para o spike.** |
| MediaPipe Pose Landmarker Full / Heavy | Apache-2.0 ([Full](https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Full), [Heavy](https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Heavy)) | maiores que o Lite `[incerto: tamanho exato não medido]` | sem tabela de latência na [doc oficial](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker) | igual ao Lite | Mesma entrada (224/256 px). Só vale se o Lite errar demais e o fps sobrar. |
| **MoveNet Lightning / Thunder** (17 pontos 2D) | Apache-2.0 ([Kaggle](https://www.kaggle.com/models/google/movenet/tfJs/singlepose-lightning/4), [card](https://storage.googleapis.com/movenet/MoveNet.SinglePose%20Model%20Card.pdf)) | ~ alguns MB `[incerto]` | **iPhone 12, WebGL: 51 (Lightning) / 43 (Thunder) fps** ([blog do TF](https://blog.tensorflow.org/2021/05/next-generation-pose-detection-with-movenet-and-tensorflowjs.html)) | TF.js WebGL ou WASM | Único com fps **medido em iPhone no navegador** em fonte oficial. Só 2D e 17 pontos (sem quadril-ombro em 3D). Exige TF.js (dependência maior). Cópias ONNX no HF: [Xenova/movenet-singlepose-lightning](https://huggingface.co/Xenova/movenet-singlepose-lightning). Plano B se o MediaPipe travar no Safari. |
| BlazePose TF.js (`@tensorflow-models/pose-detection`) | Apache-2.0 ([tfjs-models](https://github.com/tensorflow/tfjs-models/tree/master/pose-detection)) | parecido com MediaPipe `[incerto]` | sem número oficial recente `[incerto]` | TF.js WebGL ou runtime MediaPipe | O mesmo BlazePose com outra embalagem; o `tasks-vision` é o caminho mantido. |
| RTMPose (via ONNX Runtime Web) | código Apache-2.0 ([rtmlib](https://github.com/Tau-J/rtmlib)); **pesos sem licença embutida** segundo terceiros `[incerto]` | RTMPose-t pequeno `[incerto]` | 300+ fps **CPU desktop nativo** (RTMPose-t, README do rtmlib); **nenhum fps oficial no navegador** | `onnxruntime-web` (MIT) WASM/WebGPU | Mais preciso no COCO, mas precisa de detector à parte, decodificação SimCC e mais atrito. Não compensa agora. |
| YOLO-pose (Ultralytics) | **AGPL-3.0 ou licença paga** ([Ultralytics](https://www.ultralytics.com/license)) | — | — | ONNX/TF.js | **Descartado**: AGPL obrigaria a abrir o app ou pagar. |

Projetos abertos de contador de repetições (todos com MediaPipe no navegador, ângulo ombro-cotovelo-punho e máquina de estados com limiares ≈ 150°/55°): [SAMARTHJAISWAL/repcount](https://github.com/SAMARTHJAISWAL/repcount) ("Nothing leaves your device"), [1yakub/PoseEstimationProject](https://github.com/1yakub/PoseEstimationProject), [LiteEmpire/RepCounter](https://github.com/LiteEmpire/RepCounter), [patilpreet/RepVision](https://github.com/patilpreet/RepVision) (filtro One Euro contra tremor). Licenças desses repositórios não conferidas `[incerto]`; serviram só de referência, nada foi copiado.

**Problema conhecido no iPhone:** o delegate **GPU** do MediaPipe faz `glReadPixels` síncrono por quadro e **congela o Safari do iPhone**; a correção usada foi CPU no WebKit móvel e câmera 640×480@30 ([PR de terceiro, com perfil de CPU](https://github.com/nicolaswagimin/bata-quirurgica-edu/pull/125)). Há outros relatos de falha de GPU/WebGL2 no iOS nas issues oficiais ([#4499](https://github.com/google-ai-edge/mediapipe/issues/4499), [#5609](https://github.com/google-ai-edge/mediapipe/issues/5609)). Não há issue oficial do Google confirmando o congelamento `[incerto]`. Decisão do spike: **CPU sempre**.

## 2. Datasets

| Dataset | Licença | Conteúdo | Serve para o Ciclo? |
|---|---|---|---|
| Fitness-AQA | **só não comercial**, licença própria ([repo](https://github.com/ParitoshParmar/Fitness-AQA)) | agachamento, desenvolvimento, remada; qualidade da execução | **Descartado** (não comercial; e "qualidade da execução" é o que não queremos dizer). |
| QEVD (Qualcomm) | **só pesquisa** ([página oficial](https://www.qualcomm.com/developer/software/qevd-dataset)) | 289 mil clipes de exercícios | **Descartado**. |
| FLEX | CC BY-NC 4.0 ([arXiv](https://arxiv.org/abs/2506.03198)) | avaliação de qualidade, multivisão | Descartado (NC). |
| RepCount (TransRAC) | código Apache-2.0; **dados sem licença declarada**, vídeos do YouTube ([repo](https://github.com/SvipRepetitionCounting/TransRAC)) `[incerto]` | 1.041 vídeos com contagem de repetições | Só como ideia de teste; não usar os vídeos. |
| Nutrition5k (Google) | **CC BY 4.0** ([repo](https://github.com/google-research-datasets/Nutrition5k)) | ~5 mil pratos com peso e kcal medidos (cafeterias da Califórnia) | Referência de quanto a IA erra em kcal (abaixo). Repo arquivado. |
| Food-101 | **sem licença aberta**: "scientific fair use" ([HF ethz/food101](https://huggingface.co/datasets/ethz/food101)) | 101 classes de prato | Descartado: só classifica o prato, não estima porção. |
| Roboflow: "Gym Equipment" (13 classes de máquina) e "Fitness Equipment Recognition" (24 classes, 8.878 imagens) | CC BY 4.0 ([TheStalkers](https://universe.roboflow.com/thestalkers-project/gym-equipment-ersfc), [Atlas](https://universe.roboflow.com/atlas-ope08/fitness-equipment-recognition-wlluo-rj8jb)) | aparelhos genéricos (leg press, puxada, crucifixo…) | Poucas classes perto do catálogo `EQUIPMENT`; treinar modelo próprio está fora do escopo. IA multimodal resolve melhor. |
| Kaggle / HF para aparelho de academia | — | nada além de cópias dos acima `[incerto]` | — |

## 3. Spike (medido no computador)

**Onde:** `/…/Workout/myko-design-preview/p02-pose/` (fora do repo; `README.md` lá dentro diz como rodar).
**O que é:** página estática com `@mediapipe/tasks-vision` 1.4.0 + `pose_landmarker_lite.task`, servidos da própria pasta; CSP do app + `'wasm-unsafe-eval'`; `connect-src 'self'`. Conta repetições e mede amplitude em rosca direta, tríceps e elevação lateral, por câmera ou vídeo do rolo. **Nada gravado, nada enviado.**

**Regra de contagem** (`reps.js`, pura): ângulo 3D (`worldLandmarks`) do cotovelo (ombro-cotovelo-punho) para rosca e tríceps; abdução do ombro (quadril-ombro-cotovelo) para elevação lateral; média dos dois lados visíveis; suavização exponencial (α 0,5). Limiar **relativo ao repouso da própria pessoa** (40° rosca/tríceps, 35° elevação) e volta a 35 % do caminho = 1 repetição. Os limiares fixos 150°/55° dos projetos abertos **não serviram**: com a câmera de frente, o modelo achatou a rosca para 85–160°.

**Vídeos de teste** (licença livre, reduzidos a 640 px; contagem real feita por mim quadro a quadro em folhas de contato):
rosca "Video of EZ Bar Curl and Straight Bar Curl" ([Wikimedia Commons, CC BY 3.0, Colossus Fitness](https://commons.wikimedia.org/wiki/File:Video_of_EZ_Bar_Curl_and_Straight_Bar_Curl.webm)); elevação lateral [Pexels 5319102](https://www.pexels.com/video/a-man-working-out-using-dumbbell-5319102/) e [5319098](https://www.pexels.com/video/a-man-working-out-using-dumbbell-5319098/); rosca de perfil [Pexels 4367577](https://www.pexels.com/video/a-man-doing-biceps-curls-4367577/); tríceps na polia, de perfil, [Pexels 41165567](https://www.pexels.com/video/man-performing-cable-tricep-pushdown-in-gym-41165567/) e [39043777](https://www.pexels.com/video/focused-gym-workout-featuring-tricep-pulldown-39043777/) ([licença Pexels](https://www.pexels.com/license/): uso livre, sem atribuição obrigatória).

**Máquina:** MacBook com Apple M4, Chrome 158 headless, delegate CPU.

| Clipe | Reais | Contadas 15 fps (passo fixo) | Contadas tempo real | Amplitude medida |
|---|---|---|---|---|
| Elevação lateral A (frente) | 7 | **7** | **7** (25 fps) / 7 (CPU 4×) | 82–88° |
| Elevação lateral B (frente) | 6 | **6** | **6** / 6 (CPU 4×) | 89–94° |
| Rosca, trecho 95–114 s (frente) | 4 | **4** | **4** / 4 (CPU 4×) | 50–67° (achatada) |
| Rosca, trecho 43–50,5 s | 3 | **3** | — | 64–73° |
| **Rosca de perfil** (barra, câmera de lado) | 3 claras (+ meia no fim) | 4 (1 a mais na meia) | 4 (29,6 fps) | 83–84° nas inteiras (de perfil não achata) |
| Tríceps A (perfil, escuro, cabeça cortada) | 2 | 4 (2 a mais) | **2** / 2 (CPU 4×) | 58–78° |
| Tríceps B (perfil, escuro) | 2 | 3 (1 a mais) | 3 (1 a mais) / 1 (CPU 4×, 1 a menos) | 50–68° |

Acerto por exercício (15 fps): elevação lateral **13/13** (de frente), rosca **7/7 de frente** e **4 para 3 de perfil** (a extra tem amplitude 47° contra 83° das inteiras: um piso de amplitude mínima resolveria, não testado), tríceps **7 contadas para 4 reais** (2 a mais no clipe A, 1 a mais no B) → tríceps **reprovado** nestes clipes (≥ 90 % não atingido). O erro vem de "piscadas" do cotovelo (ângulo cai ~30° num quadro) em vídeo escuro, de perfil, com uma mão escondida. Ajustar suavização e histerese (α 0,3, volta 25 %) **não resolveu** (testado). Um trecho da rosca com cortes de câmera e closes (33–42 s) foi deixado de fora: não representa o celular apoiado.

| Desempenho | Valor |
|---|---|
| Tempo real, CPU | **24,5 fps** em vídeo de 25 fps e **29,8 fps** em vídeo de 30 fps (o teto é o fps do vídeo); **13,5–15,2 ms por quadro** |
| Delegate GPU (Mac) | 23 fps, 20,7 ms: **pior que CPU** aqui |
| CPU 4× mais lenta (aproximação grosseira de celular) | 13,2–21 fps, 46–52 ms por quadro; contagem igual à normal (exceto tríceps B) |
| CPU 6× mais lenta | 13,1 fps, 74 ms |
| Download do primeiro uso | WASM 14,8 MB (**2,9 MB brotli** / 4,2 MB gzip), modelo 5,8 MB (**4,6 MB brotli**, quase não comprime), JS ~0,5 MB → **~7,5–9 MB pela rede** |
| CSP | **Sem `'wasm-unsafe-eval'` o WASM não compila** (testado: `CompileError … violates … script-src 'self'`). Com ele, tudo roda sem rede externa. |

Leitura honesta: CPU 4× não é um iPhone (o Safari não tem WASM com threads igual ao Chrome `[incerto]`); o número que decide é o do roteiro abaixo. **Divergência com a issue (câmera lateral nos 3):** rosca e tríceps foram medidos de lado (rosca também de frente). A **elevação lateral** só foi medida **de frente**: não achei vídeo livre dela de perfil e, de lado, a abdução acontece no plano que a câmera não vê (o braço sobe na direção da lente e um braço esconde o outro), então o ângulo quadril-ombro-cotovelo depende só da profundidade estimada `[incerto: não medido]`. O roteiro do iPhone mede a elevação **de lado (como a issue pede) e de frente**, e decide pelo número.

## 4. Roteiro do iPhone (para o dono, ~15 min)

Objetivo: medir **fps** e **acerto** no Safari do iPhone. Critério para virar código: **fps ≥ 15 e contagem ≥ 90 %** em cada exercício.

Preparar (no Mac, uma vez):
1. Mac e iPhone na mesma rede Wi-Fi. No Terminal: `cd …/myko-design-preview/p02-pose`.
2. Gere um certificado de teste (a câmera do iPhone exige HTTPS): `openssl req -x509 -newkey rsa:2048 -nodes -days 7 -keyout key.pem -out cert.pem -subj /CN=spike`.
3. Rode `node serve.mjs 8917` e veja o IP do Mac em Ajustes do Sistema → Wi-Fi → Detalhes.

No iPhone (Safari):
4. Abra `https://IP-do-Mac:8917/`. O Safari avisa que o certificado não é confiável: toque em "Mostrar detalhes" → "visitar este site". Espere "Modelo pronto (CPU)." (anote quantos segundos levou).
5. Apoie o iPhone **na vertical**, a ~2 m, corpo inteiro com a cabeça no quadro, luz de frente.
6. Para cada caso — rosca **de lado**, tríceps na polia **de lado**, elevação lateral **de lado** e elevação lateral **de frente** — escolha o exercício, toque **Câmera** (ao vivo), faça **uma série de 10** contando em voz alta. Anote: repetições contadas pelo app, o **fps** (painel) no meio da série e se a página travou ou esquentou.
7. **O critério só vale com a câmera ao vivo** (é o uso real: câmera + modelo + tela ao mesmo tempo, com o aparelho esquentando). Se a câmera não abrir, **Vídeo do rolo** serve só de diagnóstico (mostra se o modelo conta certo e quanto custa por quadro), **não aprova**: anote o motivo de a câmera não abrir e me devolva.
8. Opcional: repita um exercício com `?gpu=1` no fim do endereço só para ver se trava (esperado: travar ou ficar mais lento).
9. No fim, `Ctrl+C` no Terminal e apague `key.pem`/`cert.pem`.

Anote numa linha por exercício: `exercício · reais · contadas · fps · segundos para carregar · modelo do iPhone/iOS`. Acerto = 1 − |contadas − reais| / reais.

## 5. Privacidade e enquadramento

Texto conservador para a tela (rascunho; passa pelo `revisor-lgpd` antes de virar código):

> **Contador de repetições pela câmera**
> O Ciclo usa a câmera **só para contar repetições e medir a amplitude do movimento** (em graus). É uma contagem automática, que pode errar; orientação de exercício é com um profissional de educação física.
> A imagem é processada **só neste aparelho**: **nenhuma imagem ou vídeo é gravado nem enviado** ao Ciclo ou a terceiros. Quando a série termina, só sobem os números: quantas repetições e a amplitude em graus.
> Imagem do corpo e amplitude do movimento podem revelar informação de saúde. Por isso esta função tem aceite próprio, e a câmera só abre quando você toca em "Contar com a câmera". Você desliga quando quiser em Conta > Privacidade: as amplitudes gravadas pela câmera são apagadas, e as repetições ficam no seu treino.
> [ Ligar contador pela câmera ] [ Agora não ]

Nota: guardar versão e hash do texto desse aceite.

Nota: "Nenhuma imagem ou vídeo é gravado nem enviado" exige, na issue de código, testes que provem: CSP `connect-src 'self'`; nenhuma rota de upload; e2e que conta com a câmera e depois confere que IndexedDB, localStorage, Cache Storage e a fila offline não têm quadro nem blob de imagem, e que nenhuma requisição levou corpo binário nem texto com imagem (base64, `data:image`, campo de quadro); o teste intercepta todas as requisições da sessão de câmera e falha em qualquer corpo acima do tamanho de uma contagem de repetições.

Base: imagem do corpo é dado pessoal (LGPD, art. 5º, I) e pode ser **dado sensível** quando revela saúde ou é biométrica (art. 5º, II); tratamento de dado sensível pede consentimento "de forma específica e destacada, para finalidades específicas" (art. 11, I) ([Lei 13.709/2018](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm)). Como a imagem não sai do aparelho, o que o Ciclo trata são só os números; mesmo assim o consentimento fica **por funcionalidade** (conservador). A amplitude nunca é ligada a dor, lesão ou recuperação (RDC 657, P&R perguntas 10 e 11). Palavras como "forma", "corrige", "avalia sua execução" ou "postura certa" **nunca** aparecem na tela, nem negadas (decisão da issue, CONFEF). Para comida e aparelho por foto o texto é outro: lá a foto **sai do aparelho** para a IA que a pessoa escolheu (ver 6 e 7).

## 6. Comida por foto (pela IA da pessoa)

Por que não modelo próprio: modelos multimodais genéricos erram **~55 % das kcal** por prato no Nutrition5k sem treino específico (GPT-4V: erro relativo 54,8 % e 55,7 % em dois trabalhos do mesmo grupo: [CalorieVoL](https://mm.cs.uec.ac.jp/e/pub/conf24/250109tanabe_0.pdf), [PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC11990770/)); a métrica exata é "relative absolute error" `[incerto se é MAPE]`. Food-101 só diz o nome do prato. Conclusão: a foto vira **ponto de partida**, com faixa e correção da pessoa.

**Fluxo A (já funciona hoje, sem código):** a pessoa manda a foto no app da IA dela (Claude/ChatGPT) conectado ao MCP do Ciclo.
1. A IA descreve os itens e estima a **quantidade sempre em faixa** ("arroz 120–180 g") e as **kcal em faixa mín–máx** por item e no total ("almoço 550–780 kcal"). **Nunca um valor pontual** na tela ou na mensagem.
2. Chama `ciclo_comida_registrar` com `simular:true`, mandando o texto ("foto do almoço: arroz, feijão, frango grelhado") e, para o que o app não reconhecer, `itens` com kcal/proteína.
3. O Ciclo devolve a prévia (itens, gramas com faixa, kcal, suposições, até 2 dúvidas); a IA mostra **quantidade e kcal em faixa mín–máx** e pergunta "Posso subir para o Ciclo?". A pessoa corrige a quantidade ("foi um prato pequeno") antes de confirmar. Para os totais do dia o Ciclo guarda o ponto médio e mostra a marca "estimado por foto" em todo lugar onde esse número aparece ; para isso o item guarda a origem `foto` (campo obrigatório na issue de código, com teste de que todo total com item de origem `foto` mostra a marca). `[a decidir na issue de código: guardar também mín e máx]`.
4. Só com o sim: `confirmar:<token>`. Depois, `ciclo_comida_corrigir` ("foi metade daquilo").
5. **A foto não chega ao Ciclo**: fica no app da IA, sob a política daquele provedor (a pessoa escolheu). O Ciclo grava só o texto e os números.

O que vai no pedido ao Ciclo: só texto + itens estimados + data/refeição. Nunca a imagem.

**O que falta no MCP (pequeno):** (a) na descrição do `ciclo_comida_registrar`, uma linha "foto: descreva os itens, mande quantidade e kcal em faixa mín–máx (nunca valor pontual), diga que é estimativa por foto"; (b) campo opcional `origem: "foto"` para o Ciclo marcar o registro como "estimado por foto" e pô-lo na fila de conferência (`ciclo_comida_pendentes`) `[a decidir na issue de código]`.

**Fluxo B (chat do app com a chave da pessoa):** exige anexar imagem no chat (`cerebro-chat`), mandar ao provedor da chave da pessoa e **não guardar** a imagem (nem em D1 nem em R2). É mudança de worker + front + texto de privacidade; só depois do A.

> Texto da tela: "Fotografe só a comida. A foto passa pelo Ciclo sem ser gravada e segue para o provedor da sua chave (Anthropic, OpenAI ou Google), com servidores fora do Brasil, sob os termos dele. O Ciclo não grava a foto, nem em log. A resposta da IA fica no histórico do chat como qualquer conversa; no seu diário entram só os itens e números que você confirmar."
>
> Nota: a issue de código exige teste de que a imagem não vai para D1, R2 nem log, e **aceite prévio específico para enviar foto ao provedor** (`docs/legal/privacidade.md` §5): na primeira foto **para cada provedor**, mesmo com chave já conectada para texto, a tela pede esse aceite nomeando o provedor (documento próprio por provedor, versão e hash) antes de repassar a imagem; trocar a chave ativa para outro provedor pede novo aceite.

Nota: a Política precisa ser atualizada no mesmo PR de código.

## 7. Aparelho por foto (#253)

Mesma lógica: IA multimodal da pessoa reconhece; o Ciclo só recebe **IDs do catálogo**.
1. A pessoa manda fotos dos aparelhos no app da IA.
2. A IA identifica e, para cada aparelho, acha o **ID** no catálogo (`EQUIPMENT`, exposto hoje só indiretamente via `ciclo_catalogo`, que lista `aparelhos` por exercício).
3. A IA mostra a lista "achei: leg press 45°, puxada alta, crucifixo máquina; confirma?" e a pessoa confirma ou corrige **cada ID**.
4. Só com o sim, grava na academia.

Falta no MCP: (a) uma leitura "lista de aparelhos do catálogo com ID e nome" (hoje não há); (b) uma escrita com prévia "marcar aparelhos disponíveis na academia X" (simular/confirmar, como na comida). A foto não chega ao Ciclo. Datasets do Roboflow (13–24 classes) ficam como referência; não treinar.

## 8. Recomendação (ordem de custo)

1. **Comida por foto via MCP (Fluxo A)** — custo mínimo: texto da ferramenta + campo opcional `origem`. Já dá valor hoje.
2. **Aparelho por foto via MCP (#253)** — duas ferramentas pequenas com prévia; nenhuma imagem no Ciclo.
3. **Foto no chat do app (chave própria)** — anexar imagem no chat, sem guardar; texto de privacidade próprio.
4. **Contador por câmera no modo treino** — só se o roteiro do iPhone passar (fps ≥ 15, acerto ≥ 90 %) para pelo menos rosca e elevação lateral. Começar só com os exercícios que passarem; tríceps fica de fora até medir de novo. Exige ADR (dependência + CSP), ~8–9 MB baixados no primeiro uso.

## 9. Issues de código sugeridas (uma zona cada)

| # | Zona | Título sugerido | Depende de |
|---|---|---|---|
| 1 | `mcp` | Comida por foto pela IA da pessoa: guia na descrição do `ciclo_comida_registrar` + `origem:"foto"` opcional que marca para conferir | — |
| 2 | `mcp` | Aparelhos da academia pela IA: leitura do catálogo de aparelhos (ID, nome) + escrita com prévia na academia (#253) | — |
| 3 | `chat` | Anexar foto no chat com a chave da pessoa: envia ao provedor, não grava, aviso de privacidade | 1 |
| 4 | `core` | Regra pura de contagem e amplitude (`packages/core/src/repeticoes.ts`) com testes a partir das séries do spike | roteiro do iPhone aprovado |
| 5 | `infra` | ADR aceito + `@mediapipe/tasks-vision` fixada + modelo servido do próprio app + CSP com `'wasm-unsafe-eval'` | 4, decisão do dono no ADR |
| 6 | `treino` (front) | Botão "Contar com a câmera" no modo treino: consentimento por função, carga sob demanda, CPU, 640×480, só números sobem | 4, 5 |
| 7 | `diario`/`privacidade` | Texto de privacidade da câmera e das fotos à IA (com `revisor-lgpd`) | 1, 6 |
