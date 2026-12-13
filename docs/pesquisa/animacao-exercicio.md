# P-01 · Animação de exercício: fontes, licenças, cobertura, caminhos e custo

Issue #384 · fase 10 · zona `catalogo` · pesquisa feita em 2026-12-11.
Decisão do dono nesta onda: **sem gasto**. Tudo abaixo é pesquisa e teste gratuito; o teste pago está **proposto** (seção 6) e só roda com o ok do dono.
Convenção: `[incerto]` = não achei fonte oficial (ou só achei fonte de terceiro); a afirmação não deve ser tratada como fato.
Nenhum clipe, imagem ou arquivo de terceiro entrou no repositório. Os experimentos ficaram fora, em `../myko-design-preview/p01-clipes/`.

## 0. Resumo (o que decide)

1. **Achado de risco, fora do pedido mas que pesa mais que o resto:** as 260 fotos que o app já serve (`apps/web/public/img/ex/`, vindas do free-exercise-db) **não têm origem comprovada**. O repositório da fonte original diz que as imagens foram "scrapped off the internet" e desaconselha uso comercial; o mantenedor do free-exercise-db diz "no idea where the images are from or if they are royalty free". A etiqueta "Unlicense" cobre o JSON, não prova direito sobre as fotos. `THIRD_PARTY.md` hoje afirma "Unlicense (domínio público)" para as imagens. Detalhes na seção 1.
2. **Nenhuma biblioteca gratuita entrega "boneco + músculo em vermelho + movimento" com licença limpa.** O mais perto, de graça, são ilustrações estáticas de 2 quadros (CC BY-SA 4.0) já recoloridas com o músculo em vermelho. Animação pronta e com licença comercial clara só existe paga (RepDB US$ 499, ExerciseDB.io US$ 199/599).
3. **Dois quadros não viram animação.** Testei o cross-fade entre os 2 quadros de uma fonte aberta: dá fantasma (poses deslocadas). Tem que ser quadro alternado (flip-book) ou movimento de verdade.
4. **Caminho recomendado:** (a) agora, sem gasto, trocar as fotos de origem duvidosa por ilustração com licença limpa e atribuição; (b) rodar o teste pago proposto (≈ US$ 12 a 20, pay-as-you-go, sem assinatura) para decidir entre IA de vídeo e Mixamo+Blender; (c) só então produzir o catálogo, por prioridade (ombro lateral, bíceps, tríceps). Custos na seção 9.

## 1. Fontes e licenças (conferidas nas páginas oficiais)

Legenda da coluna "Guardar no nosso R2 e servir a todos?": é o que a issue pede. "Sim" = o texto oficial permite; "Não" = proíbe; "Duvidoso" = precisa de resposta do titular.

