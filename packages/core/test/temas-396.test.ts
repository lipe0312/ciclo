import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  TEMAS, TEMA_IDS, TEMA_PADRAO, MINIMOS_CONTRASTE, medirContraste, dicaCores,
  linhasContraste, distanciasDestaque, degrausSeparados, luminosidadeOklab,
} from "../src/temas.ts";

type Fx = Record<string, { linhas: [string, string, string, number, number][]; dist: Record<string, number> }>;
const fx: Fx = JSON.parse(readFileSync(new URL("./fixtures/contraste-d01.json", import.meta.url), "utf8"));
const MODOS = ["escuro", "claro"] as const;

test("os 5 temas do app, Reishi padrão, sem os descartados", () => {
  assert.deepEqual([...TEMA_IDS], ["reishi", "trufa", "lume", "enoki", "musgo"]);
  assert.equal(TEMA_PADRAO, "reishi");
  assert.deepEqual(TEMAS.map((t) => t.nome), ["Reishi", "Trufa", "Lume", "Enoki", "Musgo"]);
});

test("valores concretos da issue #396 (fundo, destaque escuro, destaque claro)", () => {
  const esperado: Record<string, [string, string, string]> = {
    reishi: ["#111113", "#E4E6EB", "#2B2D33"], trufa: ["#0A0B0D", "#8AB4FF", "#2C5BC9"],
    lume: ["#0E1220", "#8E8CFF", "#4F4BD6"], enoki: ["#121110", "#F5E6C8", "#6E5B36"],
    musgo: ["#0D100C", "#A9D48C", "#3B6A2A"],
  };
  for (const t of TEMAS) {
    assert.deepEqual([t.escuro.bg, t.escuro.acc, t.claro.acc], esperado[t.id], t.id);
    assert.equal(t.escuro.ok, t.id === "musgo" ? "#6FDDB8" : "#5FD38D");
    assert.equal(t.claro.ok, t.id === "musgo" ? "#0F6E5C" : "#17783F");
    assert.equal(t.escuro.warn, "#F5C451");
    assert.equal(t.claro.bad, "#BE3328");
  }
});

test("medirContraste: razão WCAG", () => {
  assert.equal(medirContraste("#000000", "#FFFFFF"), 21);
  assert.equal(medirContraste("#FFFFFF", "#000000"), 21);
  assert.equal(medirContraste("#777777", "#777777"), 1);
  assert.equal(Math.round(medirContraste("#767676", "#FFFFFF") * 100) / 100, 4.54);
});

test("mínimos por categoria (D-02 §7.2)", () => {
  assert.deepEqual({ ...MINIMOS_CONTRASTE }, { texto: 4.5, peca: 3, degrau: 2, neutra: 1.4 });
});

test("as 380 linhas da D-01 são reproduzidas e nenhuma fica abaixo do mínimo", () => {
  let total = 0;
  for (const t of TEMAS) for (const modo of MODOS) {
    const esperado = fx[`${t.id}-${modo}`];
    assert.ok(esperado, `${t.id}-${modo} no fixture`);
    const linhas = linhasContraste(t, modo);
    assert.equal(linhas.length, esperado.linhas.length, `${t.id}-${modo}: nº de linhas`);
    linhas.forEach((l, i) => {
      const [nm, f, b, min, r] = esperado.linhas[i];
      assert.deepEqual([l.nome, l.frente, l.fundo, l.minimo], [nm, f, b, min], `${t.id}-${modo} #${i}`);
      assert.equal(Math.round(l.razao * 100) / 100, r, `${t.id}-${modo} ${nm}`);
      assert.ok(l.razao >= l.minimo, `${t.id}-${modo} ${nm}: ${l.razao.toFixed(2)} < ${l.minimo}`);
      assert.ok(l.minimo === MINIMOS_CONTRASTE.texto || l.minimo === MINIMOS_CONTRASTE.peca);
    });
    total += linhas.length;
  }
  assert.equal(total, 380);
});

test("distância do destaque a cada estado (ΔE) bate com a D-01", () => {
  for (const t of TEMAS) for (const modo of MODOS) {
    assert.deepEqual(distanciasDestaque(t[modo]), fx[`${t.id}-${modo}`].dist, `${t.id}-${modo}`);
  }
});

test("dicaCores: exemplo Reishi e 4,6:1 sobre cartão, fundo, cartão 2 e o próprio tom", () => {
  const e = dicaCores(TEMAS[0].escuro, "escuro"), c = dicaCores(TEMAS[0].claro, "claro");
  assert.deepEqual([e.feito, e.atencao, e.falta], ["#8ED0AB", "#E7C473", "#CCCED4"]);
  assert.deepEqual([c.feito, c.atencao, c.falta], ["#286042", "#765115", "#3B3D44"]);
  for (const t of TEMAS) for (const modo of MODOS) {
    const v = t[modo], d = dicaCores(v, modo);
    for (const k of ["feito", "atencao", "falta"] as const) {
      for (const fundo of [v.sup, v.bg, v.sup2, d[`${k}Fundo`]]) {
        assert.ok(medirContraste(d[k], fundo) >= 4.6, `${t.id}-${modo} ${k} sobre ${fundo}`);
      }
    }
  }
});

test("cada tema é fechado: o destaque não vem de outro tema", () => {
  const usados = (t: (typeof TEMAS)[number]) => new Set(MODOS.flatMap((m) => [t[m].acc, t[m].accBg]));
  for (const a of TEMAS) for (const b of TEMAS) {
    if (a === b) continue;
    for (const cor of usados(a)) assert.ok(!usados(b).has(cor), `${a.id} e ${b.id} dividem ${cor}`);
    for (const m of MODOS) {
      const outras = [b[m].acc, b[m].accBg];
      assert.ok(!outras.includes(a[m].acc) && !outras.includes(a[m].accBg), `${a.id}/${b.id} ${m}`);
      assert.ok(!b[m].croma.some((c) => c === a[m].acc), `${a.id}/${b.id} croma ${m}`);
    }
  }
  // o destaque de cada tema também não coincide com os estados do próprio tema
  for (const t of TEMAS) for (const m of MODOS) {
    for (const k of ["ok", "warn", "bad", "info"] as const) assert.notEqual(t[m].acc, t[m][k], `${t.id} ${m} ${k}`);
  }
});

test("degrausSeparados: ΔL ≥ 0,06 em OKLCH e lightness monótona", () => {
  assert.ok(Math.abs(luminosidadeOklab("#000000")) < 1e-3);
  assert.ok(Math.abs(luminosidadeOklab("#FFFFFF") - 1) < 1e-3);
  assert.equal(degrausSeparados(["#E8F0FF", "#A9C2F5", "#6B8EDB", "#2C5BC9"]), true);
  assert.equal(degrausSeparados(["#4F4BD6", "#504CD6", "#2C5BC9"]), false);
  assert.equal(degrausSeparados(["#2C5BC9", "#E8F0FF", "#6B8EDB"]), false);
  assert.equal(degrausSeparados(["#2C5BC9"]), true);
});
