// #417 Regras das 10 dicas (D-02 §13) e dos princípios de motion (M1–M13): valores, reduzir movimento, Econômico, quique e elástico.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ALVO, ANTECIPA, CASCATA, COM_QUIQUE, CROSSFADE, DOHERTY, DUR, ECO_TETO_MS, HICK, MASCARA, PALCO, POPOVER_DE, PULSO, VIBRA_NA_WEB,
  arrastoFolha, atrasoCascata, curvaDe, duracao, elasticoBorda, elasticoNativo, esticaLente, podeQuicar, precisaElastico,
} from "../src/index.ts";

const ALTO = { nivel: "alto" as const, reduzir: false }, ECO = { nivel: "eco" as const, reduzir: false }, SECO = { nivel: "alto" as const, reduzir: true };

test("os valores do §13 e dos princípios", () => {
  assert.deepEqual([PULSO.escala, PULSO.ms, PULSO.halo, PULSO.seloEscala, PULSO.curva], [1.06, 500, 16, 1.08, "cubic-bezier(.3,1.4,.5,1)"]);
  assert.deepEqual([CROSSFADE.ms, CROSSFADE.blur, CROSSFADE.escalaDe, CROSSFADE.escalaMs], [200, 3, 0.6, 350]);
  assert.ok(MASCARA.ms >= MASCARA.min && MASCARA.ms <= MASCARA.max && MASCARA.min === 320 && MASCARA.max === 450);
  assert.deepEqual(PALCO, { escala: 0.94, brilho: 0.72, barraOpacidade: 0.5, barraEscala: 0.96, desfoque: 6 });
  assert.deepEqual([ALVO.min, ALVO.pri], [44, 56]);
  assert.deepEqual([HICK.seletorVizinhas, HICK.busca, HICK.sugestoesChat], [4, 6, 3]);
  assert.deepEqual([DOHERTY.primeiroMs, DOHERTY.resultadoMs], [100, 400]);
  assert.equal(POPOVER_DE, 0.95);
  assert.deepEqual([ANTECIPA.escala, ANTECIPA.ms], [0.97, 80]);
  assert.ok(CASCATA.passo >= 30 && CASCATA.passo <= 40 && CASCATA.max === 6);
  assert.equal(DUR.entra, 250);
  assert.ok(Math.abs(DUR.sai / DUR.entra - 0.7) < 0.03, "M3: a saída dura ~70% da entrada");
  assert.equal(VIBRA_NA_WEB, false);
});

test("reduzir movimento zera; Econômico fica em ≤ 320 ms", () => {
  for (const ms of [PULSO.ms, MASCARA.max, CROSSFADE.escalaMs, 800]) {
    assert.equal(duracao(ms, SECO), 0);
    assert.ok(duracao(ms, ECO) <= ECO_TETO_MS);
    assert.equal(duracao(ms, ALTO), ms);
  }
  assert.equal(atrasoCascata(3, SECO), 0); assert.equal(atrasoCascata(3, ECO), 0);
});

test("M10: só pulso, recorde, folha solta e anel quicam; e nunca no Econômico nem com reduzir movimento", () => {
  assert.deepEqual([...COM_QUIQUE], ["pulso", "recorde", "folha-solta", "anel"]);
  for (const c of ["lista", "menu", "aba", "toast", "navegacao", "pagina", "popover"] as const) {
    assert.equal(podeQuicar(c, ALTO), false, c);
    assert.match(curvaDe(c, ALTO), /^cubic-bezier\(\.2,\.8,\.2,1\)$/);
    assert.match(curvaDe(c, ALTO, true), /^cubic-bezier\(\.4,0,1,1\)$/, "M9: sair com ease-in");
  }
  assert.equal(podeQuicar("pulso", ALTO), true);
  assert.equal(curvaDe("folha-solta", ALTO), "var(--mola-gel)");
  assert.equal(podeQuicar("recorde", ECO), false); assert.equal(podeQuicar("anel", SECO), false);
});

test("M1: cascata de 35 ms nos 6 primeiros; do 7º em diante entram juntos", () => {
  assert.deepEqual([0, 1, 5, 6, 20].map((i) => atrasoCascata(i, ALTO)), [0, 35, 175, 175, 175]);
});

test("dica 4: elástico √|d| × 3 nos dois sentidos, o mesmo da folha para cima", () => {
  assert.equal(elasticoBorda(0), 0);
  assert.equal(elasticoBorda(100), 30); assert.equal(elasticoBorda(-100), -30);
  assert.equal(arrastoFolha(-100).y, elasticoBorda(-100));
});

test("dica 4: o elástico da página não duplica o nativo do iPhone/Safari e só liga com toque", () => {
  const ios = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";
  const android = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
  const ipad = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15";
  assert.equal(precisaElastico({ ua: ios, toque: 5, reduzir: false }), false);
  assert.equal(precisaElastico({ ua: ipad, toque: 5, reduzir: false }), false);
  assert.equal(precisaElastico({ ua: android, toque: 5, reduzir: false }), true);
  assert.equal(precisaElastico({ ua: android, toque: 5, reduzir: true }), false);
  assert.equal(precisaElastico({ ua: android, toque: 0, reduzir: false }), false, "sem toque (mouse) não liga");
  // onde o nativo existe, a página não pode suprimir o overscroll (senão fica sem retorno nenhum); com reduzir movimento, seco
  assert.equal(elasticoNativo({ ua: ios, toque: 5, reduzir: false }), true);
  assert.equal(elasticoNativo({ ua: ipad, toque: 5, reduzir: false }), true);
  assert.equal(elasticoNativo({ ua: ios, toque: 5, reduzir: true }), false);
  assert.equal(elasticoNativo({ ua: android, toque: 5, reduzir: false }), false);
  assert.equal(elasticoNativo({ ua: android, toque: 0, reduzir: false }), false);
});

test("lente da pílula estica pela velocidade, com teto e volume quase constante", () => {
  assert.deepEqual(esticaLente(0), { sx: 1, sy: 1 });
  const devagar = esticaLente(0.5), rapido = esticaLente(2), muito = esticaLente(50);
  assert.ok(rapido.sx > devagar.sx && devagar.sx > 1);
  assert.equal(muito.sx, 1.3);
  assert.ok(rapido.sy < 1 && Math.abs(rapido.sx * rapido.sy * rapido.sy - 1) < 0.01);
  assert.deepEqual(esticaLente(-2), rapido, "o sentido não muda o tamanho");
});
