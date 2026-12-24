// Monta .saida/index.html com os clipes que já existem, separados pela porção principal, para o dono revisar. Chamado pelo anima.py.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOG_BY_ID, MUSCLES, SUB_MUSCLES, SUB_MUSCLE_IDS } from "../../packages/core/src/index.ts";
import { TEXTO } from "../../packages/core/src/catalog-texto.ts";
import { porcoes } from "./porcoes.mjs";

const aqui = import.meta.dirname;
const le = (...p) => JSON.parse(readFileSync(join(aqui, ...p), "utf8"));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const ficha = (id) => le("fichas", `${id}.json`);
// porção do catálogo ("ombro_lat") ou cabeça de um músculo ("biceps_curta")
const base = (p) => (SUB_MUSCLES[p] ? p : p.split("_")[0]);
const LADO = { antebraco_frente: "parte da frente", antebraco_tras: "parte de trás" }; // regiões que são um lado, não uma cabeça
const nome = (p) => SUB_MUSCLES[p]?.nm ?? `${MUSCLES[base(p)].nm} · ${LADO[p] ?? `cabeça ${p.split("_")[1]}`}`;
const itens = (l) => l.map((x) => `<li>${esc(x)}</li>`).join("");

function cartao(id) {
  const f = ficha(id), m = le(".saida/clipes", id, "medidas.json"), c = m.conferencia, u = `clipes/${id}`, { nm } = CATALOG_BY_ID[id], { howTo, mistakes } = TEXTO[id];
  const palco = ["escuro", "claro"].map((t) => `<div class="quadro" data-t="${t}"><video muted loop playsinline preload="metadata" poster="${u}/${t}.webp" aria-label="${esc(nm)}, tema ${t}"><source src="${u}/${t}.webm" type="video/webm"><source src="${u}/${t}.mp4" type="video/mp4"></video><img src="${u}/${t}.webp" alt="" loading="lazy"></div>`).join("");
  const chips = porcoes(id, f).map((p, i) => `<span class="chip${i ? "" : " p"}">${esc(nome(p))}</span>`).join("");
  const fontes = f.fontes.map((x) => `<li><a href="${esc(x.url)}" rel="noreferrer">${esc(x.titulo)}</a><small>${esc(x.usado_para)}. Leitura: ${esc(x.leitura)}.</small></li>`).join("");
  const kb = Object.values(m.kb).reduce((a, b) => a + b, 0);
  return `<article class="ex" id="${esc(id)}"><div class="palco">${palco}</div><div class="corpo">
<div><h3>${esc(nm)}</h3><div class="chips">${chips}</div></div>
<div><h4>Como fazer</h4><ol>${itens(howTo)}</ol></div>
<div><h4>Erros comuns</h4><ul>${itens(mistakes)}</ul></div>
<div><details><summary>Fontes (${f.fontes.length})</summary><ul>${fontes}</ul></details>
<details><summary>Conferência</summary><ul><li>Adaptação: ${esc(f.adaptacao)}</li>
<li>Maior invasão do implemento no corpo: ${c.invasao_mm} mm (limite 12). Mão ou pé fora do lugar: ${c.erro_contato_mm} mm (limite 5).</li>
<li>${m.quadros} quadros, ${Math.round(kb)} KB nos dois temas, gerado em ${Math.round(m.total_s)} s.</li></ul></details></div></div></article>`;
}
const ids = readdirSync(join(aqui, ".saida/clipes")).filter((i) => existsSync(join(aqui, ".saida/clipes", i, "medidas.json")) && existsSync(join(aqui, "fichas", `${i}.json`)));
const grupos = Object.entries(Object.groupBy(ids, (id) => porcoes(id, ficha(id))[0]))
  .sort(([a], [b]) => SUB_MUSCLE_IDS.indexOf(base(a)) - SUB_MUSCLE_IDS.indexOf(base(b)) || a.localeCompare(b));
const titulo = (p) => nome(p) + (grupos.some(([q]) => q !== p && base(q) === p) ? (p === "antebraco" ? " · inteiro" : " · sem cabeça em destaque") : "");
const indice = grupos.map(([p, l]) => `<li><a href="#p-${p}">${esc(titulo(p))} <b>${l.length}</b></a></li>`).join("");
const secoes = grupos.map(([p, l]) => `<section id="p-${p}"><h2>${esc(titulo(p))}</h2><p class="nota">${l.length} exercício${l.length > 1 ? "s" : ""}</p><div class="lista">${l.map(cartao).join("")}</div></section>`).join("");
const botao = (v, nome) => `<button type="button" data-ver-btn="${v}">${nome}</button>`;
writeFileSync(join(aqui, ".saida/index.html"), `<!DOCTYPE html>
<html lang="pt-BR" data-ver="escuro" data-modo="escuro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Galeria das animações</title><link rel="stylesheet" href="../galeria/galeria.css"></head><body>
<div class="barra"><div class="wrap"><h1>${ids.length} animações para revisar</h1><div class="ctl"><div class="seg" role="group" aria-label="Tema dos clipes">${botao("escuro", "Escuro")}${botao("claro", "Claro")}${botao("dois", "Os dois")}</div>
<button type="button" class="liga" id="reduzir">Reduzir movimento</button></div></div></div>
<main class="wrap"><p class="nota">Vermelho forte é a porção principal; vermelho claro, as secundárias. A cor sobe na fase de esforço.</p><nav aria-label="Porções do músculo"><ul class="indice">${indice}</ul></nav>${secoes}</main>
<footer class="wrap"><p>As animações mostram a ideia geral do movimento e servem para lembrar o exercício. Elas não substituem médico nem profissional de Educação Física. Se um exercício doer, pare.</p></footer>
<script src="../galeria/galeria.js"></script></body></html>`);
console.log(`Galeria: ${join(aqui, ".saida/index.html")} (${ids.length} exercícios)`);
