# Animações de exercício

Clipes 3D feitos no Mac com Blender, a partir de dados. **Exercício novo com peças que já existem é um JSON curto, sem código.** Regras do banco: veredito da #674.

## Comandos

Precisa de `blender` (5.3.1, a versão dos clipes aprovados), `ffmpeg`, `cwebp` e `python3`. Só no Mac; a CI não renderiza.

```bash
npm run animacoes:preparo                 # uma vez por clone: baixa a malha CC0, confere e gera o boneco
npm run animacoes -- Side_Lateral_Raise   # um ou mais IDs
npm run animacoes -- ombro_lat            # ou todos de uma porção principal
npm run animacoes -- <id> --prova         # rápido: só 4 quadros de cada tema, sem vídeo
```

Sem argumento, faz todas as fichas. `--par 2` muda quantos rodam juntos (padrão 3). Um exercício leva de 1,5 a 5 minutos, conforme o uso do Mac.

Tudo sai em `scripts/animacoes/.saida/`, fora do git: `index.html` (galeria para revisar, separada pela porção principal), `clipes/<id>/` (WebM, MP4 e capa dos dois temas, mais `medidas.json` com os md5) e `quadros/<id>/`.

## Criar um exercício

1. Escolha o molde mais parecido em `scripts/animacoes/moldes/`.
2. Crie `scripts/animacoes/fichas/<ID do catálogo>.json` com o molde, **só o que muda**, a adaptação e as fontes.
3. Rode `npm test` e depois `--prova`. O render para se a conferência falhar: ângulo fora da faixa ou a mais de 8° da ficha, implemento dentro do corpo (mais de 12 mm; no cabo e no elástico conta quanto o fio entra na pele), mão ou pé fora do lugar (mais de 5 mm), alavanca que muda de comprimento (mais de 5 mm), perna torcida (mais de 90° entre bacia, coxa e canela), barra guiada ou roldana de carrinho fora do trilho (mais de 5 mm) ou corpo longe do que está em `encosta`. Junta que o apoio resolve (a perna que não segura a bacia, a mão no chão) sai em `pelo_apoio` e não conta como desvio. Com a mão guiada em linha reta (barra, polia), o cotovelo entre dois quadros-chave só não pode passar mais de 8° da faixa deles; a diferença para a ficha sai em `cotovelo_guiado`.
4. Gere o clipe e revise na galeria.

Uma ficha inteira (os números são só de exemplo):

```json
{
  "molde": "rosca",
  "angulos": { "ombro_plano": [-20, -20, -10] },
  "camera": { "azimute": 50 },
  "adaptacao": "O que não veio das fontes e foi decidido pela geometria.",
  "fontes": [{ "titulo": "Nome do artigo", "url": "https://...", "leitura": "texto completo", "usado_para": "ângulo do ombro" }]
}
```

Nome, como fazer, erros comuns e porções pintadas **vêm do catálogo** pelo ID; não repita na ficha. Só se o destaque precisar ser outro, use `"porcoes": ["principal", "secundária", ...]`.

A ficha junta com o molde em um nível só: objeto com objeto, e o resto a ficha troca inteiro. Numa opção de `montagem`, `null` tira a que veio do molde.

