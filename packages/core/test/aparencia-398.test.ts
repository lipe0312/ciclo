// #398 Personalize o seu tema: o que vira atributo no <html>, o estado "Pular" e o que muda na gravação.
import test from "node:test";
import assert from "node:assert/strict";
import { TEMA_IDS, TEMA_PADRAO } from "../src/temas.ts";
import * as ids from "../src/temas-ids.ts";
import { APARENCIA_PADRAO, aoPular, atributosHtml, camposAlterados, resolverModo } from "../src/aparencia.ts";

test("Pular: Reishi escuro, vidro padrão, gráficos automático (o padrão da conta), sem gravar nada", () => {
  const p = aoPular();
  assert.deepEqual(p, { tema: "reishi", modo: "escuro", vidro: "padrao", graf: "auto" });
  assert.deepEqual(p, APARENCIA_PADRAO);
  p.tema = "musgo"; // devolve uma cópia: mexer nela não estraga o padrão congelado
  assert.equal(APARENCIA_PADRAO.tema, "reishi");
});

test("Automático segue o sistema; Claro e Escuro ignoram o sistema", () => {
  assert.equal(resolverModo("sistema", true), "escuro");
  assert.equal(resolverModo("sistema", false), "claro");
  assert.equal(resolverModo("claro", true), "claro");
  assert.equal(resolverModo("escuro", false), "escuro");
});

test("atributos do <html>: tema, modo resolvido, vidro e nível gráfico; 'auto' nunca vai para o DOM", () => {
  assert.deepEqual(atributosHtml({ tema: "lume", modo: "sistema", vidro: "solido", graf: "auto" }, "eco", false),
    { "data-tema": "lume", "data-modo": "claro", "data-vidro": "solido", "data-graf": "eco" });
  assert.deepEqual(atributosHtml(APARENCIA_PADRAO, "alto", true),
    { "data-tema": "reishi", "data-modo": "escuro", "data-vidro": "padrao", "data-graf": "alto" });
});

test("gravar só o que mudou: partes iguais ficam de fora; nada mudou = nada a gravar", () => {
  const a = { tema: "reishi", modo: "escuro", vidro: "padrao", graf: "auto" } as const;
  assert.deepEqual(camposAlterados(a, { ...a, tema: "musgo", graf: "eco" }), { tema: "musgo", graf: "eco" });
  assert.deepEqual(camposAlterados(a, { ...a }), {});
});

test("os ids do pacote inicial (temas-ids.ts) são os mesmos de temas.ts: uma lista só, sem desvio", () => {
  assert.deepEqual([...ids.TEMA_IDS], [...TEMA_IDS]);
  assert.equal(ids.TEMA_PADRAO, TEMA_PADRAO);
});
