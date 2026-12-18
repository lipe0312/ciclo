// #516/#519 Motion de seleção (passos 1, 4 e 7 do vídeo): a aba que desliza com a frente adiantada, a bolinha do Liga que estica
// no caminho e o menu que nasce do botão. Números e regras puras: as peças de apps/web/src/lib/ui só aplicam.
import test from "node:test";
import assert from "node:assert/strict";
import { ABA, ECO_CURVA, ECO_MS, LIGA, MENU_MARGEM, MOLAS, passoMenu, planoAba, posicaoMenu, quadrosAba } from "../src/index.ts";

const alto = { nivel: "alto", reduzir: false } as const;
const eco = { nivel: "eco", reduzir: false } as const;
const bordas = (para: { x: number; w: number }, q: { x: number; sx: number }) => ({ l: para.x + q.x, r: para.x + q.x + q.sx * para.w });

test("aba: o 1º quadro é a opção de antes, o último é a nova exata (x 0, escala 1)", () => {
  const de = { x: 4, w: 80 }, para = { x: 120, w: 100 };
  const q = quadrosAba(de, para);
  assert.equal(q.length, ABA.quadros + 1);
  const ini = bordas(para, q[0]);
  assert.ok(Math.abs(ini.l - 4) < 0.01 && Math.abs(ini.r - 84) < 0.01, JSON.stringify(ini));
  assert.deepEqual(q.at(-1), { x: 0, sx: 1 });
});

test("aba para a direita: a frente (borda direita) chega antes e o resto corre atrás, sem passar do ponto (ζ 1, M10)", () => {
  const de = { x: 0, w: 100 }, para = { x: 200, w: 100 };
  const q = quadrosAba(de, para);
  let esticou = false;
  for (let i = 1; i < q.length; i++) {
    const a = bordas(para, q[i - 1]), b = bordas(para, q[i]);
    assert.ok(b.l >= a.l - 1e-6 && b.r >= a.r - 1e-6, `anda sempre para frente no quadro ${i}`);
    assert.ok(b.r <= 300 + 1e-6 && b.l <= 200 + 1e-6, `não passa do ponto no quadro ${i}`);
    const fracFrente = (b.r - 100) / 200, fracTras = b.l / 200;
    assert.ok(fracFrente >= fracTras - 1e-6, `frente na frente no quadro ${i}`);
    if (b.r - b.l > 130) esticou = true;
  }
  assert.ok(esticou, "no meio do caminho a aba fica mais comprida que a opção");
});

test("aba para a esquerda: a borda esquerda é a frente", () => {
  const de = { x: 200, w: 100 }, para = { x: 0, w: 100 };
  const meio = bordas(para, quadrosAba(de, para)[Math.round(ABA.quadros / 3)]);
  assert.ok((200 - meio.l) / 200 > (300 - meio.r) / 200, JSON.stringify(meio));
});

test("aba entre larguras diferentes: a escala nunca zera nem inverte", () => {
  for (const [de, para] of [[{ x: 0, w: 200 }, { x: 210, w: 40 }], [{ x: 210, w: 40 }, { x: 0, w: 200 }]]) {
    for (const q of quadrosAba(de, para)) assert.ok(q.sx > 0, JSON.stringify(q));
  }
});

test("plano da aba: Alto usa a mola slide em quadros; Econômico é curto e sem frente adiantada; reduzir e mesma opção não animam", () => {
  const de = { x: 0, w: 100 }, para = { x: 100, w: 100 };
  const a = planoAba(de, para, alto)!;
  assert.equal(a.ms, MOLAS.slide.ms);
  assert.equal(a.curva, "linear");
  assert.equal(a.quadros.length, ABA.quadros + 1);
  const e = planoAba(de, para, eco)!;
  assert.equal(e.ms, ECO_MS.slide);
  assert.ok(e.ms <= 320);
  assert.equal(e.curva, ECO_CURVA);
  assert.deepEqual(e.quadros, [{ x: -100, sx: 1 }, { x: 0, sx: 1 }]);
  assert.equal(planoAba(de, para, { nivel: "alto", reduzir: true }), null);
  assert.equal(planoAba(para, para, alto), null);
});

test("Liga: a bolinha estica no caminho (≤ 1,35) e afina pouco; no fim é redonda (o CSS volta a 1)", () => {
  assert.ok(LIGA.estica > 1 && LIGA.estica <= 1.35);
  assert.ok(LIGA.afina < 1 && LIGA.afina >= 0.85);
  assert.ok(LIGA.meio > 0 && LIGA.meio < 1);
});

test("menu nasce do botão: abre para o lado com mais espaço e a origem fica no meio do botão", () => {
  const tela = { w: 390, h: 844 };
  const embaixoEsq = posicaoMenu({ x: 12, y: 760, w: 44, h: 44 }, tela, 240);
  assert.deepEqual(embaixoEsq, { lado: "cima", x: 0, origem: "22px bottom" });
  const emCimaDir = posicaoMenu({ x: 334, y: 20, w: 44, h: 44 }, tela, 240);
  assert.deepEqual(emCimaDir, { lado: "baixo", x: -196, origem: "218px top" }); // borda direita do menu = do botão (378)
});

test("menu cabe na tela: 390 px, botão em x 170 e menu de 240 px ficam a ≥ 8 px das bordas, origem ainda no meio do botão", () => {
  const b = { x: 170, y: 700, w: 44, h: 44 }, p = posicaoMenu(b, { w: 390, h: 844 }, 240), esq = b.x + p.x;
  assert.ok(esq >= MENU_MARGEM && esq + 240 <= 390 - MENU_MARGEM, String(esq));
  assert.equal(p.origem, `${b.x + b.w / 2 - esq}px bottom`);
  const largo = posicaoMenu(b, { w: 390, h: 844 }, 600); // maior que a tela: encosta na margem esquerda (o CSS limita a largura)
  assert.equal(b.x + largo.x, MENU_MARGEM);
});

test("menu pelo teclado: setas andam em volta, Home e End vão às pontas, outra tecla não mexe", () => {
  assert.equal(passoMenu(0, 3, "ArrowDown"), 1);
  assert.equal(passoMenu(2, 3, "ArrowDown"), 0);
  assert.equal(passoMenu(0, 3, "ArrowUp"), 2);
  assert.equal(passoMenu(1, 3, "Home"), 0);
  assert.equal(passoMenu(1, 3, "End"), 2);
  assert.equal(passoMenu(-1, 3, "ArrowDown"), 0);
  assert.equal(passoMenu(1, 3, "a"), null);
  assert.equal(passoMenu(0, 0, "ArrowDown"), null);
});
