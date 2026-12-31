// #765 Séries e exercícios no treino em andamento, e a série esquecida num treino passado. #657 tipos de campo do registro.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ajustarSeries, somarPasso, lerCampo, serieEsquecida } from "../src/index.ts";
import { acrescentarItem, moverItem, acrescentarNaSessao, moverNaSessao, editarNaSessao } from "../src/sessao-dia.ts";

const log = (done: boolean, kg = "40") => ({ kg, reps: "8", done });
const nova = (u?: Record<string, unknown>) => ({ kg: String(u?.kg ?? ""), reps: "8", done: false });
const feitas = (l: { done: boolean }[]) => l.map((x) => x.done);
const it = (exerciseId: string, sets = 3) => ({ exerciseId, nm: exerciseId, muscle: "peito", kind: "livre", sets, reps: [8, 12], rest: 60, alts: [] }) as any;
const sessao = (logs: Record<string, any[]> = {}, cur = 0) => ({ plan: { name: "T", groups: [], items: [it("a"), it("b"), it("c")], setsTotal: 9 } as any, logs, skipped: {}, cur });

test("aplicar 4 séries com 3 abertas cria a 4ª pendente, com a carga da última", () => {
  const r = ajustarSeries([log(true), log(true), log(true, "42,5")], 4, nova);
  assert.deepEqual(feitas(r), [true, true, true, false]);
  assert.equal(r[3].kg, "42,5");
});

test("aplicar menos tira só as pendentes do fim: série feita nunca sai nem muda de posição", () => {
  assert.deepEqual(feitas(ajustarSeries([log(true), log(false), log(false), log(false)], 2, nova)), [true, false]);
  assert.deepEqual(feitas(ajustarSeries([log(true), log(true), log(true)], 2, nova)), [true, true, true]);
  assert.deepEqual(feitas(ajustarSeries([log(true), log(false), log(true), log(false)], 2, nova)), [true, false, true], "a pendente do meio fica: o nº da feita não muda");
});

test("acrescentar um exercício: entra no fim; repetido não entra", () => {
  assert.deepEqual(acrescentarItem([it("a")], it("b"))!.map((x) => x.exerciseId), ["a", "b"]);
  assert.equal(acrescentarItem([it("a")], it("a")), null);
  const r = acrescentarNaSessao(sessao(), it("d", 2))!;
  assert.equal(r.idx, 3);
  assert.equal(r.sessao.plan.setsTotal, 11);
});

test("mudar a ordem: troca com o vizinho; na ponta não faz nada", () => {
  assert.deepEqual(moverItem([it("a"), it("b"), it("c")], 2, -1)!.map((x) => x.exerciseId), ["a", "c", "b"]);
  assert.equal(moverItem([it("a"), it("b")], 0, -1), null);
  assert.equal(moverItem([it("a"), it("b")], 1, 1), null);
});

test("reordenar com séries feitas: cada exercício leva as suas, e o da vez segue o mesmo", () => {
  const logs = { a: [log(true)], b: [log(false)] };
  const r = moverNaSessao(sessao(logs, 0), 0, 1)!;
  assert.deepEqual(r.sessao.plan.items.map((x: any) => x.exerciseId), ["b", "a", "c"]);
  assert.deepEqual(r.sessao.logs, logs);
  assert.equal(r.sessao.cur, 1);
  assert.equal(moverNaSessao(sessao(logs, 2), 0, 1)!.sessao.cur, 2);
});

test("editar no meio do treino: séries, tirar e trocar sem perder o que foi feito", () => {
  const s = sessao({ a: [log(true), log(false), log(false)] });
  const mais = editarNaSessao(s, 0, { ...s.plan.items[0], sets: 4 }, nova)!;
  assert.equal(mais.sessao.logs.a.length, 4);
  assert.equal(mais.sessao.plan.items[0].sets, 4);
  assert.equal(mais.sessao.plan.setsTotal, 10);
  const tirou = editarNaSessao(s, 0, null, nova)!.sessao;
  assert.deepEqual(feitas(tirou.logs.a), [true]);
  assert.equal(tirou.plan.items[0].trocado, true);
  const semSerie = editarNaSessao(sessao({}), 1, null, nova)!.sessao;
  assert.deepEqual(semSerie.plan.items.map((x: any) => x.exerciseId), ["a", "c"]);
  const trocou = editarNaSessao(s, 0, { ...it("z", 4) }, nova)!;
  assert.deepEqual(trocou.sessao.plan.items.map((x: any) => [x.exerciseId, x.sets, !!x.trocado]).slice(0, 2), [["a", 1, true], ["z", 3, false]]);
  assert.deepEqual(feitas(trocou.sessao.logs.a), [true]);
  assert.equal(editarNaSessao(s, 0, it("b"), nova), null, "o novo já está no treino");
});

test("série esquecida: próximo número com os valores da última; lacuna só quando não cabe no fim", () => {
  const s = (setNo: number, kg = 40) => ({ setNo, kg, reps: 8, segundos: null });
  assert.deepEqual(serieEsquecida([s(1), s(2, 62.5)]), { setNo: 3, kg: 62.5, reps: 8, segundos: null });
  assert.equal(serieEsquecida([s(1), s(3)])!.setNo, 4);
  assert.equal(serieEsquecida([s(1), s(12)])!.setNo, 2);
  assert.equal(serieEsquecida(Array.from({ length: 12 }, (_, i) => s(i + 1))), null);
  assert.equal(serieEsquecida([]), null);
  assert.deepEqual(serieEsquecida([{ setNo: 1, kg: null, reps: null, segundos: 45 }]), { setNo: 2, kg: null, reps: null, segundos: 45 });
});

test("registro de série no core: as faixas do servidor valem no campo (62,5 segue exato)", () => {
  assert.equal(somarPasso("carga", 62.5, 1, { passo: 2.5 }), 65);
  assert.equal(somarPasso("carga", 62.5, -1, { passo: 2.5 }), 60);
  assert.equal(lerCampo("carga", "62,5"), 62.5);
  assert.equal(lerCampo("repsFeitas", "40"), 40);
  assert.equal(somarPasso("repsFeitas", 0, -1), 0);
  assert.equal(lerCampo("segundos", "90"), 90);
  assert.equal(somarPasso("segundos", 3, -1), 1);
});
