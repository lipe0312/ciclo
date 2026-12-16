// #424 Evolução › Por músculo: contraste do mapa pintado pelo volume nos 5 temas × claro e escuro (#396), lendo as cores do evolucao.css,
// e a tela por leitura do código (sem :hover, sem Intl.DateTimeFormat de data, sem estilo inline de superfície).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TEMAS, MINIMOS_CONTRASTE, degrausSeparados, medirContraste, sobre } from "@ciclo/core";

const ler = (p: string) => readFileSync(new URL(`../src/${p}`, import.meta.url), "utf8");
const css = ler("screens/evolucao/evolucao.css");

test("Mapa por músculo: 4 degraus, o 1º ao 3º ≥ 3:1 sobre o cartão, o neutro ≥ 1,4:1, e os degraus se distinguem (legenda e valor escritos)", () => {
  const mix = (n: string) => { const m = css.match(new RegExp(`--${n}:color-mix\\(in srgb,var\\(--(\\w+)\\) (\\d+)%,var\\(--(\\w+)\\)\\)`)); assert.ok(m, n); return { de: m[1], p: Number(m[2]) / 100, em: m[3] }; };
  assert.match(css, /--mu-d3:var\(--acc\)/);
  const d0 = mix("mu-d0"), d1 = mix("mu-d1"), d2 = mix("mu-d2");
  for (const t of TEMAS) for (const modo of ["escuro", "claro"] as const) {
    const v = t[modo] as unknown as Record<string, string>;
    const c = (x: { de: string; p: number; em: string }) => sobre(v[x.de], x.p, v[x.em]);
    const cores = [c(d0), c(d1), c(d2), v.acc];
    assert.ok(medirContraste(cores[0], v.sup) >= MINIMOS_CONTRASTE.neutra, `${t.nome} ${modo}: neutro ${medirContraste(cores[0], v.sup).toFixed(2)}`);
    for (let i = 1; i < 4; i++) assert.ok(medirContraste(cores[i], v.sup) >= MINIMOS_CONTRASTE.peca, `${t.nome} ${modo}: degrau ${i} ${medirContraste(cores[i], v.sup).toFixed(2)} < 3`);
    assert.ok(degrausSeparados(cores, 0.04), `${t.nome} ${modo}: degraus parecidos demais`);
  }
});

test("Tela: sem :hover, sem Intl.DateTimeFormat nas datas, sem innerHTML", () => {
  const tela = ler("screens/evolucao/musculo.tsx") + ler("screens/evolucao/datas.ts") + ler("screens/evolucao/index.tsx");
  assert.ok(!/:hover/.test(css));
  assert.ok(!/new Intl\.DateTimeFormat|toLocaleDateString|toLocaleString/.test(tela), "o Safari do iOS 16 já falhou com Intl na Evolução (#506)");
  assert.ok(!/innerHTML/.test(tela));
});
