// #56 Proteção contra abuso e custo: contadores no D1 (janela fixa), bloqueio por falhas, Turnstile e cotas.
// Regras puras em packages/core/src/limites.ts. Aqui só SQL (sempre com bind) e a chamada ao siteverify.
// Por que D1 e não o binding `ratelimits`: ele só aceita janelas de 10 s ou 60 s e é aproximado por local; os limites
// por hora, o bloqueio de 15 min e os testes determinísticos pedem um contador exato.
import {
  AUTH_BLOQUEIO, AUTH_GLOBAL, COTA_MSG, CONTA_R2_MAX_BYTES, ESCRITAS_TRAVA, ESPERA_ALVO, R2_BYTES_TRAVA, bloqueioRestante, cabeNaConta, cotasDaConta, diaUtc, esperaAlvoMs, esperaJanela,
  esperaPorAlvo, globalAuth, grupoIp, inicioJanela, nivelGlobal, precisaTurnstile,
} from "@ciclo/core";
import type { Falhas, Janela, NivelCota } from "@ciclo/core";
import type { Env } from "./env.ts";
import { HttpError } from "./http.ts";
import { webauthnWhere } from "./ambiente.ts";
import { sha256Hex } from "./auth.ts";
import { semCorteSql } from "./categoria-corte.ts";

const te = new TextEncoder();
const hex = (u8: Uint8Array) => [...u8].map((b) => b.toString(16).padStart(2, "0")).join("");

const LOCAIS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const NAO_PROD = new Set(["development", "local", "test"]);
/** Produção = `ENVIRONMENT` ausente ou de produção (staging conta como produção), fora do túnel de dev e de localhost. */
export const ehProducao = (env: Env, req: Request) =>
  !NAO_PROD.has(env.ENVIRONMENT ?? "") && env.DEV_TUNNEL !== "1" && !LOCAIS.has(new URL(req.url).hostname);
/** Pepper do HMAC do IP: em produção, só o secret AUTH_PEPPER (sem ele, falha fechado); local/teste usa um fixo. */
function pepperOf(env: Env, req: Request) {
  if (env.AUTH_PEPPER) return env.AUTH_PEPPER;
  if (ehProducao(env, req)) throw new HttpError(503, "login indisponível: configuração do servidor incompleta", "config");
  return "ciclo-auth-dev";
}
export async function hmacHex(key: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", te.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC", k, te.encode(msg))));
}
export const ipDe = (req: Request) => req.headers.get("CF-Connecting-IP") ?? "local";
/** Chave da origem: HMAC do IP (IPv6 agrupado pelo /64), nunca o IP puro nem um hash adivinhável.
 *  Em produção, sem CF-Connecting-IP válido a requisição é recusada (não existe "origem desconhecida" compartilhada). */
export async function chaveIp(env: Env, req: Request) {
  const pepper = pepperOf(env, req);
  const g = grupoIp(req.headers.get("CF-Connecting-IP") ?? "");
  if (!g && ehProducao(env, req)) throw new HttpError(400, "origem desconhecida");
  return (await hmacHex(pepper, g ?? "local")).slice(0, 32);
}

/** Conta +1 na chave (tabela auth_rate_limit, janela fixa) e devolve os segundos de espera (0 = pode). */
export async function contarJanela(env: Env, key: string, j: Janela, now = Date.now()): Promise<number> {
  const w = inicioJanela(now, j.windowMs);
  const r = await env.DB.prepare(`INSERT INTO auth_rate_limit (key, window_start, count) VALUES (?1, ?2, 1)
    ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window_start = ?2 THEN count + 1 ELSE 1 END, window_start = ?2 RETURNING count`)
    .bind(key, w).first<{ count: number }>();
  return esperaJanela(r?.count ?? 0, j, now);
}
/** #774 Cotas por dia e por conta (janela desde a meia-noite UTC). Cota do dia nova entra aqui e usa `contarCotaDoDia`: a limpeza
 *  de hora em hora (`purgeAuth`) só poupa até o fim do dia as chaves desta lista. */
