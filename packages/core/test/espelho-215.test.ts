// #215 Espelho completo: checkout (água, sono, álcool), medidas, comida, metas, modelos e dor vão com os números do dono;
// nome, idade, e-mail e texto livre nunca. Formato ciclo-espelho-2 (cabeçalho só com formato, data, versão e contagens);
// o -1 continua aceito. Dados fictícios (espelho-fixture.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { ESPELHO_FORMATO, ESPELHO_TABELAS, ESPELHO_TABELAS_FORA, PAIN_REGIONS, TEXTO_NAO_LEMBRO, adaptiveTarget, lotesDoEspelho, sanitizarEspelho } from "../src/index.ts";
import type { Espelho } from "../src/index.ts";
import { ALIM, CANARIO, CARDIO, DTH, FID1, FRASE_PII, LOTE, PID, PII, TPL, exportCanario } from "./espelho-fixture.ts";

const AGORA = Date.parse("2026-12-06T10:00:00Z");
const ok = (x: unknown, versaoApp = "0.1.0") => { const r = sanitizarEspelho(x, { agora: AGORA, versaoApp }); assert.ok(r.ok, r.ok ? "" : r.erro); return r; };
type L = Record<string, unknown>;
/** Nenhum pedaço de identidade nem do canário: nome (e partes), e-mail, CPF (com e sem pontos), telefone, nascimento, "meu nome é". */
function semIdentidade(s: string, onde: string) {
  for (const p of [CANARIO, "canario", PII.nome, "Fulano", "Beltrano", PII.email, PII.cpf, PII.cpf.replace(/\D/g, ""), PII.tel, "98765", PII.nascimento, "meu nome", "fulano.canario"])
    assert.ok(!s.toLowerCase().includes(p.toLowerCase()), `${onde}: "${p}" sobrou`);
}
/** Uma tabela isolada: export mínimo + só ela. */
const so = (tabela: string, linhas: L[]) => ({ formato: "ciclo-export-1", [tabela]: linhas });
const base = exportCanario();

