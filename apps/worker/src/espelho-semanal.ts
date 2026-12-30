// #216 Cópia semanal da conta de treino do dono para o staging. O staging PUXA e a produção só responde; o dado só existe em
// trânsito (TLS): nada de arquivo, Mac, R2 nem backup do banco. Regras puras em packages/core/src/espelho-semanal.ts.
//
// Produção:
//   GET /api/espelho/export?lote=n  → só com o token "espelho:ler" (Authorization: Bearer cesp_…). O token vale para UMA conta de
//        treino com espelho_autorizado (#234), só nesta rota (index.ts dá 403 em qualquer outra), é guardado como SHA-256, vence em
//        90 dias e é revogável em Conta. Responde o espelho 2 da #215 (mesma allowlist de tabelas e campos, identidade trocada),
//        em lotes de até 2 MB; cada uso grava {quando, lote, contagens}, nunca conteúdo. O SQL só lê as tabelas da allowlist,
//        sempre com o user_id do token: credenciais, convites, administração, mídia, exames, conversas e memória nem são lidos.
//        #272 O lote 1 lê a conta uma vez e devolve a `carga` assinada (nada é guardado); os seguintes leem só o que levam e
//        conferem o hash da página contra o da leitura do lote 1 (diferente → 409, a cópia recomeça).
//   GET/POST /api/account/espelho-token, DELETE /api/account/espelho-token/:id → ver, gerar (Face ID) e revogar o token.
// Staging (ENVIRONMENT=staging):
//   cron "0 6 * * SUN" → rodarEspelhoSemanal: busca todos os lotes com o secret ESPELHO_TOKEN, junta, passa de novo pela
//        allowlist (sanitizarEspelho + validação campo a campo do dev-espelho.ts) e troca os dados da conta-espelho num batch só
//        (tudo ou nada). Grava a rodada {quando, ok|erro, código, contagens}. Duas falhas seguidas → push à conta-espelho.
//   GET /api/espelho/status → faixa "Espelho de <data>" (só para a conta-espelho). GET /api/push/aviso → o service worker
//        escolhe o texto do push sem carga (descanso ou aviso do espelho).
import {
  b64urlDecode, b64urlEncode, leiturasDoLote, loteDoParcial, tabelasIntegras, trechosDosLotes, ESPELHO_CARGA_HEADER, ESPELHO_CARGA_RE,
  ESPELHO_EXPORT_PATH, ESPELHO_MAX_BYTES, ESPELHO_MAX_BYTES_LOTE, ESPELHO_MAX_LOTES, ESPELHO_LOTE_FORMATO, ESPELHO_SEMANAL_MAX_LINHAS, ESPELHO_TABELAS, ESPELHO_TOKEN_MS,
  avisarDonoDaFalha, avisoEspelho, ESPELHO_APAGA, ESPELHO_COPIA_VENCE_MS, codigoDaResposta, estadoTokenEspelho, falhasSeguidas, idDoTokenEspelho, juntarLotesEspelho, lotesDoEspelho, podeMarcarEspelho, sanitizarEspelho,
} from "@ciclo/core";
import type { CodigoEspelho, Espelho, LeiturasLote, TabelaEspelho, TrechoLote } from "@ciclo/core";
import type { AuthUser, Env } from "./env.ts";
import { HttpError, json } from "./http.ts";
import { carenciaDaLinha, colunasCarencia, erroCarencia, type LinhaCarencia } from "./conta-carencia.ts";
import { sha256Hex, timingSafeEqualHex } from "./auth.ts";
import { espelhoAutorizado, exigirFaceId } from "./auth-conta.ts";
import { hitRateLimit } from "./db.ts";
import { apagar, espelhoLigado, idsDaConta, inserir } from "./dev-espelho.ts";
import { pushEnabled, sendPush } from "./push.ts";
import { contaLiberada, erroRevisao } from "./conta-revisao.ts";
import { subirVersao } from "./versao.ts";
import { chaveIp, contarJanela, hmacHex } from "./limites.ts";

