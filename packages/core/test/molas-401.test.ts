// #401 Molas do kit em linear() (D-01 §3.4f, D-02 §2.9 e §11, princípios M3 e M10), a regra de quando a Onda liga e o elástico do puxão.
// #402 o arrasto da folha (dica 4). Números puros: o CSS gerado e o motor só aplicam.
import test from "node:test";
import assert from "node:assert/strict";
import {
  ECO_CURVA, ECO_MS, MOLAS, PUXAO_MAX, arrastoFolha, borracha, cssMolas, esticaDoPuxao, limiteDoPuxao, linearCss, ondaLigada, pontosMola,
} from "../src/molas.ts";

const maximo = (p: number[]) => Math.max(...p);

test("cada mola tem 65 pontos (64 intervalos), começa em 0 e termina exatamente em 1", () => {
  for (const [nome, m] of Object.entries(MOLAS)) {
    const p = pontosMola(m.omega, m.zeta, m.ms);
    assert.equal(p.length, 65, nome);
    assert.equal(p[0], 0, nome);
    assert.equal(p.at(-1), 1, nome);
  }
});

test("durações do kit: slide 620, press 700, gel 850, abre 800, gráfico 800, sai 300 ms", () => {
  assert.deepEqual(Object.fromEntries(Object.entries(MOLAS).map(([k, m]) => [k, m.ms])), { slide: 620, press: 700, gel: 850, abre: 800, grafico: 800, sai: 300 });
});

test("gráfico passa ~4,6% do ponto; gel e abre quicam (sheet solta e cartão que abre, M7)", () => {
  const g = maximo(pontosMola(MOLAS.grafico.omega, MOLAS.grafico.zeta, MOLAS.grafico.ms));
  assert.ok(g > 1.04 && g < 1.05, `gráfico ${g}`);
  assert.ok(maximo(pontosMola(MOLAS.gel.omega, MOLAS.gel.zeta, MOLAS.gel.ms)) > 1.1);
  assert.ok(maximo(pontosMola(MOLAS.abre.omega, MOLAS.abre.zeta, MOLAS.abre.ms)) > 1.05);
});

test("M10: a lente da navegação (slide) e o fechar (sai) não passam do ponto", () => {
  for (const k of ["slide", "sai"] as const) {
    const p = pontosMola(MOLAS[k].omega, MOLAS[k].zeta, MOLAS[k].ms);
    assert.ok(maximo(p) <= 1, k);
    for (let i = 1; i < p.length; i++) assert.ok(p[i] >= p[i - 1], `${k} sobe sempre`);
  }
});

test("linear() com 4 casas e sem zeros à toa", () => {
  assert.equal(linearCss([0, 0.5, 0.12345, 1]), "linear(0, 0.5, 0.1235, 1)");
});

test("M3: toda saída dura no máximo 70% da entrada, no padrão e no Econômico", () => {
  assert.ok(MOLAS.sai.ms <= MOLAS.abre.ms * 0.7);
  assert.ok(ECO_MS.sai <= ECO_MS.abre * 0.7);
});

test("Econômico: ≤ 320 ms em tudo e curva sem quique", () => {
  for (const [k, ms] of Object.entries(ECO_MS)) assert.ok(ms >= 160 && ms <= 320, k);
  const y = ECO_CURVA.match(/cubic-bezier\(([^)]+)\)/)![1].split(",").map(Number);
  assert.ok(y[1] <= 1 && y[3] <= 1, "os pontos de controle não passam de 1");
});

test("o CSS gerado traz as 6 molas, as durações e o bloco do Econômico", () => {
  const css = cssMolas();
  for (const k of Object.keys(MOLAS)) { assert.match(css, new RegExp(`--mola-${k}:linear\\(0, `)); assert.match(css, new RegExp(`--t-${k}:\\d+ms`)); }
  assert.match(css, /:root\[data-graf="eco"\]\{[^}]*--t-abre:320ms/);
  assert.match(css, /:root\[data-graf="eco"\]\{[^}]*--mola-sai:cubic-bezier\(\.2,\.8,\.2,1\)/);
});

test("a Onda só liga no Alto, sem reduzir movimento, sem Vidro sólido e com a aba visível", () => {
  const base = { nivel: "alto" as const, reduzirMovimento: false, vidro: "padrao", oculta: false };
  assert.equal(ondaLigada(base), true);
  assert.equal(ondaLigada({ ...base, nivel: "eco" }), false);
  assert.equal(ondaLigada({ ...base, reduzirMovimento: true }), false);
  assert.equal(ondaLigada({ ...base, vidro: "solido" }), false);
  assert.equal(ondaLigada({ ...base, oculta: true }), false);
  assert.equal(ondaLigada({ ...base, reduzirTransparencia: true }), false, "reduzir transparência desliga como o Vidro sólido");
});

test("puxão: elástico até 10 px nos grandes, menor nos pequenos, sinal do dedo, estica e afina", () => {
  assert.equal(PUXAO_MAX, 10);
  assert.ok(limiteDoPuxao(400) <= 10 && limiteDoPuxao(400) > 9);
  assert.ok(limiteDoPuxao(44) < limiteDoPuxao(72));
  for (const d of [5, 50, 500, 5000]) { assert.ok(Math.abs(borracha(d, 10)) < 10); assert.ok(borracha(-d, 10) < 0); }
  assert.equal(borracha(0, 10), 0);
  const e = esticaDoPuxao(6, 0, 300, 60);
  assert.ok(e.sx > 1 && e.sy < 1, "estica na direção do puxão e afina na outra");
});

test("folha (dica 4): para baixo acompanha e fecha a partir de 110 px; para cima anda √dy × 3", () => {
  assert.deepEqual(arrastoFolha(60), { y: 60, fecha: false });
  assert.equal(arrastoFolha(110).fecha, true);
  assert.equal(arrastoFolha(-100).y, -30);
  assert.equal(arrastoFolha(-100).fecha, false);
  assert.equal(arrastoFolha(50, 0.8).fecha, true, "um puxão rápido também fecha");
});