test("canário: nome, e-mail, CPF, telefone, nascimento e 'meu nome é X' em comida, checkout, dor, metas e modelos → nada no espelho nem no relatório", () => {
  const { espelho, relatorio } = ok(exportCanario());
  semIdentidade(JSON.stringify(espelho), "espelho");
  semIdentidade(JSON.stringify(relatorio), "relatório");
  const s = JSON.stringify(espelho);
  for (const t of ["note", "motivo_falta", "raw_original", "antes", "context", "nota"]) assert.ok(!s.includes(`"${t}":`), `campo ${t} não vai`);
  assert.ok(!/"qtd":"/.test(s), "quantidade em texto não vai (só g)");
  assert.ok(!JSON.stringify(espelho.pain).includes("\"kind\""), "tipo da dor (texto) não vai");
  assert.ok(!JSON.stringify(espelho.diet_target_history).includes("\"reason\""), "motivo da meta (texto) não vai");
  assert.deepEqual(espelho.user, { name: "Dono", sobrenome: "Espelho", email: "espelho@exemplo.invalid" });
  assert.deepEqual(espelho.gym.map((g) => g.name), ["Academia 1", "Academia 2"]);
});

test("formato ciclo-espelho-2: cabeçalho com formato, gerado_em, versao_app e contagens por tabela (só números)", () => {
  const { espelho, relatorio } = ok(exportCanario());
  assert.equal(espelho.formato, "ciclo-espelho-2");
  assert.equal(ESPELHO_FORMATO, "ciclo-espelho-2");
  assert.equal(espelho.gerado_em, "2026-12-06T10:00:00.000Z");
  assert.equal(espelho.versao_app, "0.1.0");
  assert.deepEqual(espelho.contagens, relatorio.linhas);
  assert.deepEqual(Object.keys(espelho.contagens).sort(), [...ESPELHO_TABELAS].sort());
  for (const v of Object.values(espelho.contagens)) assert.ok(Number.isInteger(v));
  assert.equal(espelho.contagens.food_log, 5);
  // versão com texto estranho não passa: vira "desconhecida"
  assert.equal(ok(exportCanario(), FRASE_PII).espelho.versao_app, "desconhecida");
});

test("formatos: export, espelho-1 e espelho-2 entram; desconhecido é recusado sem eco", () => {
  const a = ok(exportCanario()).espelho;
  // um espelho-1 (gerado antes desta versão): sem cabeçalho novo e sem as tabelas novas
  const v1: L = JSON.parse(JSON.stringify(a));
  for (const k of ["gerado_em", "versao_app", "contagens", "checkout", "measurement", "food_log", "diet_target_history", "meal_template", "pain"]) delete v1[k];
  v1.formato = "ciclo-espelho-1";
  const r1 = ok(v1);
  assert.equal(r1.espelho.formato, "ciclo-espelho-2");
  assert.deepEqual(r1.espelho.set_log, a.set_log);
  assert.equal(r1.espelho.food_log.length, 0);
  assert.equal(r1.relatorio.descartados.desconhecidos, 0);
  // espelho-2 refeito (o que o navegador e o servidor fazem): idêntico, sem desconhecido, data e versão preservadas
  const r2 = sanitizarEspelho(JSON.parse(JSON.stringify(a)), { agora: AGORA + 86400e3, versaoApp: "9.9.9" });
  assert.ok(r2.ok);
  if (r2.ok) { assert.deepEqual(r2.espelho, a); assert.equal(r2.relatorio.descartados.desconhecidos, 0); }
  for (const formato of ["ciclo-espelho-3", "ciclo-espelho", CANARIO, 2, null]) {
    const r = sanitizarEspelho({ ...exportCanario(), formato });
    assert.equal(r.ok, false, String(formato));
    if (!r.ok) assert.ok(!r.erro.includes(CANARIO));
  }
  // cabeçalho do arquivo não manda: contagens e data inventadas são refeitas
  const falso = { ...JSON.parse(JSON.stringify(a)), contagens: { food_log: 999, [CANARIO]: 1 }, gerado_em: FRASE_PII, versao_app: CANARIO };
  const r3 = ok(falso);
  assert.equal(r3.espelho.contagens.food_log, 5);
  assert.equal(r3.espelho.gerado_em, "2026-12-06T10:00:00.000Z");
  semIdentidade(JSON.stringify(r3.espelho), "cabeçalho refeito");
});

test("checkout: água, sono, álcool, fumo, cafeína, humor, treinou e cardio passam; nota e motivo saem; coluna nova conta", () => {
  const { espelho } = ok(exportCanario());
  assert.deepEqual(espelho.checkout, [
    { date: "2026-10-05", trained: 1, cardio_json: { type: CARDIO, minutes: 20, intensity: "zona2", steps: 8000 }, water_ml: 2500, alcohol_yes: 1, smoke: 0, smoke_qty: null, caffeine_late: 0, mood: 4, sleep_ok: 1, source: "app", updated_at: Date.parse("2026-10-05T21:00:00Z") },
    { date: "2026-10-06", trained: 0, cardio_json: null, water_ml: null, alcohol_yes: null, smoke: null, smoke_qty: null, caffeine_late: null, mood: null, sleep_ok: 0, source: "claude", updated_at: Date.parse("2026-10-06T21:00:00Z") },
  ]);
  const r = ok(so("checkout", [{ date: "2026-10-05", water_ml: 20000, mood: 9, note: "x", motivo_falta: "y", coluna_x: 1, source: "app", updated_at: 1 }]));
  assert.deepEqual(r.espelho.checkout, [{ date: "2026-10-05", trained: null, cardio_json: null, water_ml: null, alcohol_yes: null, smoke: null, smoke_qty: null, caffeine_late: null, mood: null, sleep_ok: null, source: "app", updated_at: 1 }]);
  assert.equal(r.relatorio.descartados.campos, 4, "água e humor fora da faixa, nota e motivo");
  assert.equal(r.relatorio.descartados.desconhecidos, 1, "coluna nova");
});

test("medidas: braço, cintura e ombro com data; fora da faixa fica vazio; data inválida sai", () => {
  const { espelho, relatorio } = ok(exportCanario());
  assert.deepEqual(espelho.measurement, [
    { date: "2026-10-05", arm_cm: 38.1, waist_cm: 81.2, shoulder_cm: 120.3, updated_at: Date.parse("2026-10-05T21:00:00Z") },
    { date: "2026-10-12", arm_cm: null, waist_cm: 80.5, shoulder_cm: null, updated_at: Date.parse("2026-10-12T21:00:00Z") },
  ]);
  assert.equal(relatorio.linhas.measurement, 2);
  const r = ok(so("measurement", [{ date: "2026-10-05", arm_cm: 38, waist_cm: 80, shoulder_cm: 120, updated_at: 1, foto: "x" }]));
  assert.equal(r.espelho.measurement.length, 1);
  assert.equal(r.relatorio.descartados.desconhecidos, 1);
});

test("comida: data, refeição, kcal, proteína, quantidade em g e ID do catálogo; nome digitado vira 'Alimento N' (estável); nota, original e 'antes' saem", () => {
  const { espelho } = ok(exportCanario());
  const f = espelho.food_log as L[];
  assert.deepEqual(f.map((x) => x.id), ["f1", "f2", "f3", "f4", "f5"], "IDs de produção (UUID, recap-, SHA-256) trocados");
  const [a, b, c, d, e] = f;
  assert.deepEqual(a, {
    id: "f1", date: "2026-10-05", meal: "almoco", raw_text: `${ALIM.nome}, Alimento 1`,
    items: [
      { nome: ALIM.nome, qtd: null, g: 100, kcal: 146, prot: 13.3, fonte: "parser", key: ALIM.key },
      { nome: "Alimento 1", qtd: null, g: 120, kcal: 200, prot: 30, fonte: "estimativa", key: null },
    ],
    kcal: 346, protein: 43.3, kcal_est: 340, protein_est: 42, manual: 0, source: "claude", confidence: "media", created_at: Date.parse("2026-10-05T21:00:00Z"),
    lote: LOTE, via: "mcp", corrigido_at: Date.parse("2026-10-05T21:01:00Z"), bebida: 0, bebida_ml: null, bebida_teor: null, bebida_estimada: 0, bebida_diario: 0,
  });
  assert.equal(b.raw_text, "Alimento 1", "o mesmo nome digitado (outra caixa e espaços) dá o mesmo número");
  assert.equal(b.items, null);
  assert.deepEqual([c.raw_text, c.bebida, c.bebida_ml, c.bebida_teor, c.bebida_diario, c.kcal], ["Bebida", 1, 350, 5, 1, 97], "álcool: ml e teor");
  assert.deepEqual([d.raw_text, d.confidence], [TEXTO_NAO_LEMBRO, "estimativa"], "o 'Não lembro' do app continua reconhecível");
  assert.deepEqual([e.raw_text, e.lote, e.via, e.items], ["Alimento 2", null, null, []]);
  // por linha: campo fora da allowlist sai e conta
  const r = ok(so("food_log", [{ id: FID1, date: "2026-10-05", raw_text: FRASE_PII, raw_original: FRASE_PII, antes: "{}", kcal: 99999, protein: 10, created_at: 1, foto_url: "x" }]));
  assert.deepEqual(r.espelho.food_log.map((x) => [x.raw_text, x.kcal, x.protein, x.manual, x.source, x.bebida]), [["Alimento 1", null, 10, 0, "local", 0]]);
  assert.equal(r.relatorio.descartados.campos, 3, "original, antes e kcal fora da faixa");
  assert.equal(r.relatorio.descartados.desconhecidos, 1);
  semIdentidade(JSON.stringify(r.espelho), "comida");
});

test("metas, modelos e dor: só números, enums e datas; nome do modelo vira 'Modelo N'; texto sai", () => {
  const { espelho } = ok(exportCanario());
  assert.deepEqual(espelho.diet_target_history, [{ id: "d1", date: "2026-10-05", kcal_before: 2400, kcal_after: 2300, adjust: -100, tdee: 2600, trend_kg_week: -0.3, code: "ok", created_at: Date.parse("2026-10-05T21:00:00Z") }]);
  assert.deepEqual(espelho.meal_template, [{ id: "m1", name: "Modelo 1", text: "Modelo 1", meal: "cafe", kcal: 450, protein: 30, created_at: Date.parse("2026-10-05T21:00:00Z") }]);
  assert.deepEqual(espelho.pain, [{ id: "p1", region: "ombro_e", intensity: 2, created_at: Date.parse("2026-10-05T21:00:00Z"), resolved_at: null }]);
  const cont = (t: string, l: L) => ok(so(t, [l])).relatorio.descartados;
  assert.deepEqual(cont("pain", { id: PID, region: "ombro_e", intensity: 2, kind: "x", context: "y", created_at: 1, nova: 1 }), { linhas: 0, campos: 2, desconhecidos: 1, tabelas: 0 });
  assert.deepEqual(cont("diet_target_history", { id: DTH, date: "2026-10-05", kcal_before: 2400, kcal_after: 2300, adjust: 999, code: "ok", reason: "x", created_at: 1 }), { linhas: 1, campos: 2, desconhecidos: 0, tabelas: 0 });
  assert.deepEqual(cont("meal_template", { id: TPL, name: "x", text: "y", meal: "cafe", kcal: 1, protein: 1, created_at: 1, nova: 1 }), { linhas: 0, campos: 2, desconhecidos: 1, tabelas: 0 });
});

test("listas: as tabelas novas saíram do 'nunca vai'; identidade, exames, mídia, conversas, memória, caixa e credenciais continuam fora", () => {
  for (const t of ["checkout", "measurement", "food_log", "food_item", "diet_target_history", "meal_template", "pain"]) {
    assert.ok((ESPELHO_TABELAS as readonly string[]).includes(t), t);
    assert.ok(!(ESPELHO_TABELAS_FORA as readonly string[]).includes(t), t);
  }
  for (const t of ["profile_history", "health_exam", "media", "conversa", "conversa_msg", "claude_memory", "inbox", "chave_ia", "sessions", "mcp_token", "passkeys", "user_google", "admin_log"])
    assert.ok((ESPELHO_TABELAS_FORA as readonly string[]).includes(t), t);
  const e = ok(exportCanario()).espelho as unknown as L;
  for (const t of ["health_exam", "media", "conversa_msg", "claude_memory", "inbox", "profile_history"]) assert.equal(e[t], undefined, t);
});

test("6 meses de comida fictícia (5 refeições/dia com 3 itens) + treino: o espelho cabe em 2 MB", () => {
  const e = exportCanario();
  const f0 = (e.food_log as L[])[0];
  const dias = 183, food: L[] = [];
  for (let d = 0; d < dias; d++) for (let m = 0; m < 5; m++) {
    const n = d * 5 + m, date = new Date(Date.parse("2026-04-01T12:00:00Z") + d * 864e5).toISOString().slice(0, 10);
    food.push({ ...f0, id: `${n.toString(16).padStart(8, "0")}-0000-4000-8000-000000000000`, date, meal: ["cafe", "almoco", "lanche", "jantar", "ceia"][m], raw_text: `prato ${n % 40} do ${PII.nome}`,
      items: JSON.stringify([0, 1, 2].map((k) => ({ nome: `item ${(n + k) % 60}`, qtd: "1", g: 100, kcal: 150, prot: 10, fonte: "parser", key: k ? null : ALIM.key }))) });
  }
  e.food_log = food;
  e.checkout = Array.from({ length: dias }, (_, d) => ({ ...(e.checkout as L[])[0], date: new Date(Date.parse("2026-04-01T12:00:00Z") + d * 864e5).toISOString().slice(0, 10) }));
  const { espelho } = ok(e);
  const bytes = new TextEncoder().encode(JSON.stringify(espelho)).length;
  assert.equal(espelho.food_log.length, dias * 5);
  assert.ok(bytes < 2 * 1024 * 1024, `${bytes} bytes`);
  semIdentidade(JSON.stringify(espelho), "6 meses");
});

/** Export de 6 meses: 5 refeições/dia com 3 itens, diário todo dia e treino 4×/semana com séries. */
function seisMeses(): Record<string, unknown> {
  const e = exportCanario() as Record<string, L[]> & Record<string, unknown>;
  const dia = (d: number) => new Date(Date.parse("2026-04-01T12:00:00Z") + d * 864e5).toISOString().slice(0, 10);
  const uid = (n: number, p: string) => `${n.toString(16).padStart(8, "0")}-0000-4000-8000-${p.repeat(12)}`;
  const [f0, s0, sl0, c0] = [e.food_log[0], e.session[0], e.set_log[0], e.checkout[0]];
  e.food_log = []; e.session = []; e.set_log = []; e.checkout = [];
  for (let d = 0; d < 183; d++) {
    for (let m = 0; m < 5; m++) e.food_log.push({ ...f0, id: uid(d * 5 + m, "0"), date: dia(d), raw_text: `prato ${(d + m) % 40} do ${PII.nome}`, items: null });
    e.checkout.push({ ...c0, date: dia(d) });
    if (d % 7 < 4) {
      const sid = uid(d, "a");
      e.session.push({ ...s0, id: sid, date: dia(d), gym_id: "acad2" });
      for (let k = 1; k <= 20; k++) e.set_log.push({ ...sl0, session_id: sid, set_no: k, created_at: k });
    }
  }
  return e;
}

test("lotes: espelho grande vai em lotes por tabela (≤ teto), o 1º com perfil e academias; refeitos no servidor, somam o espelho inteiro", () => {
  const { espelho } = ok(seisMeses());
  const teto = 120_000;
  const lotes = lotesDoEspelho(espelho, teto);
  assert.ok(lotes.length >= 3, `${lotes.length} lotes`);
  for (const l of lotes) assert.ok(new TextEncoder().encode(JSON.stringify(l)).length <= teto);
  assert.ok(lotes[0].profile && lotes[0].gym.length === 2);
  for (const l of lotes.slice(1)) { assert.equal(l.profile, null); assert.equal(l.gym.length, 0); assert.equal(l.formato, ESPELHO_FORMATO); }
  // o servidor refaz cada lote; do 2º em diante, com as academias e sessões que a conta já recebeu
  const gyms: string[] = [], sessoes: string[] = [];
  const soma = Object.fromEntries(ESPELHO_TABELAS.filter((t) => t !== "profile").map((t) => [t, [] as L[]])) as Record<string, L[]>;
  lotes.forEach((l, i) => {
    const r = sanitizarEspelho(JSON.parse(JSON.stringify(l)), i ? { continuacao: { gyms, sessoes } } : {});
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.relatorio.descartados.linhas, 0, `lote ${i + 1}: nenhuma linha perdida`);
    for (const t of Object.keys(soma)) soma[t].push(...(r.espelho as unknown as Record<string, L[]>)[t]);
    gyms.push(...r.espelho.gym.map((g) => g.id as string)); sessoes.push(...r.espelho.session.map((s) => s.id as string));
  });
  for (const t of Object.keys(soma)) assert.deepEqual(soma[t], (espelho as unknown as Record<string, L[]>)[t], t);
  assert.ok(soma.session.every((s) => s.gym_id === "g2"), "academia referida no lote seguinte continua");
  assert.equal(soma.set_log.length, espelho.set_log.length, "séries de sessão do lote anterior ficam");
  assert.deepEqual(new Set(soma.food_log.map((f) => f.raw_text)).size, 40, "'Alimento N' igual entre lotes");
  // lote seguinte não traz perfil nem academia: se trouxer, saem e contam
  const r = sanitizarEspelho(JSON.parse(JSON.stringify(lotes[0])), { continuacao: { gyms, sessoes } });
  assert.ok(r.ok && r.espelho.profile === null && r.espelho.gym.length === 0 && r.relatorio.descartados.linhas === 3);
});

