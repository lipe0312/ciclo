// Porções que o clipe pinta: a principal e depois as secundárias. Vêm do catálogo; a ficha só traz "porcoes" se o destaque for outro.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { INFO } from "../../packages/core/src/catalog-info.ts";

const pasta = join(import.meta.dirname, "fichas");
/** "cabeca" na ficha (longa, curta, lateral, medial; no antebraço, frente ou tras) vira a principal; o resto do músculo fica claro. */
export function porcoes(id, ficha) {
  const lista = ficha.porcoes ?? [...INFO[id].subMuscles, ...INFO[id].secondary];
  return ficha.cabeca ? [...new Set([`${lista[0].split("_")[0]}_${ficha.cabeca}`, ...lista])] : lista;
}
// chamado direto pelo anima.py: imprime { id: porcoes } de todas as fichas
if (process.argv[1] === import.meta.filename) console.log(JSON.stringify(Object.fromEntries(readdirSync(pasta).filter((f) => f.endsWith(".json"))
  .map((f) => [f.slice(0, -5), porcoes(f.slice(0, -5), JSON.parse(readFileSync(join(pasta, f), "utf8")))]))));
