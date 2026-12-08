// #169 Espelho sanitizado da conta do dono: allowlist (campo desconhecido sai com aviso de contagem), números e datas de
// treino idênticos, e NENHUM texto livre, exame, mídia, coordenada ou identidade. Dados fictícios (espelho-fixture.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ESPELHO_FORMATO, ESPELHO_IDENTIDADE, ESPELHO_TABELAS, ESPELHO_TABELAS_FORA, EXERCISE_BY_ID, sanitizarEspelho } from "../src/index.ts";
import { CANARIO, CARDIO, EQ, EX, EX2, LAT, LNG, exportCanario } from "./espelho-fixture.ts";
/** #215 IDs de produção trocados por prefixo + número (na ordem do export). */
const SID1 = "s1", SID2 = "s2";

const ok = (x: unknown) => { const r = sanitizarEspelho(x); assert.ok(r.ok, r.ok ? "" : r.erro); return r; };

test("canário: nenhum texto livre, nome, e-mail, id livre nem coordenada sobra no espelho", () => {
  const { espelho } = ok(exportCanario());
  const s = JSON.stringify(espelho);
  assert.ok(!/canario/i.test(s), "o canário sobrou no espelho");
  for (const n of [LAT, LNG]) assert.ok(!s.includes(String(n)) && !s.includes(String(n).slice(0, 7)), `coordenada ${n} sobrou`);
  for (const t of ["lat", "lng", "address", "note", "feedback", "input", "statement", "treinoAtual", "diet", "saude", "avisos", "repoe", "cardio", "sex", "age", "weightKg"])
    assert.ok(!s.includes(`"${t}":`), `campo ${t} não deveria estar no espelho`);
  // "why" e "warn" existem só vazios (o app espera a lista)
  assert.ok(!/"why":\[[^\]]/.test(s) && !/"warn":\[[^\]]/.test(s));
  // identidade trocada por fictícia; nada de sexo, nascimento, altura ou peso do cadastro
  assert.deepEqual(espelho.user, ESPELHO_IDENTIDADE);
  assert.equal(espelho.user.email, "espelho@exemplo.invalid");
  assert.equal(espelho.formato, ESPELHO_FORMATO);
  for (const t of ["inbox", "health_exam", "media", "claude_memory", "conversa_msg", "sessions", "passkeys", "mcp_token"]) // #215 comida, dor, medidas e diário e #270 alimentos personalizados agora vão (só números)
    assert.equal((espelho as unknown as Record<string, unknown>)[t], undefined, `tabela ${t} não vai no espelho`);
});

