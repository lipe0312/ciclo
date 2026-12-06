// #216 Cópia semanal da conta de treino do dono para o staging. O staging PUXA e a produção só responde; o dado só existe em
// trânsito (TLS): nada de arquivo, Mac, R2 nem backup do banco. Regras puras em packages/core/src/espelho-semanal.ts.
//
// Produção:
//   GET /api/espelho/export?lote=n  → só com o token "espelho:ler" (Authorization: Bearer cesp_…). O token vale para UMA conta de
//        treino com espelho_autorizado (#234), só nesta rota (index.ts dá 403 em qualquer outra), é guardado como SHA-256, vence em
//        90 dias e é revogável em Conta. Responde o espelho 2 da #215 (mesma allowlist de tabelas e campos, identidade trocada),
//        em lotes de até 2 MB; cada uso grava {quando, lote, contagens}, nunca conteúdo. O SQL só lê as tabelas da allowlist,
//        sempre com o user_id do token: credenciais, convites, administração, mídia, exames, conversas e memória nem são lidos.
//   GET/POST /api/account/espelho-token, DELETE /api/account/espelho-token/:id → ver, gerar (Face ID) e revogar o token.
// Staging (ENVIRONMENT=staging):
//   cron "0 6 * * SUN" → rodarEspelhoSemanal: busca todos os lotes com o secret ESPELHO_TOKEN, junta, passa de novo pela
//        allowlist (sanitizarEspelho + validação campo a campo do dev-espelho.ts) e troca os dados da conta-espelho num batch só
//        (tudo ou nada). Grava a rodada {quando, ok|erro, código, contagens}. Duas falhas seguidas → push à conta-espelho.
//   GET /api/espelho/status → faixa "Espelho de <data>" (só para a conta-espelho). GET /api/push/aviso → o service worker
//        escolhe o texto do push sem carga (descanso ou aviso do espelho).
import {
  ESPELHO_EXPORT_PATH, ESPELHO_MAX_BYTES, ESPELHO_MAX_BYTES_LOTE, ESPELHO_MAX_LOTES, ESPELHO_LOTE_FORMATO, ESPELHO_TABELAS, ESPELHO_TOKEN_MS,
  avisarDonoDaFalha, avisoEspelho, codigoDoStatus, estadoTokenEspelho, falhasSeguidas, idDoTokenEspelho, juntarLotesEspelho, lotesDoEspelho, sanitizarEspelho,
} from "@ciclo/core";
import type { CodigoEspelho, Espelho, TabelaEspelho } from "@ciclo/core";
import type { AuthUser, Env } from "./env.ts";
import { HttpError, json } from "./http.ts";
import { sha256Hex, timingSafeEqualHex } from "./auth.ts";
import { espelhoAutorizado, exigirFaceId } from "./auth-conta.ts";
import { hitRateLimit } from "./db.ts";
import { apagar, espelhoLigado, idsDaConta, inserir } from "./dev-espelho.ts";
import { pushEnabled, sendPush } from "./push.ts";
import { subirVersao, versaoDaConta } from "./versao.ts";

type Handler = (req: Request, env: Env, p: Record<string, string>, u: AuthUser) => Promise<Response>;
const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
const DUMMY_HASH = "0".repeat(64);

/** Token do espelho na requisição (qualquer Bearer que comece com cesp_, bem formado ou não) ou null. */
export function bearerEspelho(req: Request): string | null {
  const m = /^Bearer\s+(cesp_\S*)\s*$/i.exec(req.headers.get("Authorization") ?? "");
  return m ? m[1] : null;
}

// ---------------- produção: export ----------------

/** SELECT de cada tabela da allowlist (as colunas que a allowlist usa; texto livre, nome e endereço nem são lidos, exceto o
 *  texto da comida, que vira "Alimento N" aqui mesmo). Tipado por TabelaEspelho: tabela nova no core sem SQL aqui não compila. */
