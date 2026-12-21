// #405 forma, palavra e rótulo do anel de cada dia
import { test } from "node:test";
import assert from "node:assert/strict";
import { formaDoDia, dataPorExtenso } from "../src/index.ts";
import type { DayStatus } from "../src/index.ts";

test("data por extenso sem fuso", () => {
  assert.equal(dataPorExtenso("2026-12-11"), "Sexta, 11 de dezembro");
  assert.equal(dataPorExtenso("2026-11-09"), "Segunda, 9 de novembro");
});
test("hoje: anel aberto proporcional, limitado a 0-100, com % no rótulo", () => {
  const d = formaDoDia("hoje", "2026-12-10", 62.4);
  assert.deepEqual([d.forma, d.pct, d.icone], ["aberto", 62, "circle-dot"]);
  assert.equal(d.rotulo, "Quinta, 10 de dezembro: hoje, 62% do dia");
  assert.equal(formaDoDia("hoje", "2026-12-10", 140).pct, 100);
  assert.equal(formaDoDia("hoje", "2026-12-10", -3).pct, 0);
});
test("os 5 estados têm forma própria e todo estado tem palavra", () => {
  const por: Record<DayStatus, string> = { feito: "cheio", extra: "cheio", hoje: "aberto", folga: "traco", pendente: "tracejado", faltou: "tracejado", planejado: "tracejado", livre: "vazio" };
  for (const [s, forma] of Object.entries(por)) {
    const d = formaDoDia(s as DayStatus, "2026-12-09", 50);
    assert.equal(d.forma, forma);
    assert.ok(d.palavra.length > 0 && d.rotulo.includes(d.palavra));
  }
  assert.equal(new Set(Object.values(por)).size, 5);
});
test("pct só vale para hoje; feito é cheio", () => {
  assert.equal(formaDoDia("planejado", "2026-12-12", 80).pct, 0);
  assert.equal(formaDoDia("feito", "2026-12-08", 0).pct, 100);
  assert.equal(formaDoDia("folga", "2026-12-13").rotulo, "Domingo, 13 de dezembro: descanso");
});

test("dia passado sem resposta não é falta; falta só quando marcou não treinei", () => {
  const p = formaDoDia("pendente", "2026-12-08"), f = formaDoDia("faltou", "2026-12-08");
  assert.deepEqual([p.palavra, p.curta, p.forma], ["sem resposta", "?", "tracejado"]);
  assert.deepEqual([f.palavra, f.curta], ["falta", "falta"]);
  assert.equal(formaDoDia("folga", "2026-12-13").icone, "circle-minus");
});

// #524 a cor do estado: feito em verde (--st-feito), pendente/falta em âmbar (--st-atencao), hoje no destaque; o resto neutro.
test("tom do anel por estado (feito verde, pendente âmbar, hoje destaque)", () => {
  const tom: Record<DayStatus, string> = { feito: "feito", extra: "feito", hoje: "hoje", folga: "neutro", pendente: "atencao", faltou: "atencao", planejado: "atencao", livre: "neutro" };
  for (const [s, t] of Object.entries(tom)) assert.equal(formaDoDia(s as DayStatus, "2026-12-09").tom, t, s);
});
test("a palavra curta não vai mais escrita sob o anel: fica só no aria-label", () => {
  assert.equal(formaDoDia("folga", "2026-12-13").rotulo, "Domingo, 13 de dezembro: descanso");
  assert.equal(formaDoDia("planejado", "2026-12-12").rotulo, "Sábado, 12 de dezembro: a fazer");
});
