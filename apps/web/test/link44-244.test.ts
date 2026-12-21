// #244 link solto em texto: o alvo de 44 px vem do ::after (caixa de conteúdo ~16 px + 2 × 14 px). A medida real (getBoundingClientRect) está no relatório da issue.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../src/app.css", import.meta.url), "utf8");

test("#244 link44 em texto: ::after com 14 px de cada lado (≥ 44 px de alvo)", () => {
  const m = css.match(/\.sobre-card \.link44::after,\.link44\.tx::after\{[^}]*inset:-(\d+)px -\d+px/);
  assert.ok(m, "regra do ::after não achada");
  assert.ok(Number(m[1]) >= 15, `inset -${m[1]}px deixa o alvo < 44 px`);
});

test("#244 a página #seguranca não usa a classe .seg (o Seg global põe padding e fundo)", () => {
  const tsx = readFileSync(new URL("../src/screens/seguranca/index.tsx", import.meta.url), "utf8");
  assert.ok(!/class="(?:[^"]* )?seg(?: [^"]*)?"/.test(tsx), "wrapper com .seg");
});

test("#306 links soltos em frase levam .tx (sem vão de 44 px) e os curtos não quebram", () => {
  const ler = (p: string) => readFileSync(new URL(`../src/screens/${p}`, import.meta.url), "utf8");
  const exigeTx: Array<[string, RegExp]> = [
    ["primeiros-passos/index.tsx", /<a class="link44 tx" href="#academias">/],
    ["claude/index.tsx", /<a class="link44 tx nw" href="#perfil\/ia">/],
    ["claude/index.tsx", /<a class="link44 tx" href=\{e\.aviso\.href\}>/],
    ["entrar/index.tsx", /<a class="link44 tx" href="#termos">/],
    ["entrar/index.tsx", /<a class="link44 tx" href="#privacidade">/],
    ["entrar/cadastro.tsx", /<a class="link44 tx" href="#seguranca"/],
    
    ["seguranca/index.tsx", /<a class="link44 tx nw" href=\{REPO\}/],
    ["perfil/index.tsx", /<a class="link44 tx nw" href="#perfil\/ia">/],
  ];
  for (const [f, re] of exigeTx) assert.match(ler(f), re, `${f}: ${re}`);
  const er = readFileSync(new URL("../src/screens/entrar/entrar.css", import.meta.url), "utf8");
  assert.match(er, /\.entrar-rodape a\.link44\.tx\{display:inline;min-height:0;padding:0\}/, "especificidade do rodapé");
  assert.match(ler("academias/index.tsx"), /<a class="link44 tx" href=\{href\("academias", \[g\.id, "editar"\]\)\}>Marcar aparelhos/);
  assert.match(css, /\.link44\.tx\.nw\{white-space:nowrap\}/);
  assert.match(css, /\.link44\.tx:focus-visible\{outline:3px/);
});
