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

Tudo sai em `scripts/animacoes/.saida/`, fora do git: `index.html` (galeria para revisar), `clipes/<id>/` (WebM, MP4 e capa dos dois temas, mais `medidas.json` com os md5) e `quadros/<id>/`.

## Criar um exercício

1. Escolha o molde mais parecido em `scripts/animacoes/moldes/`.
2. Crie `scripts/animacoes/fichas/<ID do catálogo>.json` com o molde, **só o que muda**, a adaptação e as fontes.
3. Rode `npm test` e depois `--prova`. O render para se a conferência falhar: ângulo fora da faixa, implemento dentro do corpo (mais de 12 mm) ou mão fora do lugar (mais de 5 mm).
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

A ficha junta com o molde em um nível só: objeto com objeto, e o resto a ficha troca inteiro.

- `quadros`: posição de cada quadro-chave no movimento, de 0 a 1.
- `angulos`, em graus: uma lista tem um valor por quadro-chave; um número sozinho vale em todos. `polo` é a direção do cotovelo (vetor), sempre em lista.
- `fases`: de onde a onde, em quantos segundos, e se é a fase de esforço (o vermelho sobe). A duração do clipe é a soma.

## Publicar

Depois da revisão, a pasta de clipes vai para o R2 como está (o comando vem da #678):

```bash
npm run animacoes:publicar -- --pasta scripts/animacoes/.saida/clipes
```

Nela, cada subpasta é um ID do catálogo, com `{escuro,claro}.{webm,mp4,webp}` e `medidas.json`. Não crie outra subpasta ali: a publicação recusa tudo. Quadros e provas ficam na pasta irmã `quadros/`.

## Peças que existem

| Peça | Onde | Hoje |
|---|---|---|
| Base (posição do corpo) | `motor/bases.py` | `em_pe`, `supino`, `sentado`, `remada`, `leg_press`, `panturrilha`, `prancha` |
| Implemento | `motor/implementos.py` | `halteres`, `barra_banco`, `barra_costas`, `polia_alta`, `polia_puxada`, `polia_baixa`, `leg_press`, `maquina_panturrilha`, `colchonete` |
| Mãos | `motor/cena.py`, em `pose` | `livre`, `barra`, `neutro`, `barra_costas`, `chao`, `alca`, `alca_ombro` |
| Porção pintada | `motor/boneco.py`, em `regioes` | mesmos IDs de porção do catálogo |
| Molde (família de movimento) | `moldes/*.json` | `elevacao`, `rosca`, `extensao`, `supino`, `agachamento`, `puxada`, `remada`, `leg_press`, `flexao`, `panturrilha` |
| Tema | `temas.json` | `escuro`, `claro`: só cores e luz, a cena é a mesma |

Peça nova só com um exercício que a use. Nada de `if` com nome de exercício no motor: um teste impede.

Origem e licenças: [procedencia.md](procedencia.md).