| Fonte | Licença / termos (fonte oficial) | Guardar no R2 e servir a todos? | Veredito |
|---|---|---|---|
| **react-body-highlighter** (e forks) | MIT, [repo](https://github.com/giavinh79/react-body-highlighter); `package.json` do pacote 2.0.5 confere `"license": "MIT"` (baixei o tarball só para conferir). Último publish no npm: 2022-05-14 | Sim (é código/SVG do projeto, MIT, com aviso de copyright) | Serve só para **mapa estático** de músculos. Tem `front-deltoids` e `back-deltoids`, **não tem deltoide lateral** (confirmado no `src/assets`). Sem movimento. |
| **free-exercise-db** (yuhonas) | Unlicense ([LICENSE.md](https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/LICENSE.md)), "public domain". Mas: README credita só o dataset de Ollie Jennings e **não diz de onde vêm as imagens**; [issue #2](https://github.com/yuhonas/free-exercise-db/issues/2) (2023-06-27), mantenedor: "I actually have no idea where the images are from or if they are royalty free so usage would be at your own risk"; [issue #13](https://github.com/yuhonas/free-exercise-db/issues/13) ("images has copyright?") segue **aberta**, com relatos de imagens que parecem do ExRx.net (não verificado). Fonte original, [wrkout/exercises.json CONTRIBUTING.md](https://github.com/wrkout/exercises.json/blob/master/CONTRIBUTING.md): "scrapped off the internet", "I do not own the copy right for these images and would advise against using them in commercial projects" | **Duvidoso, na prática não** para as imagens | **Risco ativo no app atual** (260 imagens em produção). Só fotos estáticas, sem animação. Para o JSON/IDs (fatos: nome, músculo) o risco é menor [incerto: não é parecer jurídico]. |
| **wger** | Código AGPL-3.0-or-later; dados "Creative Commons (see individual entries)", docs CC-BY-SA-4.0 ([README](https://github.com/wger-project/wger)). API oficial `/api/v2/license/` lista CC-BY-SA 3, CC-BY-SA 4, CC0, CC-BY 4, ODbL. Consultei a API pública em 2026-12-11: **402 imagens** (290 exercícios): 88 CC-BY-SA 3, 308 CC-BY-SA 4, 6 CC0; **178 vídeos** (93 exercícios), **todos** CC-BY-SA 4 (ex.: 1920×1080, ~6 MB, 8 s, pessoa real). Há campo `is_ai_generated` e autor por item | Sim, **com atribuição por item e share-alike** (o vídeo recodificado é obra derivada e fica CC-BY-SA) | Cobertura pequena (93 vídeos), estilos misturados (linha, foto, 3D), pessoa real, arquivo pesado. Descartar como base; útil só para casos pontuais. |
| **Everkinetic** (origem do traço que wger e outros reusam) | CC-BY-SA-4.0 ([everkinetic/data](https://github.com/everkinetic/data)), "based on everkinetic.com created by Greg Priday". 289 exercícios, 2 quadros em SVG/PNG por exercício (`relaxation` e `tension`). | Sim, com atribuição (Everkinetic) e share-alike nos derivados | Traço preto, **sem músculo em vermelho**. Ver próxima linha. |
| **open-exercise-muscles** (ABaiMate) | Imagens CC BY-SA 4.0, código MIT ([repo](https://github.com/ABaiMate/open-exercise-muscles)). 288 exercícios, 576 PNGs 288×288 de 2 poses, **boneco cinza com músculo-alvo em vermelho**, recolorido do Everkinetic; pede crédito a Everkinetic **e** ao repositório e manter CC BY-SA 4.0 nos derivados | Sim, com as duas atribuições e share-alike | **É exatamente o visual pedido, mas estático (2 quadros).** Último commit/ritmo de manutenção não consegui ver (2 commits listados) [incerto]. |
| **workout-guide** (bryllim) | Código MIT, arte CC BY-SA 4.0, poses do Everkinetic ([repo](https://github.com/bryllim/workout-guide)). 302 exercícios, **3 quadros** por exercício, 906 SVGs 512×512 transparentes | Sim, com atribuição e share-alike | Não diz se destaca músculo. Três quadros dão um flip-book melhor que dois. |
| **RepDB** (free + pago) | Free: 708 exercícios, 1.231 ilustrações planas 512×512 WebP (início e pico), "original work made for RepDB, not scraped"; uso comercial **com link visível** "Exercise data by RepDB"; **proíbe** alimentar as imagens em modelos generativos; "in-app use only" ([README](https://github.com/RepDB/exercise-dataset)). **Standard US$ 499 uma vez**: animações em loop para **551 dos 708** exercícios, 1 personagem consistente, MP4/GIF 512×512, mapa de calor frente/costas, sem atribuição; "Stills" US$ 299; add-on feminino +US$ 99 | Sim (arquivos para hospedar junto do app); não pode republicar/revender | **Único candidato pago com cara de "um boneco só" + animação + licença clara.** Não confirmei o visual (não baixei a amostra paga) nem se o músculo vem em vermelho [incerto]. |
| **ExerciseDB.io** (comprado) | Starter US$ 199 / Pro US$ 599, compra única, licença perpétua, **1.394 exercícios** com GIF (180/360 px; Pro 720/1080), sem atualizações; pode hospedar em servidor/CDN próprio e exibir o GIF no app; proíbe revender/publicar como biblioteca ([FAQ](https://exercisedb.io/faq), [preços](https://exercisedb.io/pricing)). "Generally male only". | Sim (FAQ diz explicitamente: "your own servers... behind your own CDN") | A página **não diz** se o GIF é pessoa filmada ou figura 3D; a issue dizia "pessoa real", não consegui confirmar [incerto]. GIFs "deliberately paced", 180/360 px. Não é boneco com músculo vermelho. |
| **ExerciseDB Pro** (vitalanimations) | Via RapidAPI; uso comercial só **enquanto a assinatura estiver ativa**; tudo propriedade da Vital Animations; sem preços na página ([repo](https://github.com/exercisedb-pro/exercisedb-dataset)) | Não (direito acaba com a assinatura; guardar é duvidoso) | Descartar para hospedar. |
| **MuscleWiki API** | [Termos](https://api.musclewiki.com/api-terms): 2.1 proíbe "download, export, copy, store" de vídeo/miniatura/bodymap, incluindo "CDN storage, cloud storage"; 2.2 proíbe "re-host"; seção 3: vídeo só cache transitório; seção 4: proíbe usar o conteúdo para **treinar modelos de ML/IA sem permissão escrita** (visão computacional não é citada pelo nome) | **Não** | Descartar (confirmado). |
| **Mixamo** (Adobe) | Adobe Community, "Mixamo FAQ – Licensing" (post da Adobe, 2022): uso "free, with no licensing or royalty fees, for unlimited commercial or non commercial use"; "really the only thing you can't do is distribute the raw character and animation files"; lista "Movies/Videos", "Illustrations and Prints" como usos permitidos; **proíbe treinar modelos de ML** com o conteúdo; atribuição não obrigatória ([post](https://community.adobe.com/questions-696/mixamo-faq-licensing-royalties-ownership-eula-and-tos-589400)). A FAQ do helpx (`helpx.adobe.com/creative-cloud/faq/mixamo-faq.html`) me devolveu 403 e o PDF de termos adicionais (jun/2021) não extraiu texto; a cláusula "Restriction on AI/ML" que cobre também "output" veio só de resumo de terceiro [incerto] | Sim para o **render** (vídeo), não para o arquivo 3D/FBX. Sem frase oficial dizendo "pode servir o render a todos os usuários de um app" [incerto]; a prática comum e a lista de usos apontam que sim | Viável, com a ressalva acima. O repositório nunca recebe FBX/personagem, só o clipe renderizado. |
| **Blender** | GPL só para o programa; o que você cria (render, `.blend`) é seu. Fonte oficial: FAQ "GPL for artists" no archive.blender.org (a página me devolveu 403 na leitura; texto visto via resumo de busca) [incerto: reler no navegador] | Sim | Sem restrição para o render. |
| **Z-Anatomy** (modelo anatômico 3D para Blender) | CC BY-SA 4.0, baseado em BodyParts3D (CC-BY-SA 2.1 Japão); alguns órgãos têm licença com NC. Pacote completo é derivado misto; para uso comercial, excluir ouvido interno e rim | Duvidoso: o render pode ser "adaptação" e herdar share-alike | Só se o dono aceitar os clipes sob CC BY-SA. Sem rig humano pronto [incerto]. |
| **Higgsfield** | [Preços](https://higgsfield.ai/pricing.md): Free sem créditos; Starter US$ 19 (270 créditos, só "modelos selecionados"); Plus US$ 59 (1.200); Ultra a partir de US$ 129 (3.000). [Termos](https://higgsfield.ai/terms): o usuário é dono dos outputs, "does not restrict your commercial use of Outputs" (§4.4, §5.1(e)), **sem diferença entre plano grátis e pago**; mas o usuário dá a Higgsfield licença para usar inputs e outputs para **treinar seus modelos**; outputs "may not be unique across users"; proíbe usar outputs para treinar outras IAs (§5.2(iv)). [MCP](https://higgsfield.ai/mcp): `https://mcp.higgsfield.ai/mcp`, "35+ modelos", sem chave de API; a página não diz como cobra por chamada, só que o agente deve "mostrar o preço antes de começar". **Custo por clipe: não achei na fonte oficial** (só em blogs de terceiros, que divergem entre si) [incerto] | Sim (o output é do usuário) | Assinatura mensal não cabe num teste de ~US$ 20 e o custo por clipe é incerto: ver seção 6. |
| **Runway** (API) | [Preços da API](https://docs.dev.runwayml.com/guides/pricing/): crédito US$ 0,01; `gen4_turbo` 5 créditos/s (US$ 0,05/s); `gen4.5` US$ 0,12/s; `veo3.1` US$ 0,40/s com áudio, US$ 0,20 sem; `veo3.1_fast` US$ 0,15/s com áudio, US$ 0,10 sem; `kling3.0_standard` US$ 0,09/s sem áudio; `kling3.0_pro` US$ 0,12/s. [Termos](https://runway.com/terms-of-use): não reivindica propriedade dos outputs, "does not restrict your commercial use of your Outputs"; recebe licença perpétua para treinar os modelos dela; outputs podem se repetir entre usuários. Apps feitos pela API devem exibir "Powered by Runway" (aplica-se a apps que usam a API em produção; **não** a arquivos que geramos uma vez e guardamos) [incerto: confirmar nos termos da API] | Sim | **Melhor lugar para o teste pago**: pré-pago, sem assinatura, três modelos de vídeo no mesmo saldo. Mínimo de recarga US$ 10 só em fonte de terceiro [incerto]. |
| **Google Veo** (direto) | Preços por segundo só em fonte de terceiro (Veo 3.1 Fast US$ 0,10/s a 720p, Lite US$ 0,05/s, Standard US$ 0,40/s, todos com áudio; sem faixa grátis); a página oficial `aistudio.google.com/docs/pricing` é longa e não li a parte do Veo [incerto]. Os preços oficiais **via Runway API** estão na linha acima | Sim, pelos termos gerais [incerto: não li os termos do Veo] | Usar via Runway no teste. |
| **Kling** (direto) | Preço oficial só via Runway (linha acima). Termos de saída do Kling não lidos [incerto] | [incerto] | Idem. |

Observação jurídica curta (não é parecer): saída **puramente gerada por IA** pode não ter proteção de direito autoral em alguns países, e nenhum provedor garante exclusividade (Higgsfield e Runway dizem que outputs "may not be unique"). Para uma biblioteca interna de demonstração isso importa pouco; importa se o dono quiser licenciar os clipes a terceiros. Registro aqui para o dono decidir, sem aprofundar.

## 2. Cobertura do catálogo atual

Catálogo (`packages/core/src/catalog.ts`): **132 itens**, sendo **122 exercícios de força** e 10 de cardio (esteira, bike etc.).
Por músculo: peito 13 · costas 19 · **ombro lateral 14** · ombro post. 8 · **bíceps 16** · **tríceps 14** · quadríceps 11 · posterior 5 · glúteo 7 · panturrilha 6 · abdômen 9.
Prioridade da issue: **ombro lateral (14), bíceps (16), tríceps (14) = 44 exercícios**.

Método: cruzei pelo **nome em inglês** (sem ver todas as imagens). "Exato" = mesmo exercício e equipamento; "parcial" = variação próxima (mesmo padrão, outro implemento ou pegada); "sem par" = não achei. É estimativa manual, vale como ordem de grandeza.

| Fonte | 122 de força: exato / parcial / sem par | Prioridade (44): exato / parcial / sem par | Tipo de mídia |
|---|---|---|---|
| free-exercise-db | 122 / 0 / 0 (os IDs do catálogo vêm de lá) | 44 / 0 / 0 | 2 fotos estáticas, **direito não comprovado** |
| Everkinetic e derivados (ABaiMate, workout-guide) | **84 / 18 / 20** (69% exato; 84% com parcial) | ombro 7 / 3 / 4, bíceps 14 / 2 / 0, tríceps 12 / 2 / 0 = **33 / 7 / 4** | 2 a 3 quadros estáticos; ABaiMate já vem com o músculo em vermelho |
| RepDB (free e pago) | não medi o total; priorização abaixo | ombro 9 / 3 / 2, bíceps 13 / 3 / 0, tríceps 10 / 4 / 0 = **32 / 10 / 2** | free: 2 quadros; pago: loop em **551 de 708** exercícios (78%) [incerto quais dos nossos] |
| ExerciseDB.io | 1.394 exercícios; não cruzei (só tenho os nomes via compra ou amostra) [incerto] | [incerto] | GIF 180/360 px, uma figura "generally male" |
| wger (vídeos) | ~93 exercícios com vídeo; cruzamento não feito | baixo (poucos vídeos de ombro/braço) [incerto] | vídeo de pessoa real, CC-BY-SA |
| Mixamo | clipes confirmados em projetos de terceiros: Air Squat, Push Up, **Bicep Curl**, Jumping Jacks; **não achei** elevação lateral nem tríceps na polia [incerto: não abri o catálogo do Mixamo, que exige login] | 1 de 44 confirmado | animação de esqueleto; o resto precisa de **pose manual no Blender** |

Sem par no Everkinetic (os que sobrariam para gerar): elevação lateral com elástico, elevação em Y (scaption), elevação lateral inclinada unilateral, elevação lateral na polia baixa unilateral, face pull, crucifixo inverso na máquina, rotação externa com elástico, remada para ombro posterior, remada articulada, remada curvada com halteres, remada unilateral (serrote), retração escapular, elevação pélvica com barra, pull-through, elevação de pernas na barra, dead bug, prancha, abdominal infra, abdominal na máquina, polichinelo. Ou seja, **o que falta está concentrado em ombro lateral/posterior, remadas e core**, justamente onde a prioridade do dono pede mais.

## 3. Testes gratuitos que rodei (em `p01-clipes/`, fora do repositório)

| Teste | Resultado |
|---|---|
| Cross-fade entre início e fim de uma ilustração aberta (Everkinetic, elevação lateral) | **Reprovado.** A pose final é mais larga que a inicial e o enquadramento muda; no meio do fade aparecem duas figuras sobrepostas. Arquivo: `free/ek-lateral-pingpong.webm` (146 KB, 480×480, 2,4 s). |
| Cross-fade entre os 2 quadros do ABaiMate (mesma tela 288×288, cinza + vermelho) | **Reprovado** pelo mesmo motivo (figuras deslocadas). Arquivo: `free/abm-lateral-pingpong.webm` (45 KB). Conclusão: com 2 quadros só dá **alternância seca** (flip-book 1 quadro por ~0,8 s) ou interpolação feita por quem desenha; não dá para o app "inventar" o meio. |
| Piso de tamanho com as fotos atuais (cross-fade 3 s, 360 px, VP9 CRF 36 e H.264 CRF 30) | 20 KB (WebM) e 19 KB (MP4). Só prova que o formato cabe com folga; **não representa movimento real**. Movimento real a 480×480 deve ficar entre 100 e 300 KB [incerto: medir no teste pago]. |
| react-body-highlighter: tem deltoide lateral? | **Não**: só `front-deltoids` e `back-deltoids`. Para "ombro lateral em vermelho" serve só como aproximação; a D-02 vai precisar de um polígono próprio. |
| Blender + Mixamo | **Não rodei.** Blender não está instalado, o Mixamo exige conta Adobe (passo humano) e o disco livre é de ~6 GB. Ficou para o teste da seção 6, caminho B. |

## 4. Formato e hospedagem

- **Clipe:** WebM VP9 (principal) + MP4 H.264 (reserva para Safari/iOS antigo), 480×480 (lista usa 360), 24 fps, 3 a 4 s em loop, sem áudio, alvo ~300 KB.
- **Capa:** WebP ~8 KB do primeiro quadro (também é o que aparece com "reduzir movimento" ativo).
- **Marcação:** `<video muted loop playsinline preload="none" poster="...">`; só toca quando visível (IntersectionObserver); com `prefers-reduced-motion: reduce` mostra só a capa; sem script inline (regra do app).
- **Servir:** o Worker lê do R2 e **precisa responder `Range`** (Safari recusa `<video>` sem 206). Rota autenticada, com `Cache-Control` longo e nome com hash, para o navegador não rebaixar.
- **Cota do R2** ([preços](https://developers.cloudflare.com/r2/pricing/), lido hoje): grátis 10 GB-mês de armazenamento, 1 milhão de operações classe A e 10 milhões de classe B por mês, **saída (egress) grátis**. 300 clipes × 300 KB ≈ **90 MB** (+ ~2,5 MB de capas): menos de 1% da cota. Acima do grátis o preço é US$ 0,0185/GB-mês para assinaturas novas; irrelevante nesta escala.
- **Limite do R2:** o domínio `r2.dev` é só para teste; produção atrás do Worker (já é o desenho do app).
- **Hoje:** o bucket `ciclo-media` guarda mídia **por pessoa** com chave `u/<user_id>/...` e a tabela `media` tem `user_id` obrigatório. Não há mídia compartilhada. Clipes de catálogo **não podem** viver nesse prefixo (apagar a conta apaga `u/<user_id>/`).

## 5. Modelo de dado proposto (sem implementar)

Princípio: mídia **do catálogo** (uma por exercício, igual para todos) separada da mídia **pessoal**. Só a conta de administração sobe; todo mundo lê.

```sql
-- apps/worker/migrations/<próximo número livre>_<issue>_catalogo_midia.sql  (rascunho)
-- Mídia compartilhada do catálogo: sem user_id de propósito (é a mesma para todos). Só a conta de
-- administração escreve; leitura exige sessão. Chave sempre sob "catalogo/", nunca "u/<user_id>/".
CREATE TABLE catalogo_midia (
  exercise_id TEXT PRIMARY KEY,                       -- ID do catálogo (ex.: Side_Lateral_Raise)
  clip_key   TEXT NOT NULL UNIQUE CHECK (clip_key LIKE 'catalogo/%'),
  clip_mime  TEXT NOT NULL CHECK (clip_mime IN ('video/webm','video/mp4')),
  clip_bytes INTEGER NOT NULL CHECK (clip_bytes BETWEEN 1 AND 2000000),
  poster_key TEXT NOT NULL CHECK (poster_key LIKE 'catalogo/%'),
  origem     TEXT NOT NULL CHECK (origem IN ('ia','blender','comprado','ilustracao')),
  licenca    TEXT NOT NULL,                           -- ex.: 'proprio', 'CC-BY-SA-4.0:Everkinetic'
  atribuicao TEXT,                                    -- texto exigido pela licença, se houver
  versao     INTEGER NOT NULL DEFAULT 1,              -- sobe a cada troca (quebra o cache)
  updated_at INTEGER NOT NULL
);
```

Pontos que exigem decisão ou ADR antes do código:
- **Exceção à regra "SQL sempre filtrado por `user_id`":** a tabela é global por desenho. Precisa de ADR curto dizendo que `catalogo_midia` é a única tabela sem dono e por quê (leitura pública autenticada, escrita só admin).
- **Upload:** rota só da conta de administração (a do papel `owner` separado, migration 0248), com Face ID recente, validando mime, tamanho (≤ 2 MB), magic bytes e chave `catalogo/<exercise_id>/<versao>.<ext>`. Alternativa mais simples para as primeiras dezenas de clipes: script local de administração que envia ao R2 por binding, sem rota nova.
- **Atribuição:** se algum clipe vier de fonte CC BY-SA, a tela precisa mostrar o crédito (campo `atribuicao`) e `THIRD_PARTY.md` entrar na mesma PR.
- **Leitura:** `GET /api/catalogo/midia/:exercise_id` (e `/poster`), `Range`, `ETag` pela `versao`. A hidratação do catálogo no front pode receber `midia?: { versao }` e o app só pede o clipe se existir.
- O "músculo em vermelho em SVG" continua sendo a opção da D-02 (mapa estático); o clipe e o mapa não se excluem.

## 6. Teste pago proposto (PRECISA DO OK DO DONO; nada disso foi rodado)

### 6.1 Escolha das 5 situações (as mesmas nos dois caminhos)

| # | Exercício (ID do catálogo) | Por que entra |
|---|---|---|
| 1 | `Side_Lateral_Raise` (elevação lateral com halteres) | prioridade 1 (ombro lateral); braço abre para o lado |
| 2 | `Cable_Seated_Lateral_Raise` (elevação lateral na polia) | ombro lateral com aparelho; testa cabo e banco |
| 3 | `Dumbbell_Bicep_Curl` (rosca direta) | bíceps; movimento do cotovelo, antebraço gira |
| 4 | `Triceps_Pushdown` (tríceps pulley) | tríceps; polia alta, cotovelo fixo |
| 5 | `Pushups` (flexão) | corpo no chão, perspectiva lateral, mais difícil de manter anatomia |

### 6.2 Prompt de estilo único (em inglês, como os modelos respondem melhor)

Usar **o mesmo bloco** em todos os modelos; só troca a linha do exercício.

```
STYLE (fixed): A smooth, matte, light-gray anatomical mannequin, no face, no hair, no clothing details
except plain dark-gray shorts. Neutral studio, plain off-white background, soft even light, no shadows
on the floor except a faint contact shadow. Fixed locked-off camera, three-quarter front view, the whole
body always in frame, centered, square 1:1. Only the working muscle is tinted solid red (#E5484D), the rest
of the body stays gray. Slow, controlled tempo, full range of motion, smooth seamless loop of 4 seconds
(the last frame matches the first). Correct human anatomy, two arms, two legs, five fingers per hand, no
extra limbs, no text, no logos, no watermark, no other people.

EXERCISE (changes per clip): <movimento descrito em 1 frase, com implemento e posição>
TARGET MUSCLE IN RED: <ex.: lateral (middle) deltoid, both shoulders>
```

Linhas por clipe: 1 "Standing dumbbell lateral raise: arms rise out to the sides to shoulder height with a slight elbow bend, then lower slowly. Red: lateral deltoid." · 2 "Seated cable lateral raise, one arm, cable from low pulley on the opposite side. Red: lateral deltoid." · 3 "Standing dumbbell biceps curl, elbows pinned to the sides, forearms rise and lower. Red: biceps brachii." · 4 "Standing cable triceps pushdown with a straight bar, elbows pinned, forearms push down to full extension. Red: triceps." · 5 "Push-up in side view, body straight, chest lowers to near the floor and presses back up. Red: pectoralis major and triceps."
(O hex do vermelho deve vir do token do `docs/DESIGN.md` quando o dono aprovar; `#E5484D` é provisório.)

### 6.3 Roteiro e critérios

**Caminho A: IA de vídeo, Runway API (pré-pago, uma recarga, sem assinatura)**
1. Recarregar US$ 20 no portal de desenvolvedor da Runway (mínimo de recarga é US$ 10 em fonte de terceiro [incerto]).
2. Rodar os 5 clipes de 5 s nos **três** modelos com o mesmo prompt: `gen4_turbo` (precisa de imagem do primeiro quadro; gerar 1 imagem-base por exercício com o mesmo bloco de estilo), `kling3.0_standard` e `veo3.1_fast`, **sem áudio**. Até 2 tentativas por clipe.
3. Guardar cada saída com: modelo, prompt, semente (se houver), segundos, créditos gastos (print do portal).
4. Cortar loop de 4 s e codificar em WebM/MP4 no tamanho da seção 4 para medir KB reais.

Custo máximo do teste (cada modelo: 5 clipes × 5 s × 2 tentativas = 50 s):

| Modelo | US$/s (sem áudio) | 50 s |
|---|---|---|
| `gen4_turbo` | 0,05 | 2,50 (+ imagens-base: ~US$ 0,01 a 0,05 cada [incerto]) |
| `kling3.0_standard` | 0,09 | 4,50 |
| `veo3.1_fast` | 0,10 | 5,00 |
| **Total** | | **≈ US$ 12** (teto do teste: US$ 20, folga para uma segunda rodada de prompt) |

Higgsfield **não** entra no teste: o plano que cabe (Starter, US$ 19/mês) só dá "modelos selecionados", tem 270 créditos e eu não achei custo por clipe na fonte oficial; é assinatura que renova. Se o dono preferir usar o MCP dela (a vantagem é o Claude chamar direto), a recomendação é rodar **uma** geração de cada modelo disponível e ler o preço antes de confirmar, já que o MCP promete mostrar o preço antes de gerar.

**Caminho B: Mixamo + Blender (US$ 0, custa horas)**
1. Instalar Blender (gratuito) e criar conta Adobe gratuita no Mixamo (passo humano).
2. Personagem: manequim cinza simples (Mixamo ou modelo CC0 [incerto: confirmar licença do modelo escolhido]); câmera fixa, luz fixa, fundo off-white.
3. Clipes: `Bicep Curl` existe no Mixamo; para elevação lateral, tríceps na polia e flexão (a flexão existe, `Push Up`) o resto é **pose-a-pose manual** (2 a 3 poses-chave com interpolação), porque não achei clipe pronto [incerto].
4. Músculo em vermelho: pintar grupos de vértices/textura por músculo (1 vez por personagem; reaproveita nos 5).
5. Render em Cycles/Eevee, 480×480, 96 quadros, mesmo codec.
6. Anotar o tempo gasto por clipe (é o custo real desse caminho).

**Tabela de avaliação (preencher para cada clipe e cada caminho; 0 a 3)**

| Critério | O que olhar | Reprova se |
|---|---|---|
| Anatomia | 2 braços, 2 pernas, 5 dedos, articulações dobram no lugar certo | membro duplicado, cotovelo ao contrário |
| Forma do exercício | o movimento é o do exercício (amplitude, cotovelo fixo na rosca, etc.) | faz outro exercício |
| Músculo em vermelho | só o músculo-alvo, estável o clipe todo, sem pintar o corpo inteiro | vermelho pula de lugar ou some |
| Estilo | os 5 clipes parecem do mesmo "boneco" (cor, luz, câmera) | personagens diferentes entre clipes |
| Loop | último quadro = primeiro, sem salto | corte visível |
| Tamanho | KB no formato final | > 400 KB a 480 px |
| Custo | US$ (ou horas) por clipe **aprovado** | — |

Regra de decisão sugerida: um caminho "passa" se **≥ 4 de 5** clipes ficam aprovados em até 2 tentativas, com nota ≥ 2 em anatomia e forma. Empate: o mais barato por clipe aprovado.

## 7. Caminhos comparados

| Caminho | Custo em dinheiro | Visual pedido (boneco + músculo vermelho + movimento) | Licença | Risco principal |
|---|---|---|---|---|
| 1. Manter fotos atuais | 0 | não (foto de pessoa, sem destaque) | **não comprovada** | jurídico, já em produção |
| 2. Ilustração aberta estática (ABaiMate/Everkinetic) com músculo vermelho, 2 quadros alternados | 0 | **parcial**: boneco + vermelho, sem movimento suave | CC BY-SA 4.0 + atribuição (2 créditos) | share-alike nos derivados; ~69% de cobertura exata; falta justo ombro lateral variado e remadas |
| 3. RepDB pago | US$ 499 (+99 feminino) | **provável**, a confirmar na amostra | comercial clara, sem atribuição | a confirmar: visual, vermelho e cobertura dos nossos 122 [incerto] |
| 4. ExerciseDB.io pago | US$ 199 ou 599 | não (GIF de baixa resolução, figura não confirmada, sem vermelho) | comercial clara | estilo e tamanho não batem com o app |
| 5. IA de vídeo (Runway/Kling/Veo/Higgsfield) | ≈ US$ 12 teste; US$ 28 a 150 produção (seção 9) | **sim, se passar no teste** | outputs do usuário; sem exclusividade | consistência de personagem e anatomia entre 100+ clipes |
| 6. Mixamo + Blender | 0 + horas | **sim**, mais consistente por construção | render livre; arquivo 3D não redistribuível | tempo por exercício novo; ombro lateral e tríceps sem clipe pronto |

## 8. Recomendação

1. **Agora, sem gasto, e antes de qualquer animação:** abrir decisão do dono sobre as fotos de origem duvidosa. Substituto gratuito e juridicamente claro: caminho 2 (ilustração CC BY-SA 4.0 com atribuição), que já traz o músculo em vermelho para ~84% do catálogo (exato + parcial). Isso resolve o risco e já entrega parte da ideia do dono (boneco + vermelho), ainda que sem movimento fino.
2. **Teste pago do caminho 5 com o ok do dono (≈ US$ 12, teto US$ 20)** e, em paralelo, o caminho B (US$ 0, só horas). Decidir pela tabela da seção 6.3. Expectativa honesta: IA de vídeo deve ganhar em **velocidade e cobertura** (resolve ombro lateral e remadas sem pose manual); Blender deve ganhar em **consistência**. Se a IA falhar em consistência, o caminho 3 (RepDB, US$ 499 uma vez) vira o plano B e merece a amostra gratuita antes de qualquer compra.
3. **Produção só depois do teste.** Ordem: 44 exercícios prioritários (ombro lateral, bíceps, tríceps), depois o resto dos 122. Meta de piloto: 44 clipes.
4. **Não usar** ABaiMate/Everkinetic como imagem de referência para a IA: o clipe gerado viraria derivado CC BY-SA e o RepDB proíbe alimentar modelos generativos com as imagens dele.
5. **Não adotar:** MuscleWiki (proíbe guardar), ExerciseDB Pro/RapidAPI (direito acaba com a assinatura), wger como base (cobertura e estilos).
6. **Decisão do dono (2026-12-13, #460), parte 1 feita:** as 260 fotos do free-exercise-db **saíram da produção** (pasta `apps/web/public/img/ex/` e `scripts/catalogo-imagens.mjs` removidos; IDs e JSON do catálogo mantidos; no lugar, um ícone neutro nas listas e o mapa de músculos no detalhe). Reescrever o histórico do git: só com advogado, fora do escopo.
7. **Próximo passo, caminho 2 (ainda não feito; nada foi baixado):** trocar por ilustração CC BY-SA 4.0 do open-exercise-muscles (ABaiMate; código MIT, imagens CC BY-SA 4.0) sobre o traço do Everkinetic (CC BY-SA 4.0, Greg Priday). Exigências: (a) **as duas atribuições** em `THIRD_PARTY.md` e visíveis no app (ex.: rodapé do detalhe do exercício: "Ilustrações: Everkinetic (Greg Priday) e open-exercise-muscles (ABaiMate), CC BY-SA 4.0"), com link da licença e aviso de alterações (recolorir/converter); (b) manter CC BY-SA 4.0 nas imagens derivadas (share-alike, só nas imagens, não no código); (c) mapa de equivalência ID do catálogo para exercício da fonte (cobre ~84% exato ou parcial); (d) converter para WebP pequeno, com teste de orçamento de bytes; (e) revisor-lgpd antes de entrar. Os 16% sem par ficam sem imagem (ícone/mapa).

## 9. Custo total estimado

| Item | Valor | Obs. |
|---|---|---|
| Armazenamento e tráfego no R2 | US$ 0 | ~90 MB de 10 GB grátis; saída grátis |
| Teste pago (Runway, 3 modelos × 5 clipes × 2 tentativas) | ≈ US$ 12 (teto US$ 20) | proposto, aguarda ok |
| Piloto IA, 44 clipes prioritários (5 s × ~2,5 tentativas) | US$ 28 (`gen4_turbo`) a US$ 55 (`veo3.1_fast`); `kling3.0_standard` US$ 50 | 550 s × US$/s; mais as imagens-base se for `gen4_turbo` |
| Catálogo todo, 122 de força | US$ 76 (`gen4_turbo`), US$ 137 (`kling3.0_standard`), US$ 152 (`veo3.1_fast`) | 1.525 s × US$/s |
| Alternativa paga pronta | US$ 499 (RepDB Standard) ou US$ 199 a 599 (ExerciseDB.io) | uma vez; sem atualizações no ExerciseDB.io |
| Mixamo + Blender | US$ 0 | horas por exercício [incerto, medir no teste] |
| Ilustração aberta (caminho 2) | US$ 0 | atribuição obrigatória |

As contas de produção supõem 5 s por clipe e 2,5 tentativas médias, sem áudio, 720p. Se o teste mostrar mais tentativas por clipe aprovado, o custo sobe linearmente.

## 10. Issues de código sugeridas (uma zona cada)

| # | Título | Zona | Depende de |
|---|---|---|---|
| A | Trocar as imagens do catálogo por fonte com direito claro (ilustração CC BY-SA 4.0 + tela de créditos + `THIRD_PARTY.md`); remover fotos do free-exercise-db do app | catalogo | decisão do dono (seção 8, item 1) |
| B | ADR: `catalogo_midia` como única tabela global (sem `user_id`), com leitura autenticada e escrita só da administração | docs/adr | — |
| C | Migration `catalogo_midia` + rota `GET /api/catalogo/midia/:id` com `Range`, `ETag` e cache | worker | B |
| D | Envio de clipe de catálogo só pela conta de administração (script local ou rota com Face ID recente), validando mime, tamanho e magic bytes | worker | C |
| E | Componente de clipe no cartão do exercício: `muted loop playsinline`, capa, só toca visível, `prefers-reduced-motion` mostra a capa, sem script inline, toque ≥ 44 px | web | C |
| F | Script de pipeline de clipes (codificar WebM/MP4/capa, medir KB, falhar acima do orçamento), no estilo de `scripts/catalogo-imagens.mjs`, sem baixar nada de terceiro | scripts | resultado do teste (seção 6) |
| G | Polígono de deltoide lateral e vermelho no mapa SVG (já previsto na D-02) | web | D-02 |
| H | Produção dos 44 clipes prioritários (execução, não código) | catalogo | teste aprovado + ok de gasto |

## 11. O que ficou sem confirmar

- Texto completo dos termos adicionais do Mixamo e da FAQ do helpx (403 / PDF ilegível): a permissão de **servir o render** a todos os usuários não tem frase oficial literal.
- Se o GIF do ExerciseDB.io é pessoa filmada ou figura 3D; se a amostra paga do RepDB tem o músculo em vermelho; quais dos 122 exercícios a animação paga do RepDB cobre.
- Custo por clipe e por crédito do Higgsfield na fonte oficial; termos de saída do Kling e do Veo; recarga mínima da Runway.
- Se Blender "GPL for artists" continua com a mesma redação (a página oficial devolveu 403).
- Ritmo de manutenção do ABaiMate (2 commits visíveis).
- Aspecto jurídico de share-alike para clipes derivados de CC BY-SA dentro de um app comercial: precisa de parecer, não é conclusão desta pesquisa.

## 12. Arquivos dos testes (fora do repositório)

`../myko-design-preview/p01-clipes/` · `free/` (cross-fades, piso de tamanho, quadros de comparação) · `rbh/` (pacote MIT baixado só para conferir os músculos). Nada disso é para versionar.
