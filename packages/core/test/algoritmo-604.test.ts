// #604 Algoritmo profundo: historicoGeracao (linhas cruas → resumo), gerador com histórico (base da IA/da pessoa,
// ranking, desconto do que já foi feito, objetivo do onboarding, semente por semana) e gerarTreinoProfundo com as 6 etapas.
// Dados fictícios (contas, cargas e datas inventadas).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import {
  DOWS, EQUIPMENT, EXERCISES, EXERCISE_BY_ID, MAX_SESSION_MS, METODOS, MIN_POR_SERIE, MINUTOS_MIN, MUSCLES, MUSCLE_IDS, PAIN_REGIONS, REGIONS,
  ETAPAS_PROFUNDAS, faixasSemana, gerarSemana, gerarTreinoDia, gerarTreinoProfundo, historicoGeracao, painBlocks, sementeDe, validarSemana,
} from "../src/index.ts";
import type { DadosHistorico, MuscleId, Pain, PerfilGerador, SerieCrua } from "../src/index.ts";

const ALL = EQUIPMENT.map((e) => e.id);
const HOJE = "2026-11-18"; // quarta
const base = (o: Partial<PerfilGerador> = {}): PerfilGerador => ({
  sexo: "m", nivel: 1, prioridades: ["ombro", "biceps", "triceps"], equipamentos: ALL, dias: ["seg", "ter", "qui", "sex"], minutos: 60, ...o,
});
const ms = (date: string, h = 18) => Date.parse(`${date}T${String(h).padStart(2, "0")}:00:00Z`);
const series = (date: string, id: string, n: number, kg = 10): SerieCrua[] =>
  Array.from({ length: n }, (_, k) => ({ date, exercise_id: id, muscle: EXERCISE_BY_ID[id].m, kg, reps: 10, rir: 2, created_at: ms(date) + k }));
const itensDe = (p: PerfilGerador, dow: (typeof DOWS)[number]) => gerarTreinoDia(p, dow)!.dia.itens;
const ombroDe = (p: PerfilGerador) => {
  const s = gerarSemana(p);
  return s.dias.flatMap((d) => d.itens.filter((i) => i.muscle === "ombro").map((i) => ({ dow: d.dow, ...i })));
};

// ---------- historicoGeracao ----------
test("historicoGeracao: séries por músculo (7 dias e média de 4 semanas), ranking, última carga, duração e dias por semana", () => {
  const LAT = "Side_Lateral_Raise", ROSCA = EXERCISES.find((e) => e.m === "biceps" && !e.planOff)!.id;
  assert.ok(EXERCISE_BY_ID[LAT], "elevação lateral no catálogo");
  const dados: DadosHistorico = {
    series: [
      ...series("2026-11-16", LAT, 4, 8), ...series("2026-11-16", ROSCA, 3), // esta semana
      ...series("2026-11-12", LAT, 4, 7), // 6 dias atrás: entra nos 7 dias, não na semana
      ...series("2026-10-28", LAT, 4, 6), ...series("2026-10-28", ROSCA, 3), // ~3 semanas atrás
      ...series("2026-10-01", LAT, 9), // fora da janela de 28 dias
    ],
    sessoes: [
      { date: "2026-11-16", started_at: ms("2026-11-16"), finished_at: ms("2026-11-16") + 50 * 60e3, closed_by: "usuario" },
      { date: "2026-11-12", started_at: ms("2026-11-12"), finished_at: ms("2026-11-12") + 40 * 60e3, closed_by: "usuario" },
      // esquecida aberta e fechada sozinha: não entra na média
      { date: "2026-10-28", started_at: ms("2026-10-28"), finished_at: ms("2026-10-28") + MAX_SESSION_MS, closed_by: "auto" },
    ],
  };
  const h = historicoGeracao(dados, HOJE);
  assert.equal(h.series7d.ombro, 8);
  assert.equal(h.semanaFeito.ombro, 4);
  assert.equal(h.semanaFreq.ombro, 1);
  assert.equal(h.mediaSemanal.ombro, 3); // 12 séries / 4 semanas
  assert.equal(h.ranking[0].id, LAT);
  assert.equal(h.ranking[0].series28d, 12);
  assert.equal(h.ranking[0].series7d, 8);
  assert.equal(h.ultimo[LAT].kg, 8, "a carga mais recente");
  assert.equal(h.duracaoMin, 45, "média de 50 e 40; a fechada sozinha (2 h) fica fora");
  assert.equal(h.treinos7d, 2);
  assert.equal(h.diasPorSemana, 0.75, "3 dias em 4 semanas");
  assert.equal(h.pausa, false);
});

