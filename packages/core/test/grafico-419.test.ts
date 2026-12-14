// #419 Gráficos Sólido arredondado: geometria, mola escalonada, índice do toque, balão, tabela e contraste das cores novas.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TEMAS, MINIMOS_CONTRASTE, VIDRO_ALFA, medirContraste, sobre, tomVidro } from "../src/temas.ts";
import {
  ALTO_TETO_MS, ECO_SUBIDA_MS, G2_MISTURA, G_TRILHO_MISTURA, PASSO_ESCALONA_MS, PASSO_CARTAO_MS,
  caminhoColuna, caminhoLinha, eixoNice, xDoIndice, indiceDoToque, mixHex, moveIndice, posicaoBalao, subida, ticksDe, textoTabelaVazia, rotuloVisivel,
} from "../src/grafico.ts";

const MODOS = ["escuro", "claro"] as const;

const ETAPAS = ["barra", "ponto", "traco", "anel", "rotulo"] as const;
test("subida: Alto escalona 25 ms por barra e 40 ms por cartão", () => {
  const a = subida({ nivel: "alto", reduzir: false, indice: 3, cartao: 2 });
  assert.equal(a.atrasoMs, 3 * PASSO_ESCALONA_MS + 2 * PASSO_CARTAO_MS);
});

test("subida: no Alto toda etapa (barra, ponto, traço, anel, rótulo) termina em até 900 ms, qualquer barra e cartão", () => {
  for (const etapa of ETAPAS) for (let c = 0; c < 6; c++) for (let i = 0; i < 80; i++) {
    const s = subida({ nivel: "alto", reduzir: false, indice: i, cartao: c, etapa });
    assert.ok(s.atrasoMs + s.duracaoMs <= ALTO_TETO_MS, `${etapa} cartão ${c} barra ${i}: ${s.atrasoMs + s.duracaoMs} ms`);
  }
});

test("subida: Econômico = no máximo 320 ms no total, sem atraso e sem quique, em toda etapa; reduzir movimento = parado", () => {
  for (const etapa of ETAPAS) {
    const e = subida({ nivel: "eco", reduzir: false, indice: 5, cartao: 3, etapa });
    assert.equal(e.atrasoMs, 0, etapa); assert.ok(e.duracaoMs <= 320, etapa); assert.equal(e.mola, false, etapa);
    assert.deepEqual(subida({ nivel: "alto", reduzir: true, indice: 2, cartao: 1, etapa }), { atrasoMs: 0, duracaoMs: 0, mola: false });
  }
  assert.equal(subida({ nivel: "eco", reduzir: false, indice: 0, cartao: 0 }).duracaoMs, ECO_SUBIDA_MS);
  assert.equal(ECO_SUBIDA_MS, 320);
  assert.equal(subida({ nivel: "alto", reduzir: false, indice: 0, cartao: 0 }).mola, true);
});

test("caminhoColuna: canto só na ponta do dado, base reta; raio nunca passa da metade da largura nem da altura", () => {
  assert.equal(caminhoColuna(10, 20, 24, 40, 4), "M10 60V24Q10 20 14 20H30Q34 20 34 24V60Z");
  assert.equal(caminhoColuna(0, 0, 6, 2, 4), "M0 2V2Q0 0 2 0H4Q6 0 6 2V2Z"); // r = min(4, 3, 2) = 2
});

test("caminhoLinha: pula buracos (null) sem ligar os lados, devolve pontos e área", () => {
  const g = caminhoLinha([1, null, 3, 5], { w: 100, h: 50, l: 0, r: 0, t: 0, b: 0, min: 1, max: 5 });
  assert.equal(g.pontos.length, 3);
  assert.deepEqual(g.pontos.map((p) => p.i), [0, 2, 3]);
  assert.equal(g.pontos[0].x, 0); assert.equal(g.pontos[2].x, 100);
  assert.equal(g.pontos[0].y, 50); assert.equal(g.pontos[2].y, 0); // menor embaixo, maior em cima
  assert.ok(g.d.startsWith("M0 50"));
  assert.ok(g.d.includes("L") && !g.d.includes("NaN"));
  assert.ok(g.area.endsWith("Z"));
});

test("caminhoLinha: a área não cobre o buraco (semana sem registro): um polígono por trecho contínuo, nada para ponto solto", () => {
  const m = { w: 100, h: 50, l: 0, r: 0, t: 0, b: 0, min: 80, max: 82 };
  const g = caminhoLinha([80, null, 82], m);
  assert.equal(g.area, "", "dois pontos separados pelo buraco não formam área");
  const h = caminhoLinha([80, 81, null, 82, 81], m);
  assert.equal((h.area.match(/Z/g) ?? []).length, 2, "dois trechos, duas áreas");
  assert.equal((h.area.match(/M/g) ?? []).length, 2);
});

test("caminhoLinha: série constante não divide por zero e fica no meio", () => {
  const g = caminhoLinha([7, 7, 7], { w: 100, h: 50, l: 0, r: 0, t: 0, b: 0, min: 7, max: 7 });
  assert.ok(g.pontos.every((p) => p.y === 25));
  assert.deepEqual(caminhoLinha([4], { w: 100, h: 50, l: 0, r: 0, t: 0, b: 0, min: 4, max: 4 }).pontos.map((p) => p.x), [50]);
});

