// #636 Treino em andamento: ordem da troca (já faz → mesma porção na ordem do banco → dor no fim), troca no meio da sessão sem
// perder séries e o avanço sozinho ao concluir o exercício. Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BANCO_ALTERNATIVAS, EQUIPMENT, EXERCISE_BY_ID, descansoAcabou, mergeSessionSets, nextPending, opcoesDeTroca, partePrincipal, proximoAoConcluir } from "../src/index.ts";
import { seguirTreinoDoDia, trocarNaSessao } from "../src/sessao-dia.ts";

const ALL = EQUIPMENT.map((e) => e.id);
const LATERAL = "Side_Lateral_Raise";
const banco = (id: string) => BANCO_ALTERNATIVAS[id].map(([x]) => x);
const ids = (xs: { ex: { id: string } }[]) => xs.map((a) => a.ex.id);

test("troca: o que a pessoa já fez vem primeiro, depois a mesma porção na ordem do banco", () => {
  const [a, b, c] = banco(LATERAL);
  const alt = opcoesDeTroca({ exerciseId: LATERAL, muscle: "ombro" }, { noPlano: [LATERAL], feitos: [c] }, { equipment: ALL });
  assert.deepEqual(ids(alt.mesmaParte).slice(0, 3), [c, a, b]);
  assert.ok(alt.mesmaParte[0].familiar);
  assert.ok(alt.mesmaParte.every((x) => partePrincipal(x.ex) === "ombro_lat"));
});

test("troca: o 'já faz' do cadastro soma com o que já foi feito no app; com dor vai no fim, marcado (mesmo já feito)", () => {
  const TRI = "Cable_Rope_Overhead_Triceps_Extension";
  const ctx = { equipment: ALL, pains: [{ region: "cotovelo_d" as const, intensity: 1 as const }] };
  const dor = opcoesDeTroca({ exerciseId: TRI, muscle: "triceps" }, { noPlano: [TRI], feitos: [] }, ctx).mesmaParte.find((x) => x.blockedByPain)!;
  assert.ok(dor, "o cenário precisa de ao menos uma alternativa que force o cotovelo");
  const alt = opcoesDeTroca({ exerciseId: TRI, muscle: "triceps" }, { noPlano: [TRI], feitos: [dor.ex.id] }, ctx);
  const i = alt.mesmaParte.findIndex((x) => x.blockedByPain);
  assert.ok(i > 0 && alt.mesmaParte.slice(i).every((x) => x.blockedByPain), "quem força a dor fica no fim");
  const cad = opcoesDeTroca({ exerciseId: LATERAL, muscle: "ombro" }, { noPlano: [LATERAL], feitos: [banco(LATERAL)[2]] }, { equipment: ALL, familiar: [banco(LATERAL)[1]] });
  assert.deepEqual(ids(cad.mesmaParte).slice(0, 3), [banco(LATERAL)[1], banco(LATERAL)[2], banco(LATERAL)[0]]);
});

test("troca: o que já está no treino não é oferecido; exercício fora do catálogo usa o músculo dele", () => {
  const [a] = banco(LATERAL);
  const alt = opcoesDeTroca({ exerciseId: LATERAL, muscle: "ombro" }, { noPlano: [LATERAL, a], feitos: [] }, { equipment: ALL });
  assert.ok(!ids(alt.mesmaParte).includes(a));
  const meu = opcoesDeTroca({ exerciseId: "cus_abc123", muscle: "biceps" }, { noPlano: ["cus_abc123"], feitos: [] }, { equipment: ALL });
  assert.ok(meu.mesmaParte.length > 0 && meu.mesmaParte.every((x) => x.ex.m === "biceps"));
});

const item = (id: string, sets = 3) => { const e = EXERCISE_BY_ID[id]; return { exerciseId: id, nm: e.nm, muscle: e.m, kind: e.kind, sets, reps: e.r, rest: e.rest, alts: [] as string[] }; };
const feita = { kg: "20", reps: "10", done: true }, pendente = { kg: "20", reps: "10", done: false };
const sessao = (logs: Record<string, (typeof feita)[]> = {}, skipped: Record<string, unknown> = {}) => ({
  plan: { name: "Teste", groups: [], items: [item("Barbell_Bench_Press_-_Medium_Grip"), item(LATERAL), item("Hammer_Curls")], setsTotal: 9 } as any, logs, skipped, cur: 1,
});
const novo = () => item(banco(LATERAL)[0], 99);

test("troca na sessão sem série feita: entra no lugar, com as mesmas séries, e o log pendente do antigo sai", () => {
  const r = trocarNaSessao(sessao({ [LATERAL]: [pendente, pendente, pendente, pendente] }, { [LATERAL]: "ocupado" }), 1, novo())!;
  assert.deepEqual(r.sessao.plan.items.map((i: { exerciseId: string }) => i.exerciseId), ["Barbell_Bench_Press_-_Medium_Grip", banco(LATERAL)[0], "Hammer_Curls"]);
  assert.equal(r.idx, 1);
  assert.equal(r.sessao.cur, 1);
  assert.equal(r.sessao.plan.items[1].sets, 4, "a série a mais que a pessoa pôs vai junto");
  assert.equal(r.sessao.logs[LATERAL], undefined);
  assert.equal(r.sessao.skipped[LATERAL], undefined);
  assert.equal(r.sessao.plan.setsTotal, 10);
});