export const COTAS_DO_DIA = ["offc", "porcao", "cerebro"] as const;
/** Conta +1 na cota do dia da conta (a chave leva o hash do id, nunca o id) e devolve os segundos de espera. */
export async function contarCotaDoDia(env: Env, cota: (typeof COTAS_DO_DIA)[number], uid: string, max: number, now = Date.now()) {
  return contarJanela(env, `${cota}:${(await sha256Hex(`${cota}:${uid}`)).slice(0, 32)}`, { max, windowMs: 86_400_000 }, now);
}
/** Limite global de uma rota sensível: conta só FALHAS de verificação (todas as origens juntas). */
export const anotarFalhaGlobal = (env: Env, rota: keyof typeof AUTH_GLOBAL, now = Date.now()) => contarJanela(env, `g:${rota}`, AUTH_GLOBAL[rota], now);
/** Estado do limite global agora (sem contar): livre, só com Turnstile, ou fechado. */
export async function estadoGlobal(env: Env, rota: keyof typeof AUTH_GLOBAL, now = Date.now()) {
  const j = AUTH_GLOBAL[rota];
  const r = await env.DB.prepare("SELECT count FROM auth_rate_limit WHERE key = ?1 AND window_start = ?2").bind(`g:${rota}`, inicioJanela(now, j.windowMs)).first<{ count: number }>();
  const estado = globalAuth(r?.count ?? 0, j);
  return { estado, espera: Math.max(1, Math.ceil((inicioJanela(now, j.windowMs) + j.windowMs - now) / 1000)) };
}

// ---- falhas seguidas (bloqueio de 15 min e Turnstile) ----
export async function lerFalhas(env: Env, key: string): Promise<Falhas | null> {
  return env.DB.prepare("SELECT falhas, ate, updated_at AS em FROM auth_falhas WHERE key = ?1").bind(key).first<Falhas>();
}
/** +1 falha num upsert atômico (mesma regra de `registrarFalha` do core): decai após 15 min sem falha ou bloqueio vencido;
 *  na 10ª, bloqueia por 15 min e recomeça. Sem ler-e-gravar: requisições simultâneas não se perdem. */
export async function anotarFalha(env: Env, key: string, now = Date.now()) {
  const n = "(CASE WHEN (ate IS NOT NULL AND ate <= ?2) OR updated_at <= ?2 - ?3 THEN 1 ELSE falhas + 1 END)";
  await env.DB.prepare(`INSERT INTO auth_falhas (key, falhas, ate, updated_at) VALUES (?1, 1, NULL, ?2)
    ON CONFLICT(key) DO UPDATE SET falhas = CASE WHEN ${n} >= ?4 THEN 0 ELSE ${n} END,
      ate = CASE WHEN ${n} >= ?4 THEN ?2 + ?5 ELSE NULL END, updated_at = ?2`)
    .bind(key, now, AUTH_BLOQUEIO.decaiMs, AUTH_BLOQUEIO.falhas, AUTH_BLOQUEIO.ms).run();
}
export { bloqueioRestante, precisaTurnstile };

// ---- #172 espera por alvo (conta ou convite), na mesma auth_falhas: `ate` = fim da espera, `updated_at` = última falha ----
/** Chave do alvo: `alvo:` + HMAC (AUTH_PEPPER) do tipo e do id (hash do código de recuperação ou do convite). Nunca e-mail ou código puro. */
export async function chaveAlvo(env: Env, req: Request, tipo: "codigo" | "convite", id: string) {
  return "alvo:" + (await hmacHex(pepperOf(env, req), `${tipo}:${id}`)).slice(0, 32);
}
/** Segundos de espera do alvo agora (0 = livre). */
export async function esperaDoAlvo(env: Env, key: string, now = Date.now()) {
  const f = await lerFalhas(env, key);
  return f ? Math.ceil(esperaPorAlvo(f.falhas, f.em ?? null, now) / 1000) : 0;
}
/** +1 falha no alvo (upsert atômico; zera depois de 15 min sem falha) e grava em `ate` o fim da espera desta falha.
 *  O `ate` só é escrito por quem fez a contagem mais alta: requisições simultâneas não encurtam a espera. */
export async function anotarFalhaAlvo(env: Env, key: string, now = Date.now()) {
  const r = await env.DB.prepare(`INSERT INTO auth_falhas (key, falhas, ate, updated_at) VALUES (?1, 1, NULL, ?2)
    ON CONFLICT(key) DO UPDATE SET falhas = CASE WHEN updated_at <= ?2 - ?3 THEN 1 ELSE falhas + 1 END, updated_at = ?2 RETURNING falhas`)
    .bind(key, now, ESPERA_ALVO.decaiMs).first<{ falhas: number }>();
  const n = r?.falhas ?? 1;
  await env.DB.prepare("UPDATE auth_falhas SET ate = ?2 WHERE key = ?1 AND falhas = ?3").bind(key, now + esperaAlvoMs(n), n).run();
}
/** 429 da espera do alvo: mesma mensagem e código do limite por IP (não diz que o alvo existe), com Retry-After. */
export class EsperaAlvo extends HttpError {
  espera: number;
  constructor(espera: number) { super(429, "muitas tentativas; espere um pouco", "limite"); this.espera = espera; }
}
/** Recusa enquanto o alvo está em espera. */
export async function exigirAlvoLivre(env: Env, key: string, now = Date.now()) {
  const s = await esperaDoAlvo(env, key, now);
  if (s) throw new EsperaAlvo(s);
}
/** Sucesso no alvo: a espera zera. */
export const zerarAlvo = (env: Env, key: string) => env.DB.prepare("DELETE FROM auth_falhas WHERE key = ?1").bind(key).run();

