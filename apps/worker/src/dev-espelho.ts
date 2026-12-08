// #169 Espelho sanitizado da conta do dono, SÓ no staging (D17, docs/15 8.3; passo a passo em docs/11 "Ensaio com espelho").
//   POST   /api/dev/espelho → substitui os dados de treino, diário, medidas e comida da conta LOGADA pelo espelho (apaga e insere num batch)
//   POST   /api/dev/espelho?lote=2&de=3&carga=<token> → #215 espelho grande vai em lotes por tabela (o 1º apaga e insere e
//          devolve o token da carga; os seguintes só inserem, um batch por lote, e só valem com o token do lote anterior:
//          HMAC ligado ao user_id da sessão, ao número do próximo lote e à versão da conta, então outra conta, outra ordem,
//          uma limpeza ou qualquer escrita no meio o invalidam). IDs gravados são derivados da conta de destino (sem colisão).
//   DELETE /api/dev/espelho → apaga esses dados da conta logada (fazer no fim de cada rodada)
// A rota só existe com ENVIRONMENT === "staging" (index.ts nem chama isto fora dele: 404 de rota inexistente).
// Exige sessão de conta de treino com espelho_autorizado (#234: marca ligada pela conta de administração; a de administração
// nunca recebe espelho) + Face ID recente. A marca aqui é a da conta de DESTINO no staging; a da conta de ORIGEM (produção)
// é conferida no export que gera o arquivo (#216): o arquivo sanitizado não carrega identidade da origem para conferir aqui. O servidor não confia no script: roda de novo a allowlist do core
// (sanitizarEspelho) e valida campo a campo com os helpers de http.ts. Todo SQL com bind e o user_id da SESSÃO.
// Resposta e log: só contagens, nunca conteúdo.
import { ALIMENTO_BY_KEY, ESPELHO_MAX_BYTES, ESPELHO_TABELAS, MEALS, PAIN_REGIONS, sanitizarEspelho } from "@ciclo/core";
import type { Espelho, TabelaEspelho } from "@ciclo/core";
import type { AuthUser, Env } from "./env.ts";
import { HttpError, date, int, json, num, oneOf, readJson, str } from "./http.ts";
import { espelhoAutorizado, exigirFaceId } from "./auth-conta.ts";
import { hitRateLimit } from "./db.ts";
import { subirVersao, versaoDaConta } from "./versao.ts";
import { sha256Hex, timingSafeEqualHex } from "./auth.ts";

export const ESPELHO_PATH = "/api/dev/espelho";
/** A rota existe? Só no staging. */
export const espelhoLigado = (env: Pick<Env, "ENVIRONMENT">) => env.ENVIRONMENT === "staging";

type L = Record<string, unknown>;
const ms = (v: unknown, f: string) => int(v, f, 0, 4_102_444_800_000)!;
const msN = (v: unknown, f: string) => int(v, f, 0, 4_102_444_800_000, false);
const idDe = (v: unknown, f: string, max = 40) => { const s = str(v, f, max)!; if (!/^[a-zA-Z0-9_-]+$/.test(s)) throw new HttpError(400, `${f} inválido`); return s; };
const idN = (v: unknown, f: string) => (v == null ? null : idDe(v, f));
const jsonTxt = (v: unknown, f: string, max = 64 * 1024) => { const s = JSON.stringify(v ?? null); if (s.length > max) throw new HttpError(400, `${f} grande demais`); return s; };
const jsonN = (v: unknown, f: string, max?: number) => (v == null ? null : jsonTxt(v, f, max));
const b01 = (v: unknown, f: string, required = false) => int(v, f, 0, 1, required);
const mealN = (v: unknown, f: string) => (v == null ? null : oneOf(v, f, MEALS));
const REGIOES = PAIN_REGIONS.map((r) => r.id);

