# Procedência das animações de exercício

Como os clipes são feitos e de onde vem cada parte. Origem: #674 e #675. Data: 23/12/2026.

## 1. De onde vem a técnica

- A técnica (pegada, amplitude, ângulos, tempo, músculos) vem de **referências públicas em texto**: artigos e guias.
- Cada ficha em `scripts/animacoes/fichas/` lista suas fontes, com título, endereço e para que foi usada.
- O campo `leitura` diz o quanto foi lido:
  - `texto completo`: a página ou o artigo foi aberto e lido;
  - `leitura parcial (primeira parte)`: a página foi aberta, mas só a primeira parte foi lida;
  - `trecho no resultado de busca`: só um trecho foi visto. Serve de apoio, não de prova.
- **Quem fez:** a pesquisa e as fichas foram feitas por um agente de IA. O dono aprovou o visual dos clipes, mas não conferiu fonte por fonte.
- Duas fontes são da Wikipedia (CC BY-SA). Delas se usaram só fatos; nenhum texto ou imagem foi copiado.
- O campo `adaptacao` diz o que **não** veio das fontes e foi decidido pela geometria do boneco.

## 2. O que não é usado

- **Nenhum quadro, imagem ou vídeo de terceiro** foi baixado, copiado ou usado como insumo.
- Nada do YouTube, TikTok, RepDB, MuscleWiki, das fotos do free-exercise-db ou das ilustrações CC BY-SA.
- Nenhuma IA de imagem ou de vídeo.
- Nenhum dado pessoal: o boneco não representa ninguém.

## 3. Como o clipe é feito

1. O molde e a ficha dão os ângulos dos quadros-chave, o tempo de cada fase e a câmera.
2. O motor calcula a pose, a malha e os implementos em cada quadro.
3. O Blender desenha os quadros; `ffmpeg` e `cwebp` geram WebM, MP4 e capa.

No mesmo Mac e com as mesmas versões, a mesma ficha dá os mesmos arquivos finais. Prova de 23/12/2026: ao entrar no repositório, os 10 exercícios foram renderizados de novo e os 60 arquivos (WebM, MP4 e capa, nos dois temas) saíram iguais, byte a byte, aos clipes que o dono aprovou na #674. Nos quadros soltos, a placa de vídeo pode variar 1 pixel em 1 nível de 255.

## 4. Licenças

| Item | Uso | Licença |
|---|---|---|
| MakeHuman: malha base, alvos de corpo, esqueleto e pesos | base do boneco | **CC0 1.0** (`LICENSE.md`, seção C, e `LICENSE.ASSETS.md` do projeto) |
| Blender | desenhar os quadros | GPL, vale para o programa; a imagem gerada é de quem a fez |
| Motor das animações (`scripts/animacoes/motor/`) | código do Ciclo que roda dentro do Blender | **GPL-3.0-or-later** (`scripts/animacoes/motor/LICENSE`), porque usa a API `bpy` |
| ffmpeg e cwebp | gerar vídeo e capa | licenças dos programas; não alcançam o vídeo gerado |

- Os arquivos do MakeHuman vêm do repositório oficial `makehumancommunity/makehuman`, no commit fixo de `scripts/animacoes/insumos.json`, com o SHA-256 conferido. Não vão para este repositório.
- O código do MakeHuman (AGPL) **não** é usado, só os dados CC0.
- A GPL vale para a pasta do motor. Moldes, fichas, galeria, comandos e o resto do Ciclo seguem a PolyForm Noncommercial. Os vídeos e capas gerados não são código e continuam do dono.
- O rosto foi removido e a cabeça virou um ovoide liso. Halter, barra, banco, polias e máquinas são formas simples feitas por código, sem marca.

## 5. Aviso educativo

> As animações mostram a ideia geral do movimento e servem para lembrar o exercício. Elas não substituem médico nem profissional de Educação Física. Se um exercício doer, pare.

Segue `docs/legal/saude.md` e `docs/legal/termos.md`. A parte de CONFEF e de uso comercial continua na #579.

## 6. Limites conhecidos

- Os ângulos são típicos, não medidos em pessoas para este fim.
- Nenhum profissional de Educação Física revisou as fichas.
- Este registro trata de direito autoral e de conteúdo educativo. Não é parecer jurídico.
