// #169 Espelho sanitizado da conta do dono (D17, docs/15 8.3): do export da conta (GET /api/account/export) sai só a
// estrutura e os números do treino, para ensaiar no staging com cara de uso real. Regra por ALLOWLIST: cada tabela e
// cada campo (inclusive dentro dos JSON de plano e semana) tem regra; o que não tem é descartado e só CONTADO (nunca o
// nome nem o valor). Coluna nova no futuro não vaza por padrão. O script (scripts/espelho.mjs) e a rota do staging
// (POST /api/dev/espelho) rodam esta mesma função: o servidor não confia no script. TS puro, sem dependências.
//
// Mantém: treinos, sessões, séries, cargas, repetições, semanas, plano, IDs do catálogo, aparelhos, presença e os números do
// check-in. Isso inclui, de propósito, estes números de corpo/saúde: o peso do check-in (checkin.weight_kg), as metas do
// objetivo em cm e kg (profile.goal.metrics), as cargas lembradas (profile.remembered[].kg) e o motivo do pulo, que é um
// enum (exercise_skip.reason: ocupado|dor|sem_tempo|nao_quis|outro). Descartá-los é decisão do dono (docs/11).
// Troca: nome/sobrenome → "Dono Espelho", e-mail → espelho@exemplo.invalid, academia → "Academia N" (id g1, g2…).
// Remove: todo texto livre (notas, motivos escritos, caixa, conversas, memória, "por quê"), exames, mídia, coordenadas e
// endereço, comida, dor, a tabela de medidas (braço, cintura, ombro), o corpo e a identidade do cadastro (sexo, idade,
// altura, peso do perfil, nascimento), chaves, sessões, push e tokens.
import { CARDIO_BY_ID, EQUIPMENT_BY_ID, EXERCISE_BY_ID, MUSCLE_IDS, SUB_MUSCLE_IDS } from "./catalog.ts";
import { BUSY_SLOTS, MAX_PLACES } from "./lugares.ts";
import { DOWS } from "./semana.ts";
import { GOAL_IDS, HOURS, PLACES } from "./perfil.ts";

export const ESPELHO_FORMATO = "ciclo-espelho-1";
export const ESPELHO_IDENTIDADE = { name: "Dono", sobrenome: "Espelho", email: "espelho@exemplo.invalid" } as const;
/** Tabelas que o espelho leva (ordem de inserção: mães antes das filhas). */
export const ESPELHO_TABELAS = ["profile", "gym", "gym_weekday", "day_plan", "session", "set_log", "exercise_skip", "attendance", "checkin", "week_plan", "day_override", "cardio_log"] as const;
export type TabelaEspelho = (typeof ESPELHO_TABELAS)[number];
/** Tabelas do export que o espelho NUNCA leva (texto livre, saúde, comida, mídia, identidade, credenciais). Fora desta lista e
 *  de ESPELHO_TABELAS, a tabela é desconhecida: sai do mesmo jeito, mas conta no aviso. */
export const ESPELHO_TABELAS_FORA = ["profile_history", "pain", "inbox", "plan_edit", "food_log", "measurement", "media", "mcp_token", "meal_template", "diet_target_history", "checkout", "health_exam", "reminder_state", "food_item", "claude_memory", "claude_heartbeat", "passkeys", "sessions", "recovery_codes", "invites", "consent", "ui_pref", "mcp_previa", "porcao_pessoal", "porcao_sombra", "porcao_cache", "exercicio_personalizado", "chave_ia", "chave_ia_uso", "chave_ia_evento", "chave_ia_chamada", "conversa", "conversa_msg", "chat_proposta", "rotina_chat", "food_nao_comi"] as const;
/** Máximo de linhas por tabela (o corpo da rota já é limitado a 2 MB). */
export const ESPELHO_MAX_LINHAS = 20_000;