test("historicoGeracao: base dos treinos da IA e editados (manual pesa mais), pulados e pausa; entradas hostis não quebram", () => {
  const [a, b, c] = EXERCISES.filter((e) => e.m === "ombro" && !e.planOff).map((e) => e.id);
  const plano = (ids: string[], extra: Record<string, unknown> = {}) => JSON.stringify({ items: ids.map((id) => ({ exerciseId: id, muscle: "ombro", sets: 3 })), ...extra });
  const h = historicoGeracao({
    planos: [
      { date: "2026-11-10", source: "claude", plan: plano([a]) }, // salvo pelo Chat
      { date: "2026-11-11", source: "manual", plan: plano([b]) }, // editado à mão
      { date: "2026-11-12", source: "claude", plan: plano([c], { revisao: "pendente" }) }, // gerado pelo app
      { date: "2026-11-13", source: "claude", plan: "{não é json" },
      { date: "2026-11-14", source: "claude", plan: JSON.stringify({ items: [{ exerciseId: "__proto__", sets: 3 }, { exerciseId: "Inventado", sets: 3 }] }) },
    ],
    pulos: [{ date: "2026-11-12", exercise_id: c }, { date: "2026-11-13", exercise_id: c }],
    series: series("2026-10-25", a, 3), // último treino há mais de 2 semanas
  }, HOJE);
  assert.ok(h.base[b].manual && !h.base[a].manual);
  assert.ok(h.base[a].ia > 0 && h.base[c].app > 0 && !h.base[c].ia);
  assert.equal(h.baseDias, 3);
  assert.ok(!Object.hasOwn(h.base, "__proto__") && !Object.hasOwn(h.base, "Inventado"));
  assert.equal(h.pulados[c], 2);
  assert.equal(h.pausa, true, "treinou no período, mas nada nos últimos 14 dias");
  assert.equal(historicoGeracao({}, HOJE).pausa, false, "sem histórico não é pausa");
});

// ---------- gerador com histórico ----------
test("com histórico: o exercício que a pessoa mais faz ganha do 1º da lista (mesmo músculo e aparelho)", () => {
  const p = base();
  const antes = ombroDe(p);
  const alt = antes.flatMap((i) => i.alts).find((id) => !antes.some((x) => x.exerciseId === id))!;
  assert.ok(alt, "há uma alternativa válida que hoje não sai");
  const h = historicoGeracao({ series: [...series("2026-11-10", alt, 4), ...series("2026-11-03", alt, 4), ...series("2026-10-27", alt, 4)] }, HOJE);
  const s = gerarSemana({ ...p, historico: h });
  assert.deepEqual(validarSemana(s, { ...p, historico: h }), []);
  assert.ok(s.dias.some((d) => d.itens.some((i) => i.exerciseId === alt)), "o mais feito entra na semana");
});

test("base: treino salvo pela IA entra; editado à mão ganha da IA; fixado (sempre) ganha de todos", () => {
  const p = base();
  const opts = [...new Set(ombroDe(p).flatMap((i) => [i.exerciseId, ...i.alts]))];
  const [x, y] = opts.slice(-2);
  const plano = (id: string) => JSON.stringify({ items: [{ exerciseId: id, muscle: "ombro", sets: 3 }] });
  const soIA = historicoGeracao({ planos: [{ date: "2026-11-10", source: "claude", plan: plano(x) }] }, HOJE);
  assert.ok(ombroDe({ ...p, historico: soIA }).some((i) => i.exerciseId === x), "o da IA vira base");
  const ambos = historicoGeracao({ planos: [{ date: "2026-11-10", source: "claude", plan: plano(x) }, { date: "2026-11-11", source: "manual", plan: plano(y) }] }, HOJE);
  const o = ombroDe({ ...p, historico: ambos });
  const primeiro = o.find((i) => i.exerciseId === x || i.exerciseId === y);
  assert.equal(primeiro?.exerciseId, y, "editado à mão vem antes do da IA");
  const fixo = opts.find((id) => id !== x && id !== y)!;
  assert.ok(ombroDe({ ...p, historico: ambos, pinned: { ombro: fixo } }).some((i) => i.exerciseId === fixo), "o fixado fica");
});