test("troca na sessão com séries feitas: o antigo fica só com elas (trocado) e o novo entra depois com o que falta", () => {
  const s = sessao({ [LATERAL]: [feita, pendente, pendente] });
  const r = trocarNaSessao(s, 1, novo())!;
  assert.deepEqual(r.sessao.plan.items.map((i: { exerciseId: string; sets: number; trocado?: boolean }) => [i.exerciseId, i.sets, !!i.trocado]), [
    ["Barbell_Bench_Press_-_Medium_Grip", 3, false], [LATERAL, 1, true], [banco(LATERAL)[0], 2, false], ["Hammer_Curls", 3, false]]);
  assert.equal(r.idx, 2);
  assert.equal(r.sessao.cur, 2);
  assert.deepEqual(r.sessao.logs[LATERAL], [feita]);
  assert.equal(r.sessao.plan.setsTotal, 9);
  assert.equal(s.plan.items.length, 3, "a sessão de entrada não é mexida");
  assert.equal(trocarNaSessao({ ...s, cur: 2 }, 1, novo())!.sessao.cur, 3, "quem estava em outro exercício continua nele");
  assert.equal(trocarNaSessao({ ...s, cur: 0 }, 1, novo())!.sessao.cur, 0);
});

// o servidor guarda `set_no` pela posição: a série 2 feita com a 1 desfeita tem de continuar sendo a 2
const noServidor = [{ exerciseId: LATERAL, setNo: 2, kg: 20, reps: 10 }];
const comLacuna = () => sessao({ [LATERAL]: [pendente, feita, pendente] });
const feitasEm = (l: { done: boolean }[]) => l.map((x) => x.done);

test("troca com lacuna nas séries feitas: a posição de cada uma fica, e recarregar não duplica", () => {
  const r = trocarNaSessao(comLacuna(), 1, novo())!;
  assert.deepEqual(r.sessao.plan.items.slice(1, 3).map((i: { sets: number; trocado?: boolean }) => [i.sets, !!i.trocado]), [[2, true], [2, false]], "o antigo vai até a última feita; o novo leva o que falta");
  assert.deepEqual(feitasEm(r.sessao.logs[LATERAL]), [false, true]);
  assert.deepEqual(feitasEm(mergeSessionSets(r.sessao.logs as never, noServidor)[LATERAL]), [false, true]);
});

test("treino do dia que muda, com lacuna nas séries do que saiu: a posição fica", () => {
  const s = comLacuna();
  const doDia = { ...s.plan, items: [s.plan.items[0], s.plan.items[2]] };
  const r = seguirTreinoDoDia(s, doDia)!;
  const i = r.sessao.plan.items.findIndex((x: { exerciseId: string }) => x.exerciseId === LATERAL);
  assert.equal(r.sessao.plan.items[i].sets, 2);
  assert.deepEqual(feitasEm(r.sessao.logs[LATERAL]), [false, true]);
  assert.deepEqual(feitasEm(mergeSessionSets(r.sessao.logs as never, noServidor)[LATERAL]), [false, true]);
});

test("a lacuna do trocado não é a vez: o que falta já foi para o novo", () => {
  const r = trocarNaSessao(comLacuna(), 1, novo())!;
  const tres = [feita, feita, feita], logs = { ...r.sessao.logs, "Barbell_Bench_Press_-_Medium_Grip": tres, [banco(LATERAL)[0]]: [feita, feita] };
  assert.equal(nextPending(r.sessao.plan.items, logs, {}, 0), 3, "do supino pronto vai à rosca, não à série desfeita do trocado");
  assert.equal(proximoAoConcluir(r.sessao.plan.items, { ...logs, Hammer_Curls: tres }, {}, 3), -1, "tudo resolvido: fica para o Terminar");
});

test("troca na sessão: exercício já completo, repetido no treino ou inexistente não troca", () => {
  assert.equal(trocarNaSessao(sessao({ [LATERAL]: [feita, feita, feita] }), 1, novo()), null);
  assert.equal(trocarNaSessao(sessao(), 1, item("Hammer_Curls")), null);
  assert.equal(trocarNaSessao(sessao(), 7, novo()), null);
});

test("avanço: só quando a última série do exercício foi feita; vai ao próximo pendente, pulando feito e 'não fiz'", () => {
  const items = [{ exerciseId: "a", sets: 2 }, { exerciseId: "b", sets: 2 }, { exerciseId: "c", sets: 2 }];
  const ok = { done: true }, no = { done: false };
  assert.equal(proximoAoConcluir(items, { a: [ok, no] }, {}, 0), -1, "ainda falta série");
  assert.equal(proximoAoConcluir(items, { a: [ok, ok] }, {}, 0), 1);
  assert.equal(proximoAoConcluir(items, { a: [ok, ok] }, { b: "ocupado" }, 0), 2);
  assert.equal(proximoAoConcluir(items, { c: [ok, ok] }, {}, 2), 0, "no último da lista volta ao que ficou para trás");
  assert.equal(proximoAoConcluir(items, { a: [ok, ok], b: [ok, ok], c: [ok, ok] }, {}, 2), -1, "tudo feito: fica para o Terminar");
});

test("descanso acabou: zerou e não está pausado; continua assim até outro descanso começar ou a pessoa tocar", () => {
  const r = { until: 10_000, fired: true, total: 60_000 };
  assert.equal(descansoAcabou(r, 9_000), false);
  assert.equal(descansoAcabou(r, 10_000), true);
  assert.equal(descansoAcabou(r, 3_600_000), true, "não vence");
  assert.equal(descansoAcabou({ ...r, pausa: 5_000 }, 3_600_000), false, "pausado não acabou");
  assert.equal(descansoAcabou(null, 0), false);
});
