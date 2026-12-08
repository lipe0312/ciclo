// #169 Export FALSO da conta (formato de GET /api/account/export) com o canário em TODO campo de texto, nome, e-mail e id
// livre, e coordenadas marcadas. Tudo fictício. Usado pelo teste do core e pelo do Worker (rota e script).
import { CARDIO_BY_ID, EQUIPMENT, EXERCISES } from "../src/catalog.ts";
import { ALIMENTOS_COMUNS } from "../src/alimentos.ts";
import { TEXTO_NAO_LEMBRO } from "../src/comida.ts";

export const CANARIO = "CANARIO_xyz";
/** Coordenadas marcadas: não podem aparecer em lugar nenhum do espelho. */
export const LAT = -12.3456789, LNG = -45.6789012;
const C = (s = "") => `${CANARIO}${s}`;

export const EX = EXERCISES.find((e) => e.m === "ombro")!;
export const EX2 = EXERCISES.find((e) => e.m === "biceps")!;
export const EQ = EQUIPMENT[0].id;
export const CARDIO = Object.keys(CARDIO_BY_ID)[0];
export const SID1 = "11111111-2222-4333-8444-555555555555", SID2 = "66666666-7777-4888-9999-aaaaaaaaaaaa";
const CID = "abcdef01-2345-4678-89ab-cdef01234567";
/** #215 Identidade fictícia que aparece em texto livre (nota, comida, dor): nada disso pode sobrar no espelho. */
export const PII = { nome: "Fulano Canario Beltrano", email: "fulano.canario@exemplo.com", cpf: "123.456.789-09", tel: "(11) 98765-4321", nascimento: "1990-01-02" } as const;
export const FRASE_PII = `meu nome é ${PII.nome}, CPF ${PII.cpf}, telefone ${PII.tel}, e-mail ${PII.email}, nasci em ${PII.nascimento}`;
export const ALIM = ALIMENTOS_COMUNS[0];
export const FID1 = "f1111111-2222-4333-8444-555555555555", FID2 = "f2222222-2222-4333-8444-555555555555", FID3 = "f3333333-2222-4333-8444-555555555555";
export const FID4 = `recap-f4444444-2222-4333-8444-555555555555`, FID5 = "a".repeat(64);
export const PID = "b1111111-2222-4333-8444-555555555555", DTH = "c1111111-2222-4333-8444-555555555555", TPL = "d1111111-2222-4333-8444-555555555555";
export const LOTE = "lt_0123456789abcdef01234567";
const T0 = Date.parse("2026-10-05T21:00:00Z");

const item = (ex = EX) => ({
  exerciseId: ex.id, nm: C(" nome"), muscle: ex.m, kind: ex.kind, sets: 3, reps: [8, 12], rest: 90, alts: [EX2.id, C()], manual: true, par: C(),
  personalizado: true, coluna_nova: C(),
});
const plano = () => ({
  name: C(" plano"), mode: "normal", groups: ["sup"], items: [item(), item(EX2), { ...item(), exerciseId: "cus_" + "a".repeat(8) }],
  prehab: [], why: [C(" por quê")], dropped: [], missing: [{ muscle: "peito", reason: "aparelho" }], cap: 20, setsTotal: 6, estMinutes: 40,
  weekClosePct: 50, suggestCompensatory: false, perMuscle: { ombro: 3, biceps: 3, [C()]: 9 }, tipo: "sup", letra: "A", enfase: ["ombro"], nota: C(),
});
/** Como o Worker guarda a semana (apps/worker/src/semana.ts, Stored): o plano + escolhas, progressão e assinaturas. */
const guardada = () => ({
  plan: semana(), overrides: { "2026-10-08": { kind: "extra", opts: { focus: ["biceps"], gymId: C() } }, [C()]: { kind: "folga" } },
  progression: { targets: { ombro: 14, biceps: 10 }, offsets: { ombro: 2 }, changes: [{ muscle: "ombro", delta: 2, reasons: [C()], text: C(" mudança") }], deload: { on: false, reason: C() }, stalled: 1 },
  basis: ["2026-10-05", C()], trocas: C(), presenca: C(),
});
const semana = () => ({
  weekStart: "2026-10-05", targets: { ombro: 14, biceps: 10 }, avisos: [C(" aviso")],
  days: [
    { date: "2026-10-05", dow: "seg", kind: "treino", plan: plano(), gymId: C(), opts: { focus: ["ombro"], gymId: C(), ocupados: [EQ, C()] }, source: "auto", warn: [C()],
      cardio: { type: CARDIO, minutes: 20, intensity: "zona2", why: C() }, repoe: [{ parte: "ombro_lat", troca: {}, texto: C() }] },
    { date: "2026-10-06", dow: "ter", kind: "folga", plan: null, gymId: null, opts: {}, source: "voce", warn: [] },
  ],
});

