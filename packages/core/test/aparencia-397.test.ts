// #397 Preferência de aparência por conta: os 4 campos do seletor de Conta (D-01 §3.1, §6), os valores aceitos e o padrão.
import test from "node:test";
import assert from "node:assert/strict";
import {
  APARENCIA_PADRAO, CAMPOS_APARENCIA, GRAFICOS, MODOS_APARENCIA, VIDROS, aparenciaDaLinha, camposForaDaAparencia,
} from "../src/aparencia.ts";
import { TEMA_IDS } from "../src/temas.ts";

test("os 4 campos e os valores aceitos são os do seletor de Conta, nada a mais", () => {
  assert.deepEqual([...CAMPOS_APARENCIA], ["tema", "modo", "vidro", "graf"]);
  assert.deepEqual([...MODOS_APARENCIA], ["sistema", "claro", "escuro"]);
  assert.deepEqual([...VIDROS], ["padrao", "solido"]);
  assert.deepEqual([...GRAFICOS], ["auto", "alto", "eco"]);
});

test("padrão da conta sem escolha: Reishi escuro, vidro padrão, gráficos automático (decisão do dono, 12/12)", () => {
  assert.deepEqual(APARENCIA_PADRAO, { tema: "reishi", modo: "escuro", vidro: "padrao", graf: "auto" });
  assert.ok(Object.isFrozen(APARENCIA_PADRAO));
});

test("linha do banco: sem linha ou coluna vazia vira o padrão; valor fora da lista (tema retirado) também", () => {
  assert.deepEqual(aparenciaDaLinha(null), APARENCIA_PADRAO);
  assert.deepEqual(aparenciaDaLinha({ tema: null, modo: null, vidro: null, graf: null }), APARENCIA_PADRAO);
  assert.deepEqual(aparenciaDaLinha({ tema: "musgo", modo: "claro", vidro: "solido", graf: "eco" }), { tema: "musgo", modo: "claro", vidro: "solido", graf: "eco" });
  assert.deepEqual(aparenciaDaLinha({ tema: "piano", modo: "sepia", vidro: "x", graf: "max" }), APARENCIA_PADRAO);
  for (const t of TEMA_IDS) assert.equal(aparenciaDaLinha({ tema: t }).tema, t);
});

test("campos fora dos 4 (inclusive __proto__ e constructor) são apontados; os 4 passam", () => {
  assert.deepEqual(camposForaDaAparencia({ tema: "lume", modo: "claro", vidro: "padrao", graf: "alto" }), []);
  assert.deepEqual(camposForaDaAparencia(JSON.parse('{"__proto__": {"tema": "lume"}, "tema": "lume"}')), ["__proto__"]);
  assert.deepEqual(camposForaDaAparencia({ constructor: "x", vibrar: true }), ["constructor", "vibrar"]);
  assert.deepEqual(camposForaDaAparencia({ lateral: "recolhida" }), ["lateral"], "a lateral recolhida fica no aparelho (§12.2)");
});