type Handler = (req: Request, env: Env, p: Record<string, string>, u: AuthUser) => Promise<Response>;
const hex = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join("");
const DUMMY_HASH = "0".repeat(64);
const DIA = 86_400_000;
/** Token e export só na produção: no staging, no túnel e no local as rotas não existem (404). */
export const espelhoProducao = (env: Env) => !env.ENVIRONMENT && env.DEV_NO_AUTH !== "1" && env.DEV_TUNNEL !== "1";
/** Pedidos ao export por origem (HMAC do IP), contados ANTES de olhar o token: 60/min cobre o cron (até 50 lotes). */
const JANELA_EXPORT = { max: 60, windowMs: 60_000 };
/** espelho_uso guarda 90 dias (o próprio uso apaga o mais velho). */
const USO_RETENCAO_MS = 90 * DIA;
/** #272 A carga do lote 1 vale 15 minutos (o cron puxa todos os lotes em seguida). */
const CARGA_PRAZO_MS = 15 * 60_000;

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
  // #270 sem a coluna name: o nome do alimento é texto livre (o core usa o do catálogo pela chave); a unidade é saneada no core
  food_item: "SELECT key, kcal, protein, carb, fat, units, source, uses, last_used_at, updated_at FROM food_item WHERE user_id = ?1 ORDER BY key",
  diet_target_history: "SELECT id, date, kcal_before, kcal_after, adjust, tdee, trend_kg_week, code, created_at FROM diet_target_history WHERE user_id = ?1 ORDER BY date, created_at, rowid",
  meal_template: "SELECT id, meal, kcal, protein, created_at FROM meal_template WHERE user_id = ?1 ORDER BY created_at, rowid",
  pain: "SELECT id, region, intensity, created_at, resolved_at FROM pain WHERE user_id = ?1 ORDER BY created_at, rowid",
};

/** #272 Sessões só como referência (séries e pulos): o bastante para o sanitizador dar os mesmos s1, s2… O plano que é um
 *  objeto vira "{}" (nem vem do banco); o que não é continua como está e a sessão é descartada, como na leitura completa. */
const SQL_SESSAO_IDS = "SELECT id, date, CASE WHEN json_type(CASE WHEN json_valid(plan) THEN plan END) = 'object' THEN '{}' ELSE plan END AS plan, started_at FROM session WHERE user_id = ?1 ORDER BY started_at, rowid";

/** Só o que foi pedido, só este user_id. Versão e dados no MESMO batch (uma transação = uma leitura consistente). */
async function lerConta(env: Env, uid: string, leituras: LeiturasLote): Promise<{ versao: number; entrada: Record<string, unknown> }> {
  const pedidas = Object.entries(leituras) as [TabelaEspelho, NonNullable<LeiturasLote[TabelaEspelho]>][];
  const res = await env.DB.batch([env.DB.prepare("SELECT versao FROM conta_versao WHERE user_id = ?1").bind(uid), ...pedidas.map(([t, l]) =>
    l === "tudo" ? env.DB.prepare(SQL[t]).bind(uid)
      : l === "ids" ? env.DB.prepare(SQL_SESSAO_IDS).bind(uid)
      : env.DB.prepare(`${SQL[t]} LIMIT ?2 OFFSET ?3`).bind(uid, l.limit, l.offset))]);
  const entrada: Record<string, unknown> = { formato: "ciclo-export-1" };
  pedidas.forEach(([t], i) => { entrada[t] = t === "profile" ? res[i + 1].results[0] ?? null : res[i + 1].results; });
  return { versao: (res[0].results[0] as { versao?: number } | undefined)?.versao ?? 0, entrada };
}

