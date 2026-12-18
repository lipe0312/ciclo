// #443 theme-color acompanha o fundo do tema (modo claro inclusive): só aceita hexadecimal; sem estilo calculado não quebra. Fictício.
import { test } from "node:test";
import assert from "node:assert/strict";
import { corDaBarra, pintarBarra } from "../src/lib/aparencia/barra.ts";

test("corDaBarra: hexadecimal válido (com espaços e maiúsculas), o resto null", () => {
  assert.equal(corDaBarra(" #F1F1F3 "), "#f1f1f3");
  assert.equal(corDaBarra("#111113"), "#111113");
  assert.equal(corDaBarra("#fff"), "#fff");
  for (const x of ["", "red", "rgb(1,2,3)", "#12345", "#1234567", "url(x)", "#111113;x", null, undefined, 3]) assert.equal(corDaBarra(x), null, String(x));
});

test("pintarBarra grava o --bg na meta e não quebra sem meta ou sem estilo", () => {
  const meta = { v: "#111113", setAttribute(k: string, v: string) { assert.equal(k, "content"); this.v = v; } };
  const doc = { querySelector: (q: string) => (q === 'meta[name="theme-color"]' ? meta : null), documentElement: {} } as unknown as Document;
  (globalThis as any).getComputedStyle = () => ({ getPropertyValue: (n: string) => (n === "--bg" ? " #F1F1F3" : "") });
  pintarBarra(doc);
  assert.equal(meta.v, "#f1f1f3");
  pintarBarra({ querySelector: () => null, documentElement: {} } as unknown as Document); // sem meta
  (globalThis as any).getComputedStyle = () => ({ getPropertyValue: () => "var(--x)" });
  pintarBarra(doc);
  assert.equal(meta.v, "#f1f1f3", "valor que não é cor não troca a meta");
  delete (globalThis as any).getComputedStyle;
  pintarBarra(doc); // sem getComputedStyle: ReferenceError engolido
  assert.equal(meta.v, "#f1f1f3");
});
