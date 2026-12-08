// #244 link solto em texto: o alvo de 44 px vem do ::after (caixa de conteúdo ~16 px + 2 × 14 px). A medida real (getBoundingClientRect) está no relatório da issue.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/app.css", import.meta.url), "utf8");

test("#244 link44 em texto: ::after com 14 px de cada lado (≥ 44 px de alvo)", () => {
  const m = css.match(/\.sobre-card \.link44::after,\.link44\.tx::after\{[^}]*inset:-(\d+)px -\d+px/);
  assert.ok(m, "regra do ::after não achada");
  assert.ok(Number(m[1]) >= 14, `inset -${m[1]}px deixa o alvo < 44 px`);
});

test("#244 a página #seguranca não usa a classe .seg (o Seg global põe padding e fundo)", () => {
  const tsx = readFileSync(new URL("../src/screens/seguranca/index.tsx", import.meta.url), "utf8");
  assert.ok(!/class="(?:[^"]* )?seg(?: [^"]*)?"/.test(tsx), "wrapper com .seg");
});