const SQL: Record<TabelaEspelho, string> = {
  profile: "SELECT data, updated_at FROM profile WHERE user_id = ?1",
  gym: "SELECT id, equipment, busy_hours, kind, sort, created_at, deleted_at FROM gym WHERE user_id = ?1 ORDER BY sort, rowid",
  gym_weekday: "SELECT gym_id, weekday FROM gym_weekday WHERE user_id = ?1 ORDER BY weekday, rowid",
  day_plan: "SELECT date, gym_id, plan, source, created_at FROM day_plan WHERE user_id = ?1 ORDER BY date, rowid",
  session: "SELECT id, date, gym_id, plan, started_at, finished_at, closed_by, summary FROM session WHERE user_id = ?1 ORDER BY started_at, rowid",
  set_log: "SELECT session_id, exercise_id, muscle, set_no, kg, reps, segundos, rir, created_at FROM set_log WHERE user_id = ?1 ORDER BY created_at, rowid",
  exercise_skip: "SELECT session_id, exercise_id, reason, created_at FROM exercise_skip WHERE user_id = ?1 ORDER BY created_at, rowid",
  attendance: "SELECT date, status, source, updated_at FROM attendance WHERE user_id = ?1 ORDER BY date, rowid",
  checkin: "SELECT date, sleep_h, energy, soreness, stress, food, weight_kg, updated_at FROM checkin WHERE user_id = ?1 ORDER BY date, rowid",
  week_plan: "SELECT week_start, version, plan_json, source, created_at FROM week_plan WHERE user_id = ?1 ORDER BY week_start, version, rowid",
  day_override: "SELECT date, kind, opts, updated_at FROM day_override WHERE user_id = ?1 ORDER BY date, rowid",
  cardio_log: "SELECT id, date, type, minutes, intensity, distance_km, created_at FROM cardio_log WHERE user_id = ?1 ORDER BY date, created_at, rowid",
  checkout: "SELECT date, trained, cardio_json, water_ml, alcohol_yes, smoke, smoke_qty, caffeine_late, mood, sleep_ok, source, updated_at FROM checkout WHERE user_id = ?1 ORDER BY date, rowid",
  measurement: "SELECT date, arm_cm, waist_cm, shoulder_cm, updated_at FROM measurement WHERE user_id = ?1 ORDER BY date, rowid",
  food_log: "SELECT id, date, raw_text, meal, items, kcal, protein, kcal_est, protein_est, manual, source, confidence, created_at, lote, via, corrigido_at, bebida, bebida_ml, bebida_teor, bebida_estimada, bebida_diario FROM food_log WHERE user_id = ?1 ORDER BY created_at, rowid",
  diet_target_history: "SELECT id, date, kcal_before, kcal_after, adjust, tdee, trend_kg_week, code, created_at FROM diet_target_history WHERE user_id = ?1 ORDER BY date, created_at, rowid",
  meal_template: "SELECT id, meal, kcal, protein, created_at FROM meal_template WHERE user_id = ?1 ORDER BY created_at, rowid",
  pain: "SELECT id, region, intensity, created_at, resolved_at FROM pain WHERE user_id = ?1 ORDER BY created_at, rowid",
};

/** Espelho 2 da conta (só a allowlist, só este user_id), já sanitizado: o texto livre e a identidade não saem da produção. */
async function espelhoDaConta(env: Env, uid: string, agora: number): Promise<Espelho> {
  const res = await env.DB.batch(ESPELHO_TABELAS.map((t) => env.DB.prepare(SQL[t]).bind(uid)));
  const entrada: Record<string, unknown> = { formato: "ciclo-export-1" };
  ESPELHO_TABELAS.forEach((t, i) => { entrada[t] = t === "profile" ? res[i].results[0] ?? null : res[i].results; });
  const r = sanitizarEspelho(entrada, { agora, versaoApp: env.APP_VERSION });
  if (!r.ok) throw new HttpError(500, "erro interno");
  return r.espelho;
}

/** Token do espelho → conta. 401 = token desconhecido, errado, vencido ou revogado; 403 = conta sem espelho_autorizado. */
async function contaDoToken(env: Env, token: string, now: number): Promise<{ uid: string; tokenId: string }> {
  const id = idDoTokenEspelho(token);
  const got = await sha256Hex(token);
  const row = id ? await env.DB.prepare(`SELECT t.id, t.user_id, t.hash, t.expires_at, t.revoked_at, u.role, u.espelho_autorizado, u.deleted_at
    FROM espelho_token t JOIN user u ON u.id = t.user_id WHERE t.id = ?1`).bind(id)
    .first<{ id: string; user_id: string; hash: string; expires_at: number; revoked_at: number | null; role: string; espelho_autorizado: number; deleted_at: number | null }>() : null;
  const ok = timingSafeEqualHex(got, row?.hash ?? DUMMY_HASH); // sem linha, compara com um hash fictício (tempo igual)
  if (!row || !ok || row.deleted_at != null || estadoTokenEspelho({ expiresAt: row.expires_at, revokedAt: row.revoked_at }, now) !== "ativo")
    throw new HttpError(401, "não autorizado");
  if (row.role !== "user" || row.espelho_autorizado !== 1) throw new HttpError(403, "o espelho desta conta não está autorizado", "espelho_nao_autorizado");
  return { uid: row.user_id, tokenId: row.id };
}