// ---- Turnstile (opcional: sem TURNSTILE_SECRET fica desligado, como no dev local e nos testes) ----
export const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
export const turnstileLigado = (env: Env) => !!env.TURNSTILE_SECRET && !!env.TURNSTILE_SITE_KEY;
export const TURNSTILE_ACTION = "auth";
/** Valida o token no servidor. Sem token, token inválido, já usado, de outro host ou outra ação, ou siteverify fora do ar → 403. */
export async function exigirTurnstile(env: Env, req: Request, token: unknown): Promise<void> {
  if (!turnstileLigado(env)) return;
  if (typeof token !== "string" || !token || token.length > 2048) throw new HttpError(403, "confirme que você não é um robô", "turnstile");
  let ok = false;
  try {
    const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET!, response: token, remoteip: ipDe(req) });
    const r = await fetch(SITEVERIFY, { method: "POST", body });
    const d = r.ok ? await r.json() as { success?: boolean; hostname?: string; action?: string } : null;
    ok = d?.success === true && d.hostname === webauthnWhere(req, env).rpId && (d.action == null || d.action === "" || d.action === TURNSTILE_ACTION);
  } catch { ok = false; }
  if (!ok) throw new HttpError(403, "a verificação contra robôs falhou; tente de novo", "turnstile");
}

// ---- cotas: conta (R2) e app inteiro (plano grátis) ----
/** #285/#350 Limites da trava (regra no core); reexportados para os testes do Worker. */
export { ESCRITAS_TRAVA, R2_BYTES_TRAVA };
/** `peso` escritas a mais no contador do dia (cota global; 1 por requisição comum). #377 a medição soma o peso real do lote. */
export const somarEscrita = (env: Env, now = Date.now(), peso = 1) =>
  env.DB.prepare("INSERT INTO uso_dia (dia, escritas) VALUES (?1, ?2) ON CONFLICT(dia) DO UPDATE SET escritas = escritas + ?2").bind(diaUtc(now), peso);

/** #350 Total de bytes no R2 (todas as contas) guardado numa linha fixa de `uso_dia` (sem coluna nem tabela nova): o upload
 *  soma no próprio batch e o cron de hora em hora refaz pela soma de `media` (apagar só corrige na hora seguinte: o erro é
 *  para mais, falha fechado). A chave fica depois de qualquer data ("r" > "2"), então a limpeza de dias velhos não a apaga. */
export const DIA_R2_TOTAL = "r2_total";
/** Bytes no R2 agora; `p` é o parâmetro (bind) que recebe `DIA_R2_TOTAL`. Sem a linha (antes do primeiro cron), cai na soma
 *  de `media`: o COALESCE do SQLite só avalia o segundo argumento quando o primeiro é nulo, então com a linha o SUM não roda. */
const r2Total = (p: string) => `COALESCE((SELECT r2_bytes FROM uso_dia WHERE dia = ${p}), (SELECT COALESCE(SUM(bytes), 0) FROM media))`;
/** Cron: refaz o total pela soma de `media` num só comando (atômico com uploads concorrentes). */
export const recontarR2Total = (env: Env) =>
  env.DB.prepare(`INSERT INTO uso_dia (dia, r2_bytes) SELECT ?1, COALESCE(SUM(bytes), 0) FROM media WHERE 1
    ON CONFLICT(dia) DO UPDATE SET r2_bytes = excluded.r2_bytes`).bind(DIA_R2_TOTAL);

/** #285 Reserva do upload, lida no mesmo batch (transação) que insere a mídia: as duas condições saem como colunas num SELECT
 *  logo antes do INSERT, que só entra se ambas valem. Assim o código do 429 vem do que a própria reserva recusou, sem releitura.
 *  ?1 conta, ?2 tamanho do envio, ?3 cota da conta (null = sem cota), ?4 dia, ?5 limite de escritas, ?6 limite de bytes,
 *  e o dia fixo do total do R2 no último parâmetro de cada comando (?7 na leitura, ?16 no INSERT). */
