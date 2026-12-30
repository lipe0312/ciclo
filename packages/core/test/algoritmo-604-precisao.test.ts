// #604 revisão de precisão: dor carrega a região (qualquer intensidade), saúde conta como cuidado, desconto pela semana do
// plano (também no gerarSemana com histórico), sessão leve quando a semana já fechou, divisão da base no mesmo dia da semana,
// método do objetivo nas reps/descanso/ordem, ranking monotônico, sessão válida ≥ 10 min e revisão da IA nos limites do profundo.
// Dados fictícios.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DOWS, EQUIPMENT, EXERCISES, EXERCISE_BY_ID, LEVE_RIR, MUSCLES, MUSCULOS_DO_PLANO, REGION_BY_ID,
  bonusHistorico, faixasSemana, gerarSemana, gerarTreinoDia, gerarTreinoProfundo, historicoGeracao, revisarTreinoDia, validarSemana,
} from "../src/index.ts";
import type { MuscleId, PerfilGerador, SerieCrua } from "../src/index.ts";

const ALL = EQUIPMENT.map((e) => e.id);
const HOJE = "2026-11-18"; // quarta
const base = (o: Partial<PerfilGerador> = {}): PerfilGerador => ({
  sexo: "m", nivel: 1, prioridades: ["ombro", "biceps", "triceps"], equipamentos: ALL, dias: ["seg", "ter", "qua", "qui"], diasMeta: 4, minutos: 60, ...o,
});
const ms = (date: string, h = 18) => Date.parse(`${date}T${String(h).padStart(2, "0")}:00:00Z`);
const series = (date: string, id: string, n: number): SerieCrua[] =>
  Array.from({ length: n }, (_, k) => ({ date, exercise_id: id, muscle: EXERCISE_BY_ID[id].m, kg: 10, reps: 10, rir: 2, created_at: ms(date) + k }));
const exDe = (m: MuscleId) => EXERCISES.find((e) => e.m === m && !e.planOff)!.id;
const setsM = (itens: { muscle: MuscleId; sets: number }[], m: MuscleId) => itens.filter((i) => i.muscle === m).reduce((a, i) => a + i.sets, 0);
const SEMANAIS = new Set(["volume_min", "frequencia", "fora"]);

test("1. dor leve no ombro: nada que carregue o ombro entra (nem elevação lateral), e o validador recusa", () => {
  const dores = [{ region: "ombro_e", intensity: 1 as const }];
  const j = REGION_BY_ID.ombro_e.joint;
  const p = base({ dores });
  const s = gerarSemana(p);
  assert.deepEqual(validarSemana(s, p), []);
  for (const d of s.dias) for (const i of d.itens) assert.ok(!(EXERCISE_BY_ID[i.exerciseId].joints[j] ?? 0), `${i.exerciseId} carrega ${j}`);
  const lat = EXERCISE_BY_ID.Side_Lateral_Raise;
  assert.ok((lat.joints[j] ?? 0) > 0);
  const semana = { dias: [{ dow: "seg" as const, split: "sup" as const, itens: [{ exerciseId: lat.id, nm: lat.nm, muscle: lat.m, kind: lat.kind, sets: 3, reps: lat.r, rest: lat.rest, alts: [] }] }] };
  assert.ok(validarSemana(semana, p).some((v) => v.codigo === "dor" && v.exerciseId === lat.id));
});

test("2. saúde (gestação) conta como cuidado e gera o aviso de encaminhamento", () => {
  const r = gerarTreinoProfundo({ perfil: base({ saude: ["gestacao"] }), dia: HOJE, hoje: HOJE, usuario: "u1" });
  assert.equal(r.etapas.find((e) => e.id === "cuidados")!.achado, "1 cuidado aplicado");
  assert.ok(r.treino!.semana.avisos.some((a) => /profissional|médic/i.test(a)));
});