/** Espelho 2 do que foi lido (allowlist): o texto livre e a identidade não saem da produção. */
function sanitizar(env: Env, entrada: Record<string, unknown>, agora: number): Espelho {
  const r = sanitizarEspelho(entrada, { agora, versaoApp: env.APP_VERSION, maxLinhas: ESPELHO_SEMANAL_MAX_LINHAS });
  if (!r.ok) throw new HttpError(500, "erro interno");
  return r.espelho;
}

/** #272 O que o lote 1 leu, assinado para os lotes seguintes: versão, hora, impressão, contagens, tabelas sem descarte e, por
 *  lote, o hash e as faixas. Só números, nomes de tabela e hashes; vai e volta pelo cliente, nada é guardado no servidor. */
interface Carga { v: number; a: number; i: string; c: Espelho["contagens"]; o: TabelaEspelho[]; l: [hash: string, trechos: TrechoLote[]][] }
const te = new TextEncoder();
/** Assinatura presa à conta e ao token (falha fechado sem o segredo). */
function macCarga(env: Env, uid: string, tokenId: string, corpo: string) {
  if (!env.AUTH_PEPPER) throw new HttpError(503, "espelho indisponível: configuração do servidor incompleta", "config");
  return hmacHex(env.AUTH_PEPPER, JSON.stringify(["espelho-carga", uid, tokenId, corpo]));
}
async function selarCarga(env: Env, uid: string, tokenId: string, c: Carga) {
  const corpo = b64urlEncode(te.encode(JSON.stringify(c)));
  return `${corpo}.${await macCarga(env, uid, tokenId, corpo)}`;
}
/** Falha fechado: mal formada, assinatura errada ou lida no lote 1 há mais de 15 minutos. */
async function abrirCarga(env: Env, uid: string, tokenId: string, texto: string, agora: number): Promise<Carga> {
  const recusar = () => new HttpError(400, "lote fora de ordem: comece pelo lote 1", "lote");
  const [corpo, mac] = ESPELHO_CARGA_RE.test(texto) ? texto.split(".") : [];
  if (!corpo || !timingSafeEqualHex(mac, await macCarga(env, uid, tokenId, corpo))) throw recusar();
  const carga = JSON.parse(new TextDecoder().decode(b64urlDecode(corpo))) as Carga;
  if (!(agora - carga.a <= CARGA_PRAZO_MS)) throw recusar();
  return carga;
}

interface Pagina { lote: Espelho; de: number; versao: number; impressao: string; carga?: string }
/** Lote 1: a conta inteira, uma vez. A impressão (hash das páginas) vai em toda página. */
async function primeiroLote(env: Env, uid: string, tokenId: string, agora: number): Promise<Pagina> {
  const { versao, entrada } = await lerConta(env, uid, Object.fromEntries(ESPELHO_TABELAS.map((t) => [t, "tudo"])));
  const espelho = sanitizar(env, entrada, agora);
  const lotes = lotesDoEspelho(espelho, ESPELHO_MAX_BYTES_LOTE);
  if (lotes.length > ESPELHO_MAX_LOTES) throw new HttpError(400, "lote inválido");
  const hashes: string[] = [];
  for (const l of lotes) hashes.push(await sha256Hex(JSON.stringify(l)));
  const impressao = await sha256Hex(hashes.join());
  const pagina = { lote: lotes[0], de: lotes.length, versao, impressao };
  if (lotes.length === 1) return pagina;
  const trechos = trechosDosLotes(lotes);
  const carga = await selarCarga(env, uid, tokenId, { v: versao, a: agora, i: impressao, c: espelho.contagens, o: tabelasIntegras(entrada, espelho), l: hashes.slice(1).map((h, i) => [h, trechos[i + 1]]) });
  return { ...pagina, carga };
}
/** Lote 2 em diante: lê só o que o lote leva. A página tem de sair igual à calculada no lote 1; qualquer mudança nela ou na
 *  versão da conta (até sem subir a versão, como o cron apagando a lixeira) → 409. */