- `quadros`: posição de cada quadro-chave no movimento, de 0 a 1.
- `angulos`, em graus: uma lista tem um valor por quadro-chave; um número sozinho vale em todos. `polo` é a direção do cotovelo (vetor), sempre em lista.
- `meia_largura` e `eixo` da pegada também podem ir em `angulos`, para mudar ao longo do movimento (a corda que abre no fim).
- `pegada.polegar: "fechado"`: o polegar dá a volta no pegador. Sem isso ele fica esticado ao lado, como nos primeiros clipes. `pegada.dedos: "aberta"` abre a mão que não segura nada (no peito, no quadril, no ar).
- `montagem.joelhos_no_chao: true`: na `prancha`, o corpo gira nos joelhos em vez da ponta dos pés (flexão de joelhos).
- `montagem.parede`: o `y` de uma parede, na `prancha` (flexão na parede). As mãos vão nela, na altura do ombro mais `mao_recuo`, com os dedos para cima, e o corpo gira nos tornozelos. O implemento `parede` desenha a parede, translúcida para não esconder o peito.
- `montagem.parede_eixo: "x"`: a parede fica de lado, e `parede` é o `x` dela. Com as mãos `chao`, a palma vai no `mao_ponto` (apoio de equilíbrio numa perna só); a opção `y` do implemento centra a parede ali.
- `montagem.ponta_alta`, em graus, na `ponte`: só o calcanhar apoia e a ponta do pé sai do chão.
- `"constante": true` numa fase: velocidade igual do começo ao fim, sem acelerar nem frear. É para o movimento em ciclo (os passos), que não pode parar na emenda.
- `montagem.axila: true`: com o braço acima de 90°, a axila fica com o tronco em vez de estufar para o lado (a correção cresce até 160°). Use em quem leva o braço acima da cabeça.
- `encosta`: `[["quadril", "colchonete", 5]]` = essa parte do corpo fica a no máximo 5 mm desse implemento o tempo todo. Partes: `cabeca`, `mao`, `braco` (do ombro ao cotovelo), `antebraco` (do cotovelo ao punho), `ombro`, `quadril`, `perna`, `pe`, `tronco` (bacia, coluna, peito e coxa: a barra que sobe rente). Vale para os dois lados; com `"outro"` no fim, só para o lado de `outro_lado`, e com `"este"`, só para o lado que trabalha.
- Tronco fora do plano, em `angulos`: `giro` roda a coluna no próprio eixo (quase todo no peito) e `lateral` dobra para o lado; + = esquerda. O outro lado recebe o sinal trocado sozinho, então a ficha escreve o movimento uma vez só, mesmo que alterne (`[44, 0, -44]`).
- `fases`: de onde a onde, em quantos segundos, e se é a fase de esforço (o vermelho sobe). A duração do clipe é a soma.

## Publicar