type Linha = Record<string, unknown>;
export interface Espelho {
  formato: typeof ESPELHO_FORMATO;
  user: typeof ESPELHO_IDENTIDADE;
  profile: { data: Linha; updated_at: number } | null;
  gym: Linha[]; gym_weekday: Linha[]; day_plan: Linha[]; session: Linha[]; set_log: Linha[]; exercise_skip: Linha[];
  attendance: Linha[]; checkin: Linha[]; week_plan: Linha[]; day_override: Linha[]; cardio_log: Linha[];
}
/** Só números: quantas linhas ficaram por tabela e quanto saiu (linhas inválidas, campos fora da allowlist, desconhecidos, tabelas). */
export interface RelatorioEspelho {
  linhas: Record<TabelaEspelho, number>;
  descartados: { linhas: number; campos: number; desconhecidos: number; tabelas: number };
}
export type ResultadoEspelho = { ok: true; espelho: Espelho; relatorio: RelatorioEspelho } | { ok: false; erro: string };

// ---------- regras (undefined = inválido ou fora; o chamador conta) ----------
interface Ctx { campos: number; desconhecidos: number; linhas: number; gyms: Map<string, string> }
type Regra = (v: unknown, c: Ctx) => unknown;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

const int = (min: number, max: number): Regra => (v) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : undefined);
const num = (min: number, max: number): Regra => (v) => (typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : undefined);
const bool: Regra = (v) => (typeof v === "boolean" ? v : undefined);
const um = (opts: readonly (string | number)[]): Regra => (v) => (opts.includes(v as never) ? v : undefined);
const de = (tab: object): Regra => (v) => (typeof v === "string" && own(tab, v) ? v : undefined);
const nul = (r: Regra): Regra => (v, c) => (v === null ? null : r(v, c));
const DIA_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const dia: Regra = (v) => (typeof v === "string" && DIA_RE.test(v) && !Number.isNaN(Date.parse(v)) ? v : undefined);
const ms = int(0, 4_102_444_800_000); // até 2100
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuid: Regra = (v) => (typeof v === "string" && UUID_RE.test(v) ? v.toLowerCase() : undefined);
const exId = de(EXERCISE_BY_ID), eqId = de(EQUIPMENT_BY_ID), musc = um(MUSCLE_IDS), dow = um(DOWS);
/** Academia pelo id NOVO (g1, g2…); desconhecida (apagada, de outra conta, texto) vira null. */
const gymRef: Regra = (v, c) => (typeof v === "string" ? c.gyms.get(v) ?? null : v === null ? null : undefined);
const json = (r: Regra): Regra => (v, c) => {
  if (typeof v !== "string") return r(v, c);
  try { return r(JSON.parse(v), c); } catch { return undefined; }
};
/** Lista: item inválido sai (conta); de primitivos, sem repetir. */
const lista = (r: Regra, max: number): Regra => (v, c) => {
  if (!Array.isArray(v)) return undefined;
  const out: unknown[] = [];
  for (const x of v.slice(0, max)) {
    const y = r(x, c);
    if (y === undefined) c.campos++;
    else if (typeof y === "object" || !out.includes(y)) out.push(y);
  }
  c.campos += Math.max(0, v.length - max);
  return out;
};
/** Mapa: chave e valor pelas regras; par inválido (ou valor null) sai. As chaves são dado, então contam como campo, nunca como desconhecido. */
const mapa = (k: Regra, val: Regra, max: number): Regra => (v, c) => {
  if (!isObj(v)) return undefined;
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(v).slice(0, max)) {
    const kk = k(key, c), vv = kk === undefined ? undefined : val(v[key], c);
    if (kk === undefined || vv === undefined || vv === null) c.campos++; else out[kk as string] = vv;
  }
  return out;
};
interface Forma { fora?: readonly string[]; req?: readonly string[]; nulos?: readonly string[]; depois?: (o: Linha, c: Ctx) => Linha | undefined }
/** Objeto pela allowlist: campo com regra passa; `fora` sai (conhecido); qualquer outro sai e conta como desconhecido.
 *  `req` faltando = objeto inválido; `nulos` faltando ou inválidos = null (coluna que aceita vazio). */
