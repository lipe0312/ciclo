# ADR-0025 · Leitor de código de barras na Comida (BarcodeDetector + zxing-wasm)
**Status:** aceito (issue #572, decisão do dono de 2026-12-25, opção a). Busca por código no Worker e no MCP e a tela do leitor implementadas.

## Contexto
O Open Food Facts só era consultado por texto (ADR-0014). Produto industrializado é onde a estimativa mais erra e o dado exato está no rótulo. Os apps da pesquisa de escopo (YAZIO, FitFolio, Fitaino) abrem a câmera direto, leem o código, mostram o cartão do produto com a porção editável e confirmam, com a opção de digitar o número. O Safari do iPhone (navegador e PWA) não tem `BarcodeDetector`; o Chrome do Android tem.

## Decisão
- **Busca por código (feito):** `GET /api/v2/product/<código>.json` do OFF, só com o código (dígito verificador conferido no core, `comida-codigo.ts`), pela porta de terceiros (`terceiros.ts`) e com o item `transferencia_off` (texto novo, versão 2026-12-25). Timeout de 2 s, cache global no D1 (`alimento_externo`): achado 30 dias, não achado 1 dia; falha não vira cache. Cota de 60 buscas fora do cache por conta e por dia (`contarJanela`, chave = hash da conta): acima, 429 com mensagem para a pessoa. Resposta do OFF lida com teto de 256 KB (passou = indisponível, sem cache). No texto livre do `buscar_alimento`, um número só vira código com contexto de produto (sozinho, ou com código/barras/EAN/UPC/GTIN); com `+` na frente (telefone com DDI) nunca. Rota `GET /api/food-codigo/:codigo`, `buscarAlimento({ codigo })` e a ferramenta MCP `ciclo_alimento_buscar` (contrato 1.9.0).
- **Selo:** "Conferido no Open Food Facts" só com kcal direta e proteína presentes e `states_tags` com `en:nutrition-facts-completed`; senão "Confira o rótulo" e o cartão abre editável.
- **Leitura na tela (feito):** atalho "Ler código de barras" no "+" do composer da Comida → folha com câmera e moldura (`screens/comida/leitor-codigo.tsx` e `leitor-camera.ts`, chunk de rota). `BarcodeDetector` quando existir e suportar `ean_13`; senão **zxing-wasm** (subpath `zxing-wasm/reader`), baixado só quando a folha abre, nunca no carregamento inicial; lê só a faixa do meio do quadro (até 720 px) a cada 200 ms. A câmera é pedida só no toque e fecha ao ler, ao sair da folha ou ao trocar de fase; a imagem é processada no aparelho e nunca sai dele. Campo "Ou digite o número" sempre visível (é o caminho sem câmera, com câmera negada ou sem leitor).
- **Aceite na hora (feito):** antes de o código sair, `garantirEnvio("off")`; recusar, item desligado ou sem conexão levam a "Digitar os valores" (o produto vira item informado). `transferencia_off` saiu de `SEM_TELA_DE_PEDIDO`.
- **Cartão (feito):** nome, marca e código, o selo (ou "Confira o rótulo" com kcal e proteína editáveis), até 3 chips de porção (unidade, rótulo, 100 g/ml; começa por `porcaoInicial`) e "Adicionar", que leva à prévia da conversa com os valores do rótulo: nada é gravado sem o "Adicionar" da prévia (2 toques depois da leitura).

## A biblioteca: zxing-wasm 3.1.9
- **Licença:** MIT (porta em WebAssembly do ZXing-C++, Apache-2.0). Mantida: versões frequentes, a última em 2026-12. Única dependência: `@types/emscripten` (só tipos).
- **Tamanho:** `zxing_reader.wasm` 958 KB (416 KB gzip) + cola JS de ~45 KB (~15 KB gzip, chunk de rota abaixo do teto de 40 KB). Nada no JS inicial (teto de 126 KB).
- **Sem CDN:** por padrão a biblioteca baixa o `.wasm` do jsDelivr. O app passa `locateFile` para o `.wasm` servido pelo próprio app, então nada sai para terceiro. O `.wasm` entra no build por `import.meta.glob` (com `query: "?url"`) e não por `import …?url`, porque os testes do web empacotam a tela com esbuild, que não carrega `.wasm`. O glob aponta para `node_modules` da raiz e voltaria vazio sem erro se o pacote mudasse de lugar: por isso `scripts/orcamento-js.mjs` (parte do `npm run build`) falha se `dist/assets/zxing_reader-*.wasm` não existir ou se o chunk do leitor não apontar para ele. Sem o `.wasm`, o leitor recusa (nunca cai no CDN) e fica a digitação.
- **CSP:** compilar WebAssembly exige `'wasm-unsafe-eval'` em `script-src` (Safari 16+, Chrome 97+, Firefox 102+). Ele **não** libera `eval` de JS. Entrou com a tela: só `script-src` de `apps/web/public/_headers` mudou, e `deploy.test.ts` aceita exatamente esse valor, só nessa diretiva, e continua recusando `'unsafe-eval'`. Navegador sem suporte (ou a compilação recusada): `criarLeitor` devolve null e fica a digitação.
- **Desempenho no iPhone:** a medir no aparelho quando a tela entrar (alvo: decodificar uma faixa central de até 720 px em menos de 100 ms por quadro, a cada ~200 ms). O primeiro uso baixa ~416 KB (cerca de 1 s no 4G); depois fica no cache do navegador.

## Alternativas
- Só `BarcodeDetector` (opção b): o iPhone ficaria só com a digitação.
- `@zxing/library` (JS puro, Apache-2.0): sem mudar a CSP, mas em modo de manutenção, mais pesada no JS e mais lenta.
- Só o MCP (opção c): já entregue como parte desta decisão, mas fora do app.

## Consequências
- Rede de saída igual à do ADR-0014 (mesmo host), agora também com o código. Dados do OFF são colaborativos (ODbL): estimativa, não uso clínico.
- `transferencia_off` pode entrar em vigor quando o dono publicar (a tela do leitor pede o aceite na hora); até lá, a busca responde "desligada" e a tela leva a digitar os valores.
- Desligar: remover o atalho do composer, `leitor-codigo.tsx`, `leitor-camera.ts`, a dependência `zxing-wasm`, o `'wasm-unsafe-eval'` da CSP, a rota, a ferramenta e `alimento-codigo.ts` (nada mais depende deles).