const UUID = "e1111111-2222-4333-8444-555555555555";
test("revisão: ID com prefixo livre não entra; só os do app (UUID, recap-, SHA-256, 32 hex legado) e todos viram prefixo + número", () => {
  for (const id of [`fulano-${UUID}`, `recapx-${UUID}`, `${PII.nome}`, "f1-" + UUID, "ck-fulano"]) {
    const r = ok(so("pain", [{ id, region: "lombar", intensity: 1, created_at: 1 }]));
    assert.equal(r.espelho.pain.length, 0, id);
    assert.equal(r.relatorio.descartados.linhas, 1);
  }
  const r = ok(so("food_log", [`recap-${UUID}`, "a".repeat(64), "b".repeat(32), UUID.toUpperCase()].map((id, i) => ({ id, date: "2026-10-05", raw_text: "x", created_at: i + 1 }))));
  assert.deepEqual(r.espelho.food_log.map((f) => f.id), ["f1", "f2", "f3", "f4"]);
  semIdentidade(JSON.stringify(r.espelho), "ids");
  assert.ok(!JSON.stringify(r.espelho).includes(UUID.slice(0, 8)), "nenhum ID de produção sai");
});

test("revisão: bebida legada (0197, ID de 32 hex) entra com ml, teor e kcal", () => {
  const r = ok(so("food_log", [{ id: "0123456789abcdef0123456789abcdef", date: "2026-10-05", raw_text: "Bebida (estimativa do registro antigo)", kcal: 111, protein: 0, kcal_est: 111, protein_est: 0,
    source: "local", created_at: 1, bebida: 1, bebida_ml: 100, bebida_teor: 40, bebida_estimada: 1, bebida_diario: 1, manual: 0 }]));
  assert.deepEqual(r.espelho.food_log.map((f) => [f.id, f.raw_text, f.kcal, f.bebida_ml, f.bebida_teor, f.bebida_diario]), [["f1", "Bebida", 111, 100, 40, 1]]);
});