/** Colunas de cada tabela e a validação campo a campo (http.ts). A ordem é a das colunas no INSERT. */
const COLS: Record<Exclude<TabelaEspelho, "profile">, { cols: string[]; linha: (r: L) => unknown[] }> = {
  gym: { cols: ["id", "name", "equipment", "busy_hours", "kind", "sort", "created_at"],
    linha: (r) => [idDe(r.id, "gym.id"), str(r.name, "gym.name", 40), jsonTxt(r.equipment, "gym.equipment"), jsonTxt(r.busy_hours, "gym.busy_hours"), oneOf(r.kind, "gym.kind", ["academia", "casa", "hotel"] as const), int(r.sort, "gym.sort", 0, 1000), ms(r.created_at, "gym.created_at")] },
  gym_weekday: { cols: ["gym_id", "weekday"], linha: (r) => [idDe(r.gym_id, "gym_weekday.gym_id"), oneOf(r.weekday, "gym_weekday.weekday", ["seg", "ter", "qua", "qui", "sex", "sab", "dom"] as const)] },
  day_plan: { cols: ["date", "gym_id", "plan", "source", "created_at"],
    linha: (r) => [date(r.date, "day_plan.date"), idN(r.gym_id, "day_plan.gym_id"), jsonTxt(r.plan, "day_plan.plan"), oneOf(r.source, "day_plan.source", ["core", "claude", "manual"] as const), ms(r.created_at, "day_plan.created_at")] },
  session: { cols: ["id", "date", "gym_id", "plan", "started_at", "finished_at", "closed_by", "summary"],
    linha: (r) => [idDe(r.id, "session.id", 36), date(r.date, "session.date"), idN(r.gym_id, "session.gym_id"), jsonTxt(r.plan, "session.plan"), ms(r.started_at, "session.started_at"), msN(r.finished_at, "session.finished_at"),
      r.closed_by == null ? null : oneOf(r.closed_by, "session.closed_by", ["usuario", "auto"] as const), r.summary == null ? null : jsonTxt(r.summary, "session.summary")] },
  set_log: { cols: ["session_id", "exercise_id", "muscle", "set_no", "kg", "reps", "segundos", "rir", "created_at"],
    linha: (r) => [idDe(r.session_id, "set_log.session_id", 36), idDe(r.exercise_id, "set_log.exercise_id", 80), idDe(r.muscle, "set_log.muscle", 20), int(r.set_no, "set_log.set_no", 1, 50), num(r.kg, "set_log.kg", 0, 1000, false),
      int(r.reps, "set_log.reps", 0, 1000, false), int(r.segundos, "set_log.segundos", 1, 3600, false), int(r.rir, "set_log.rir", 0, 10, false), ms(r.created_at, "set_log.created_at")] },
  exercise_skip: { cols: ["session_id", "exercise_id", "reason", "created_at"],
    linha: (r) => [idDe(r.session_id, "exercise_skip.session_id", 36), idDe(r.exercise_id, "exercise_skip.exercise_id", 80), oneOf(r.reason, "exercise_skip.reason", ["ocupado", "dor", "sem_tempo", "nao_quis", "outro"] as const), ms(r.created_at, "exercise_skip.created_at")] },
  attendance: { cols: ["date", "status", "source", "updated_at"],
    linha: (r) => [date(r.date, "attendance.date"), oneOf(r.status, "attendance.status", ["fui", "nao_fui", "folga"] as const), oneOf(r.source, "attendance.source", ["app", "claude", "resumo", "fim", "auto"] as const), ms(r.updated_at, "attendance.updated_at")] },
  checkin: { cols: ["date", "sleep_h", "energy", "soreness", "stress", "food", "weight_kg", "updated_at"],
    linha: (r) => [date(r.date, "checkin.date"), int(r.sleep_h, "checkin.sleep_h", 5, 9), int(r.energy, "checkin.energy", 1, 3), int(r.soreness, "checkin.soreness", 0, 2), int(r.stress, "checkin.stress", 1, 3), int(r.food, "checkin.food", -1, 1), num(r.weight_kg, "checkin.weight_kg", 30, 250, false), ms(r.updated_at, "checkin.updated_at")] },
  week_plan: { cols: ["week_start", "version", "plan_json", "source", "created_at"],
    linha: (r) => [date(r.week_start, "week_plan.week_start"), int(r.version, "week_plan.version", 1, 10_000), jsonTxt(r.plan_json, "week_plan.plan_json", 256 * 1024), oneOf(r.source, "week_plan.source", ["auto", "regenerar", "ajuste", "falta", "extra", "desfazer"] as const), ms(r.created_at, "week_plan.created_at")] },
  day_override: { cols: ["date", "kind", "opts", "updated_at"],
    linha: (r) => [date(r.date, "day_override.date"), oneOf(r.kind, "day_override.kind", ["treino", "folga", "extra"] as const), jsonTxt(r.opts ?? {}, "day_override.opts", 4096), ms(r.updated_at, "day_override.updated_at")] },
  cardio_log: { cols: ["id", "date", "type", "minutes", "intensity", "distance_km", "created_at"],
    linha: (r) => [idDe(r.id, "cardio_log.id", 36), date(r.date, "cardio_log.date"), idDe(r.type, "cardio_log.type", 60), int(r.minutes, "cardio_log.minutes", 1, 300), oneOf(r.intensity, "cardio_log.intensity", ["zona2", "moderado", "intervalado"] as const), num(r.distance_km, "cardio_log.distance_km", 0.1, 200, false), ms(r.created_at, "cardio_log.created_at")] },
  // #215 texto livre nunca é inserido: nota, motivo, contexto e o texto original ficam NULL; o que é NOT NULL leva o pseudônimo
  checkout: { cols: ["date", "trained", "cardio_json", "water_ml", "alcohol_yes", "smoke", "smoke_qty", "caffeine_late", "mood", "sleep_ok", "source", "updated_at"],
    linha: (r) => [date(r.date, "checkout.date"), b01(r.trained, "checkout.trained"), jsonN(r.cardio_json, "checkout.cardio_json", 300), int(r.water_ml, "checkout.water_ml", 0, 10_000, false), b01(r.alcohol_yes, "checkout.alcohol_yes"),
      b01(r.smoke, "checkout.smoke"), int(r.smoke_qty, "checkout.smoke_qty", 1, 100, false), b01(r.caffeine_late, "checkout.caffeine_late"), int(r.mood, "checkout.mood", 1, 5, false), b01(r.sleep_ok, "checkout.sleep_ok"),
      oneOf(r.source, "checkout.source", ["app", "resumo", "claude"] as const), ms(r.updated_at, "checkout.updated_at")] },
  measurement: { cols: ["date", "arm_cm", "waist_cm", "shoulder_cm", "updated_at"],
    linha: (r) => [date(r.date, "measurement.date"), num(r.arm_cm, "measurement.arm_cm", 15, 70, false), num(r.waist_cm, "measurement.waist_cm", 40, 200, false), num(r.shoulder_cm, "measurement.shoulder_cm", 60, 200, false), ms(r.updated_at, "measurement.updated_at")] },
  food_log: { cols: ["id", "date", "raw_text", "meal", "items", "kcal", "protein", "kcal_est", "protein_est", "manual", "source", "confidence", "created_at", "lote", "via", "corrigido_at", "bebida", "bebida_ml", "bebida_teor", "bebida_estimada", "bebida_diario"],
    linha: (r) => [idDe(r.id, "food_log.id", 80), date(r.date, "food_log.date"), str(r.raw_text, "food_log.raw_text", 2000), mealN(r.meal, "food_log.meal"), jsonN(r.items, "food_log.items", 32 * 1024),
      num(r.kcal, "food_log.kcal", 0, 20_000, false), num(r.protein, "food_log.protein", 0, 1000, false), num(r.kcal_est, "food_log.kcal_est", 0, 20_000, false), num(r.protein_est, "food_log.protein_est", 0, 1000, false),
      b01(r.manual, "food_log.manual", true), oneOf(r.source, "food_log.source", ["local", "claude"] as const),
      r.confidence == null ? null : oneOf(r.confidence, "food_log.confidence", ["alta", "media", "baixa", "estimativa", "substituida"] as const), ms(r.created_at, "food_log.created_at"),
      r.lote == null ? null : idDe(r.lote, "food_log.lote", 64), r.via == null ? null : oneOf(r.via, "food_log.via", ["mcp"] as const), msN(r.corrigido_at, "food_log.corrigido_at"),
      b01(r.bebida, "food_log.bebida", true), num(r.bebida_ml, "food_log.bebida_ml", 0.001, 10_000, false), num(r.bebida_teor, "food_log.bebida_teor", 0.001, 100, false), b01(r.bebida_estimada, "food_log.bebida_estimada", true), b01(r.bebida_diario, "food_log.bebida_diario", true)] },
  // #270 alimento personalizado: a chave é a do catálogo e o nome é o do catálogo (o texto digitado não entra); a unidade é JSON
  // (1 a 6, o banco confere). Os números respeitam os mesmos limites da tabela.
  food_item: { cols: ["key", "name", "kcal", "protein", "carb", "fat", "units", "source", "uses", "last_used_at", "updated_at"],
    linha: (r) => { const key = str(r.key, "food_item.key", 40)!, base = Object.hasOwn(ALIMENTO_BY_KEY, key) ? ALIMENTO_BY_KEY[key] : undefined; if (!base || r.name !== base.nome) throw new HttpError(400, "food_item inválido");
      return [key, base.nome, num(r.kcal, "food_item.kcal", 0, 900)!, num(r.protein, "food_item.protein", 0, 100)!, num(r.carb, "food_item.carb", 0, 100)!, num(r.fat, "food_item.fat", 0, 100)!, jsonTxt(r.units, "food_item.units", 1000),
        oneOf(r.source, "food_item.source", ["taco", "rotulo", "usuario"] as const), int(r.uses, "food_item.uses", 0, 1_000_000), msN(r.last_used_at, "food_item.last_used_at"), ms(r.updated_at, "food_item.updated_at")]; } },
  diet_target_history: { cols: ["id", "date", "kcal_before", "kcal_after", "adjust", "tdee", "trend_kg_week", "code", "reason", "created_at"],
    linha: (r) => [idDe(r.id, "diet_target_history.id", 80), date(r.date, "diet_target_history.date"), int(r.kcal_before, "diet_target_history.kcal_before", 800, 8000), int(r.kcal_after, "diet_target_history.kcal_after", 800, 8000),
      int(r.adjust, "diet_target_history.adjust", -150, 150), int(r.tdee, "diet_target_history.tdee", 800, 8000, false), num(r.trend_kg_week, "diet_target_history.trend_kg_week", -5, 5, false),
      oneOf(r.code, "diet_target_history.code", ["ok", "dentro", "cintura"] as const), "", ms(r.created_at, "diet_target_history.created_at")] },
  meal_template: { cols: ["id", "name", "meal", "text", "kcal", "protein", "created_at"],
    linha: (r) => { const nome = str(r.name, "meal_template.name", 40)!; if (!/^Modelo \d{1,4}$/.test(nome)) throw new HttpError(400, "meal_template.name inválido");
      return [idDe(r.id, "meal_template.id", 80), nome, mealN(r.meal, "meal_template.meal"), nome, num(r.kcal, "meal_template.kcal", 0, 20_000, false), num(r.protein, "meal_template.protein", 0, 1000, false), ms(r.created_at, "meal_template.created_at")]; } },
  pain: { cols: ["id", "region", "intensity", "created_at", "resolved_at"],
    linha: (r) => [idDe(r.id, "pain.id", 80), oneOf(r.region, "pain.region", REGIOES), int(r.intensity, "pain.intensity", 1, 3), ms(r.created_at, "pain.created_at"), msN(r.resolved_at, "pain.resolved_at")] },
};
/** Ordem de apagar: filhas antes das mães (o perfil por último, junto). Nomes de tabela são constantes do código. */
const APAGAR = [...ESPELHO_TABELAS].reverse();