test("3. desconto pela semana do plano: série do domingo anterior não conta; gerarSemana com histórico aplica o mesmo desconto", () => {
  const lat = "Side_Lateral_Raise";
  const h = historicoGeracao({ series: [...series("2026-11-15", lat, 6)] }, HOJE, HOJE);
  assert.equal(h.semanaFeito.ombro ?? 0, 0, "domingo é da semana anterior");
  assert.equal(h.series7d.ombro, 6, "os últimos 7 dias ficam só nos números da rotina");
  const p = base();
  const fx = faixasSemana(p);
  const cheio = historicoGeracao({ series: [...series("2026-11-16", lat, fx.musculos.ombro.series), ...series("2026-11-17", lat, 1)] }, HOJE, HOJE);
  const s = gerarSemana({ ...p, historico: cheio });
  const semH = gerarSemana(p);
  assert.equal(setsM(s.dias.find((d) => d.dow === "qua")!.itens, "ombro"), 0, "quarta sem ombro: semana batida");
  for (const m of MUSCULOS_DO_PLANO) assert.equal(setsM(s.dias.find((d) => d.dow === "seg")!.itens, m), setsM(semH.dias.find((d) => d.dow === "seg")!.itens, m), `seg (já passou) fica: ${m}`);
  assert.deepEqual(validarSemana(s, { ...p, historico: cheio }).filter((v) => !SEMANAIS.has(v.codigo)), []);
  // sem nada feito na semana o desconto não mexe na régua
  const vazio = historicoGeracao({}, HOJE, HOJE);
  assert.deepEqual(gerarSemana({ ...p, historico: vazio }).dias.map((d) => d.itens.map((i) => i.sets)), semH.dias.map((d) => d.itens.map((i) => i.sets)));
});

test("4. desconto: só os músculos abaixo da meta; semana toda batida → sessão leve com o achado", () => {
  const p = base();
  const fx = faixasSemana(gerarTreinoDia(p, "qua")!.perfil);
  const qua = gerarTreinoDia(p, "qua")!.dia;
  const ms = [...new Set(qua.itens.map((i) => i.muscle))];
  const feito = (lista: MuscleId[]) => lista.flatMap((m) => [...series("2026-11-16", exDe(m), fx.musculos[m].series), ...series("2026-11-17", exDe(m), 1)]);
  const parte = gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u1", dados: { series: feito([ms[0]]) } });
  assert.equal(setsM(parte.treino!.dia.itens, ms[0]), 0);
  for (const m of ms.slice(1)) assert.ok(setsM(parte.treino!.dia.itens, m) > 0, `${m} ainda abaixo da meta`);
  const tudo = gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u1", dados: { series: feito([...MUSCULOS_DO_PLANO]) } });
  assert.ok(tudo.treino, "nunca devolve o treino original inteiro nem null");
  assert.equal(tudo.etapas.find((e) => e.id === "volume")!.achado, "Volume da semana já batido · sessão leve");
  for (const m of new Set(tudo.treino!.dia.itens.map((i) => i.muscle))) assert.ok(setsM(tudo.treino!.dia.itens, m) <= 2);
  assert.ok(tudo.treino!.dia.itens.every((i) => i.rir === LEVE_RIR));
  assert.ok(tudo.treino!.dia.itens.reduce((a, i) => a + i.sets, 0) < qua.itens.reduce((a, i) => a + i.sets, 0));
});

test("5. divisão da base: treino à mão numa quarta anterior manda nos grupos da quarta (manual ganha da IA)", () => {
  const p = base({ dias: ["seg", "ter", "qui", "sex"], diasMeta: 4 });
  const antes = gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u1" }).treino!.dia;
  assert.equal(antes.split, "sup");
  const plano = (ms: MuscleId[]) => JSON.stringify({ items: ms.map((m) => ({ exerciseId: exDe(m), muscle: m, sets: 3 })) });
  const dados = { planos: [
    { date: "2026-11-11", source: "manual", plan: plano(["quad", "isquio", "gluteo"]) },
    { date: "2026-11-04", source: "claude", plan: plano(["peito", "costas"]) },
  ] };
  const r = gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u1", dados }).treino!;
  assert.equal(r.dia.split, "inf");
  assert.ok(r.dia.itens.every((i) => MUSCLES[i.muscle].group === "inf"));
  assert.deepEqual(validarSemana(r.semana, r.perfil), []);
});