test("indiceDoToque: por ponto (linha) e por faixa (colunas), preso ao primeiro e ao último", () => {
  // 8 pontos entre x 30 e 280 (largura 326, esquerda 30, direita 46)
  const pt = { n: 8, l: 30, r: 46, w: 326, faixa: false };
  assert.equal(indiceDoToque(0, pt), 0);
  assert.equal(indiceDoToque(999, pt), 7);
  assert.equal(indiceDoToque(30 + (250 / 7) * 3 + 2, pt), 3);
  const fx = { n: 7, l: 28, r: 40, w: 326, faixa: true };
  assert.equal(indiceDoToque(28 + 1, fx), 0);
  assert.equal(indiceDoToque(28 + (258 / 7) * 4 + 1, fx), 4);
  assert.equal(indiceDoToque(-50, fx), 0);
  assert.equal(indiceDoToque(5000, fx), 6);
  assert.equal(indiceDoToque(10, { n: 1, l: 0, r: 0, w: 100, faixa: false }), 0);
});

test("moveIndice: setas, Home e End; sem foco prévio começa no último", () => {
  assert.equal(moveIndice(null, 7, "ArrowRight"), 6);
  assert.equal(moveIndice(null, 7, "Home"), 0);
  assert.equal(moveIndice(3, 7, "ArrowRight"), 4);
  assert.equal(moveIndice(3, 7, "ArrowLeft"), 2);
  assert.equal(moveIndice(0, 7, "ArrowLeft"), 0);
  assert.equal(moveIndice(6, 7, "ArrowRight"), 6);
  assert.equal(moveIndice(3, 7, "End"), 6);
  assert.equal(moveIndice(3, 7, "a"), null);
});

test("posicaoBalao: centrado no ponto, preso às bordas do gráfico e nunca acima de -8", () => {
  assert.deepEqual(posicaoBalao({ x: 100, y: 40, largura: 300, balaoL: 120, balaoA: 50 }), { x: 40, y: -8 });
  assert.equal(posicaoBalao({ x: 5, y: 200, largura: 300, balaoL: 120, balaoA: 50 }).x, 0);
  assert.equal(posicaoBalao({ x: 295, y: 200, largura: 300, balaoL: 120, balaoA: 50 }).x, 180);
  assert.equal(posicaoBalao({ x: 100, y: 200, largura: 300, balaoL: 120, balaoA: 50 }).y, 140);
  assert.equal(posicaoBalao({ x: 100, y: 10, largura: 300, balaoL: 120, balaoA: 50 }).y, -8);
});

test("ticksDe: n marcas igualmente espaçadas, das pontas do intervalo", () => {
  assert.deepEqual(ticksDe(79, 83, 3), [79, 81, 83]);
  assert.deepEqual(ticksDe(0, 8, 3), [0, 4, 8]);
  assert.deepEqual(ticksDe(5, 5, 3), [5]);
});

test("eixoNice: colunas partem de 0; linha parte do inteiro abaixo; sempre 3 a 5 marcas redondas que cobrem os dados", () => {
  assert.deepEqual(eixoNice(0, 8, { zero: true }).ticks, [0, 4, 8]);
  assert.deepEqual(eixoNice(0, 7.2, { zero: true }).ticks, [0, 4, 8]);
  assert.deepEqual(eixoNice(0, 100, { zero: true }).ticks, [0, 50, 100]);
  assert.deepEqual(eixoNice(79.8, 82.6).ticks, [79, 81, 83]);
  assert.deepEqual(eixoNice(36.2, 37.4).ticks, [36, 37, 38]);
  for (const [a, b] of [[0, 2450], [60.5, 92], [0, 3], [12, 12], [0, 0.4]] as const) {
    const e = eixoNice(a, b, { zero: a === 0 });
    assert.ok(e.hi >= b && e.lo <= a, `${a}-${b}`);
    assert.ok(e.ticks.length >= 3 && e.ticks.length <= 6, `${a}-${b}: ${e.ticks}`);
  }
});

test("xDoIndice: pontas nas margens, um só ponto no meio", () => {
  assert.equal(xDoIndice(0, 8, 30, 46, 326), 30);
  assert.equal(xDoIndice(7, 8, 30, 46, 326), 280);
  assert.equal(xDoIndice(0, 1, 30, 46, 326), 155);
});

test("rotuloVisivel: poucos rótulos quando há muitas barras, o último sempre aparece", () => {
  assert.ok(Array.from({ length: 6 }, (_, i) => rotuloVisivel(i, 6)).every(Boolean));
  const n = 13, vis = Array.from({ length: n }, (_, i) => rotuloVisivel(i, n));
  assert.equal(vis[n - 1], true);
  assert.ok(vis.filter(Boolean).length <= 7);
});

test("textoTabelaVazia: valor ausente vira 'sem registro', nunca zero", () => {
  assert.equal(textoTabelaVazia(null), "sem registro");
  assert.equal(textoTabelaVazia(undefined), "sem registro");
});

