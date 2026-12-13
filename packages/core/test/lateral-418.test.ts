// #418 Pares de contraste novos da lateral de vidro do computador, nos 5 temas × claro/escuro (D-02 §7.2: texto ≥ 4,5:1, peça ≥ 3:1).
import test from "node:test";
import assert from "node:assert/strict";
import { TEMAS, MINIMOS_CONTRASTE, linhasLateral } from "../src/temas.ts";

test("lateral: nome do item, item atual (texto, contorno e ícone) e Vidro sólido passam o mínimo em todos os temas", () => {
  for (const t of TEMAS) for (const modo of ["escuro", "claro"] as const) {
    const linhas = linhasLateral(t, modo);
    assert.ok(linhas.length >= 6, `${t.id}-${modo}`);
    assert.ok(linhas.some((l) => l.minimo === MINIMOS_CONTRASTE.peca) && linhas.some((l) => l.minimo === MINIMOS_CONTRASTE.texto));
    assert.ok(linhas.some((l) => l.nome.includes("Vidro sólido") && l.nome.includes("ícone")), "ícone do item atual em Vidro sólido");
    for (const l of linhas) assert.ok(l.ok && l.razao >= l.minimo, `${t.id}-${modo} ${l.nome}: ${l.razao.toFixed(2)} < ${l.minimo}`);
  }
});