test("6. objetivo força: a elevação fixada sai em 3–6 reps, com o descanso e a ordem do método", () => {
  const p = base({ objetivo: "forca", pinned: { ombro: "Side_Lateral_Raise" } });
  const s = gerarSemana(p);
  assert.deepEqual(validarSemana(s, p), []);
  const lat = s.dias.flatMap((d) => d.itens).find((i) => i.exerciseId === "Side_Lateral_Raise")!;
  assert.deepEqual(lat.reps, [3, 6]);
  assert.ok(lat.rest >= 150, `descanso ${lat.rest}`);
  for (const d of s.dias) for (let k = 1; k < d.itens.length; k++) {
    const a = EXERCISE_BY_ID[d.itens[k - 1].exerciseId], b = EXERCISE_BY_ID[d.itens[k].exerciseId];
    const comp = (e: typeof a) => ["press_h", "press_v", "row", "pull_v", "squat", "hinge"].includes(e.fam ?? "") || e.fat >= 2 || ["Pushups", "Inverted_Row"].includes(e.id);
    if (comp(a) === comp(b)) assert.ok(a.fat >= b.fat, `${d.dow}: força ordena pela carga`);
  }
});

test("7. ranking cresce sem saturar (40 séries > 12 > 4) e nunca passa da base manual", () => {
  const h = (n: number) => historicoGeracao({ series: series("2026-11-10", "Side_Lateral_Raise", n) }, HOJE);
  const b = (n: number) => bonusHistorico("Side_Lateral_Raise", "lateral", h(n), new Set());
  assert.ok(b(40) > b(12) && b(12) > b(4));
  const manual = historicoGeracao({ planos: [{ date: "2026-11-10", source: "manual", plan: JSON.stringify({ items: [{ exerciseId: "Side_Lateral_Raise", sets: 3 }] }) }] }, HOJE);
  assert.ok(bonusHistorico("Side_Lateral_Raise", "lateral", manual, new Set()) > b(500));
});

test("8. duração média: sessão com menos de 10 min não conta", () => {
  const sess = (min: number, d: string) => ({ date: d, started_at: ms(d), finished_at: ms(d) + min * 60e3, closed_by: "usuario" });
  const h = historicoGeracao({ sessoes: [sess(5, "2026-11-16"), sess(40, "2026-11-14"), sess(50, "2026-11-12")] }, HOJE);
  assert.equal(h.sessoesValidas, 2);
  assert.equal(h.duracaoMin, 45);
});

test("9. revisão da IA: valida contra minutos, dor e desconto do profundo", () => {
  const sess = (d: string) => ({ date: d, started_at: ms(d), finished_at: ms(d) + 30 * 60e3, closed_by: "usuario" });
  const r = gerarTreinoProfundo({ perfil: base({ minutos: 90 }), dia: HOJE, hoje: HOJE, usuario: "u1", dados: { sessoes: ["2026-11-10", "2026-11-12", "2026-11-14"].map(sess) } });
  const g = r.treino!;
  assert.equal(g.perfil.minutos, 33);
  const igual = revisarTreinoDia(g, g.dia.itens.map((i) => ({ id: i.exerciseId, sets: i.sets })));
  assert.equal(igual.fonte, "ia", JSON.stringify(igual.violacoes));
  const maior = revisarTreinoDia(g, g.dia.itens.map((i) => ({ id: i.exerciseId, sets: Math.min(6, i.sets + 2) })));
  assert.equal(maior.fonte, "deterministica");
  assert.ok(maior.violacoes.some((v) => v.codigo === "tempo" || v.codigo === "desconto"));
  // desconto: a IA não devolve séries de um músculo que a semana já fechou
  const p = base();
  const fx = faixasSemana(gerarTreinoDia(p, "qua")!.perfil);
  const cheio = gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u1", dados: { series: [...series("2026-11-16", "Side_Lateral_Raise", fx.musculos.ombro.series), ...series("2026-11-17", "Side_Lateral_Raise", 1)] } }).treino!;
  const ombro = cheio.semana.dias.find((d) => d.dow === "seg")!.itens.find((i) => i.muscle === "ombro");
  const comOmbro = [...cheio.dia.itens.map((i) => ({ id: i.exerciseId, sets: i.sets })), ...(ombro ? [{ id: ombro.alts.find((a) => a !== "Side_Lateral_Raise") ?? ombro.exerciseId, sets: 2 }] : [])];
  if (ombro) assert.ok(revisarTreinoDia(cheio, comOmbro).violacoes.some((v) => v.codigo === "desconto" || v.codigo === "padrao" || v.codigo === "tempo"));
});