test("histórico nunca fura dor, evitar nem aparelho", () => {
  const dor: Pain[] = [{ region: "ombro_e", intensity: 3 }];
  const bloq = EXERCISES.find((e) => e.m === "ombro" && !e.planOff && painBlocks(e, dor))!;
  const semAparelho = EXERCISES.find((e) => e.m === "ombro" && !e.planOff && e.eq.includes("polia"))!;
  const evitado = EXERCISES.find((e) => e.m === "ombro" && !e.planOff && e.id !== bloq.id && e.id !== semAparelho.id)!;
  const h = historicoGeracao({ series: [bloq, semAparelho, evitado].flatMap((e) => series("2026-11-10", e.id, 8)) }, HOJE);
  const p = base({ dores: dor, equipamentos: ALL.filter((q) => q !== "polia"), evitar: [evitado.id], historico: h });
  const s = gerarSemana(p);
  assert.deepEqual(validarSemana(s, p), []);
  const ids = s.dias.flatMap((d) => d.itens.map((i) => i.exerciseId));
  for (const e of [bloq, semAparelho, evitado]) assert.ok(!ids.includes(e.id), `${e.id} não entra`);
});

test("séries já feitas na semana: desconta, 2× antes do volume e nunca compensa dobrado", () => {
  const p = base({ dias: ["seg", "ter", "qua", "qui"], diasMeta: 4 });
  const lat = (n: number, date: string) => series(date, "Side_Lateral_Raise", n);
  const semHist = gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u-ficticio" });
  const sets = (r: typeof semHist, m: MuscleId) => (r.treino?.dia.itens ?? []).filter((i) => i.muscle === m).reduce((a, i) => a + i.sets, 0);
  const regua = sets(semHist, "ombro");
  assert.ok(regua > 0, "quarta tem ombro");
  const fx = faixasSemana(gerarTreinoDia({ ...p }, "qua")!.perfil);
  // volume da semana já batido e 2 sessões feitas: ombro sai do dia
  const cheio = gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u-ficticio", dados: { series: [...lat(fx.musculos.ombro.series, "2026-11-16"), ...lat(1, "2026-11-17")] } });
  assert.equal(sets(cheio, "ombro"), 0);
  // volume batido numa sessão só: ainda sai a 2ª vez (2× antes do volume), com o mínimo
  const umaVez = gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u-ficticio", dados: { series: lat(fx.musculos.ombro.series, "2026-11-16") } });
  assert.equal(sets(umaVez, "ombro"), Math.min(2, regua));
  // faltou tudo até quarta: o dia não passa da régua (não dobra)
  const faltou = gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u-ficticio", dados: { series: [] } });
  assert.ok(sets(faltou, "ombro") <= regua);
  // o dia descontado continua válido nas regras do dia
  const semana = { dias: cheio.treino!.semana.dias.map((d) => (d.dow === "qua" ? cheio.treino!.dia : d)) };
  const SEMANAIS = new Set(["volume_min", "frequencia", "fora"]);
  assert.deepEqual(validarSemana(semana, cheio.treino!.perfil).filter((v) => !SEMANAIS.has(v.codigo)), []);
});

