// #405 contraste dos pares da faixa de anéis, nos 5 temas × claro/escuro, sobre a pílula de vidro (fundo e cartão por trás).
// Tokens usados no CSS (.fx): arco e check = --acc; letra de hoje = --acc; letra = --sub; tracejado, traço e vazio = --sub.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TEMAS, MINIMOS_CONTRASTE, VIDRO_ALFA, tomVidro, sobre, medirContraste } from "../src/temas.ts";

const MODOS = ["escuro", "claro"] as const;
test("faixa de anéis: peça ≥ 3:1 e letra ≥ 4,5:1 sobre o vidro em todos os temas", () => {
  for (const t of TEMAS) for (const modo of MODOS) {
    const v = t[modo], tom = tomVidro(v, modo);
    for (const por of [v.bg, v.sup, "#FFFFFF", "#000000"]) {
      const vidro = sobre(tom, VIDRO_ALFA[modo], por);
      const n = `${t.id}-${modo} sobre ${por}`;
      // a faixa fica sobre o fundo ou o cartão da página; o destaque só é medido nesses (branco/preto puro é só do sub, como na tabela D-01)
      if (por === v.bg || por === v.sup) assert.ok(medirContraste(v.acc, vidro) >= MINIMOS_CONTRASTE.texto, `${n}: acc (anel/letra de hoje)`);
      assert.ok(medirContraste(v.sub, vidro) >= MINIMOS_CONTRASTE.texto, `${n}: sub (letra e traços)`);
    }
  }
});

test("faixa de anéis: trilho de hoje a 0% (--borda-ctrl) ≥ 3:1 sobre a pílula de vidro, 5 temas × 2 modos", () => {
  const css = readFileSync(new URL("../../../apps/web/src/app.css", import.meta.url), "utf8");
  for (const t of TEMAS) for (const modo of MODOS) {
    const sel = modo === "escuro" ? [`:root[data-tema="${t.id}"]{`, t.id === "reishi" ? ":root,:root[data-tema=\"reishi\"]{" : ""] : [`:root[data-tema="${t.id}"][data-modo="claro"]{`, t.id === "reishi" ? ":root[data-modo=\"claro\"]:not([data-tema]),:root[data-tema=\"reishi\"][data-modo=\"claro\"]{" : ""];
    const linha = css.split("\n").find((l) => sel.some((s) => s && l.startsWith(s)));
    assert.ok(linha, `${t.id}-${modo}: linha de tokens`);
    const ctrl = /--borda-ctrl:\s*(#[0-9A-Fa-f]{6})/.exec(linha!)?.[1];
    assert.ok(ctrl, `${t.id}-${modo}: --borda-ctrl`);
    const v = t[modo], tom = tomVidro(v, modo);
    for (const por of [v.bg, v.sup]) assert.ok(medirContraste(ctrl!, sobre(tom, VIDRO_ALFA[modo], por)) >= MINIMOS_CONTRASTE.peca, `${t.id}-${modo}: trilho ${ctrl} sobre ${por}`);
  }
});