const obj = (campos: Record<string, Regra>, f: Forma = {}): Regra => (v, c) => {
  if (!isObj(v)) return undefined;
  const out: Linha = {};
  for (const k of Object.keys(v)) {
    if (own(campos, k)) {
      const r = campos[k](v[k], c);
      if (r === undefined) { if (v[k] !== null) c.campos++; } else out[k] = r;
    } else if (f.fora?.includes(k)) c.campos++;
    else c.desconhecidos++;
  }
  for (const k of f.req ?? []) if (out[k] === undefined || out[k] === null) return undefined;
  for (const k of f.nulos ?? []) if (out[k] === undefined) out[k] = null;
  return f.depois ? f.depois(out, c) : out;
};

// ---------- plano do dia, semana e opções ----------
const KINDS = ["livre", "maquina", "cabo", "corpo"] as const;
const MODOS = ["normal", "compensatorio", "expresso"] as const;
const TIPOS = { sup: "Superior", inf: "Inferior", full: "Corpo inteiro", push: "Empurrar", pull: "Puxar", legs: "Pernas" } as const;
const item = obj({
  exerciseId: exId, muscle: musc, kind: um(KINDS), sets: int(0, 20), reps: (v) => (Array.isArray(v) && v.length === 2 && v.every((x) => int(0, 100)(x, {} as Ctx) !== undefined) ? [...v] : undefined),
  rest: int(0, 900), alts: lista(exId, 20), prehab: bool, manual: bool, rir: int(0, 5), par: (v) => (typeof v === "string" && /^[A-Z][1-9]$/.test(v) ? v : undefined),
}, { fora: ["nm", "personalizado"], req: ["exerciseId"], depois: (o) => {
  // nome sempre do catálogo (o da pessoa pode ser texto livre); o resto do catálogo se faltar
  const ex = EXERCISE_BY_ID[o.exerciseId as string];
  return { exerciseId: ex.id, nm: ex.nm, muscle: o.muscle ?? ex.m, kind: o.kind ?? ex.kind, sets: o.sets ?? 0, reps: o.reps ?? [...ex.r], rest: o.rest ?? ex.rest, alts: o.alts ?? [],
    ...(o.prehab !== undefined ? { prehab: o.prehab } : {}), ...(o.manual !== undefined ? { manual: o.manual } : {}), ...(o.rir !== undefined ? { rir: o.rir } : {}), ...(o.par !== undefined ? { par: o.par } : {}) };
} });
/** Nome do plano tirado da estrutura (o nome salvo pode ter sido escrito pela pessoa). */
function nomeDoPlano(o: Linha): string {
  if (o.mode === "compensatorio") return "Corpo inteiro compensatório";
  if (o.mode === "expresso") return "Expresso · só prioridades";
  const g = (o.groups as string[] | undefined) ?? [];
  const tipo = (o.tipo as keyof typeof TIPOS | undefined) ?? (g.length === 2 ? "full" : (g[0] as keyof typeof TIPOS | undefined));
  return tipo ? `${TIPOS[tipo]}${o.letra ? ` ${o.letra}` : ""}` : "Treino";
}
const plano = obj({
  mode: um(MODOS), groups: lista(um(["sup", "inf"]), 2), items: lista(item, 40), prehab: lista(item, 10), dropped: lista(musc, 11),
  missing: lista(obj({ muscle: musc, reason: um(["aparelho", "dor"]) }, { req: ["muscle", "reason"] }), 11),
  cap: int(0, 200), setsTotal: int(0, 200), estMinutes: int(0, 600), weekClosePct: num(0, 1000), suggestCompensatory: bool,
  perMuscle: mapa(musc, num(0, 100), 11), leve: bool, revisao: um(["pendente", "revisada", "mantida"]),
  tipo: um(Object.keys(TIPOS)), letra: (v) => (typeof v === "string" && /^[A-Z]$/.test(v) ? v : undefined), enfase: lista(musc, 11),
}, { fora: ["name", "why"], depois: (o) => ({
  name: nomeDoPlano(o), mode: o.mode ?? "normal", groups: o.groups ?? [], items: o.items ?? [], prehab: o.prehab ?? [], why: [], dropped: o.dropped ?? [],
  missing: o.missing ?? [], cap: o.cap ?? 0, setsTotal: o.setsTotal ?? 0, estMinutes: o.estMinutes ?? 0, weekClosePct: o.weekClosePct ?? 0,
  suggestCompensatory: o.suggestCompensatory ?? false, perMuscle: o.perMuscle ?? {},
  ...Object.fromEntries((["leve", "revisao", "tipo", "letra", "enfase"] as const).filter((k) => o[k] !== undefined).map((k) => [k, o[k]])),
}) });
const opcoes = obj({
  split: nul(um(["sup", "inf", "full"])), focus: nul(lista(musc, 11)), mode: um(MODOS), minutes: int(10, 240), gymId: gymRef,
  format: um(["tradicional", "superserie", "circuito"]), crowded: bool, keep: bool, ocupados: lista(eqId, 100),
  estilo: um(["livre", "maquina"]), leve: bool, adiantar: musc,
});
const diaSemana = obj({
  date: dia, dow, kind: um(["treino", "folga", "extra"]), plan: nul(plano), gymId: gymRef, opts: opcoes, source: um(["auto", "voce", "claude"]),
}, { fora: ["warn", "cardio", "repoe"], req: ["date", "dow", "kind"], depois: (o) => ({ date: o.date, dow: o.dow, kind: o.kind, plan: o.plan ?? null, gymId: o.gymId ?? null, opts: o.opts ?? {}, source: o.source ?? "auto", warn: [] }) });
const semana = obj({ weekStart: dia, targets: mapa(musc, int(0, 100), 11), days: lista(diaSemana, 14) }, { fora: ["avisos"], req: ["weekStart"],
  depois: (o) => ({ weekStart: o.weekStart, targets: o.targets ?? {}, days: o.days ?? [] }) });
