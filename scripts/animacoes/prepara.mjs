// npm run animacoes:preparo: baixa a malha CC0 do MakeHuman (commit fixo), confere o SHA-256 e gera o boneco. Uma vez por clone.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { basename, join } from "node:path";

const aqui = import.meta.dirname;
const { origem, commit, arquivos } = JSON.parse(readFileSync(join(aqui, "insumos.json"), "utf8"));
const pasta = join(aqui, ".saida/makehuman");
mkdirSync(pasta, { recursive: true });
const confere = (dados, sha) => createHash("sha256").update(dados).digest("hex") === sha;

await Promise.all(Object.entries(arquivos).map(async ([caminho, sha]) => {
  const destino = join(pasta, basename(caminho));
  if (existsSync(destino) && confere(readFileSync(destino), sha)) return;
  const r = await fetch(`${origem}/${commit}/${caminho}`);
  if (!r.ok) throw new Error(`${caminho}: HTTP ${r.status}`);
  const dados = Buffer.from(await r.arrayBuffer());
  if (!confere(dados, sha)) throw new Error(`${caminho}: SHA-256 diferente do esperado; nada foi gravado`);
  writeFileSync(destino, dados);
}));
const r = spawnSync("blender", ["-b", "--factory-startup", "--python-exit-code", "1", "--python", join(aqui, "motor/corpo.py")], { stdio: ["ignore", "ignore", "inherit"] });
if (r.error || r.status) throw r.error ?? new Error("o Blender não gerou o boneco");
console.log("Boneco pronto. Agora: npm run animacoes -- <ids ou porção>");