test("sem histórico: treino coerente com o objetivo do onboarding (método do objetivo)", () => {
  const m = METODOS.bracos_ombros;
  const p = base({ objetivo: "bracos_ombros" });
  const fx = faixasSemana(p);
  for (const mu of p.prioridades) assert.ok(fx.musculos[mu].alvo >= m.volume.prioridade[0] && fx.musculos[mu].alvo <= m.volume.prioridade[1], `${mu}: faixa da prioridade`);
  for (const mu of MUSCLE_IDS.filter((x) => !p.prioridades.includes(x))) assert.ok(fx.musculos[mu].alvo <= m.volume.manter, `${mu}: só manter`);
  const r = gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u-ficticio" });
  assert.ok(r.treino);
  assert.deepEqual(validarSemana(r.treino!.semana, r.treino!.perfil), []);
  const v = (ids: MuscleId[]) => r.treino!.semana.dias.flatMap((d) => d.itens).filter((i) => ids.includes(i.muscle)).reduce((a, i) => a + i.sets, 0);
  assert.ok(v(["ombro", "biceps", "triceps"]) > v(["peito", "costas"]), "braços e ombros puxam o volume");
  const def = faixasSemana(base({ objetivo: "definir" }));
  assert.ok(def.musculos.ombro.alvo <= METODOS.definir.volume.prioridade[1]);
});

test("volta de pausa: volume menor na semana", () => {
  const h = historicoGeracao({ series: series("2026-10-25", "Side_Lateral_Raise", 3) }, HOJE);
  const p = base();
  assert.ok(faixasSemana({ ...p, historico: h }).musculos.ombro.alvo < faixasSemana(p).musculos.ombro.alvo);
});

// ---------- etapas ----------
test("gerarTreinoProfundo: 6 etapas na ordem, com achado real e sem nome de dor", () => {
  assert.deepEqual(ETAPAS_PROFUNDAS.map((e) => e.id), ["rotina", "historico", "volume", "cuidados", "escolha", "pronto"]);
  const dores: Pain[] = [{ region: "ombro_e", intensity: 2 }, { region: "joelho_d", intensity: 1 }].filter((d) => PAIN_REGIONS.some((r) => r.id === d.region)) as Pain[];
  const proibidos = [...PAIN_REGIONS.flatMap((r) => [r.id, r.nm]), ...Object.values(REGIONS)].map((s) => s.toLowerCase()).filter((s) => s.length > 3);
  const LAT = "Side_Lateral_Raise";
  const dados: DadosHistorico = {
    series: [...series("2026-11-16", LAT, 4), ...series("2026-11-13", LAT, 3)],
    sessoes: [{ date: "2026-11-16", started_at: ms("2026-11-16"), finished_at: ms("2026-11-16") + 52 * 60e3, closed_by: "usuario" }],
  };
  for (const r of [
    gerarTreinoProfundo({ perfil: base({ dores }), dia: HOJE, hoje: HOJE, usuario: "u1", dados }),
    gerarTreinoProfundo({ perfil: base(), dia: HOJE, hoje: HOJE, usuario: "u1" }),
  ]) {
    assert.deepEqual(r.etapas.map((e) => e.id), ["rotina", "historico", "volume", "cuidados", "escolha", "pronto"]);
    for (const e of r.etapas) {
      assert.ok(e.titulo && e.achado && e.achado.length <= 90, `${e.id}: ${e.achado}`);
      // "Ombro lateral" é músculo (etapa de volume), não dor: só a etapa de cuidados é conferida contra as regiões
      if (e.id === "cuidados") for (const x of proibidos) assert.ok(!e.achado.toLowerCase().includes(x), `${e.id} cita ${x}`);
    }
  }
  const comDor = gerarTreinoProfundo({ perfil: base({ dores }), dia: HOJE, hoje: HOJE, usuario: "u1", dados });
  const ach = Object.fromEntries(comDor.etapas.map((e) => [e.id, e.achado]));
  assert.match(ach.rotina, /2 treinos na última semana · 52 min em média/);
  assert.match(ach.historico, /^Mais feitos: /);
  assert.match(ach.volume, new RegExp(`^${MUSCLES.ombro.nm}: 4 de \\d+ séries`));
  assert.equal(ach.cuidados, `${dores.length} ${dores.length === 1 ? "cuidado aplicado" : "cuidados aplicados"}`);
  assert.match(ach.pronto, /^\d+ séries · cerca de \d+ min$/);
});

