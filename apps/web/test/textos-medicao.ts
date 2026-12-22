// #378 Só nos testes: troca os textos que a trava da medição lê. O app continua com a regra do core; `globalThis.__textos` ausente =
// os textos de verdade (rascunho = trava fechada).
import { join } from "node:path";
import { CONSENT_VERSAO } from "@ciclo/core";
import { TEXTOS_LEGAIS } from "@ciclo/core/consentimento";

export const PUBLICADOS = TEXTOS_LEGAIS.map((t) => (t.doc === "medicao" || t.doc === "privacidade"
  ? { ...t, versao: t.doc === "privacidade" ? CONSENT_VERSAO.privacidade : t.versao, publicadoEm: "2026-12-20" } : t));

export const textosDoTeste = {
  name: "textos-medicao",
  setup(b: any) {
    const real = join(import.meta.dirname, "..", "..", "..", "packages", "core", "src", "medicao-publicada.ts");
    b.onResolve({ filter: /^@ciclo\/core\/medicao-publicada$/ }, () => ({ path: "textos", namespace: "textos-medicao" }));
    b.onLoad({ filter: /.*/, namespace: "textos-medicao" }, () => ({ loader: "ts", resolveDir: join(import.meta.dirname, ".."),
      contents: `import { medicaoPublicada as real } from ${JSON.stringify(real)}; export const medicaoPublicada = () => real((globalThis as any).__textos ?? undefined);` }));
  },
};