async function loteSeguinte(env: Env, uid: string, carga: Carga, n: number): Promise<Pagina> {
  const item = carga.l[n - 2];
  if (!item) throw new HttpError(400, "lote inválido");
  const [hash, trechos] = item, leituras = leiturasDoLote(trechos, carga.o);
  const { versao, entrada } = await lerConta(env, uid, leituras);
  const lote = versao === carga.v ? loteDoParcial(sanitizar(env, entrada, carga.a), trechos, leituras, carga.c) : null;
  if (!lote || (await sha256Hex(JSON.stringify(lote))) !== hash) throw new HttpError(409, "a conta mudou durante a cópia: comece pelo lote 1", "lote");
  return { lote, de: carga.l.length + 1, versao, impressao: carga.i };
}

/** Token do espelho → conta. 401 = token desconhecido, errado, vencido ou revogado; 403 = conta sem espelho_autorizado. */
async function contaDoToken(env: Env, token: string, now: number): Promise<{ uid: string; tokenId: string }> {
  const id = idDoTokenEspelho(token);
  const got = await sha256Hex(token);
  const row = id ? await env.DB.prepare(`SELECT t.id, t.user_id, t.hash, t.expires_at, t.revoked_at, u.role, u.espelho_autorizado, u.email, u.deleted_at, u.em_revisao, ${colunasCarencia("u.id")}
    FROM espelho_token t JOIN user u ON u.id = t.user_id WHERE t.id = ?1`).bind(id)
    .first<{ id: string; user_id: string; hash: string; expires_at: number; revoked_at: number | null; role: string; espelho_autorizado: number; email: string; deleted_at: number | null; em_revisao: number } & LinhaCarencia>() : null;
  // #618 conta apagada: o hash do token dela fica 30 dias, para o staging saber que é para apagar a cópia (token trocado é 401)
  if (!row && id && await env.DB.prepare("SELECT 1 FROM espelho_token_apagado WHERE hash = ?1").bind(got).first())
    throw new HttpError(410, "a conta deste token não existe mais", "espelho_conta_apagada");
  const ok = timingSafeEqualHex(got, row?.hash ?? DUMMY_HASH); // sem linha, compara com um hash fictício (tempo igual)
  if (!row || !ok || row.deleted_at != null || estadoTokenEspelho({ expiresAt: row.expires_at, revokedAt: row.revoked_at }, now) !== "ativo")
    throw new HttpError(401, "não autorizado");
  const bloqueio = carenciaDaLinha(row);
  if (bloqueio) throw erroCarencia(bloqueio); // #617 a cópia também é uso: nada sai de conta em exclusão
  if (row.em_revisao) throw erroRevisao(); // #565 nada sai da conta em revisão a não ser o export da própria pessoa
  if (row.role !== "user" || row.espelho_autorizado !== 1 || !podeMarcarEspelho(row.email, env.OWNER_EMAIL)) throw new HttpError(403, "o espelho desta conta não está autorizado", "espelho_nao_autorizado");
  return { uid: row.user_id, tokenId: row.id };
}