test("revisão: cardio do diário 'ck-<data>' fica com o mesmo ID (o app o reencontra); o de UUID vira c1", () => {
  const r = ok(so("cardio_log", [
    { id: "ck-2026-10-05", date: "2026-10-05", type: CARDIO, minutes: 20, intensity: "zona2", distance_km: null, created_at: 1 },
    { id: UUID, date: "2026-10-06", type: CARDIO, minutes: 30, intensity: "moderado", distance_km: 3, created_at: 2 },
  ]));
  assert.deepEqual(r.espelho.cardio_log.map((x) => x.id), ["ck-2026-10-05", "c1"]);
  // refazer não renumera
  assert.deepEqual(ok(JSON.parse(JSON.stringify(r.espelho))).espelho.cardio_log, r.espelho.cardio_log);
});

test("revisão: versão do app só x.y.z, hash ou dev; sufixo com texto é descartado (do arquivo e da opção)", () => {
  assert.equal(ok(exportCanario(), "1.0.0-fulano.silva").espelho.versao_app, "desconhecida");
  for (const v of ["1.2.3", "dev", "abc1234"]) assert.equal(ok(exportCanario(), v).espelho.versao_app, v);
  const a = ok(exportCanario()).espelho;
  const r = sanitizarEspelho({ ...JSON.parse(JSON.stringify(a)), versao_app: "1.0.0-fulano.silva" }, { versaoApp: "0.2.0" });
  assert.ok(r.ok && r.espelho.versao_app === "0.2.0");
});