const CABE_NA_CONTA = "(?3 IS NULL OR (SELECT COALESCE(SUM(bytes), 0) FROM media WHERE user_id = ?1) + ?2 <= ?3)";
/** Mesma regra nas duas trilhas: depois deste envio, o app fica no máximo na trava (9.499 → 9.500; bytes + tamanho ≤ limite). */
const foraDaTrava = (pTotal: string) => `(COALESCE((SELECT escritas FROM uso_dia WHERE dia = ?4), 0) + 1 <= ?5 AND ${r2Total(pTotal)} + ?2 <= ?6)`;
export const lerReserva = (env: Env, uid: string, bytes: number, limite: number | null, now = Date.now()) =>
  env.DB.prepare(`SELECT ${CABE_NA_CONTA} AS cabe_conta, ${foraDaTrava("?7")} AS fora_trava`)
    .bind(uid, bytes, limite, diaUtc(now), ESCRITAS_TRAVA, R2_BYTES_TRAVA, DIA_R2_TOTAL);
/** INSERT da mídia condicionado às duas condições da reserva (mesmos parâmetros ?1–?6; ?7–?15 são os campos da mídia; ?16 o total). */
export const inserirMidiaReservada = (env: Env, uid: string, bytes: number, limite: number | null, now: number,
  m: { id: string; kind: string; key: string; mime: string; equipmentId: string | null; exerciseId: string | null; gymId: string | null; note: string | null; /** #646 quando o envio começou */ hora: number }) =>
  env.DB.prepare(`INSERT INTO media (user_id, id, kind, r2_key, mime, bytes, equipment_id, exercise_id, gym_id, note, created_at)
    SELECT ?1, ?7, ?8, ?9, ?10, ?2, ?11, ?12, ?13, ?14, ?15 WHERE ${CABE_NA_CONTA} AND ${foraDaTrava("?16")} AND ${semCorteSql("midia", 17)} RETURNING id`)
    .bind(uid, bytes, limite, diaUtc(now), ESCRITAS_TRAVA, R2_BYTES_TRAVA, m.id, m.kind, m.key, m.mime, m.equipmentId, m.exerciseId, m.gymId, m.note, now, DIA_R2_TOTAL, m.hora);
/** #285 No batch do upload, depois da inserção: +1 escrita só se a mídia desta conta entrou (atômico com ela). */
export const somarEscritaDoUpload = (env: Env, uid: string, mid: string, now = Date.now()) =>
  env.DB.prepare(`INSERT INTO uso_dia (dia, escritas) SELECT ?1, 1 FROM media WHERE user_id = ?2 AND id = ?3
    ON CONFLICT(dia) DO UPDATE SET escritas = escritas + 1`).bind(diaUtc(now), uid, mid);
/** #358 Apagou a mídia de vez (lixeira de 30 dias): os bytes dela saem do total na hora (não só quando o cron recontar). Rodar ANTES do DELETE. */
export const descontarBytesR2 = (env: Env, uid: string, mid: string) =>
  env.DB.prepare(`UPDATE uso_dia SET r2_bytes = MAX(0, r2_bytes - COALESCE((SELECT bytes FROM media WHERE user_id = ?2 AND id = ?3), 0))
    WHERE dia = ?1 AND EXISTS (SELECT 1 FROM media WHERE user_id = ?2 AND id = ?3)`).bind(DIA_R2_TOTAL, uid, mid);
/** No batch do upload: só soma se a inserção coube na cota (bytes do dia e, se já existe, o total guardado do R2). */
export const somarBytesR2 = (env: Env, uid: string, mid: string, now = Date.now()) => [
  env.DB.prepare(`INSERT INTO uso_dia (dia, r2_bytes) SELECT ?1, bytes FROM media WHERE user_id = ?2 AND id = ?3
    ON CONFLICT(dia) DO UPDATE SET r2_bytes = r2_bytes + excluded.r2_bytes`).bind(diaUtc(now), uid, mid),
  env.DB.prepare(`UPDATE uso_dia SET r2_bytes = r2_bytes + (SELECT bytes FROM media WHERE user_id = ?2 AND id = ?3)
    WHERE dia = ?1 AND EXISTS (SELECT 1 FROM media WHERE user_id = ?2 AND id = ?3)`).bind(DIA_R2_TOTAL, uid, mid),
];

