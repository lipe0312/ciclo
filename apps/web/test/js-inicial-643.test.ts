// #643 Orçamento do JS inicial: módulos que a primeira tela não usa não voltam para o pacote que abre com o app, e o pedaço
// onde cada um foi parar é baixado por uma das telas que o preloadNoOcio baixa (senão a tela não abre sem sinal).
import { test } from "node:test";
import assert from "node:assert/strict";
import { join, relative } from "node:path";
import { build } from "vite";

const WEB = join(import.meta.dirname, ".."), RAIZ = join(WEB, "..", "..");
const FORA = [
  "packages/core/src/semana.ts", "packages/core/src/semana-volume.ts", // o planejador da semana (a base fica em semana-base.ts)
  "packages/core/src/perfil.ts", "packages/core/src/ia.ts", "packages/core/src/divisao.ts", // a validação do perfil (perfil-base.ts fica)
  "apps/web/src/lib/dicas/index.ts", "apps/web/src/lib/folha/movimento.ts", // animações (o nível de movimento fica em dicas/nivel.ts)
  "apps/web/src/lib/ui/controles.tsx", "apps/web/src/lib/ui/desliza.ts", // chip e segmento
  "apps/web/src/lib/ui/campo-numero.tsx", // #652 campo − valor +
];
/** Telas que o app.tsx baixa no ócio: o que elas importam fica no cache do service worker. */
const PRELOAD = ["semana", "diario", "comida", "claude", "perfil", "corpo", "academias", "primeiros-passos", "conta"].map((t) => `apps/web/src/screens/${t}/index.tsx`);

test("#643 o JS inicial não leva os módulos que só outras telas usam", async () => {
  const saida = await build({ root: WEB, configFile: join(WEB, "vite.config.ts"), logLevel: "silent", build: { write: false } }) as any;
  const chunks = new Map<string, any>(saida.output.filter((c: any) => c.type === "chunk").map((c: any) => [c.fileName, c]));
  const fecho = (nomes: string[], achados = new Set<string>()) => {
    for (const n of nomes) if (chunks.has(n) && !achados.has(n)) { achados.add(n); fecho(chunks.get(n).imports, achados); }
    return achados;
  };
  const modulos = (nomes: Set<string>) => new Set([...nomes].flatMap((n) => Object.entries<any>(chunks.get(n).modules)
    .filter(([, m]) => m.renderedLength > 0).map(([id]) => relative(RAIZ, id))));

  const todos = [...chunks.values()];
  const main = todos.find((c) => c.isEntry && c.name === "main");
  const inicial = modulos(fecho([main.fileName]));
  assert.ok(inicial.has("packages/core/src/catalog.ts"), "a medição enxerga o pacote inicial");
  assert.deepEqual(FORA.filter((m) => inicial.has(m)), [], "voltou para o JS inicial (ver de onde vem o import estático)");

  // pelo conteúdo, não por facadeModuleId: ele some quando outro pedaço usa algo da tela (as cenas usam os tempos dos Primeiros passos)
  const doInicial = fecho([main.fileName]);
  const telas = PRELOAD.map((t) => todos.find((c) => !doInicial.has(c.fileName) && Object.keys(c.modules).some((id) => relative(RAIZ, id) === t))).filter(Boolean);
  assert.equal(new Set(telas).size, PRELOAD.length, "as telas do preload continuam sendo pedaços próprios");
  const guardado = modulos(fecho([main.fileName, ...telas.map((c) => c.fileName)]));
  assert.deepEqual(FORA.filter((m) => !guardado.has(m)), [], "fora do preload: não abriria sem sinal");
});
