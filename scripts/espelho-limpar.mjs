// #186 Limpeza do espelho em um passo.
//   node scripts/espelho-limpar.mjs [<export-original.json>] [--saida <pasta>]
// Apaga a pasta .espelho/ (ou a --saida) e LISTA o caminho do export original que você passou: arquivo fora do repositório
// nunca é apagado por script, só você (e depois a Lixeira). Imprime só caminhos que você digitou, nunca conteúdo.
import { existsSync, rmSync, rmdirSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const falha = (msg) => { console.error(`espelho:limpar: ${msg}`); process.exit(1); };
const args = process.argv.slice(2);
const i = args.indexOf("--saida");
const saida = i >= 0 ? resolve(args[i + 1] ?? falha("--saida precisa de uma pasta")) : join(ROOT, ".espelho");
const exports = args.filter((a, j) => !a.startsWith("--") && (i < 0 || j !== i + 1));

// dentro do repositório, só .espelho/ (a mesma regra do gerador): nunca apaga outra pasta do projeto
const rel = relative(ROOT, saida);
const dentroDoRepo = rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
if (dentroDoRepo && rel !== ".espelho" && !rel.startsWith(`.espelho${sep}`)) falha("--saida dentro do repositório só pode ser .espelho/");

// recursivo só dentro de .espelho/; fora dele, só <saida>/espelho.json e a pasta apenas se ficar vazia (nunca ~, Downloads, ..)
if (dentroDoRepo) {
  if (existsSync(saida)) { rmSync(saida, { recursive: true, force: true }); console.log("espelho apagado do Mac (.espelho/)"); }
  else console.log("nada a apagar: o espelho não existe neste Mac");
} else if (existsSync(join(saida, "espelho.json"))) {
  rmSync(join(saida, "espelho.json"), { force: true });
  try { rmdirSync(saida); } catch { /* tem outros arquivos: a pasta fica */ }
  console.log("espelho.json apagado da pasta pedida");
} else console.log("nada a apagar: o espelho não existe neste Mac");
if (exports.length) for (const e of exports) console.log(`apague você mesmo o export original e esvazie a Lixeira: ${resolve(e)}${existsSync(resolve(e)) ? "" : " (já não existe)"}`);
else console.log("apague o export original (ciclo-export-<data>.json, em Downloads) e esvazie a Lixeira");
console.log("para tirar os dados do staging: Conta > Dados > Limpar espelho do staging");
