# Terceiros

| Item | Uso | Licença |
|---|---|---|
| [free-exercise-db](https://github.com/yuhonas/free-exercise-db) | só os IDs e o JSON do catálogo (Unlicense). **As 260 imagens foram removidas da produção em 2026-12-13 (#460)**: origem e licença não comprovadas (issues #2 e #13 do repo; ver `docs/pesquisa/animacao-exercicio.md` §1 e §8); pasta `apps/web/public/img/ex/` e `scripts/catalogo-imagens.mjs` apagados. Seguem no histórico do git (reescrita só com advogado) | Unlicense só para código e JSON |
| _Pendente (#460, caminho 2)_: Everkinetic (Greg Priday) e open-exercise-muscles (ABaiMate) | ilustrações de exercício, **ainda não incluídas**; quando entrarem, as duas atribuições ficam aqui e no app | CC BY-SA 4.0 (imagens), MIT (código do ABaiMate) |
| TACO — Tabela Brasileira de Composição de Alimentos (NEPA/UNICAMP) | subconjunto compacto (49 alimentos, por 100 g) em `apps/worker/data/taco.min.json`; o Claude confere as estimativas de comida com ele (`ciclo_comida_dia`) | uso livre com citação |
| [Leaflet](https://leafletjs.com) 1.9.4 | mapa dos lugares (academias, casa, hotel), carregado só na tela com mapa (ADR-0010) | BSD-2-Clause |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) (tiles `tile.openstreetmap.org`) | imagens do mapa; atribuição "© OpenStreetMap" visível no mapa | ODbL (dados) · uso conforme a [política de tiles](https://operations.osmfoundation.org/policies/tiles/) |
| [Nominatim](https://nominatim.org) (OpenStreetMap) | busca de endereço, chamada pelo Worker com `User-Agent` próprio e limite de 1 req/s (ADR-0010) | ODbL (dados) · [política de uso](https://operations.osmfoundation.org/policies/nominatim/) |
| [pdf.js](https://github.com/mozilla/pdf.js) (`pdfjs-dist`) | ler o texto do laudo em PDF no aparelho, carregado só na tela de exames (ADR-0009) | Apache-2.0 |
| [@napi-rs/canvas](https://github.com/Brooooooklyn/canvas) | dependência **opcional** do pdf.js, só para Node (fica no lock; não entra no bundle do app nem no Worker) | MIT |
| [MakeHuman](https://github.com/makehumancommunity/makehuman): malha base, alvos de corpo, esqueleto e pesos | base do boneco das animações (#675), baixada por `npm run animacoes:preparo` no commit fixo; não fica no repositório. O código do MakeHuman (AGPL) não é usado. Ver `docs/animacoes/procedencia.md` | CC0 1.0 |
| Ideia de ajuste de volume por pump/dor (MyFit / RP) | só o conceito; nenhum código copiado | — (MyFit é AGPL: não copiar código) |

Dependências de desenvolvimento (não vão para produção): wrangler, esbuild, typescript, @types/node.

## Lucide (ícones)
- Origem: https://lucide.dev · licença ISC (`apps/web/src/lib/ui/lucide/LICENSE`). Só os SVGs usados foram copiados; sem dependência de runtime.

## Compatibilidade com a licença do código (#374, ADR-0021)
O código do Ciclo está sob **PolyForm Noncommercial 1.0.0** (`LICENSE`). Conferido em 2026-12-12: todos os itens acima e as dependências de runtime (preact, leaflet, pdfjs-dist) têm licença permissiva (exceção só em ferramenta de desenvolvimento: binários opcionais `@img/sharp-libvips-*`, LGPL-3.0-or-later, fora do app e do `dist/`; ver ADR-0021) (MIT, BSD, Apache-2.0, ISC, Unlicense; as fontes Inter e Plus Jakarta Sans, em `apps/web/public/fonts/`, são OFL, com o `OFL.txt`) e **não** exigem a mesma licença; só pedem que os avisos delas sejam mantidos. Nenhum código GPL/AGPL de terceiros entrou. **Exceção:** o motor das animações, `scripts/animacoes/motor/`, é código do Ciclo publicado sob **GPL-3.0-or-later**, porque roda dentro do Blender e usa a API dele (`bpy`); o texto está em `scripts/animacoes/motor/LICENSE`. Ele roda só no Mac do dono e não entra no app, no Worker nem no `dist/`. A PolyForm vale só para o resto do código do Ciclo: dados e imagens de terceiros seguem a licença de cada um. Dependência nova: conferir a licença aqui antes de entrar.