/** Uma linha com o canário em todas as colunas (tabelas que o espelho nunca leva). */
const tudo = (...cols: string[]) => [Object.fromEntries(cols.map((c) => [c, C(` ${c}`)]))];

export function exportCanario(): Record<string, unknown> {
  return {
    formato: "ciclo-export-1", exportadoEm: "2026-11-20T12:00:00.000Z",
    user: { id: C(), email: `${CANARIO.toLowerCase()}@exemplo.com`, name: C(), sobrenome: C(), sexo: "masculino", nascimento: PII.nascimento, altura_cm: 181, peso_kg: 83.4, role: "owner", created_at: T0, last_seen_at: T0, onboarding_done_at: T0 },
    profile: { data: JSON.stringify({
      level: 2, priorities: ["ombro", "biceps"], minutes: 60, daysTarget: 4, daysUsual: ["seg", "qua"], prefs: { ombro: "livre", [C()]: "livre" },
      pinned: { ombro: EX.id, biceps: C() }, avoid: [EX2.id, C()], dayGym: { seg: C(), ter: "acad2", qua: "velha", qui: "nao_existe" }, equipamentos: [EQ],
      goal: { id: "bracos_ombros", statement: C(" objetivo"), horizonWeeks: 12, metrics: { bracoCm: 1.5, cinturaCm: 0, pesoKg: 1, aderenciaPct: 80 } },
      remembered: [{ exerciseId: EX.id, kg: 12, reps: 10, confidence: "certeza" }],
      sex: "m", age: 36, heightCm: 181, weightKg: 83, bodyType: "magro", fatWhere: ["barriga"],
      diet: { mode: "leve", typical: C(" dieta"), restrictions: [C()], supplements: [C()] },
      treinoAtual: { divisoes: [{ nome: C(" div"), grupos: ["biceps"], exercicios: [{ nome: C(" rosca"), grupo: "biceps" }] }] },
      saude: ["pressao"], ia: { qual: C() }, meta: { filledBy: "app", confirmed: true, assistentes: { [C()]: true } }, campo_futuro: C(),
    }), updated_at: T0 },
    gym: [
      { id: C(), name: C(" academia"), equipment: JSON.stringify([EQ, C()]), busy_hours: JSON.stringify(["18-20", C()]), kind: "academia", lat: LAT, lng: LNG, address: C(" rua"), sort: 0, created_at: T0, deleted_at: null },
      { id: "acad2", name: C(" casa"), equipment: "[]", busy_hours: "[]", kind: "casa", lat: null, lng: null, address: null, sort: 1, created_at: T0, deleted_at: null },
      { id: "velha", name: C(" apagada"), equipment: "[]", busy_hours: "[]", kind: "hotel", lat: LAT, lng: LNG, address: C(), sort: 2, created_at: T0, deleted_at: T0 },
    ],
    gym_weekday: [{ gym_id: C(), weekday: "seg" }, { gym_id: "acad2", weekday: "ter" }, { gym_id: "velha", weekday: "qua" }],
    day_plan: [{ date: "2026-10-05", gym_id: C(), input: JSON.stringify({ pains: [{ region: C() }] }), plan: JSON.stringify(plano()), source: "manual", created_at: T0 }],
    session: [
      { id: SID1, date: "2026-10-05", gym_id: C(), plan: JSON.stringify(plano()), started_at: T0, finished_at: T0 + 3600e3, closed_by: "usuario", feedback: JSON.stringify({ texto: C() }),
        summary: JSON.stringify({ durationMs: 3600e3, sets: 2, volume: 480, vs: { current: 480, comparable: 0, avg4: 0, pct: null }, prs: [{ kind: "carga", value: 20, prev: 18, exerciseId: EX.id, nota: C() }], perExercise: [], texto: C() }) },
      { id: SID2, date: "2026-10-07", gym_id: "acad2", plan: JSON.stringify(plano()), started_at: T0 + 2 * 86400e3, finished_at: null, closed_by: null, feedback: null, summary: null },
      { id: C(), date: "2026-10-08", gym_id: null, plan: "{}", started_at: T0, finished_at: null, closed_by: null, feedback: null, summary: null },
    ],
    set_log: [
      { session_id: SID1, exercise_id: EX.id, muscle: EX.m, set_no: 1, kg: 20, reps: 10, segundos: null, rir: 2, created_at: T0 + 60e3, coluna_nova: C() },
      { session_id: SID1, exercise_id: EX.id, muscle: EX.m, set_no: 2, kg: 22.5, reps: 8, segundos: null, rir: null, created_at: T0 + 120e3 },
      { session_id: SID1, exercise_id: EX.id, muscle: EX.m, set_no: 2, kg: 99, reps: 99, segundos: null, rir: null, created_at: T0 + 130e3 }, // repetida: sai
      { session_id: SID2, exercise_id: EX2.id, muscle: EX2.m, set_no: 1, kg: 14, reps: 12, segundos: null, rir: null, created_at: T0 + 2 * 86400e3 },
      { session_id: SID1, exercise_id: C(), muscle: "ombro", set_no: 3, kg: 1, reps: 1, segundos: null, rir: null, created_at: T0 },
      { session_id: C(), exercise_id: EX.id, muscle: "ombro", set_no: 1, kg: 1, reps: 1, segundos: null, rir: null, created_at: T0 },
    ],
    exercise_skip: [{ session_id: SID1, exercise_id: EX2.id, reason: "ocupado", created_at: T0 }, { session_id: SID1, exercise_id: EX.id, reason: C(), created_at: T0 }],
    attendance: [{ date: "2026-10-05", status: "fui", reason: C(" motivo"), source: C(), updated_at: T0 }, { date: "2026-10-06", status: "nao_fui", reason: null, source: "claude", updated_at: T0 }],
    checkin: [{ date: "2026-10-05", sleep_h: 7, energy: 2, soreness: 1, stress: 2, food: 0, weight_kg: 83.4, note: C(" nota"), updated_at: T0 }],
    week_plan: [{ week_start: "2026-10-05", version: 1, plan_json: JSON.stringify(guardada()), source: "auto", created_at: T0 }],
    day_override: [{ date: "2026-10-08", kind: "extra", opts: JSON.stringify({ focus: ["biceps"], gymId: "acad2", minutes: 45, nota: C() }), updated_at: T0 }],
    cardio_log: [{ id: CID, date: "2026-10-06", type: CARDIO, minutes: 30, intensity: "zona2", distance_km: 4.2, created_at: T0 }, { id: "x" + CID.slice(1), date: "2026-10-06", type: C(), minutes: 30, intensity: "zona2", distance_km: null, created_at: T0 }],
    // tabelas que o espelho NUNCA leva (texto livre, saúde, mídia, identidade, credenciais): canário em tudo
    profile_history: tudo("data", "created_at"),
    exercise_skip_x: tudo("a"), // tabela desconhecida (coluna/tabela nova no futuro): descartada com aviso
    // #215 saúde e comida: números, enums, datas e IDs vão; texto livre (com nome, CPF, telefone…) sai
    pain: [
      { id: PID, region: "ombro_e", intensity: 2, kind: C(" fisgada"), context: FRASE_PII, created_at: T0, resolved_at: null, coluna_nova: C() },
      { id: "b2222222-2222-4333-8444-555555555555", region: C(), intensity: 2, kind: null, context: null, created_at: T0, resolved_at: null }, // região fora do catálogo: sai
      { id: "fulano-b3333333-2222-4333-8444-555555555555", region: "lombar", intensity: 1, kind: null, context: null, created_at: T0, resolved_at: null }, // #215 prefixo livre no ID: sai
    ],
    inbox: tudo("id", "text", "response", "change", "cerebro"),
    plan_edit: tudo("id", "edit", "issues", "review_note"),
    food_log: [
      { id: FID1, date: "2026-10-05", raw_text: `arroz e frango do ${PII.nome}`, meal: "almoco",
        items: JSON.stringify([
          { nome: `${ALIM.nome} da casa do ${PII.nome}`, qtd: `2 do ${CANARIO}`, g: 100, kcal: 146, prot: 13.3, fonte: "parser", key: ALIM.key, nota: C() },
          { nome: `Frango do ${PII.nome}`, qtd: null, g: 120, kcal: 200, prot: 30, fonte: "estimativa", key: C() },
        ]),
        kcal: 346, protein: 43.3, kcal_est: 340, protein_est: 42, manual: 0, source: "claude", confidence: "media", created_at: T0, lote: LOTE, via: "mcp",
        raw_original: FRASE_PII, corrigido_at: T0 + 60e3, antes: JSON.stringify({ raw_text: FRASE_PII }), bebida: 0, bebida_ml: null, bebida_teor: null, bebida_estimada: 0, bebida_diario: 0, coluna_nova: C() },
      // mesmo nome digitado (com outra caixa e espaço) → o mesmo "Alimento N"
      { id: FID2, date: "2026-10-06", raw_text: `  frango do ${PII.nome.toUpperCase()} `, meal: "jantar", items: null, kcal: 300, protein: 35, kcal_est: null, protein_est: null, manual: 1, source: "local",
        confidence: null, created_at: T0 + 86400e3, lote: null, via: null, raw_original: null, corrigido_at: null, antes: null, bebida: 0, bebida_ml: null, bebida_teor: null, bebida_estimada: 0, bebida_diario: 0 },
      { id: FID3, date: "2026-10-06", raw_text: `cerveja com ${PII.nome}`, meal: null, items: null, kcal: 97, protein: 0, kcal_est: 97, protein_est: 0, manual: 0, source: "local",
        confidence: null, created_at: T0 + 86400e3, lote: null, via: null, raw_original: null, corrigido_at: null, antes: null, bebida: 1, bebida_ml: 350, bebida_teor: 5, bebida_estimada: 0, bebida_diario: 1 },
      { id: FID4, date: "2026-10-07", raw_text: TEXTO_NAO_LEMBRO, meal: "cafe", items: null, kcal: 400, protein: null, kcal_est: 400, protein_est: null, manual: 0, source: "local",
        confidence: "estimativa", created_at: T0, lote: null, via: null, raw_original: null, corrigido_at: null, antes: null, bebida: 0, bebida_ml: null, bebida_teor: null, bebida_estimada: 0, bebida_diario: 0 },
      { id: FID5, date: "2026-10-07", raw_text: C(" lanche"), meal: "lanche", items: "[]", kcal: 150, protein: 10, kcal_est: null, protein_est: null, manual: 0, source: "local",
        confidence: "baixa", created_at: T0, lote: C(), via: C(), raw_original: null, corrigido_at: null, antes: null, bebida: 0, bebida_ml: null, bebida_teor: null, bebida_estimada: 0, bebida_diario: 0 },
      { id: C(), date: "2026-10-07", raw_text: C(), meal: "lanche", items: null, kcal: 1, protein: 1, manual: 0, source: "local", created_at: T0, bebida: 0 }, // id livre: sai
    ],
    measurement: [
      { date: "2026-10-05", arm_cm: 38.1, waist_cm: 81.2, shoulder_cm: 120.3, updated_at: T0, nota: C() },
      { date: "2026-10-12", arm_cm: 99, waist_cm: 80.5, shoulder_cm: null, updated_at: T0 + 7 * 86400e3 }, // braço fora da faixa: vazio
      { date: C(), arm_cm: 38, waist_cm: 80, shoulder_cm: 120, updated_at: T0 },
    ],
    media: tudo("id", "note", "setup", "equipment_id", "exercise_id", "gym_id"),
    mcp_token: tudo("id", "label"),
    meal_template: [{ id: TPL, name: `Café do ${PII.nome}`, meal: "cafe", text: FRASE_PII, kcal: 450, protein: 30, created_at: T0, coluna_nova: C() }],
    diet_target_history: [
      { id: DTH, date: "2026-10-05", kcal_before: 2400, kcal_after: 2300, adjust: -100, tdee: 2600, trend_kg_week: -0.3, code: "ok", reason: FRASE_PII, created_at: T0, coluna_nova: C() },
      { id: C(), date: "2026-10-12", kcal_before: 2300, kcal_after: 2300, adjust: 0, tdee: null, trend_kg_week: null, code: "ok", reason: C(), created_at: T0 },
    ],
    checkout: [
      { date: "2026-10-05", trained: 1, cardio_json: JSON.stringify({ type: CARDIO, minutes: 20, intensity: "zona2", steps: 8000, nota: C() }), water_ml: 2500, alcohol_yes: 1, smoke: 0, smoke_qty: null,
        caffeine_late: 0, mood: 4, sleep_ok: 1, note: FRASE_PII, motivo_falta: null, source: "app", updated_at: T0, coluna_nova: C() },
      { date: "2026-10-06", trained: 0, cardio_json: null, water_ml: null, alcohol_yes: null, smoke: null, smoke_qty: null, caffeine_late: null, mood: null, sleep_ok: 0, note: null,
        motivo_falta: FRASE_PII, source: "claude", updated_at: T0 + 86400e3 },
      { date: C(), trained: 1, source: "app", updated_at: T0 },
    ],
    health_exam: tudo("id", "label", "raw_text", "summary_json"),
    reminder_state: tudo("snoozed_on"),
    // #270 alimento personalizado: nome e unidade digitados com o canário (saem); a linha com chave inventada sai inteira
    food_item: [{ key: ALIM.key, name: C(" meu ovo"), kcal: 150, protein: 13, carb: 1.1, fat: 10, units: JSON.stringify([{ nome: C(" caneca"), g: 55, pl: C(" canecas") }]), source: "usuario", uses: 3,
      last_used_at: T0, updated_at: T0, coluna_nova: C() }, ...tudo("key", "name", "units")],
    claude_memory: tudo("id", "fact"),
    claude_heartbeat: tudo("origem"),
    passkeys: tudo("id", "transports"),
    sessions: tudo("id", "user_agent", "via"),
    recovery_codes: tudo("created_at"),
    invites: tudo("id", "email"),
    consent: tudo("doc", "versao"),
    ui_pref: tudo("comida_aprovacao"),
    mcp_previa: tudo("kind", "payload"),
    porcao_pessoal: tudo("alimento", "medida"),
    porcao_sombra: tudo("categoria", "comparacao"),
    porcao_cache: tudo("chave", "itens"),
    exercicio_personalizado: tudo("id", "nome", "descricao", "video_url"),
    chave_ia: tudo("id", "apelido", "ultimos4", "impressao"),
    chave_ia_uso: tudo("chave_id"),
    chave_ia_evento: tudo("chave_id", "codigo"),
    chave_ia_chamada: tudo("chave_id"),
    conversa: tudo("id", "titulo"),
    conversa_msg: tudo("conversa_id", "texto"),
    chat_proposta: tudo("id", "args", "previa", "resultado"),
    rotina_chat: tudo("rotina"),
    food_nao_comi: tudo("date", "meal"),
  };
}