/** GET /api/espelho/export?lote=n (só com o token do espelho; index.ts manda para cá qualquer método nesse caminho). */
export async function handleExportEspelho(req: Request, env: Env, now = Date.now()): Promise<Response> {
  try {
    if (!espelhoProducao(env)) throw new HttpError(404, "rota não encontrada"); // só a produção responde
    // limite por origem antes de olhar o token (token inválido repetido também conta)
    // sem CF-Connecting-IP (subrequest entre Workers pode não trazer), um balde comum: nunca libera sem contar
    const origem = req.headers.get("CF-Connecting-IP") ? await chaveIp(env, req) : "sem-ip";
    const espera = await contarJanela(env, `esp:${origem}`, JANELA_EXPORT, now);
    if (espera) return json({ error: "muitas requisições; tente de novo em instantes" }, 429, { "Retry-After": String(espera) });
    const token = bearerEspelho(req);
    if (!token) throw new HttpError(401, "não autorizado");
    if (req.method !== "GET") throw new HttpError(403, "este token só lê o export do espelho", "escopo_espelho");
    const { uid, tokenId } = await contaDoToken(env, token, now);
    const wait = await hitRateLimit(env, uid, "write");
    if (wait) return json({ error: "muitas requisições; tente de novo em instantes" }, 429, { "Retry-After": String(wait) });
    const q = new URL(req.url).searchParams.get("lote");
    if (q != null && !/^\d{1,2}$/.test(q)) throw new HttpError(400, "lote inválido");
    const n = q == null ? 1 : Number(q);
    if (n < 1) throw new HttpError(400, "lote inválido");
    const { lote, de, versao, impressao, carga } = n === 1 ? await primeiroLote(env, uid, tokenId, now)
      : await loteSeguinte(env, uid, await abrirCarga(env, uid, tokenId, req.headers.get(ESPELHO_CARGA_HEADER) ?? "", now), n);
    const contagens = Object.fromEntries(ESPELHO_TABELAS.map((t) => [t, t === "profile" ? (lote.profile ? 1 : 0) : lote[t].length]));
    await env.DB.batch([
      env.DB.prepare("INSERT INTO espelho_uso (user_id, token_id, at, lote, de, contagens) VALUES (?1, ?2, ?3, ?4, ?5, ?6)").bind(uid, tokenId, now, n, de, JSON.stringify(contagens)),
      env.DB.prepare("UPDATE espelho_token SET last_used_at = ?3 WHERE id = ?1 AND user_id = ?2").bind(tokenId, uid, now),
      env.DB.prepare("DELETE FROM espelho_uso WHERE user_id = ?1 AND at < ?2").bind(uid, now - USO_RETENCAO_MS),
    ]);
    return json({ formato: ESPELHO_LOTE_FORMATO, lote: n, de, versao, impressao, espelho: lote, ...(carga ? { carga } : {}) });
  } catch (e) {
    if (e instanceof HttpError) return json(e.code ? { error: e.message, code: e.code } : { error: e.message }, e.status);
    console.error("espelho-export", e instanceof Error ? e.name : "erro"); // nada de mensagem do banco
    return json({ error: "erro interno" }, 500);
  }
}

// ---------------- rotas da conta (token) e do staging (faixa, push) ----------------

/** Aviso pendente vale 1 dia (push que nunca chegou não fica para sempre trocando o texto do descanso). */
const AVISO_PUSH_MS = DIA;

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
    return json({ autorizado: espelhoProducao(env) && (await espelhoAutorizado(env, u.id)), tokens, usos: us.results });
  });

  on("POST", "/api/account/espelho-token", async (_req, env, _p, u) => {
    if (!espelhoProducao(env)) throw new HttpError(404, "rota não encontrada"); // o token é da produção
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
      env.DB.prepare("SELECT ok_at AS at FROM espelho_conta WHERE user_id = ?1").bind(u.id), // a cópia DESTA conta
    ]);
    const ultimaOk = (ok.results[0] as { at: number | null } | undefined)?.at ?? null;
    return json({ espelho: true, ...avisoEspelho(ultimaOk, Date.now()), ultimaOk, falhas: falhasSeguidas(ult.results as { status: string }[]) });
  });

  // o push do Ciclo vai sem carga: o service worker pergunta qual texto mostrar (o padrão é o do descanso). O aviso do espelho é
  // marcado na conta ANTES do push e consumido aqui, uma vez (o próximo push da mesma conta volta a ser o descanso).
  on("POST", "/api/push/aviso", async (_req, env, _p, u) => {
    if (!espelhoLigado(env)) return json({ tipo: "descanso" });
    const [r] = await env.DB.batch([
      env.DB.prepare("SELECT aviso_em FROM espelho_conta WHERE user_id = ?1 AND aviso_em > ?2").bind(u.id, Date.now() - AVISO_PUSH_MS),
      env.DB.prepare("UPDATE espelho_conta SET aviso_em = NULL WHERE user_id = ?1").bind(u.id),
    ]);
    return json({ tipo: r.results.length ? "espelho" : "descanso" });
  });
}