/** Semana como o Worker guarda (Stored): plano, escolhas por dia e progressão. Textos (mudanças, motivo do deload) e as
 *  assinaturas (trocas, presença) saem; sem elas o app só recalcula a semana na próxima leitura. */
const semanaGuardada = obj({
  plan: semana, overrides: mapa(dia, obj({ kind: um(["treino", "folga", "extra"]), opts: opcoes }, { req: ["kind"] }), 14),
  progression: obj({ targets: mapa(musc, int(0, 100), 11), offsets: mapa(musc, num(-50, 50), 11), deload: obj({ on: bool }, { fora: ["reason"] }), stalled: int(0, 1000) },
    { fora: ["changes"], req: ["targets"], depois: (o) => ({ targets: o.targets, offsets: o.offsets ?? {}, changes: [], deload: { on: (o.deload as Linha | undefined)?.on ?? false, reason: null }, stalled: o.stalled ?? 0 }) }),
  basis: lista(dia, 14),
}, { fora: ["trocas", "presenca"], req: ["plan", "progression"], depois: (o) => ({ plan: o.plan, overrides: o.overrides ?? {}, progression: o.progression, basis: o.basis ?? [] }) });
const resumo = obj({
  durationMs: int(0, 7 * 86_400_000), sets: int(0, 2000), volume: num(0, 1e8),
  vs: obj({ current: num(0, 1e8), comparable: num(0, 1e8), avg4: num(0, 1e8), pct: nul(num(-1e6, 1e6)) }, { req: ["current", "comparable", "avg4"], nulos: ["pct"] }),
  prs: lista(obj({ kind: um(["reps", "e1rm", "carga"]), value: num(-1e6, 1e6), prev: num(-1e6, 1e6), exerciseId: exId }, { req: ["kind", "value", "prev", "exerciseId"] }), 60),
  perExercise: lista(obj({ exerciseId: exId, sets: int(0, 200), avgKg: num(0, 1e4), avgReps: num(0, 1e4), lastAvgKg: nul(num(0, 1e4)), lastAvgReps: nul(num(0, 1e4)), deltaKg: nul(num(-1e4, 1e4)), deltaReps: nul(num(-1e4, 1e4)) },
    { req: ["exerciseId", "sets", "avgKg", "avgReps"], nulos: ["lastAvgKg", "lastAvgReps", "deltaKg", "deltaReps"] }), 60),
}, { req: ["durationMs", "sets", "volume", "vs"], depois: (o) => ({ ...o, prs: o.prs ?? [], perExercise: o.perExercise ?? [] }) });

