// Porções que o clipe pinta: a principal e depois as secundárias. Vêm do catálogo; a ficha só traz "porcoes" se o destaque for outro.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOG_BY_ID } from "../../packages/core/src/index.ts";
import { CABECA, INFO } from "../../packages/core/src/catalog-info.ts";

const pasta = join(import.meta.dirname, "fichas");
/** A cabeça que o catálogo destaca (CABECA) vira a principal; o resto do músculo fica claro. O nome vem do músculo do exercício. */
export function porcoes(id, ficha) {
  if (ficha.porcoes) return ficha.porcoes;
  const lista = [...INFO[id].subMuscles, ...INFO[id].secondary];
  return CABECA[id] ? [...new Set([`${CATALOG_BY_ID[id].m}_${CABECA[id]}`, ...lista])] : lista;
}
// chamado direto pelo anima.py: imprime { id: porcoes } de todas as fichas
if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(Object.fromEntries(readdirSync(pasta).filter((f) => f.endsWith(".json"))
  .map((f) => [f.slice(0, -5), porcoes(f.slice(0, -5), JSON.parse(readFileSync(join(pasta, f), "utf8")))]))));