/** GET /api/espelho/export?lote=n (só com o token do espelho; index.ts manda para cá qualquer método nesse caminho). */
export async function handleExportEspelho(req: Request, env: Env, now = Date.now()): Promise<Response> {
  try {
    const token = bearerEspelho(req);
    if (!token) throw new HttpError(401, "não autorizado");
    if (req.method !== "GET") throw new HttpError(403, "este token só lê o export do espelho", "escopo_espelho");
    const { uid, tokenId } = await contaDoToken(env, token, now);
    const wait = await hitRateLimit(env, uid, "write");
    if (wait) return json({ error: "muitas requisições; tente de novo em instantes" }, 429, { "Retry-After": String(wait) });
    const q = new URL(req.url).searchParams.get("lote");
    if (q != null && !/^\d{1,2}$/.test(q)) throw new HttpError(400, "lote inválido");
    const n = q == null ? 1 : Number(q);
    const versao = await versaoDaConta(env, uid); // lida ANTES dos dados: escrita no meio muda a versão e o staging recusa a cópia
    const lotes = lotesDoEspelho(await espelhoDaConta(env, uid, now), ESPELHO_MAX_BYTES_LOTE);
    if (n < 1 || n > lotes.length || lotes.length > ESPELHO_MAX_LOTES) throw new HttpError(400, "lote inválido");
    const lote = lotes[n - 1];
    const contagens = Object.fromEntries(ESPELHO_TABELAS.map((t) => [t, t === "profile" ? (lote.profile ? 1 : 0) : lote[t].length]));
    await env.DB.batch([
      env.DB.prepare("INSERT INTO espelho_uso (user_id, token_id, at, lote, de, contagens) VALUES (?1, ?2, ?3, ?4, ?5, ?6)").bind(uid, tokenId, now, n, lotes.length, JSON.stringify(contagens)),
      env.DB.prepare("UPDATE espelho_token SET last_used_at = ?3 WHERE id = ?1 AND user_id = ?2").bind(tokenId, uid, now),
    ]);
    return json({ formato: ESPELHO_LOTE_FORMATO, lote: n, de: lotes.length, versao, espelho: lote });
  } catch (e) {
    if (e instanceof HttpError) return json(e.code ? { error: e.message, code: e.code } : { error: e.message }, e.status);
    console.error("espelho-export", e instanceof Error ? e.name : "erro"); // nada de mensagem do banco
    return json({ error: "erro interno" }, 500);
  }
}

// ---------------- rotas da conta (token) e do staging (faixa, push) ----------------

const AVISO_PUSH_MS = 15 * 60_000;