test("revisão: região da dor e código da meta que o app grava de fato passam (nenhuma linha some em silêncio)", () => {
  const dores = PAIN_REGIONS.map((x, i) => ({ id: `${i.toString(16).padStart(8, "0")}-2222-4333-8444-555555555555`, region: x.id, intensity: 2, kind: null, context: null, created_at: 1, resolved_at: null }));
  const rd = ok(so("pain", dores));
  assert.deepEqual(rd.espelho.pain.map((x) => x.region), PAIN_REGIONS.map((x) => x.id));
  assert.equal(rd.relatorio.descartados.linhas, 0);
  // os cenários de adaptiveTarget que gravam (o Worker não grava "sem_dados")
  const dias = (start: string, n: number) => Array.from({ length: n }, (_, i) => new Date(Date.parse(start + "T12:00:00Z") + i * 864e5).toISOString().slice(0, 10));
  const W = (start: string, kgs: number[]) => dias(start, kgs.length).map((date, i) => ({ date, kg: kgs[i] }));
  const comida = (kcal: number) => dias("2026-10-19", 21).map((date) => ({ date, kcal }));
  const sobe = (k: number, n = 21, base = 72) => Array.from({ length: n }, (_, i) => base + i * (k / 7));
  const cenarios = [
    adaptiveTarget({ weights: W("2026-10-19", sobe(0.6)), intake: comida(3000), currentKcal: 3000, pace: "moderado", end: "2026-11-08" }),
    adaptiveTarget({ weights: W("2026-09-10", sobe(0.25, 60, 70)), intake: comida(2700), currentKcal: 2700, pace: "moderado", end: "2026-11-08" }),
    adaptiveTarget({ weights: W("2026-10-19", sobe(0.7)), intake: comida(3000), currentKcal: 3000, pace: "rapido", end: "2026-11-08", waistDeltaCm4w: 1.2 }),
  ];
  assert.deepEqual(cenarios.map((x) => x.code).sort(), ["cintura", "dentro", "ok"]);
  const linhasMeta = cenarios.map((x, i) => ({ id: `${i}0000000-2222-4333-8444-555555555555`, date: "2026-11-08", kcal_before: x.kcal - x.adjust, kcal_after: x.kcal, adjust: x.adjust,
    tdee: x.tdee, trend_kg_week: x.trendKgWeek, code: x.code, reason: x.reason, created_at: 1 }));
  const rm = ok(so("diet_target_history", linhasMeta));
  assert.equal(rm.espelho.diet_target_history.length, 3);
  assert.equal(rm.relatorio.descartados.linhas, 0);
});

test("tipos: Espelho tem as tabelas novas como listas", () => {
  const e: Espelho = ok(exportCanario()).espelho;
  for (const t of ["checkout", "measurement", "food_log", "diet_target_history", "meal_template", "pain"] as const) assert.ok(Array.isArray(e[t]));
});
