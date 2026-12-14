import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TEMAS, MINIMOS_CONTRASTE, dicaCores, medirContraste, sobre } from "../src/temas.ts";

test("Semana: séries, meta e dicas têm contraste nos cinco temas, claro e escuro", () => {
  const css = readFileSync(new URL("../../../apps/web/src/screens/semana/semana.css", import.meta.url), "utf8");
  const mistura = /--g2:\s*color-mix\(in srgb,var\(--acc\) (\d+)%,var\(--sup\)\)/.exec(css);
  assert.ok(mistura, "degrau da segunda vez no cartão da Semana");
  for (const tema of TEMAS) for (const modo of ["claro", "escuro"] as const) {
    const v = tema[modo];
    const segunda = sobre(v.acc, Number(mistura[1]) / 100, v.sup);
    for (const [nome, cor] of [["1ª vez", v.acc], ["2ª vez", segunda], ["meta", v.sub]]) {
      assert.ok(medirContraste(cor, v.sup) >= MINIMOS_CONTRASTE.peca, `${tema.id}/${modo}: ${nome}`);
    }
    assert.ok(medirContraste(v.acc, segunda) >= 1.5, `${tema.id}/${modo}: 1ª × 2ª vez`);
    const dica = dicaCores(v, modo);
    for (const [nome, cor] of [["valor", v.txt], ["descrição", v.sub], ["perigo", v.bad],
      ["feito", dica.feito], ["atenção", dica.atencao], ["falta", dica.falta]]) {
      assert.ok(medirContraste(cor, v.sup) >= MINIMOS_CONTRASTE.texto, `${tema.id}/${modo}: ${nome}`);
    }
  }
});
