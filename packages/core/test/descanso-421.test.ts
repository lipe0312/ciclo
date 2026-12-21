// #421 Descanso pausável: tocar no anel congela o que falta; continuar recomeça de agora; ±15 vale também pausado. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { adjustRest, pauseRest, resumeRest, restLeftMs, restFraction, restTotalMs, fixarTotal, restDe, TEMAS, paresDescanso } from "../src/index.ts";

const now = 1_000_000;
test("pausar congela o que falta e o relógio não anda", () => {
  const p = pauseRest({ until: now + 40_000, fired: false }, now);
  assert.equal(p.pausa, 40_000);
  assert.equal(restLeftMs(p, now + 99_000), 40_000);
});
test("continuar recomeça de agora com o que sobrou", () => {
  const p = pauseRest({ until: now + 40_000, fired: false }, now);
  const r = resumeRest(p, now + 10_000);
  assert.equal(r.until, now + 50_000);
  assert.equal(r.pausa, undefined);
});
test("±15 pausado mexe no congelado; zerou = acabou", () => {
  const p = pauseRest({ until: now + 40_000, fired: false }, now);
  assert.equal(adjustRest(p, 15_000, now + 5_000)!.pausa, 55_000);
  assert.equal(adjustRest(p, -15_000, now)!.pausa, 25_000);
  assert.equal(adjustRest(pauseRest({ until: now + 10_000, fired: false }, now), -15_000, now), null);
});
test("total do anel cresce com +15 quando passa dele", () => {
  assert.equal(adjustRest({ until: now + 10_000, fired: false, total: 80_000 }, 15_000, now)!.total, 80_000);
  assert.equal(adjustRest({ until: now + 70_000, fired: false, total: 80_000 }, 15_000, now)!.total, 85_000);
});
test("pausar o que já acabou não congela nada", () => {
  const p = pauseRest({ until: now - 1, fired: true }, now);
  assert.equal(p.pausa, undefined);
});
test("fração para o anel: 1 cheio, 0 vazio, nunca fora de 0..1", () => {
  assert.equal(restFraction(40_000, 80_000), 0.5);
  assert.equal(restFraction(100_000, 80_000), 1);
  assert.equal(restFraction(-5, 80_000), 0);
  assert.equal(restFraction(10, 0), 0);
});

test("origem (exercício e série) sobrevive a pausar, continuar e ±15; o anel só vale no exercício de origem", () => {
  const r = { until: now + 40_000, fired: false, ex: "supino", serie: 2 };
  assert.equal(pauseRest(r, now).ex, "supino");
  assert.equal(resumeRest(pauseRest(r, now), now).serie, 2);
  assert.equal(adjustRest(r, 15_000, now)!.ex, "supino");
  assert.equal(adjustRest(pauseRest(r, now), 15_000, now)!.serie, 2);
  assert.equal(restDe(r, "supino"), true);
  assert.equal(restDe(r, "remada"), false);
  assert.equal(restDe({ until: now, fired: false }, "supino"), false); // sem origem (outro aparelho): faixa
  assert.equal(restDe(null, "supino"), false);
});
test("total do anel: o registrado, senão o planejado, nunca menor que o que resta", () => {
  assert.equal(restTotalMs({ until: now + 30_000, fired: false, total: 90_000 }, now, 60), 90_000);
  assert.equal(restTotalMs({ until: now + 30_000, fired: false }, now, 60), 60_000);
  assert.equal(restTotalMs({ until: now + 80_000, fired: false }, now, 60), 80_000);
  assert.equal(restTotalMs({ until: now + 30_000, fired: false, pausa: 30_000 }, now + 99_000, 0), 30_000);
});
test("anel do descanso: arco, trilho (--borda-ctrl) e texto passam nos 5 temas, claro e escuro", () => {
  const css = readFileSync(new URL("../../../apps/web/src/app.css", import.meta.url), "utf8");
  let n = 0;
  for (const t of TEMAS) for (const modo of ["escuro", "claro"] as const) {
    const sel = modo === "escuro" ? [`:root[data-tema="${t.id}"]{`, t.id === "reishi" ? ":root,:root[data-tema=\"reishi\"]{" : ""] : [`:root[data-tema="${t.id}"][data-modo="claro"]{`, t.id === "reishi" ? ":root[data-modo=\"claro\"]:not([data-tema]),:root[data-tema=\"reishi\"][data-modo=\"claro\"]{" : ""];
    const linha = css.split("\n").find((l) => sel.some((x) => x && l.startsWith(x)));
    const ctrl = /--borda-ctrl:\s*(#[0-9A-Fa-f]{6})/.exec(linha ?? "")?.[1];
    assert.ok(ctrl, `${t.id}-${modo}: --borda-ctrl`);
    for (const l of paresDescanso(t, modo, ctrl!)) { n++; assert.ok(l.ok, `${t.id} ${modo}: ${l.nome} = ${l.razao.toFixed(2)} (mín. ${l.minimo})`); }
  }
  assert.equal(n, 5 * 2 * 7);
});
test("restaurado sem total: o denominador fica fixo (não encolhe com o tempo) e o anel esvazia", () => {
  const r = fixarTotal({ until: now + 80_000, fired: false }, now, 60);
  assert.equal(r.total, 80_000);
  assert.equal(restFraction(restLeftMs(r, now + 20_000), restTotalMs(r, now + 20_000, 60)), 0.75);
  assert.equal(fixarTotal({ until: now + 30_000, fired: false }, now, 60).total, 60_000);
  assert.equal(fixarTotal({ until: now, fired: false, total: 5_000 }, now, 60).total, 5_000);
});