// ---------- perfil (só preferências de treino) ----------
const perfil = obj({
  level: int(0, 3), priorities: lista(musc, 11), subPriorities: lista(um(SUB_MUSCLE_IDS), 15),
  remembered: lista(obj({ exerciseId: exId, kg: num(0, 600), reps: int(1, 30), confidence: um(["certeza", "aproximado"]) }, { req: ["exerciseId", "kg", "reps", "confidence"] }), 4),
  calibrate: bool, daysUsual: lista(dow, 7), daysTarget: int(1, 7), minutes: int(20, 180), weekStart: dow, flexWeek: bool, hour: um(HOURS),
  prefs: mapa(musc, um(["livre", "maquina", "cabo", "tanto_faz"]), 11), pinned: mapa(musc, exId, 11), avoid: lista(exId, 30),
  dynamics: um(["tradicional", "superserie", "circuito"]), crowdedStrategy: um(["halteres", "reordenar", "esperar"]),
  mobility: obj({ squat: bool, overhead: bool }), dayGym: mapa(dow, gymRef, 7),
  goal: obj({ id: um(GOAL_IDS), horizonWeeks: um([8, 12, 16]), since: dia, metrics: obj({ bracoCm: num(-5, 10), cinturaCm: num(-20, 20), pesoKg: num(-30, 30), aderenciaPct: int(0, 100) }) }, { fora: ["statement"] }),
  places: lista(um(PLACES), 2), equipamentos: lista(eqId, 100),
}, { fora: ["sex", "age", "heightCm", "weightKg", "bodyType", "fatWhere", "diet", "autonomy", "tone", "reviewTime", "tiers", "meta", "treinoAtual", "divisaoEscolha", "ia", "iaPedidos", "iaGuia", "saude"] });

