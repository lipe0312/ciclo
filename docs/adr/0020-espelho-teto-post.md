# ADR-0020 · Teto de 2 MB por POST na rota do espelho

**Status:** aceito (issue #270; registra uma exceção herdada da #169, mantida na #215 e na #216) · **Data:** 2026-12-08

## Contexto
O item 5 do cartão de segurança pede limite de tamanho por rota de 16–64 KB (mídia, 20 MB). O espelho sanitizado da conta do dono
(`POST /api/dev/espelho`, só no staging, e o `GET /api/espelho/export` da produção) carrega meses de treino, diário e comida num
JSON só: uma conta real passa de 64 KB logo na primeira semana de uso, e o ensaio no staging só serve se os números forem os da
conta (resumos, tendências, metas). Fatiar em 64 KB daria dezenas de requisições por carga, cada uma gastando escrita no D1 e
limite por conta, sem ganho de segurança (o corpo é só dado já sanitizado).

## Decisão
- **Teto de 2 MB por corpo** (`ESPELHO_MAX_BYTES` em `packages/core/src/espelho.ts`), lido com `readJson`. A medida é o `Content-Length` quando vem (bytes, recusa antes de ler o corpo) e, depois da leitura, `text.length` do corpo (unidades UTF-16, não bytes: com acentos o corpo pode ter mais bytes que o número medido, no pior caso cerca de 3 vezes). O teto real em bytes é, portanto, o do `Content-Length`; o que passa dele é limitado também pelo `bind` de 512 KB por INSERT e por 20 000 linhas por tabela.
  Espelho maior vai em **lotes** de até 2 MB menos 64 KB (`ESPELHO_MAX_BYTES_LOTE`), um POST por lote (até 99 no envio manual; `ESPELHO_MAX_LOTES` = 50 na cópia semanal).
  O teto **não muda** por esta ADR; mudar exige outra.
- **Por que é tolerável:** a rota só existe com `ENVIRONMENT=staging` (404 nos demais), exige conta de treino com
  `espelho_autorizado` (#234), Face ID recente e vale só para a conta da sessão; passa por limite de escrita por conta (120/min) e
  pelo limite na borda (ADR-0018). O servidor refaz a allowlist do core (`sanitizarEspelho`) e valida campo a campo (`http.ts`), então
  tamanho não abre caminho para texto livre: a entrada grande é descartada campo a campo, nunca gravada como veio. Cada lote seguinte só
  vale com o token do anterior (HMAC preso à conta, ao número do lote e à versão da conta).
- **Limites internos que seguem:** até 20 000 linhas por tabela (200 em `food_item`) e cada `bind` do D1 com até 512 KB.
- **Produção:** o export do espelho responde em lotes do mesmo tamanho; o corpo é resposta (saída), não entrada, e só sai com o token
  `cesp_` da conta autorizada.

## Consequências
- O espelho é a **única** rota de escrita com teto acima de 64 KB além de mídia (20 MB) e de `POST /api/exames` (256 KiB, o texto do exame antes da análise, também fora dos 16–64 KB do item 5). Qualquer outra rota nova segue o item 5 do cartão.
- Mudar o teto, ou tirar uma das condições acima (staging, autorização, Face ID, allowlist refeita no servidor), exige nova ADR.
- Limite conhecido do espelho (#270): o item de refeição guarda só kcal e proteína (não há coluna de carbo e gordura em `food_log`), então o carbo e a gordura que o app mostra vêm do alimento personalizado (`food_item`) em vigor; o espelho leva esse `food_item`, e o staging mostra o mesmo que a produção.