// ---------- semente ----------
test("semente por (usuário, semana ISO, dia): mesmo dado e semente → mesmo treino; semanas diferentes podem variar", () => {
  assert.equal(sementeDe("u1", "2026-11-18"), sementeDe("u1", "2026-11-18"));
  assert.notEqual(sementeDe("u1", "2026-11-18"), sementeDe("u1", "2026-11-25"));
  assert.notEqual(sementeDe("u1", "2026-11-18"), sementeDe("u2", "2026-11-18"));
  const p = base();
  const um = gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u1" });
  assert.deepEqual(gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u1" }), um);
  const vistos = new Set<string>();
  for (let w = 0; w < 10; w++) {
    const d = new Date(Date.parse(`${HOJE}T12:00:00Z`) + w * 7 * 864e5).toISOString().slice(0, 10);
    const r = gerarTreinoProfundo({ perfil: p, dia: d, hoje: d, usuario: "u1" });
    vistos.add(r.treino!.dia.itens.map((i) => i.exerciseId).join(","));
  }
  assert.ok(vistos.size > 1, "a semana muda a escolha entre empates");
});

// ---------- propriedade ----------
function rng(seed: number) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
test("propriedade: 200 perfis e históricos aleatórios → validarSemana aprova a semana e o dia gerado", () => {
  const r = rng(604);
  const pick = <T,>(xs: readonly T[], p: number) => xs.filter(() => r() < p);
  const ruins: string[] = [];
  const SEMANAIS = new Set(["volume_min", "frequencia", "fora"]);
  for (let k = 0; k < 200; k++) {
    const eqMode = r();
    const p: PerfilGerador = {
      sexo: r() < 0.5 ? "m" : r() < 0.9 ? "f" : null, nivel: Math.floor(r() * 4) as 0 | 1 | 2 | 3, prioridades: pick(MUSCLE_IDS, 0.3).slice(0, 5),
      equipamentos: eqMode < 0.15 ? null : pick(ALL, 0.15 + r() * 0.85), dias: pick(DOWS, r()), diasMeta: r() < 0.3 ? 1 + Math.floor(r() * 7) : undefined,
      minutos: 20 + Math.floor(r() * 161), dores: pick(PAIN_REGIONS, 0.08).map((x) => ({ region: x.id, intensity: (1 + Math.floor(r() * 3)) as 1 | 2 | 3 })),
      evitar: pick(EXERCISES, 0.03).map((e) => e.id), objetivo: (["bracos_ombros", "massa_geral", "definir", undefined] as const)[Math.floor(r() * 4)],
    };
    const ex = pick(EXERCISES.filter((e) => !e.planOff), 0.06);
    const dia = new Date(Date.parse("2026-11-16T12:00:00Z") + Math.floor(r() * 7) * 864e5).toISOString().slice(0, 10);
    const dados: DadosHistorico = {
      series: ex.flatMap((e) => series(new Date(Date.parse(`${dia}T12:00:00Z`) - Math.floor(r() * 28) * 864e5).toISOString().slice(0, 10), e.id, 1 + Math.floor(r() * 5))),
      planos: [{ date: "2026-11-10", source: r() < 0.5 ? "claude" : "manual", plan: JSON.stringify({ items: pick(ex, 0.5).map((e) => ({ exerciseId: e.id, muscle: e.m, sets: 3 })) }) }],
    };
    const g = gerarTreinoProfundo({ perfil: p, dia, hoje: dia, usuario: `u${k}`, dados });
    assert.deepEqual(g.etapas.map((e) => e.id), ["rotina", "historico", "volume", "cuidados", "escolha", "pronto"]);
    // perfil válido = a régua monta algum treino para o dia: aí o profundo nunca pode voltar null
    const valido = !!gerarTreinoDia(p, DOWS[(new Date(dia + "T12:00:00Z").getUTCDay() + 6) % 7]);
    if (valido && !g.treino) { ruins.push(`#${k} → treino null num perfil válido ${JSON.stringify({ p, dia, dados })}`); continue; }
    if (!g.treino) continue;
    const vs = validarSemana(g.treino.semana, g.treino.perfil).filter((v) => !SEMANAIS.has(v.codigo)); // a semana já vem descontada
    const semana = { dias: g.treino.semana.dias.map((d) => (d.dow === g.treino!.dia.dow ? g.treino!.dia : d)) };
    const vd = validarSemana(semana, g.treino.perfil).filter((v) => !SEMANAIS.has(v.codigo));
    if (vs.length || vd.length) ruins.push(`#${k} → ${[...vs, ...vd].map((x) => x.codigo + ":" + x.msg).join(" | ")}`);
  }
  assert.equal(ruins.length, 0, ruins.slice(0, 3).join("\n"));
});

test("docs/algoritmo-v2.md traz camadas, entradas, testes e 4 a 6 templates com fonte", () => {
  const url = new URL("../../../docs/algoritmo-v2.md", import.meta.url);
  assert.ok(existsSync(url));
  const doc = readFileSync(url, "utf8");
  for (const s of ["## Camadas", "## Entradas", "## Testes", "## Templates", "## Contrato das etapas"]) assert.ok(doc.includes(s), `doc sem ${s}`);
  const templates = [...doc.matchAll(/^### Template /gm)].length;
  assert.ok(templates >= 4 && templates <= 6, `${templates} templates`);
  assert.ok((doc.match(/docs\/09-base-cientifica\.md/g) ?? []).length >= 4, "fonte em docs/09");
  // cada constante do histórico aponta para uma seção que existe no doc
  const slug = (h: string) => h.trim().toLowerCase().replace(/[^\p{L}\p{N} -]/gu, "").replace(/ /g, "-");
  const ancoras = new Set([...doc.matchAll(/^#{2,4} (.+)$/gm)].map((m) => slug(m[1])));
  const src = readFileSync(new URL("../src/historico-geracao.ts", import.meta.url), "utf8");
  const refs = [...src.matchAll(/docs\/algoritmo-v2\.md#([\p{L}\p{N}-]+)/gu)].map((m) => m[1]);
  assert.ok(refs.length >= 8);
  for (const r of refs) assert.ok(ancoras.has(r), `seção #${r} não existe`);
});

// ---------- tempo médio real ----------
test("tempo médio: com ≥ 3 sessões válidas o dia cabe em min(minutos do perfil, média real + 10%); com menos, os minutos do perfil", () => {
  const sess = (n: number, min: number) => Array.from({ length: n }, (_, k) => {
    const date = new Date(Date.parse("2026-11-16T12:00:00Z") - k * 2 * 864e5).toISOString().slice(0, 10);
    return { date, started_at: ms(date), finished_at: ms(date) + min * 60e3, closed_by: "usuario" };
  });
  const setsDia = (r: ReturnType<typeof gerarTreinoProfundo>) => r.treino!.dia.itens.reduce((a, i) => a + i.sets, 0);
  const p = base({ minutos: 90 });
  const tres = gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u1", dados: { sessoes: sess(3, 40) } });
  assert.equal(tres.historico.sessoesValidas, 3);
  assert.equal(tres.treino!.perfil.minutos, 44, "40 min + 10%");
  assert.ok(setsDia(tres) * MIN_POR_SERIE <= 44);
  assert.match(tres.etapas[0].achado, /40 min em média · treino de 44 min/);
  const duas = gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u1", dados: { sessoes: sess(2, 40) } });
  assert.equal(duas.treino!.perfil.minutos, 90, "< 3 sessões: os minutos do perfil");
  const longas = gerarTreinoProfundo({ perfil: base({ minutos: 45 }), dia: HOJE, hoje: HOJE, usuario: "u1", dados: { sessoes: sess(4, 80) } });
  assert.equal(longas.treino!.perfil.minutos, 45, "nunca acima do perfil");
  const curtas = gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u1", dados: { sessoes: sess(3, 12) } });
  assert.equal(curtas.treino!.perfil.minutos, MINUTOS_MIN, "nunca abaixo de MINUTOS_MIN");
  // sem treino nos últimos 7 dias, a rotina ainda cita a média real usada
  const antigas = sess(3, 40).map((s) => ({ ...s, date: new Date(Date.parse(s.date + "T12:00:00Z") - 7 * 864e5).toISOString().slice(0, 10) }));
  const r = gerarTreinoProfundo({ perfil: p, dia: HOJE, hoje: HOJE, usuario: "u1", dados: { sessoes: antigas } });
  assert.match(r.etapas[0].achado, /40 min em média/);
});