test("estrutura e números passam idênticos: séries, cargas, repetições, datas, presença, check-in, semana e plano", () => {
  const { espelho, relatorio } = ok(exportCanario());
  assert.deepEqual(espelho.set_log.map((r) => [r.session_id, r.exercise_id, r.set_no, r.kg, r.reps, r.rir, r.created_at]), [
    [SID1, EX.id, 1, 20, 10, 2, Date.parse("2026-10-05T21:01:00Z")],
    [SID1, EX.id, 2, 22.5, 8, null, Date.parse("2026-10-05T21:02:00Z")],
    [SID2, EX2.id, 1, 14, 12, null, Date.parse("2026-10-07T21:00:00Z")],
  ], "série repetida, exercício fora do catálogo e sessão desconhecida saem");
  assert.deepEqual(espelho.session.map((r) => [r.id, r.date, r.started_at, r.finished_at, r.closed_by]), [
    [SID1, "2026-10-05", Date.parse("2026-10-05T21:00:00Z"), Date.parse("2026-10-05T22:00:00Z"), "usuario"],
    [SID2, "2026-10-07", Date.parse("2026-10-07T21:00:00Z"), null, null],
  ], "sessão com id que não é UUID sai");
  assert.deepEqual(espelho.attendance.map((r) => [r.date, r.status, r.source]), [["2026-10-05", "fui", "app"], ["2026-10-06", "nao_fui", "claude"]]);
  assert.deepEqual(espelho.checkin, [{ date: "2026-10-05", sleep_h: 7, energy: 2, soreness: 1, stress: 2, food: 0, weight_kg: 83.4, updated_at: Date.parse("2026-10-05T21:00:00Z") }]);
  assert.deepEqual(espelho.exercise_skip.map((r) => [r.session_id, r.exercise_id, r.reason]), [[SID1, EX2.id, "ocupado"]]);
  assert.deepEqual(espelho.cardio_log.map((r) => [r.type, r.minutes, r.distance_km]), [[CARDIO, 30, 4.2]]);
  // plano: itens do catálogo com nome do catálogo; o personalizado (cus_) e o texto livre saem; números iguais
  const plano = espelho.session[0].plan as { name: string; items: { exerciseId: string; nm: string; sets: number; reps: number[]; rest: number; alts: string[] }[]; perMuscle: Record<string, number>; why: unknown[] };
  assert.deepEqual(plano.items.map((i) => [i.exerciseId, i.nm, i.sets, i.reps, i.rest, i.alts]), [
    [EX.id, EXERCISE_BY_ID[EX.id].nm, 3, [8, 12], 90, [EX2.id]],
    [EX2.id, EXERCISE_BY_ID[EX2.id].nm, 3, [8, 12], 90, [EX2.id]],
  ]);
  assert.deepEqual(plano.perMuscle, { ombro: 3, biceps: 3 });
  assert.deepEqual(plano.why, []);
  assert.match(plano.name, /^Superior A$/, "o nome vem do tipo e da letra, nunca do texto da pessoa");
  assert.deepEqual((espelho.session[0].summary as { prs: unknown[] }).prs, [{ kind: "carga", value: 20, prev: 18, exerciseId: EX.id }]);
  // semana: alvos e dias iguais; avisos, warn, repoe e cardio planejado (texto) saem; academia trocada pelo id novo
  const guardada = espelho.week_plan[0].plan_json as { plan: unknown; overrides: unknown; progression: unknown; basis: unknown; trocas?: unknown; presenca?: unknown };
  assert.deepEqual(guardada.overrides, { "2026-10-08": { kind: "extra", opts: { focus: ["biceps"], gymId: "g1" } } });
  assert.deepEqual(guardada.progression, { targets: { ombro: 14, biceps: 10 }, offsets: { ombro: 2 }, changes: [], deload: { on: false, reason: null }, stalled: 1 });
  assert.deepEqual(guardada.basis, ["2026-10-05"]);
  assert.equal(guardada.trocas, undefined, "assinaturas saem (a semana se recalcula)");
  const sem = guardada.plan as { targets: unknown; days: { date: string; kind: string; gymId: string | null; opts: { focus?: string[]; gymId?: string | null; ocupados?: string[] } }[] };
  assert.deepEqual(sem.targets, { ombro: 14, biceps: 10 });
  assert.deepEqual(sem.days.map((d) => [d.date, d.kind, d.gymId]), [["2026-10-05", "treino", "g1"], ["2026-10-06", "folga", null]]);
  assert.deepEqual(sem.days[0].opts, { focus: ["ombro"], gymId: "g1", ocupados: [EQ] });
  assert.deepEqual(espelho.day_override[0].opts, { focus: ["biceps"], gymId: "g2", minutes: 45 });
  assert.ok(relatorio.linhas.set_log === 3 && relatorio.linhas.session === 2 && relatorio.linhas.week_plan === 1);
});

test("academias: nome vira 'Academia N', id vira g1, g2…, sem coordenada nem endereço; apagada não vai; referências seguem o id novo", () => {
  const { espelho } = ok(exportCanario());
  assert.deepEqual(espelho.gym.map((g) => [g.id, g.name, g.kind, g.equipment, g.busy_hours, g.sort]), [
    ["g1", "Academia 1", "academia", [EQ], ["18-20"], 0],
    ["g2", "Academia 2", "casa", [], [], 1],
  ]);
  assert.deepEqual(espelho.gym_weekday, [{ gym_id: "g1", weekday: "seg" }, { gym_id: "g2", weekday: "ter" }]);
  assert.deepEqual(espelho.session.map((s) => s.gym_id), ["g1", "g2"]);
  assert.equal(espelho.day_plan[0].gym_id, "g1");
  assert.equal(espelho.day_plan[0].input, undefined, "entrada do gerador (dores) não vai");
  const perfil = espelho.profile!.data as Record<string, unknown>;
  assert.deepEqual(perfil.dayGym, { seg: "g1", ter: "g2" }, "dia apontando para academia apagada ou desconhecida sai");
});