export function apagar(env: Env, uid: string) {
  return APAGAR.map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?1`).bind(uid));
}

/** #216 Cada bind leva no máximo isto de JSON (o D1 limita o tamanho de um valor): tabela grande vira vários INSERTs. */
const BIND_MAX = 512 * 1024;
function pedacos(rows: unknown[][]): string[] {
  const out: string[] = [];
  let atual: string[] = [], bytes = 2;
  for (const r of rows) {
    const j = JSON.stringify(r);
    if (atual.length && bytes + j.length + 1 > BIND_MAX) { out.push(`[${atual.join(",")}]`); atual = []; bytes = 2; }
    atual.push(j); bytes += j.length + 1;
  }
  if (atual.length) out.push(`[${atual.join(",")}]`);
  return out;
}

/** INSERT por tabela (em pedaços de até 512 KB): as linhas (já validadas) vão como JSON num bind e saem por json_each. O user_id
 *  é o da sessão (ou o da conta-espelho no cron do staging, #216). `perfilEm`: data do perfil (o cron usa a do espelho, para a
 *  mesma semana dar o mesmo resultado). */
export function inserir(env: Env, uid: string, e: Espelho, now: number, perfilEm = now) {
  const st = [];
  if (e.profile) st.push(env.DB.prepare("INSERT INTO profile (user_id, data, updated_at) VALUES (?1, ?2, ?3)").bind(uid, jsonTxt(e.profile.data, "profile.data"), perfilEm));
  for (const t of ESPELHO_TABELAS) {
    if (t === "profile") continue;
    const { cols, linha } = COLS[t];
    const rows = (e[t] as L[]).map((r) => linha(r));
    const sel = cols.map((_, i) => `json_extract(value, '$[${i}]')`).join(", "); // constantes do código
    for (const p of pedacos(rows)) st.push(env.DB.prepare(`INSERT INTO ${t} (user_id, ${cols.join(", ")}) SELECT ?1, ${sel} FROM json_each(?2)`).bind(uid, p));
  }
  return st;
}

/** ?lote=n&de=N[&carga=…] (sem nada: lote 1 de 1). Só inteiros pequenos; n ≤ N; do 2º em diante o token é obrigatório. */
function loteDe(url: URL): { n: number; de: number; carga: { id: string; mac: string } | null } {
  const n = url.searchParams.get("lote"), de = url.searchParams.get("de"), c = url.searchParams.get("carga");
  if (n == null && de == null && c == null) return { n: 1, de: 1, carga: null };
  const nn = /^\d{1,2}$/.test(n ?? "") ? Number(n) : 0, dd = /^\d{1,2}$/.test(de ?? "") ? Number(de) : 0;
  if (nn < 1 || dd < 1 || nn > dd) throw new HttpError(400, "lote inválido");
  if (nn === 1) return { n: nn, de: dd, carga: null };
  const m = /^([0-9a-f]{16})\.([0-9a-f]{64})$/.exec(c ?? "");
  if (!m) throw new HttpError(409, CARGA_INVALIDA, "lote");
  return { n: nn, de: dd, carga: { id: m[1], mac: m[2] } };
}
const CARGA_INVALIDA = "lote fora de ordem, de outra carga ou depois de uma mudança na conta: carregue o espelho de novo";
const te = new TextEncoder();
async function macCarga(env: Env, uid: string, carga: string, proximo: number, de: number, versao: number) {
  if (!env.AUTH_PEPPER) throw new HttpError(503, "espelho indisponível: configuração do servidor incompleta", "config"); // falha fechado
  const k = await crypto.subtle.importKey("raw", te.encode(env.AUTH_PEPPER), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", k, te.encode(JSON.stringify(["espelho-lote", uid, carga, proximo, de, versao]))));
  return [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** ID gravado = derivado da conta de destino e do ID do espelho (s1, f12…): estável entre lotes e referências, diferente em
 *  cada conta (o mesmo espelho em duas contas do staging não colide nas chaves globais de food_log e pain). Formato UUID. */
async function idDaConta(uid: string, tabela: string, id: string) {
  const h = await sha256Hex(`espelho|${uid}|${tabela}|${id}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const COM_ID = ["cardio_log", "food_log", "diet_target_history", "meal_template", "pain"] as const;
export async function idsDaConta(uid: string, e: Espelho): Promise<Espelho> {
  const sessao = new Map<string, string>();
  const sid = async (id: string) => sessao.get(id) ?? (sessao.set(id, await idDaConta(uid, "session", id)), sessao.get(id)!);
  const out = { ...e } as Espelho;
  out.session = await Promise.all(e.session.map(async (r) => ({ ...r, id: await sid(String(r.id)) })));
  out.set_log = await Promise.all(e.set_log.map(async (r) => ({ ...r, session_id: await sid(String(r.session_id)) })));
  out.exercise_skip = await Promise.all(e.exercise_skip.map(async (r) => ({ ...r, session_id: await sid(String(r.session_id)) })));
  for (const t of COM_ID) out[t] = await Promise.all(e[t].map(async (r) => (String(r.id).startsWith("ck-") ? r : { ...r, id: await idDaConta(uid, t, String(r.id)) })));
  return out;
}

/** Lote seguinte: academias que a conta da sessão já tem e, das sessões que o lote cita (s1, s2…), as que o lote anterior gravou. */
async function jaGravado(env: Env, uid: string, corpo: unknown) {
  const citadas = new Set<string>();
  for (const t of ["set_log", "exercise_skip"]) {
    const l = (corpo as Record<string, unknown> | null)?.[t];
    if (Array.isArray(l)) for (const x of l.slice(0, 20_000)) { const s = (x as { session_id?: unknown } | null)?.session_id; if (typeof s === "string" && /^s\d{1,6}$/.test(s)) citadas.add(s); }
  }
  const porId = new Map<string, string>();
  for (const s of citadas) porId.set(await idDaConta(uid, "session", s), s);
  const [g, s] = await env.DB.batch([
    env.DB.prepare("SELECT id FROM gym WHERE user_id = ?1 AND deleted_at IS NULL").bind(uid),
    env.DB.prepare("SELECT id FROM session WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2))").bind(uid, JSON.stringify([...porId.keys()])),
  ]);
  return { gyms: (g.results as { id: string }[]).map((x) => x.id), sessoes: (s.results as { id: string }[]).map((x) => porId.get(x.id)!).filter(Boolean) };
}

/** POST/DELETE /api/dev/espelho (só chamado no staging). `u` é o usuário da sessão; nada do corpo escolhe a conta. */
export async function handleEspelho(req: Request, env: Env, u: AuthUser): Promise<Response> {
  try {
    if (req.method !== "POST" && req.method !== "DELETE") return json({ error: "rota não encontrada" }, 404);
    if (u.role !== "user") throw new HttpError(403, "a conta de administração não recebe dados de treino", "conta_admin"); // #234
    if (!(await espelhoAutorizado(env, u.id))) throw new HttpError(403, "o espelho desta conta não foi autorizado pela conta de administração", "espelho_nao_autorizado");
    if (u.via !== "sessao") throw new HttpError(403, "confirme com o Face ID para continuar", "reauth"); // nem dev local nem token do MCP
    exigirFaceId(u);
    const wait = await hitRateLimit(env, u.id, "write");
    if (wait) return json({ error: "muitas requisições; tente de novo em instantes" }, 429, { "Retry-After": String(wait) });

    if (req.method === "DELETE") {
      await env.DB.batch(apagar(env, u.id));
      await subirVersao(env, u.id);
      return json({ ok: true, apagado: true });
    }
    const { n, de, carga } = loteDe(new URL(req.url));
    // #215 lote seguinte só com o token do anterior, desta conta e sem nenhuma escrita no meio (versão da conta)
    if (carga && !timingSafeEqualHex(carga.mac, await macCarga(env, u.id, carga.id, n, de, await versaoDaConta(env, u.id)))) throw new HttpError(409, CARGA_INVALIDA, "lote");
    const corpo = await readJson<unknown>(req, ESPELHO_MAX_BYTES);
    // lote seguinte: as referências valem contra o que a conta (da sessão) já recebeu nos lotes anteriores
    const continuacao = n > 1 ? await jaGravado(env, u.id, corpo) : undefined;
    const r = sanitizarEspelho(corpo, { continuacao }); // o servidor refaz a allowlist: campo que o navegador deixou passar sai aqui
    if (!r.ok) throw new HttpError(400, r.erro);
    try {
      await env.DB.batch([...(n === 1 ? apagar(env, u.id) : []), ...inserir(env, u.id, await idsDaConta(u.id, r.espelho), Date.now())]);
    } catch (e) {
      // chave que já existe: nada deste lote foi gravado; a mensagem do banco não sai
      if (e instanceof Error && /UNIQUE|PRIMARY KEY|constraint/i.test(e.message)) throw new HttpError(409, CARGA_INVALIDA, "lote");
      throw e;
    }
    await subirVersao(env, u.id);
    const prox = n < de ? { carga: `${carga?.id ?? [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, "0")).join("")}` } : null;
    if (prox) prox.carga += `.${await macCarga(env, u.id, prox.carga, n + 1, de, await versaoDaConta(env, u.id))}`;
    return json({ ok: true, lote: n, de, ...(prox ?? {}), linhas: r.relatorio.linhas, descartados: r.relatorio.descartados });
  } catch (e) {
    if (e instanceof HttpError) return json(e.code ? { error: e.message, code: e.code } : { error: e.message }, e.status);
    console.error("espelho", e instanceof Error ? e.name : "erro"); // nada de mensagem do banco (pode citar valor)
    return json({ error: "erro interno" }, 500);
  }
}
