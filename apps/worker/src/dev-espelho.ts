// #169 Espelho sanitizado da conta do dono, SÓ no staging (D17, docs/15 8.3; passo a passo em docs/11 "Ensaio com espelho").
//   POST   /api/dev/espelho → substitui os dados de treino da conta LOGADA pelo espelho (apaga e insere num batch)
//   DELETE /api/dev/espelho → apaga esses dados da conta logada (fazer no fim de cada rodada)
// A rota só existe com ENVIRONMENT === "staging" (index.ts nem chama isto fora dele: 404 de rota inexistente).
// Exige sessão de conta de treino com espelho_autorizado (#234: marca ligada pela conta de administração; a de administração
// nunca recebe espelho) + Face ID recente. A marca aqui é a da conta de DESTINO no staging; a da conta de ORIGEM (produção)
// é conferida no export que gera o arquivo (#216): o arquivo sanitizado não carrega identidade da origem para conferir aqui. O servidor não confia no script: roda de novo a allowlist do core
// (sanitizarEspelho) e valida campo a campo com os helpers de http.ts. Todo SQL com bind e o user_id da SESSÃO.
// Resposta e log: só contagens, nunca conteúdo.
import { ESPELHO_TABELAS, sanitizarEspelho } from "@ciclo/core";
import type { Espelho, TabelaEspelho } from "@ciclo/core";
import type { AuthUser, Env } from "./env.ts";
import { HttpError, date, int, json, num, oneOf, readJson, str } from "./http.ts";
import { espelhoAutorizado, exigirFaceId } from "./auth-conta.ts";
import { hitRateLimit } from "./db.ts";
import { subirVersao } from "./versao.ts";

export const ESPELHO_PATH = "/api/dev/espelho";
export const ESPELHO_MAX_BYTES = 2 * 1024 * 1024;
/** A rota existe? Só no staging. */
export const espelhoLigado = (env: Pick<Env, "ENVIRONMENT">) => env.ENVIRONMENT === "staging";

type L = Record<string, unknown>;
const ms = (v: unknown, f: string) => int(v, f, 0, 4_102_444_800_000)!;
const msN = (v: unknown, f: string) => int(v, f, 0, 4_102_444_800_000, false);
const idDe = (v: unknown, f: string, max = 40) => { const s = str(v, f, max)!; if (!/^[a-zA-Z0-9_-]+$/.test(s)) throw new HttpError(400, `${f} inválido`); return s; };
const idN = (v: unknown, f: string) => (v == null ? null : idDe(v, f));
const jsonTxt = (v: unknown, f: string, max = 64 * 1024) => { const s = JSON.stringify(v ?? null); if (s.length > max) throw new HttpError(400, `${f} grande demais`); return s; };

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
};
/** Ordem de apagar: filhas antes das mães (o perfil por último, junto). Nomes de tabela são constantes do código. */
const APAGAR = [...ESPELHO_TABELAS].reverse();

function apagar(env: Env, uid: string) {
  return APAGAR.map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?1`).bind(uid));
}

/** Um INSERT por tabela: as linhas (já validadas) vão como JSON num único bind e saem por json_each. O user_id é o da sessão. */
function inserir(env: Env, uid: string, e: Espelho, now: number) {
  const st = [];
  if (e.profile) st.push(env.DB.prepare("INSERT INTO profile (user_id, data, updated_at) VALUES (?1, ?2, ?3)").bind(uid, jsonTxt(e.profile.data, "profile.data"), now));
  for (const t of ESPELHO_TABELAS) {
    if (t === "profile") continue;
    const { cols, linha } = COLS[t];
    const rows = (e[t] as L[]).map((r) => linha(r));
    if (!rows.length) continue;
    const sel = cols.map((_, i) => `json_extract(value, '$[${i}]')`).join(", "); // constantes do código
    st.push(env.DB.prepare(`INSERT INTO ${t} (user_id, ${cols.join(", ")}) SELECT ?1, ${sel} FROM json_each(?2)`).bind(uid, JSON.stringify(rows)));
  }
  return st;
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
    const corpo = await readJson<unknown>(req, ESPELHO_MAX_BYTES);
    const r = sanitizarEspelho(corpo); // o servidor refaz a allowlist: campo que o script deixou passar sai aqui
    if (!r.ok) throw new HttpError(400, r.erro);
    await env.DB.batch([...apagar(env, u.id), ...inserir(env, u.id, r.espelho, Date.now())]);
    await subirVersao(env, u.id);
    return json({ ok: true, linhas: r.relatorio.linhas, descartados: r.relatorio.descartados });
  } catch (e) {
    if (e instanceof HttpError) return json(e.code ? { error: e.message, code: e.code } : { error: e.message }, e.status);
    console.error("espelho", e instanceof Error ? e.name : "erro"); // nada de mensagem do banco (pode citar valor)
    return json({ error: "erro interno" }, 500);
  }
}