test("mixHex: t é quanto do segundo", () => {
  assert.equal(mixHex("#000000", "#FFFFFF", 0.5), "#808080");
  assert.equal(mixHex("#112233", "#112233", 0.3), "#112233");
});

// ---------- contraste (§7.2): peça 3:1; 2ª vez 2:1; trilho 1,3:1; texto do balão 4,5:1 ----------
test("contraste: série principal ≥ 3:1, 2ª vez ≥ 2:1 e distinta da 1ª, trilho ≥ 3:1, nos 5 temas × claro/escuro", () => {
  for (const t of TEMAS) for (const modo of MODOS) {
    const v = t[modo], n = `${t.id}-${modo}`;
    const g1 = v.acc, g2 = mixHex(g1, v.sup, G2_MISTURA[modo]), trilho = mixHex(v.sub, v.sup, G_TRILHO_MISTURA);
    for (const fundo of [v.sup, v.sup2]) assert.ok(medirContraste(g1, fundo) >= MINIMOS_CONTRASTE.peca, `${n}: série principal sobre ${fundo}`);
    assert.ok(medirContraste(g2, v.sup) >= 2, `${n}: 2ª vez ${g2} sobre o cartão = ${medirContraste(g2, v.sup)}`);
    assert.ok(medirContraste(g1, g2) >= 1.5, `${n}: 1ª × 2ª vez ${medirContraste(g1, g2)}`);
    assert.ok(medirContraste(trilho, v.sup) >= MINIMOS_CONTRASTE.peca, `${n}: trilho do anel ${trilho} = ${medirContraste(trilho, v.sup)}`);
    assert.ok(medirContraste(v.sub, v.sup) >= MINIMOS_CONTRASTE.texto, `${n}: rótulo de eixo`);
    assert.ok(medirContraste(v.txt, v.sup) >= MINIMOS_CONTRASTE.texto, `${n}: valor`);
    assert.ok(medirContraste(v.sub, v.sup) >= MINIMOS_CONTRASTE.peca, `${n}: linha de meta`);
  }
});

test("contraste: texto do balão de vidro ≥ 4,5:1 sobre o vidro (cartão e fundo por trás), 5 temas × 2 modos", () => {
  for (const t of TEMAS) for (const modo of MODOS) {
    const v = t[modo], tom = tomVidro(v, modo);
    for (const por of [v.sup, v.bg]) {
      const vidro = sobre(tom, VIDRO_ALFA[modo], por);
      assert.ok(medirContraste(v.txt, vidro) >= MINIMOS_CONTRASTE.texto, `${t.id}-${modo}: valor do balão sobre ${por}`);
      assert.ok(medirContraste(v.sub, vidro) >= MINIMOS_CONTRASTE.texto, `${t.id}-${modo}: rótulo do balão sobre ${por}`);
    }
  }
});

test("css: as misturas do core são as mesmas escritas em grafico.css (--g2 e --g-trilho)", () => {
  const css = readFileSync(new URL("../../../apps/web/src/lib/grafico/grafico.css", import.meta.url), "utf8").replace(/\s+/g, "");
  assert.ok(css.includes(`--g2:color-mix(insrgb,var(--acc)${Math.round((1 - G2_MISTURA.escuro) * 100)}%,var(--sup))`), "g2 escuro");
  assert.ok(css.includes(`--g2:color-mix(insrgb,var(--acc)${Math.round((1 - G2_MISTURA.claro) * 100)}%,var(--sup))`), "g2 claro");
  assert.ok(css.includes(`--g-trilho:color-mix(insrgb,var(--sub)${Math.round((1 - G_TRILHO_MISTURA) * 100)}%,var(--sup))`), "trilho");
  assert.ok(!/:hover/.test(css), "sem :hover");
  assert.ok(!/#[0-9a-fA-F]{3,6}\b/.test(css), "sem hex solto");
});

// ---------- volume da 1ª e da 2ª vez (home.ts) ----------
import { homeSeries } from "../src/index.ts";
test("homeSeries.volume2: séries dos dias depois do 1º dia do músculo na semana; 1ª vez = volume − volume2", () => {
  const raw = { sets: [
    { date: "2026-12-07", muscle: "peito", n: 5 }, { date: "2026-12-07", muscle: "costas", n: 4 },
    { date: "2026-12-10", muscle: "peito", n: 3 }, { date: "2026-12-12", muscle: "peito", n: 2 },
    { date: "2026-12-09", muscle: "costas", n: 6 },
    { date: "2026-11-30", muscle: "peito", n: 4 },
  ], e1rm: [], sessoes: [], presenca: [], cardio: [], pesos: [], medidas: [] } as unknown as Parameters<typeof homeSeries>[0];
  const s = homeSeries(raw, { hoje: "2026-12-13", prioridades: ["peito", "costas"], diasMeta: 3, semanas: 2 });
  assert.deepEqual(s.volume.peito, [4, 10]);
  assert.deepEqual(s.volume2.peito, [0, 5]);
  assert.deepEqual(s.volume.costas, [0, 10]);
  assert.deepEqual(s.volume2.costas, [0, 6]);
});