// ---------------- staging: cron ----------------

/** Guardas do batch: json() de um texto que não é JSON dá erro no SQLite e desfaz a transação inteira. */
const GUARDA_DESTINO = "destino-mudou", GUARDA_CONTAGEM = "contagem-errada";
/** Teto do corpo de cada lote (2 MB do lote + folga). */
const TETO_LOTE = ESPELHO_MAX_BYTES + 64 * 1024;
/** Corpo da resposta com teto em bytes: Content-Length acima do teto nem é lido; sem ele, a leitura em stream para no teto. */
async function lerComTeto(res: Response, teto: number): Promise<string> {
  const cl = Number(res.headers.get("Content-Length") ?? "");
  if (Number.isFinite(cl) && cl > teto) { await res.body?.cancel().catch(() => null); throw new Falha("formato"); }
  if (!res.body) return "";
  const rd = res.body.getReader(), partes: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    n += value.byteLength;
    if (n > teto) { await rd.cancel().catch(() => null); throw new Falha("formato"); }
    partes.push(value);
  }
  const tudo = new Uint8Array(n);
  let o = 0;
  for (const p of partes) { tudo.set(p, o); o += p.byteLength; }
  return new TextDecoder().decode(tudo); // texto inválido cai no JSON.parse (formato)
}

class Falha extends Error { codigo: CodigoEspelho; constructor(c: CodigoEspelho) { super(c); this.codigo = c; } }

/** Origem https da produção (sem caminho, usuário nem porta) ou null. */
function origemOk(v: string | undefined): string | null {
  try {
    const u = new URL((v ?? "").trim());
    return u.protocol === "https:" && !u.username && !u.password && !u.port && (u.pathname === "/" || u.pathname === "") && !u.search ? u.origin : null;
  } catch { return null; }
}

/** A marca vale só na conta do dono do app (também a antiga); sem `OWNER_EMAIL`, em nenhuma. O parâmetro é `emailDoDono(env)`. */
const DO_DONO = (n: number) => `lower(trim(email)) = ?${n}`;
const emailDoDono = (env: Env) => (env.OWNER_EMAIL ?? "").trim().toLowerCase();

/** Contas de treino autorizadas no staging (a conta-espelho). Sem dado: só ids. */
async function contasEspelho(env: Env): Promise<string[]> {
  const { results } = await env.DB.prepare("SELECT id FROM user WHERE role = 'user' AND espelho_autorizado = 1 AND deleted_at IS NULL AND " + DO_DONO(1) + " AND " + contaLiberada("user.id") + " ORDER BY created_at LIMIT 2").bind(emailDoDono(env)).all<{ id: string }>();
  return results.map((r) => r.id);
}

