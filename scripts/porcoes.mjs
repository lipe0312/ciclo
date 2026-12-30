// #677 Gera docs/animacoes/porcoes.md a partir do catálogo: quantos exercícios de força há por porção (a principal,
// subMuscles[0]) × tipo de equipamento. `node scripts/porcoes.mjs` grava; `--check` sai com 1 se o arquivo estiver velho.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { CABECA } from "../packages/core/src/catalog-info.ts";
import { EXERCISES, MUSCLES, SUB_MUSCLES, SUB_MUSCLE_IDS } from "../packages/core/src/catalog.ts";

const TIPOS = ["Barra", "Halter", "Halter + banco", "Máquina", "Polia", "Peso do corpo, sem aparelho", "Peso do corpo, com aparelho", "Elástico e outros"];
const BANCOS = ["banco", "bancoreto", "bancodecl"], BARRAS = ["barra", "ez", "trapbar"];
const tipoDe = (e) => {
  if (e.kind === "maquina") return "Máquina";
  if (e.kind === "cabo") return "Polia";
  if (e.kind === "corpo") return e.eq.length ? "Peso do corpo, com aparelho" : "Peso do corpo, sem aparelho"; // barra fixa, paralelas, roda, banco…
  if (e.eq.includes("halteres")) return e.eq.some((q) => BANCOS.includes(q)) ? "Halter + banco" : "Halter";
  return e.eq.some((q) => BARRAS.includes(q)) ? "Barra" : "Elástico e outros";
};
const linha = (nome, lista) => {
  const n = (t) => lista.filter((e) => tipoDe(e) === t).length || "—";
  return `| ${nome} | ${TIPOS.map(n).join(" | ")} | ${lista.length} | ${lista.filter((e) => e.planOff).length || "—"} |`;
};
const tabela = (titulo, linhas) => [
  `| ${titulo} | ${TIPOS.join(" | ")} | Total | Só manual |`,
  `|---|${"--:|".repeat(TIPOS.length + 2)}`,
  ...linhas,
];
const cabecas = [["biceps", "longa"], ["biceps", "curta"], ["triceps", "longa"], ["triceps", "lateral"], ["triceps", "medial"]];
const md = [
  "# Porções × equipamento",
  "",
  "Gerado por `node scripts/porcoes.mjs` a partir do catálogo; não edite à mão (há teste). Conta exercícios de força pela porção principal. \"Só manual\" = fora da montagem automática e do Trocar (busca e escolha da pessoa). \"—\" é lacuna.",
  "",
  `Total: ${EXERCISES.length} exercícios de força.`,
  "",
  ...tabela("Porção", SUB_MUSCLE_IDS.map((s) => linha(SUB_MUSCLES[s].nm, EXERCISES.filter((e) => e.subMuscles?.[0] === s)))),
  "",
  "## Ênfase por cabeça",
  "",
  "Só os exercícios marcados (docs/09-base-cientifica.md#ênfase-por-cabeça).",
  "",
  ...tabela("Cabeça", cabecas.map(([m, c]) => linha(`${MUSCLES[m].nm} · ${c}`, EXERCISES.filter((e) => e.m === m && CABECA[e.id] === c)))),
  "",
].join("\n");

const arquivo = new URL("../docs/animacoes/porcoes.md", import.meta.url);
if (process.argv.includes("--check")) {
  let atual = "";
  try { atual = readFileSync(arquivo, "utf8"); } catch { /* ainda não existe */ }
  if (atual !== md) { console.error("docs/animacoes/porcoes.md desatualizado: rode `node scripts/porcoes.mjs`"); process.exit(1); }
} else {
  mkdirSync(new URL(".", arquivo), { recursive: true });
  writeFileSync(arquivo, md);
}
