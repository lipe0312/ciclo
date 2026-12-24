// Monta .saida/index.html com os clipes que já existem, para o dono revisar. Chamado pelo anima.py.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CATALOG_BY_ID, SUB_MUSCLES } from "../../packages/core/src/index.ts";
import { TEXTO } from "../../packages/core/src/catalog-texto.ts";
import { CABECA, INFO } from "../../packages/core/src/catalog-info.ts";

const aqui = import.meta.dirname;
const le = (...p) => JSON.parse(readFileSync(join(aqui, ...p), "utf8"));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const itens = (l) => l.map((x) => `<li>${esc(x)}</li>`).join("");

function cartao(id) {
  const f = le("fichas", `${id}.json`), m = le(".saida/clipes", id, "medidas.json"), c = m.conferencia, u = `clipes/${id}`, { nm } = CATALOG_BY_ID[id], { howTo, mistakes } = TEXTO[id];
  const palco = ["escuro", "claro"].map((t) => `<div class="quadro" data-t="${t}"><video muted loop playsinline preload="metadata" poster="${u}/${t}.webp" aria-label="${esc(nm)}, tema ${t}"><source src="${u}/${t}.webm" type="video/webm"><source src="${u}/${t}.mp4" type="video/mp4"></video><img src="${u}/${t}.webp" alt="" loading="lazy"></div>`).join("");
  const chips = (f.porcoes ?? [...INFO[id].subMuscles, ...INFO[id].secondary]).map((p, i) => `<span class="chip${i ? "" : " p"}">${esc((SUB_MUSCLES[p]?.nm ?? p) + (!i && !f.porcoes && CABECA[id] ? ` · ${CABECA[id]}` : ""))}</span>`).join("");
  const fontes = f.fontes.map((x) => `<li><a href="${esc(x.url)}" rel="noreferrer">${esc(x.titulo)}</a><small>${esc(x.usado_para)}. Leitura: ${esc(x.leitura)}.</small></li>`).join("");
  const kb = Object.values(m.kb).reduce((a, b) => a + b, 0);
  return `<article class="ex" id="${esc(id)}"><div class="palco">${palco}</div><div class="corpo">
<div><h2>${esc(nm)}</h2><div class="chips">${chips}</div></div>
<div><h3>Como fazer</h3><ol>${itens(howTo)}</ol></div>
<div><h3>Erros comuns</h3><ul>${itens(mistakes)}</ul></div>
<div><details><summary>Fontes (${f.fontes.length})</summary><ul>${fontes}</ul></details>
<details><summary>Conferência</summary><ul><li>Adaptação: ${esc(f.adaptacao)}</li>
<li>Maior invasão do implemento no corpo: ${c.invasao_mm} mm (limite 12). Mão ou pé fora do lugar: ${c.erro_contato_mm} mm (limite 5).</li>
<li>${m.quadros} quadros, ${Math.round(kb)} KB nos dois temas, gerado em ${Math.round(m.total_s)} s.</li></ul></details></div></div></article>`;
}
const ids = readdirSync(join(aqui, ".saida/clipes")).filter((i) => existsSync(join(aqui, ".saida/clipes", i, "medidas.json")) && existsSync(join(aqui, "fichas", `${i}.json`)));
const botao = (v, nome) => `<button type="button" data-ver-btn="${v}">${nome}</button>`;
writeFileSync(join(aqui, ".saida/index.html"), `<!DOCTYPE html>
<html lang="pt-BR" data-ver="escuro" data-modo="escuro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Galeria das animações</title><link rel="stylesheet" href="../galeria/galeria.css"></head><body>
<div class="barra"><div class="wrap"><h1>${ids.length} animações para revisar</h1><div class="ctl"><div class="seg" role="group" aria-label="Tema dos clipes">${botao("escuro", "Escuro")}${botao("claro", "Claro")}${botao("dois", "Os dois")}</div>
<button type="button" class="liga" id="reduzir">Reduzir movimento</button></div></div></div>
<main class="wrap"><p class="nota">Vermelho forte é a porção principal; vermelho claro, as secundárias. A cor sobe na fase de esforço.</p><div class="lista">${ids.map(cartao).join("")}</div></main>
<footer class="wrap"><p>As animações mostram a ideia geral do movimento e servem para lembrar o exercício. Elas não substituem médico nem profissional de Educação Física. Se um exercício doer, pare.</p></footer>
<script src="../galeria/galeria.js"></script></body></html>`);
console.log(`Galeria: ${join(aqui, ".saida/index.html")} (${ids.length} exercícios)`);