Depois da revisão, a pasta de clipes vai para o R2 como está (o comando vem da #678):

```bash
npm run animacoes:publicar -- --pasta scripts/animacoes/.saida/clipes
```

Nela, cada subpasta é um ID do catálogo, com `{escuro,claro}.{webm,mp4,webp}` e `medidas.json`. Não crie outra subpasta ali: a publicação recusa tudo. Quadros e provas ficam na pasta irmã `quadros/`.

## Peças que existem

O número é quantos dos 139 exercícios de força cabem em cada peça. É plano: só têm ficha e clipe os que estão em `fichas/`.

**Base**, onde fica o corpo (`motor/bases.py`):

| Base | Serve para | Exercícios |
|---|---|---|
| `em_pe` | em pé, inclinado, passada, degrau e uma perna só. `pe_y`, `pe_z` e `calcanhar` movem o pé; `pe_x` abre as pernas; no salto, `pe_z` tira os pés do chão e a bacia vai junto | 53 |
| `sentado` | sentado, reclinado, deitado no chão, de bruços e de lado (`rola`). `sobe` levanta a bacia ao sentar, `joelhos` tomba os joelhos dobrados para um lado; deitado de lado, `inclina` nos ângulos levanta o quadril girando no tornozelo | 41 |
| `supino` | deitado no banco | 7 |
| `pendurado` | mãos presas e corpo que sobe: barra fixa, paralelas, mergulho | 7 |
| `ponte` | ombros e pés parados, quadril que sobe; prancha no antebraço | 6 |
| `panturrilha` | ponta do pé no degrau ou no chão (`bloco_altura` 0). `ombro_parado`: tronco deitado e apoiado nos antebraços, com o ombro parado (burrinho) | 5 |
| `carrinho` | pés parados numa plataforma e bacia que corre num trilho inclinado (hack). `trilho`, `pes_altura`, `bloco_altura`, `plataforma` | 1 |
| `ajoelhado` | joelho no chão ou no banco | 3 |
| `andar` | passos no lugar, um ciclo por movimento (`passo`, `pe_alto`; o outro lado leva `fase` 0.5) | 1 |
| `apoiado` | quadril parado no ar, em `quadril_altura`: banco romano. Para as pernas ficarem paradas, `quadril` anda junto com `tronco` | 1 |
| `sob_barra` | de costas sob uma barra baixa (`pega_altura`): corpo reto que gira nos calcanhares; a inclinação sai do cotovelo. `mao_recuo`: quanto a barra fica do ombro | 1 |
| `prancha` / `remada` / `leg_press` | flexão (com `dobra` nos ângulos, em V; `joelhos_no_chao`; `parede`) / remada baixa / leg press (com `tornozelo` nos ângulos, a ponta do pé fica na borda da plataforma e o calcanhar, solto) | 4 / 2 / 2 |

Com `quadril` nos ângulos, a perna fica no ar e segue só os ângulos, em qualquer base.

**Implemento** (`motor/implementos.py`; as opções estão no texto de cada função). A ficha pode juntar vários, e `null` tira o que veio do molde (só exercício de peso do corpo pode ficar sem nenhum):

| Implemento | Opções | Exercícios |
|---|---|---|
| `halteres` | um em cada mão, só um lado (`so`) ou um só nas duas mãos (`centro`) | 31 |
| `polia` | acessório (barra, barra larga, corda, triângulo, alça, tornozeleira) e lugar da roldana; `apoio_maos`, com a tornozeleira, a barra em que as mãos se apoiam; `batente: "polegar"` na corda que vem de baixo; `ponta`, o comprimento de cada lado da corda, do nó até a mão; `centro`, um puxador só nas duas mãos, com a roldana em qualquer lado; `lado`, na alça, põe a coluna por fora (puxar de lado) | 26 |
| `banco` | reto, de lado a lado na frente do corpo (`atravessado`) ou com encosto nas costas, no peito ou no flanco (`lado`); o ângulo vem do tronco. `suporte` guarda a barra, no reto ou no inclinado. `rolos` prende as pernas (banco declinado); `vao` divide a coluna do encosto em duas, para uma alavanca passar no meio | 24 |
| `barra` | reta, W (`w`) ou no Smith (`guiada`; um número acima de 1 é a altura dos trilhos); `protecao` é a almofada do meio | 22 |
| `colchonete` | | 19 |
| `maquina` | assento e um braço rígido que empurra canela, joelho, coxa ou mão (a mão anda no arco dele), ou que gira em cima do ombro com o pegador pendurado (`em: "cima"`: voador e o inverso dele; com `assento: "peito"` a coluna vai para a frente, depois das mãos). `trava` é o rolo em cima das coxas, `pegadas` ficam ao lado do assento e `estribo` sob os pés (adutora). `assento: "nenhum"` e `anilhas` no braço: uma alavanca só, no meio, de anilhas (cavalinho) | 17 |
| `banco_romano` | almofada no quadril, rolo atrás do tornozelo e placa nos pés, montados na inclinação das pernas | 1 |
| `degrau` | altura e lugar | 7 |
| `barra_fixa` | uma barra ou duas (`paralela`) | 6 |
| `assento_puxada` / `assento_remada` | bancos da puxada e da remada | 4 / 3 |
| `elastico` / `scott` | `elastico`: pisado; `entre`, de uma mão à outra, contornando o peito quando encosta; `preso: [x, y, z]`, na mão que trabalha e num poste ao lado. `scott`: `centro` e `comp` levam a almofada ao cotovelo sem pegar o peito, `coluna` afasta a coluna das pernas | 3 / 3 |
| `carrinho` | o aparelho da base `carrinho`: plataforma e trilhos parados; encosto, ombreiras e pegadores (mãos `alca_ombro`, com `pegada.eixo`) sobem com o corpo | 1 |
| `roda` / `leg_press` / `maquina_panturrilha` / `parede` | `maquina_panturrilha`: almofadas nos ombros ou, com `em: "quadril"`, um rolo na base das costas | 1 / 2 / 2 / 3 |

**Mãos** (`motor/maos.py`): `livre`, `barra`, `neutro`, `barra_costas`, `barra_frente` (na frente dos ombros; `polo` levanta os cotovelos), `barra_quadril` (a barra na dobra do quadril, segura dos lados), `chao`, `antebraco`, `alca`, `alca_ombro`.

**Moldes** (`moldes/*.json`), com uma ficha de exemplo:

| Molde | Exemplo | Molde | Exemplo |
|---|---|---|---|
| `elevacao` | `Side_Lateral_Raise` | `cadeira` | `Leg_Extensions` |
| `rosca` | `Incline_Dumbbell_Curl` | `leg_press` | `Leg_Press` |
| `extensao` | `Triceps_Pushdown` | `panturrilha` | `Standing_Calf_Raises` |
| `supino` | `Barbell_Bench_Press_-_Medium_Grip` | `ponte` | `Butt_Lift_Bridge` |
| `maquina_empurrar` | `Leverage_Chest_Press` | `deitado_de_lado` | `Side_Lying_Hip_Abduction` |
| `puxada` | `Wide-Grip_Lat_Pulldown` | `abdominal` | `Crunches` |
| `barra_fixa` | `Pullups` | `prancha` | `Plank` |
| `remada` | `Seated_Cable_Rows` | `roda_abdominal` | `Ab_Roller` |
| `remada_livre` | `One-Arm_Dumbbell_Row` | `flexao` | `Pushups` |
| `agachamento` | `Barbell_Full_Squat` | `paralelas` | `Dips_-_Triceps_Version` |
| `afundo` | `Dumbbell_Lunges` | `mergulho_banco` | `Bench_Dips` |
| `terra` | `Romanian_Deadlift` | `desenvolvimento` | `Seated_Dumbbell_Press` |
| `extensao_acima` | `Standing_Dumbbell_Triceps_Extension` | `extensao_deitado` | `Lying_Dumbbell_Tricep_Extension` |
| `rosca_barra` | `EZ-Bar_Curl` | `rosca_scott` | `Cable_Preacher_Curl` |
| `rosca_punho` | `Palms-Up_Barbell_Wrist_Curl_Over_A_Bench` | `caminhada` | `Farmers_Walk` |
| `crucifixo` | `Dumbbell_Flyes` | `supino_inclinado` | `Barbell_Incline_Bench_Press_-_Medium_Grip` |
| `alternado` | `Dead_Bug` | `salto` | `Star_Jump` |
| `afundo_parado` | `Split_Squat_with_Dumbbells` | `hack` | `Hack_Squat` |
| `de_brucos` | `Prone_W_Raise` | `hiperextensao` | `Hyperextensions_Back_Extensions` |
| `remada_curvada` | `Bent_Over_Two-Dumbbell_Row` | `crucifixo_inverso` | `Reverse_Flyes` |
| `afundo_atras` | `Dumbbell_Rear_Lunge` | `perna_polia` | `One-Legged_Cable_Kickback` |

`de_brucos` é deitado de barriga para baixo com a testa apoiada e a pausa de 2 s: serve ao W, ao Y e a outras elevações de bruços. `remada_curvada` é o tronco inclinado e parado: halteres, barra ou cavalinho.

`crucifixo_inverso` é o mesmo braço abrindo para trás, com o esforço na abertura e pausa no fim: serve ao voador inverso (`maquina` com `assento: "peito"`), aos cabos cruzados, ao elástico (`entre`), aos halteres com o tronco inclinado ou apoiado no banco e ao face pull (cotovelo que dobra).

`crucifixo` é o braço quase esticado que abre e fecha, com o cotovelo parado: serve ao banco reto e inclinado, ao voador (`maquina` com `em: "cima"`) e às duas polias do crossover.

`perna_polia` é a perna no ar com tornozeleira, apoiada na máquina da polia baixa: o coice de glúteo, e serve à abdução, à adução e à flexão de quadril no cabo. `afundo_atras` é o passo para trás, com o pé da frente parado.

`remada_livre` é o molde do braço apoiado no banco (uma mão e um joelho): serve à remada unilateral e ao coice.

`salto` é o molde do corpo que sai do chão: `pe_z` é a altura do pé, `pe_x` abre as pernas e `calcanhar` faz chegar e sair pela ponta do pé, em quadros-chave com uma fase `constante`. Com `calcanhar`, o pé aponta sempre para a frente e o `pes_giro` só abre o joelho para fora. Exercício só com o peso do corpo pode ficar sem implemento.

**Um lado só.** O corpo é calculado do lado esquerdo e espelhado. `outro_lado` traz só o que o direito tem de diferente. Só o lado que trabalha é pintado; se os dois trabalham (afundo), use `"trabalha": 1`. `montagem.apoio: "outro"` diz que é a outra perna que sustenta o corpo.

```json
"outro_lado": { "angulos": { "ombro_abducao": 12 } }
```

**Cabeça do músculo.** Vem do catálogo (`CABECA`), não da ficha: a cabeça sai em vermelho forte e o resto do músculo, claro. O boneco também tem as regiões `triceps_medial`, `antebraco_frente` e `antebraco_tras`, para usar em `porcoes`.


Tema (`temas.json`): só cores e luz; a cena é a mesma no `escuro` e no `claro`. Peça nova só com um exercício que a use, e nada de nome de exercício no motor: um teste impede os dois.

Origem e licenças: [procedencia.md](procedencia.md).
