import { validarSchema } from "../src/mcp.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { alcoolPorDia, kcalBebida, resumoAlcool } from "../src/alcool.ts";

test("álcool consolida checkout e Comida por data e respeita quantidades ausentes", () => {
  const dias = alcoolPorDia([
    { date: "2026-11-01", alcohol: true }, { date: "2026-11-02", alcohol: false },
    { date: "2026-11-03", alcohol: false }, { date: "2026-11-04", alcohol: null },
  ], [
    { date: "2026-11-02", ml: 150, kcal: kcalBebida(150, 14.5) },
    { date: "2026-11-02", ml: 150, kcal: kcalBebida(150, 45) },
    { date: "2026-11-05", ml: null, kcal: null },
  ]);
  assert.deepEqual(dias.map(d => [d.alcohol, d.ml, d.kcal]), [
    [true, null, null], [true, 300, 493], [false, null, null], [null, null, null], [true, null, null],
  ]);
  assert.equal(kcalBebida(150, 14.5), 120);
  assert.equal(kcalBebida(150, 45), 373);
  assert.equal(kcalBebida(150, null), null, "o volume sem teor não informa energia");
  assert.deepEqual(resumoAlcool(dias), { alcoolDias: 3, alcoolMl: 300, alcoolKcal: 493 });
});

test("schema do relato aceita booleano e inteiros legados na faixa", () => {
  const schema = { anyOf: [{ type: "boolean" as const }, { type: "integer" as const, minimum: 0, maximum: 30 }] };
  for (const valor of [true, false, 0, 30]) assert.deepEqual(validarSchema(schema, valor), []);
  for (const valor of [31, -1, "sim", 1.5]) assert.ok(validarSchema(schema, valor, "alcohol").length);
});

test("#223 demo: bebida legada segue a regra da migration 0197 e não conta duas vezes", async () => {
  const { migrarBebidaLegada } = await import("../src/alcool.ts");
  const d = "2026-11-10";
  const mk = (b: any) => ({ ...b, prot: 0 });
  const nova = (b: any) => mk(b);
  const soma = (ls: any[]) => alcoolPorDia([], ls.filter(l => l.bebida).map(l => ({ date: l.date, ml: l.ml ?? null, kcal: l.kcal, estimado: l.estimado })));
  // sem bebida no dia: uma linha estimada do diário (substituível pelo recap)
  const a = migrarBebidaLegada([], d, 2, nova);
  assert.equal(a.length, 1);
  assert.deepEqual([a[0].bebidaDiario, a[0].estimado, a[0].ml, a[0].teor], [true, true, 100, 40]);
  // recap antigo (id bebida-*, sem flag): vira bebida do diário e recebe a dose; sem linha extra
  const antigo = { id: "bebida-x1", date: d, text: "Bebida", kcal: 50, prot: 0 };
  const b = migrarBebidaLegada([antigo], d, 2, nova);
  assert.equal(b.length, 1);
  assert.deepEqual([b[0].bebida, b[0].bebidaDiario, b[0].estimado, b[0].ml], [true, true, true, 100]);
  // reexecutar não duplica nem soma de novo
  const c = migrarBebidaLegada(migrarBebidaLegada([antigo], d, 2, nova), d, 2, nova);
  assert.deepEqual(c, b);
  assert.equal(soma(c)[0].ml, 100);
  // registro da pessoa (comida) não é tocado e a dose não vira linha extra
  const feito = { id: "u1", date: d, text: "Cerveja", kcal: 100, prot: 0, bebida: true, ml: 350, teor: 5, bebidaDiario: false };
  const e = migrarBebidaLegada([feito], d, 3, nova);
  assert.deepEqual(e, [feito]);
  // outro dia não é afetado; dose 0 só marca
  assert.deepEqual(migrarBebidaLegada([{ ...antigo, date: "2026-11-11" }], d, 2, nova).length, 2);
  assert.equal(migrarBebidaLegada([], d, 0, nova).length, 0);
});

test("#304 marcarBebidaLegada só marca o recap antigo do dia, sem criar linha nem somar dose", async () => {
  const { marcarBebidaLegada } = await import("../src/alcool.ts");
  const d = "2026-11-10";
  const antigo = { id: "bebida-x1", date: d, text: "Bebida", kcal: 50, prot: 0 };
  const comida = { id: "u1", date: d, text: "Pão", kcal: 100, prot: 3 };
  const outroDia = { ...antigo, id: "bebida-x2", date: "2026-11-11" };
  const r = marcarBebidaLegada([antigo, comida, outroDia], d);
  assert.deepEqual(r, [{ ...antigo, bebida: true, estimado: true, bebidaDiario: true }, comida, outroDia]);
  assert.deepEqual(marcarBebidaLegada(r, d), r);
});