test("perfil: só preferências de treino (allowlist); identidade, corpo, dieta, saúde, IA e treino atual (texto) saem", () => {
  const { espelho } = ok(exportCanario());
  const p = espelho.profile!.data as Record<string, any>;
  assert.deepEqual(Object.keys(p).sort(), ["avoid", "daysTarget", "daysUsual", "dayGym", "equipamentos", "goal", "level", "minutes", "pinned", "prefs", "priorities", "remembered"].sort());
  assert.deepEqual(p.goal, { id: "bracos_ombros", horizonWeeks: 12, metrics: { bracoCm: 1.5, cinturaCm: 0, pesoKg: 1, aderenciaPct: 80 } });
  assert.deepEqual(p.pinned, { ombro: EX.id });
  assert.deepEqual(p.avoid, [EX2.id]);
  assert.deepEqual(p.prefs, { ombro: "livre" });
  assert.deepEqual(p.remembered, [{ exerciseId: EX.id, kg: 12, reps: 10, confidence: "certeza" }]);
});

test("allowlist: campo e tabela desconhecidos são descartados e contados (só contagem, nunca o nome ou o valor)", () => {
  const { relatorio } = ok(exportCanario());
  assert.ok(relatorio.descartados.desconhecidos >= 6, `desconhecidos: ${relatorio.descartados.desconhecidos}`); // coluna_nova, nota, campo_futuro, exercise_skip_x…
  const foraNoExport = Object.keys(exportCanario()).filter((k) => (ESPELHO_TABELAS_FORA as readonly string[]).includes(k)).length;
  assert.ok(foraNoExport >= 25 && relatorio.descartados.tabelas === foraNoExport);
  assert.ok(relatorio.descartados.linhas >= 8);
  assert.ok(!/canario/i.test(JSON.stringify(relatorio)), "o relatório só tem números");
  for (const v of Object.values(relatorio.linhas)) assert.equal(typeof v, "number");
  // coluna nova numa tabela espelhada: some, e o aviso conta
  const e = exportCanario();
  (e.checkin as Record<string, unknown>[])[0].coluna_nova = 5;
  const r = ok(e);
  assert.equal(r.espelho.checkin[0].coluna_nova, undefined);
  assert.equal(r.relatorio.descartados.desconhecidos, relatorio.descartados.desconhecidos + 1);
});

test("#185 progresso do guia da IA sai do espelho como campo explicitamente excluído", () => {
  const exportado = exportCanario();
  const antes = ok(exportado);
  const perfil = exportado.profile as { data: string; updated_at: number };
  const data = { ...JSON.parse(perfil.data), iaGuia: { claude_conector: { passos: [0] } } };
  const depois = ok({ ...exportado, profile: { ...perfil, data: JSON.stringify(data) } });
  assert.deepEqual(depois.espelho.profile, antes.espelho.profile);
  assert.equal(depois.relatorio.descartados.desconhecidos, antes.relatorio.descartados.desconhecidos);
});

test("idempotente: sanitizar o espelho de novo (o que o servidor faz) dá o mesmo espelho, sem desconhecido", () => {
  const a = ok(exportCanario()).espelho;
  const b = ok(JSON.parse(JSON.stringify(a)));
  assert.deepEqual(b.espelho, a);
  assert.equal(b.relatorio.descartados.desconhecidos, 0);
  assert.deepEqual(Object.keys(b.relatorio.linhas).sort(), [...ESPELHO_TABELAS].sort());
});

test("entrada inválida: erro curto e fixo, sem eco do conteúdo", () => {
  for (const x of [null, 1, "x", [], { formato: CANARIO }, { formato: "ciclo-export-1", set_log: CANARIO }]) {
    const r = sanitizarEspelho(x);
    if (r.ok) { assert.ok(!/canario/i.test(JSON.stringify(r.espelho))); continue; }
    assert.ok(!/canario/i.test(r.erro));
  }
  assert.equal(sanitizarEspelho({ formato: "outro" }).ok, false);
  // valores fora da faixa do banco não passam (o batch do servidor nunca quebra num CHECK)
  const e = exportCanario();
  (e.checkin as Record<string, unknown>[])[0].sleep_h = 12;
  (e.set_log as Record<string, unknown>[])[0].kg = -5;
  const r = ok(e);
  assert.equal(r.espelho.checkin.length, 0);
  assert.equal(r.espelho.set_log[0].kg, null, "carga inválida vira vazia, a série fica");
});