// ---------- tabelas (colunas do export) ----------
const ATTEND_SOURCES = ["app", "claude", "resumo", "fim", "auto"] as const;
interface Tab { regra: Regra; chave: (l: Linha) => string; max?: number }
const T: Record<Exclude<TabelaEspelho, "profile">, Tab> = {
  gym: { regra: obj({ id: (v) => (typeof v === "string" ? v : undefined), equipment: json(lista(eqId, 200)), busy_hours: json(lista(um(BUSY_SLOTS), 12)), kind: um(["academia", "casa", "hotel"]), sort: int(0, 1000), created_at: ms, deleted_at: nul(ms) },
    { fora: ["name", "lat", "lng", "address"], req: ["id", "created_at"], nulos: ["deleted_at"] }), chave: (l) => String(l.id), max: MAX_PLACES },
  gym_weekday: { regra: obj({ gym_id: gymRef, weekday: dow }, { req: ["gym_id", "weekday"] }), chave: (l) => String(l.weekday) },
  day_plan: { regra: obj({ date: dia, gym_id: gymRef, plan: json(plano), source: um(["core", "claude", "manual"]), created_at: ms }, { fora: ["input"], req: ["date", "plan", "source", "created_at"], nulos: ["gym_id"] }), chave: (l) => String(l.date) },
  session: { regra: obj({ id: uuid, date: dia, gym_id: gymRef, plan: json(plano), started_at: ms, finished_at: nul(ms), closed_by: nul(um(["usuario", "auto"])), summary: nul(json(resumo)) },
    { fora: ["feedback"], req: ["id", "date", "plan", "started_at"], nulos: ["gym_id", "finished_at", "closed_by", "summary"] }), chave: (l) => String(l.id) },
  set_log: { regra: obj({ session_id: uuid, exercise_id: exId, muscle: musc, set_no: int(1, 50), kg: nul(num(0, 1000)), reps: nul(int(0, 1000)), segundos: nul(int(1, 3600)), rir: nul(int(0, 10)), created_at: ms },
    { req: ["session_id", "exercise_id", "muscle", "set_no", "created_at"], nulos: ["kg", "reps", "segundos", "rir"] }), chave: (l) => `${l.session_id}|${l.exercise_id}|${l.set_no}` },
  exercise_skip: { regra: obj({ session_id: uuid, exercise_id: exId, reason: um(["ocupado", "dor", "sem_tempo", "nao_quis", "outro"]), created_at: ms }, { req: ["session_id", "exercise_id", "reason", "created_at"] }),
    chave: (l) => `${l.session_id}|${l.exercise_id}` },
  attendance: { regra: obj({ date: dia, status: um(["fui", "nao_fui", "folga"]), source: (v) => (ATTEND_SOURCES.includes(v as never) ? v : "app"), updated_at: ms },
    { fora: ["reason"], req: ["date", "status", "updated_at"], depois: (o) => ({ ...o, source: o.source ?? "app" }) }), chave: (l) => String(l.date) },
  checkin: { regra: obj({ date: dia, sleep_h: int(5, 9), energy: int(1, 3), soreness: int(0, 2), stress: int(1, 3), food: int(-1, 1), weight_kg: nul(num(30, 250)), updated_at: ms },
    { fora: ["note"], req: ["date", "sleep_h", "energy", "soreness", "stress", "food", "updated_at"], nulos: ["weight_kg"] }), chave: (l) => String(l.date) },
  week_plan: { regra: obj({ week_start: dia, version: int(1, 10_000), plan_json: json(semanaGuardada), source: um(["auto", "regenerar", "ajuste", "falta", "extra", "desfazer"]), created_at: ms },
    { req: ["week_start", "version", "plan_json", "source", "created_at"] }), chave: (l) => `${l.week_start}|${l.version}` },
  day_override: { regra: obj({ date: dia, kind: um(["treino", "folga", "extra"]), opts: json(opcoes), updated_at: ms }, { req: ["date", "kind", "updated_at"], depois: (o) => ({ ...o, opts: o.opts ?? {} }) }), chave: (l) => String(l.date) },
  cardio_log: { regra: obj({ id: uuid, date: dia, type: de(CARDIO_BY_ID), minutes: int(1, 300), intensity: um(["zona2", "moderado", "intervalado"]), distance_km: nul(num(0.1, 200)), created_at: ms },
    { req: ["id", "date", "type", "minutes", "intensity", "created_at"], nulos: ["distance_km"] }), chave: (l) => String(l.id) },
};

function linhas(v: unknown, t: Tab, c: Ctx): Linha[] {
  if (v === undefined) return [];
  if (!Array.isArray(v)) { c.campos++; return []; }
  const out: Linha[] = [], vistas = new Set<string>(), max = t.max ?? ESPELHO_MAX_LINHAS;
  for (const x of v) {
    const l = out.length < max ? (t.regra(x, c) as Linha | undefined) : undefined;
    if (!l || vistas.has(t.chave(l))) { c.linhas++; continue; }
    vistas.add(t.chave(l)); out.push(l);
  }
  return out;
}