/** #350 Reserva da transcrição antes de chamar o provedor: +1 escrita só se, depois dela, o app fica no máximo na trava
 *  (mesma regra do upload) e os bytes do R2 ainda não travaram. Um comando só: duas requisições na borda não passam juntas.
 *  Devolve o dia reservado (para devolver a vaga se o provedor falhar) ou recusa com 429 `cota_global`. */
export async function reservarTranscricao(env: Env, now = Date.now()): Promise<string> {
  const dia = diaUtc(now);
  const r = await env.DB.prepare(`INSERT INTO uso_dia (dia, escritas) SELECT ?1, 1
    WHERE COALESCE((SELECT escritas FROM uso_dia WHERE dia = ?1), 0) + 1 <= ?2 AND ${r2Total("?4")} < ?3
    ON CONFLICT(dia) DO UPDATE SET escritas = escritas + 1 RETURNING escritas`).bind(dia, ESCRITAS_TRAVA, R2_BYTES_TRAVA, DIA_R2_TOTAL).first();
  if (!r) throw new HttpError(429, COTA_MSG.global, "cota_global");
  return dia;
}
/** Provedor falhou: a vaga reservada volta. Se a devolução falhar, o contador fica 1 acima (erra para mais) e o erro segue. */
export async function devolverTranscricao(env: Env, dia: string) {
  try { await env.DB.prepare("UPDATE uso_dia SET escritas = escritas - 1 WHERE dia = ?1 AND escritas > 0").bind(dia).run(); }
  catch (e) { console.error("uso_dia", e instanceof Error ? e.name : "erro"); }
}

/** Uso global agora: escritas de hoje e bytes guardados no R2 (total guardado; só números). */
export async function usoGlobal(env: Env, now = Date.now()): Promise<{ pct: number; nivel: NivelCota }> {
  const r = await env.DB.prepare(`SELECT (SELECT COALESCE(escritas, 0) FROM uso_dia WHERE dia = ?1) AS escritas,
    ${r2Total("?2")} AS bytes`).bind(diaUtc(now), DIA_R2_TOTAL).first<{ escritas: number | null; bytes: number }>();
  return nivelGlobal({ escritasHoje: r?.escritas ?? 0, r2Bytes: r?.bytes ?? 0 });
}
/** A 95% do grátis, uploads e convites param (a leitura e o resto seguem). */
export async function exigirCotaGlobal(env: Env, now = Date.now()) {
  if ((await usoGlobal(env, now)).nivel === "trava") throw new HttpError(429, COTA_MSG.global, "cota_global");
}
/** Papel e fase da conta autenticada, inclusive de usuários do MCP. */
export async function lerCotasConta(env: Env, uid: string) {
  const conta = await env.DB.prepare(`SELECT u.role, f.cota_escritas_dia AS escritas, f.cota_r2_mb AS mb
    FROM user u LEFT JOIN fase f ON f.id = u.fase_id WHERE u.id = ?1`).bind(uid)
    .first<{ role: string; escritas: number | null; mb: number | null }>();
  if (!conta) throw new HttpError(401, "conta não encontrada");
  const fase = conta.escritas !== null && conta.mb !== null ? { cotaEscritasDia: conta.escritas, cotaR2Mb: conta.mb } : null;
  return cotasDaConta(conta.role, fase);
}
/** Cota de R2 da conta (inclui a lixeira, que ainda ocupa espaço até o cron apagar). */
export async function exigirCotaConta(env: Env, uid: string, novos: number) {
  const cotas = await lerCotasConta(env, uid);
  if (!cotas) return null;
  const r = await env.DB.prepare("SELECT COALESCE(SUM(bytes), 0) AS n FROM media WHERE user_id = ?1").bind(uid).first<{ n: number }>();
  if (!cabeNaConta(r?.n ?? 0, novos, cotas.r2Bytes)) throw new HttpError(429, COTA_MSG.conta(cotas.r2Bytes), "cota_conta");
  return cotas.r2Bytes;
}
export { CONTA_R2_MAX_BYTES };

/** Limpeza (cron de hora em hora): falhas velhas e dias de uso com mais de 35 dias; #350 refaz o total de bytes do R2. */
export async function purgeLimites(env: Env, now = Date.now()) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM auth_falhas WHERE updated_at <= ?1 AND (ate IS NULL OR ate <= ?2)").bind(now - 86_400_000, now),
    env.DB.prepare("DELETE FROM uso_dia WHERE dia < ?1").bind(diaUtc(now - 35 * 86_400_000)),
    recontarR2Total(env),
  ]);
}