async function copiar(env: Env, agora: number): Promise<{ uid: string; contagens: Record<string, number>; gerado_em: string }> {
  const token = env.ESPELHO_TOKEN?.trim() ?? "", origem = origemOk(env.ESPELHO_ORIGEM);
  if (!idDoTokenEspelho(token) || !origem) throw new Falha("config");
  const contas = await contasEspelho(env);
  if (contas.length !== 1) throw new Falha("destino"); // nenhuma ou mais de uma conta-espelho: não adivinha
  const uid = contas[0];
  const lotes: unknown[] = [];
  let carga: Record<string, string> = {}; // #272 devolvida no lote 1; a produção antiga não manda (e ignora o cabeçalho)
  for (let n = 1, de = 1; n <= de; n++) {
    let res: Response;
    try {
      res = await fetch(`${origem}${ESPELHO_EXPORT_PATH}?lote=${n}`, { headers: { Authorization: `Bearer ${token}`, Accept: "application/json", ...carga }, redirect: "manual" });
    } catch { throw new Falha("rede"); }
    if (res.status !== 200) {
      if (res.status === 409 && n > 1) { await res.body?.cancel().catch(() => null); throw new Falha("lotes"); } // #272 a carga mudou no meio
      // #618 só "conta apagada" e "não autorizada" apagam a cópia: o código vem no corpo, e sem ele vale só o status
      let code: string | undefined;
      if (res.status === 410 || res.status === 403) code = await lerComTeto(res, 4096).then((t) => (JSON.parse(t) as { code?: string }).code).catch(() => undefined);
      else await res.body?.cancel().catch(() => null);
      throw new Falha(codigoDaResposta(res.status, code));
    }
    const txt = await lerComTeto(res, TETO_LOTE);
    let j: unknown;
    try { j = JSON.parse(txt); } catch { throw new Falha("formato"); }
    if (n === 1) {
      const d = (j as { de?: unknown } | null)?.de;
      if (typeof d !== "number" || !Number.isInteger(d) || d < 1 || d > ESPELHO_MAX_LOTES) throw new Falha("lotes");
      de = d;
      const c = (j as { carga?: unknown }).carga;
      if (typeof c === "string" && ESPELHO_CARGA_RE.test(c)) carga = { [ESPELHO_CARGA_HEADER]: c };
    }
    lotes.push(j);
  }
  const junto = juntarLotesEspelho(lotes);
  if (!junto.ok) throw new Falha("lotes");
  const r = sanitizarEspelho(junto.entrada, { maxLinhas: ESPELHO_SEMANAL_MAX_LINHAS }); // o staging não confia na produção: a allowlist roda de novo aqui
  if (!r.ok) throw new Falha("formato");
  // nada some no caminho: o que passou pela allowlist aqui é exatamente o que a produção declarou
  if (ESPELHO_TABELAS.some((t) => r.relatorio.linhas[t] !== junto.contagens[t])) throw new Falha("lotes");
  let st;
  try {
    // validação campo a campo (http.ts) e IDs derivados da conta-espelho, como no espelho manual
    st = [...apagar(env, uid), ...inserir(env, uid, await idsDaConta(uid, r.espelho), agora, r.espelho.profile?.updated_at ?? agora)];
  } catch { throw new Falha("formato"); }
  const contagens = r.relatorio.linhas;
  // 1º do batch: a conta ainda é a conta-espelho única? (o download leva tempo; desligada no meio → erro e nada é gravado)
  st.unshift(env.DB.prepare(`SELECT CASE WHEN (SELECT COUNT(*) FROM user WHERE role = 'user' AND espelho_autorizado = 1 AND deleted_at IS NULL AND ${DO_DONO(2)}) = 1
    AND EXISTS (SELECT 1 FROM user WHERE id = ?1 AND role = 'user' AND espelho_autorizado = 1 AND deleted_at IS NULL AND ${DO_DONO(2)} AND ${contaLiberada("?1")}) THEN 1 ELSE json('${GUARDA_DESTINO}') END AS ok`).bind(uid, emailDoDono(env)));
  // no fim do batch: o banco ficou com exatamente as linhas contadas (senão, rollback); nomes de tabela são constantes do código
  for (const t of ESPELHO_TABELAS) st.push(env.DB.prepare(`SELECT CASE WHEN (SELECT COUNT(*) FROM ${t} WHERE user_id = ?1) = ?2 THEN 1 ELSE json('${GUARDA_CONTAGEM}') END AS ok`).bind(uid, contagens[t]));
  st.push(env.DB.prepare("INSERT INTO espelho_rodada (at, status, contagens, gerado_em) VALUES (?1, 'ok', ?2, ?3)").bind(agora, JSON.stringify(contagens), r.espelho.gerado_em));
  st.push(env.DB.prepare(`INSERT INTO espelho_conta (user_id, ok_at, gerado_em) VALUES (?1, ?2, ?3)
    ON CONFLICT(user_id) DO UPDATE SET ok_at = ?2, gerado_em = ?3`).bind(uid, agora, r.espelho.gerado_em));
  try { await env.DB.batch(st); } catch {
    // um batch = uma transação: tudo ou nada. Destino que mudou no meio tem código próprio.
    const agoraContas = await contasEspelho(env).catch(() => [] as string[]);
    throw new Falha(agoraContas.length === 1 && agoraContas[0] === uid ? "banco" : "destino");
  }
  return { uid, contagens, gerado_em: r.espelho.gerado_em };
}

