// #405 contraste dos pares da faixa de anéis, nos 5 temas × claro/escuro, sobre a pílula de vidro (fundo e cartão por trás).
// Tokens usados no CSS (.fx): arco e check = --acc; letra de hoje = --acc; letra = --sub; tracejado, traço e vazio = --sub.
import test from "node:test";
import assert from "node:assert/strict";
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