export function registerEspelhoSemanal(on: (m: string, p: string, h: Handler) => void) {
  on("GET", "/api/account/espelho-token", async (_req, env, _p, u) => {
    const now = Date.now();
    const [t, us] = await env.DB.batch([
      env.DB.prepare("SELECT id, created_at, expires_at, revoked_at, last_used_at FROM espelho_token WHERE user_id = ?1 ORDER BY created_at DESC, rowid DESC LIMIT 5").bind(u.id),
      env.DB.prepare("SELECT at, lote, de FROM espelho_uso WHERE user_id = ?1 ORDER BY at DESC, id DESC LIMIT 5").bind(u.id),
    ]);
    const tokens = (t.results as { id: string; created_at: number; expires_at: number; revoked_at: number | null; last_used_at: number | null }[]).map((r) => ({
      id: r.id, createdAt: r.created_at, expiresAt: r.expires_at, revokedAt: r.revoked_at, lastUsedAt: r.last_used_at,
      estado: estadoTokenEspelho({ expiresAt: r.expires_at, revokedAt: r.revoked_at }, now),
    }));
    return json({ autorizado: await espelhoAutorizado(env, u.id), tokens, usos: us.results });
  });

  on("POST", "/api/account/espelho-token", async (_req, env, _p, u) => {
    if (u.role !== "user") throw new HttpError(403, "a conta de administração não tem espelho", "conta_admin");
    if (!(await espelhoAutorizado(env, u.id))) throw new HttpError(403, "o espelho desta conta não foi autorizado pela conta de administração", "espelho_nao_autorizado");
    exigirFaceId(u);
    const now = Date.now(), id = hex(8), token = `cesp_${id}_${hex(32)}`;
    // um ativo por conta: gerar outro revoga o anterior no mesmo batch
    await env.DB.batch([
      env.DB.prepare("UPDATE espelho_token SET revoked_at = ?2 WHERE user_id = ?1 AND revoked_at IS NULL").bind(u.id, now),
      env.DB.prepare("INSERT INTO espelho_token (id, user_id, hash, created_at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(id, u.id, await sha256Hex(token), now, now + ESPELHO_TOKEN_MS),
    ]);
    return json({ id, token, createdAt: now, expiresAt: now + ESPELHO_TOKEN_MS, aviso: "copie agora: o token não aparece de novo" }, 201);
  });

  on("DELETE", "/api/account/espelho-token/:id", async (_req, env, p, u) => {
    const r = await env.DB.prepare("UPDATE espelho_token SET revoked_at = ?3 WHERE id = ?1 AND user_id = ?2 AND revoked_at IS NULL").bind(p.id, u.id, Date.now()).run();
    if (!r.meta.changes) throw new HttpError(404, "token não encontrado");
    return json({ ok: true });
  });

  // faixa "Espelho de <data>" (só no staging e só para a conta-espelho; fora do staging a rota não existe)
  on("GET", "/api/espelho/status", async (_req, env, _p, u) => {
    if (!espelhoLigado(env)) throw new HttpError(404, "rota não encontrada");
    if (!(await espelhoAutorizado(env, u.id))) return json({ espelho: null });
    const [ult, ok] = await env.DB.batch([
      env.DB.prepare("SELECT status FROM espelho_rodada ORDER BY id DESC LIMIT 10"),
      env.DB.prepare("SELECT MAX(at) AS at FROM espelho_rodada WHERE status = 'ok'"),
    ]);
    const ultimaOk = (ok.results[0] as { at: number | null } | undefined)?.at ?? null;
    return json({ espelho: true, ...avisoEspelho(ultimaOk, Date.now()), ultimaOk, falhas: falhasSeguidas(ult.results as { status: string }[]) });
  });

  // o push do Ciclo vai sem carga: o service worker pergunta qual texto mostrar (o padrão é o do descanso)
  on("GET", "/api/push/aviso", async (_req, env, _p, u) => {
    if (!espelhoLigado(env) || !(await espelhoAutorizado(env, u.id))) return json({ tipo: "descanso" });
    const r = await env.DB.prepare("SELECT 1 AS x FROM espelho_rodada WHERE avisado_at > ?1 LIMIT 1").bind(Date.now() - AVISO_PUSH_MS).first();
    return json({ tipo: r ? "espelho" : "descanso" });
  });
}

// ---------------- staging: cron ----------------

class Falha extends Error { codigo: CodigoEspelho; constructor(c: CodigoEspelho) { super(c); this.codigo = c; } }

/** Origem https da produção (sem caminho, usuário nem porta) ou null. */
function origemOk(v: string | undefined): string | null {
  try {
    const u = new URL((v ?? "").trim());
    return u.protocol === "https:" && !u.username && !u.password && !u.port && (u.pathname === "/" || u.pathname === "") && !u.search ? u.origin : null;
  } catch { return null; }
}

/** Contas de treino autorizadas no staging (a conta-espelho). Sem dado: só ids. */
async function contasEspelho(env: Env): Promise<string[]> {
  const { results } = await env.DB.prepare("SELECT id FROM user WHERE role = 'user' AND espelho_autorizado = 1 AND deleted_at IS NULL ORDER BY created_at LIMIT 2").all<{ id: string }>();
  return results.map((r) => r.id);
}

async function copiar(env: Env, agora: number): Promise<{ uid: string; contagens: Record<string, number>; gerado_em: string }> {
  const token = env.ESPELHO_TOKEN?.trim() ?? "", origem = origemOk(env.ESPELHO_ORIGEM);
  if (!idDoTokenEspelho(token) || !origem) throw new Falha("config");
  const contas = await contasEspelho(env);
  if (contas.length !== 1) throw new Falha("destino"); // nenhuma ou mais de uma conta-espelho: não adivinha
  const uid = contas[0];
  const lotes: unknown[] = [];
  for (let n = 1, de = 1; n <= de; n++) {
    let res: Response;
    try {
      res = await fetch(`${origem}${ESPELHO_EXPORT_PATH}?lote=${n}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }, redirect: "manual" });
    } catch { throw new Falha("rede"); }
    if (res.status !== 200) { await res.body?.cancel().catch(() => null); throw new Falha(codigoDoStatus(res.status)); }
    const txt = await res.text();
    if (txt.length > ESPELHO_MAX_BYTES + 64 * 1024) throw new Falha("formato");
    let j: unknown;
    try { j = JSON.parse(txt); } catch { throw new Falha("formato"); }
    if (n === 1) {
      const d = (j as { de?: unknown } | null)?.de;
      if (typeof d !== "number" || !Number.isInteger(d) || d < 1 || d > ESPELHO_MAX_LOTES) throw new Falha("lotes");
      de = d;
    }
    lotes.push(j);
  }
  const junto = juntarLotesEspelho(lotes);
  if (!junto.ok) throw new Falha("lotes");
  const r = sanitizarEspelho(junto.entrada); // o staging não confia na produção: a allowlist roda de novo aqui
  if (!r.ok) throw new Falha("formato");
  let st;
  try {
    // validação campo a campo (http.ts) e IDs derivados da conta-espelho, como no espelho manual
    st = [...apagar(env, uid), ...inserir(env, uid, await idsDaConta(uid, r.espelho), agora, r.espelho.profile?.updated_at ?? agora)];
  } catch { throw new Falha("formato"); }
  const contagens = r.relatorio.linhas;
  st.push(env.DB.prepare("INSERT INTO espelho_rodada (at, status, contagens, gerado_em) VALUES (?1, 'ok', ?2, ?3)").bind(agora, JSON.stringify(contagens), r.espelho.gerado_em));
  try { await env.DB.batch(st); } catch { throw new Falha("banco"); } // um batch = uma transação: tudo ou nada
  return { uid, contagens, gerado_em: r.espelho.gerado_em };
}

/** Cron de domingo no staging. Nunca lança; devolve "ok" ou o código da falha. Fora do staging não faz nada. */
export async function rodarEspelhoSemanal(env: Env, agora: number): Promise<"ok" | CodigoEspelho | "desligado"> {
  if (!espelhoLigado(env)) return "desligado";
  try {
    const { uid } = await copiar(env, agora);
    await subirVersao(env, uid); // o app aberto da conta-espelho recarrega
    return "ok";
  } catch (e) {
    const codigo: CodigoEspelho = e instanceof Falha ? e.codigo : "banco";
    if (!(e instanceof Falha)) console.error("espelho-cron", e instanceof Error ? e.name : "erro");
    try {
      const r = await env.DB.prepare("INSERT INTO espelho_rodada (at, status, codigo) VALUES (?1, 'erro', ?2)").bind(agora, codigo).run();
      await avisarSeFalhouDuasVezes(env, r.meta.last_row_id as number);
    } catch { console.error("espelho-cron", "registro"); }
    return codigo;
  }
}

/** Duas falhas seguidas → push (sem carga) para os aparelhos da conta-espelho; a rodada guarda quando avisou. */
async function avisarSeFalhouDuasVezes(env: Env, rodadaId: number) {
  const { results } = await env.DB.prepare("SELECT status FROM espelho_rodada ORDER BY id DESC LIMIT 5").all<{ status: string }>();
  if (!avisarDonoDaFalha(results) || !pushEnabled(env)) return;
  const contas = await contasEspelho(env);
  let enviados = 0;
  for (const uid of contas) {
    const subs = await env.DB.prepare("SELECT endpoint FROM push_subscription WHERE user_id = ?1 LIMIT 10").bind(uid).all<{ endpoint: string }>();
    for (const s of subs.results) { const st = await sendPush(env, s.endpoint); if (st >= 200 && st < 300) enviados++; }
  }
  if (enviados) await env.DB.prepare("UPDATE espelho_rodada SET avisado_at = ?2 WHERE id = ?1").bind(rodadaId, Date.now()).run();
}