/** #618 Apaga do staging a cópia recebida: todas (a produção mandou) ou só as sem rodada `ok` há 14 dias (docs/18 §6.2). */
export async function apagarCopiasDoEspelho(env: Env, agora: number, todas = false) {
  if (!espelhoLigado(env)) return;
  const { results } = await env.DB.prepare("SELECT user_id, ok_at FROM espelho_conta WHERE ok_at IS NOT NULL AND (?1 OR ok_at <= ?2)")
    .bind(todas ? 1 : 0, agora - ESPELHO_COPIA_VENCE_MS).all<{ user_id: string; ok_at: number }>();
  for (const { user_id, ok_at } of results) {
    // 1º do lote: a cópia ainda é a que foi escolhida? Uma rodada que terminou no meio troca o `ok_at`, e nada é apagado
    const mesma = env.DB.prepare(`SELECT CASE WHEN EXISTS (SELECT 1 FROM espelho_conta WHERE user_id = ?1 AND ok_at = ?2) THEN 1 ELSE json('${GUARDA_DESTINO}') END AS ok`).bind(user_id, ok_at);
    // `todas` = a produção mandou: a cópia não deveria existir, tenha ela mudado ou não
    try {
      await env.DB.batch([...(todas ? [] : [mesma]), ...apagar(env, user_id), env.DB.prepare("UPDATE espelho_conta SET ok_at = NULL, gerado_em = NULL WHERE user_id = ?1").bind(user_id)]);
    } catch (e) {
      if (todas || await env.DB.prepare("SELECT 1 AS x FROM espelho_conta WHERE user_id = ?1 AND ok_at = ?2").bind(user_id, ok_at).first()) throw e; // erro de verdade
      continue;
    }
    await subirVersao(env, user_id);
  }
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
      await apagarCopiasDoEspelho(env, agora, ESPELHO_APAGA.includes(codigo)); // depois do registro; o cron horário repete o dos 14 dias
    } catch { console.error("espelho-cron", "registro"); }
    return codigo;
  }
}

/** Duas falhas seguidas → push (sem carga) para os aparelhos da conta-espelho ÚNICA (com 0 ou 2+ contas, nada). O aviso é
 *  marcado na conta antes de enviar (o service worker lê e consome em POST /api/push/aviso); a rodada guarda quando avisou. */
async function avisarSeFalhouDuasVezes(env: Env, rodadaId: number) {
  const { results } = await env.DB.prepare("SELECT status FROM espelho_rodada ORDER BY id DESC LIMIT 5").all<{ status: string }>();
  if (!avisarDonoDaFalha(results) || !pushEnabled(env)) return;
  const contas = await contasEspelho(env);
  if (contas.length !== 1) return;
  const uid = contas[0], now = Date.now();
  const subs = await env.DB.prepare(`SELECT endpoint FROM push_subscription WHERE user_id = ?1 AND ${contaLiberada("?1")} LIMIT 10`).bind(uid).all<{ endpoint: string }>();
  if (!subs.results.length) return;
  await env.DB.prepare("INSERT INTO espelho_conta (user_id, aviso_em) VALUES (?1, ?2) ON CONFLICT(user_id) DO UPDATE SET aviso_em = ?2").bind(uid, now).run();
  let enviados = 0;
  for (const s of subs.results) { const st = await sendPush(env, s.endpoint); if (st >= 200 && st < 300) enviados++; }
  if (enviados) await env.DB.prepare("UPDATE espelho_rodada SET avisado_at = ?2 WHERE id = ?1").bind(rodadaId, now).run();
}