/**
 * Export da conta (ou um espelho já feito) → espelho. Nunca lança e nunca devolve trecho da entrada: o erro é uma frase fixa.
 * Ordem: academias primeiro (o id novo g1, g2… vale para todas as referências), depois sessões (séries e pulos só de sessão que ficou).
 */
export function sanitizarEspelho(entrada: unknown): ResultadoEspelho {
  if (!isObj(entrada)) return { ok: false, erro: "o arquivo não é um export do Ciclo" };
  if (entrada.formato !== "ciclo-export-1" && entrada.formato !== ESPELHO_FORMATO) return { ok: false, erro: "formato desconhecido: use o export de Conta > Dados" };
  const c: Ctx = { campos: 0, desconhecidos: 0, linhas: 0, gyms: new Map() };
  let tabelas = 0;
  const conhecidas = new Set<string>(["formato", "exportadoEm", "user", ...ESPELHO_TABELAS]);
  for (const k of Object.keys(entrada)) {
    if (conhecidas.has(k)) continue;
    if ((ESPELHO_TABELAS_FORA as readonly string[]).includes(k)) tabelas++; else c.desconhecidos++;
  }

  // academias apagadas não vão (nem as referências a elas); as que ficam ganham id e nome novos, na ordem do export
  const gymsBrutas = linhas(entrada.gym, T.gym, c).filter((g) => (g.deleted_at == null ? true : (c.linhas++, false)));
  gymsBrutas.forEach((g, i) => c.gyms.set(g.id as string, `g${i + 1}`));
  const gym = gymsBrutas.map((g, i) => ({ id: `g${i + 1}`, name: `Academia ${i + 1}`, kind: g.kind ?? "academia", equipment: g.equipment ?? [], busy_hours: g.busy_hours ?? [], sort: g.sort ?? i, created_at: g.created_at }));

  let profile: Espelho["profile"] = null;
  if (isObj(entrada.profile)) {
    const p = obj({ data: json(perfil), updated_at: ms }, { req: ["data", "updated_at"] })(entrada.profile, c) as Espelho["profile"] | undefined;
    if (p) profile = p; else c.linhas++;
  } else if (entrada.profile != null) c.campos++;

  const session = linhas(entrada.session, T.session, c);
  const sids = new Set(session.map((s) => s.id as string));
  const daSessao = (l: Linha[]) => l.filter((x) => (sids.has(x.session_id as string) ? true : (c.linhas++, false)));
  const espelho: Espelho = {
    formato: ESPELHO_FORMATO, user: { ...ESPELHO_IDENTIDADE }, profile, gym,
    gym_weekday: linhas(entrada.gym_weekday, T.gym_weekday, c).filter((l) => (l.gym_id ? true : (c.linhas++, false))),
    day_plan: linhas(entrada.day_plan, T.day_plan, c), session,
    set_log: daSessao(linhas(entrada.set_log, T.set_log, c)), exercise_skip: daSessao(linhas(entrada.exercise_skip, T.exercise_skip, c)),
    attendance: linhas(entrada.attendance, T.attendance, c), checkin: linhas(entrada.checkin, T.checkin, c),
    week_plan: linhas(entrada.week_plan, T.week_plan, c), day_override: linhas(entrada.day_override, T.day_override, c),
    cardio_log: linhas(entrada.cardio_log, T.cardio_log, c),
  };
  const contagem = Object.fromEntries(ESPELHO_TABELAS.map((t) => [t, t === "profile" ? (profile ? 1 : 0) : espelho[t].length])) as Record<TabelaEspelho, number>;
  return { ok: true, espelho, relatorio: { linhas: contagem, descartados: { linhas: c.linhas, campos: c.campos, desconhecidos: c.desconhecidos, tabelas } } };
}
