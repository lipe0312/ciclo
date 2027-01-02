// #54 Conta própria: login por passkey (WebAuthn verificado com WebCrypto, ES256/RS256), convite de uso único,
// teto de contas, sessão no cookie __Host-ciclo, códigos de recuperação e gestão de aparelhos/pessoas.
// #62: cadastro por convite amarrado ao e-mail (nome, sobrenome, sexo, nascimento, aceite LGPD), dono só com o código
// E o e-mail do secret OWNER_EMAIL, sessão deslizante de 30 dias com teto de 180, Face ID de novo (app fechado há mais
// de 7 dias e ações sensíveis) e aviso de login em aparelho novo. O caminho do Cloudflare Access saiu.
// Regras puras no core (conta.ts e cadastro.ts). Aqui: SQL (sempre com bind e user_id), cookie e criptografia.
import {
  AUTH_TENTATIVAS, cadastroAindaValido, hojeCadastro, CONSENT_VERSAO, INVITE_LEN, INVITE_MS, INVITE_MSG, RECOVERY_COUNT, RECOVERY_LEN, SESSION_MAX_MS, aparelhoDe,
  b64urlDecode, b64urlEncode, backupEligible, cborDecode, checkClientData, codeFromBytes, coseToJwk, counterOk, derToRawEcdsa,
  COTA_ESCRITAS_DIA, CONTA_R2_MAX_BYTES, TETO_SEGURANCA, emailMascarado, emailValido, faceIdRecente, faseId as faseIdDe, formatCode, inviteState, mesmoEmail, motivoSemConvite,
  nomeValido, normalizeCode, parseAuthData, precisaFaceId, sessionAlive, sessionExpiry, sessionRenewal, tetoVigente, vagasDe, validarCadastro,
  alertaEscritasDono, diaUtc, lerPedidoDeCorrecao, perfilDoPapel, podeMarcarEspelho, validarEspelhoAutorizado, validarDecisaoRevisao, declaraMenorConta, validarFase, validarPerfilConta, faceIdAdminOk, INVITE_ADMIN_MS,
  PASSKEYS_MIN_ADMIN, TRAVA_RECUPERACAO_MS, TROCA_EMAIL_MS, contaComoAtividade, esperaTrocaEmail, podeAdicionarPasskeyAdmin, podeConvidarComPasskeys,
  sessaoAdminViva, validarTrocaEmail, prazoRevisao, recusaApagarRevisao, CARENCIA_MINIMA_CANAL_MS, diaHora, executarRespondido,
  CODIGO_BLOQUEIO, CODIGO_CARENCIA, ALERTA_EXPIRADO_MS, ATRASO_ALERTA_MS, travaDaCredencialNova, inicioJanela,
} from "@ciclo/core";
import { aceiteDoCadastro, aceiteLegado, conferirVersoes, validarAceite, validarRevogacao, itensExigidosNoCadastro, estadoConsent } from "@ciclo/core/consentimento";
import { googleLigado, podeDesvincularGoogle } from "@ciclo/core/google";
import type { AcaoAdmin, AssuntoCanal, Cadastro, Jwk, MeioEntrada, ParaResponder, ProvaCanal, ReauthVia } from "@ciclo/core";
import type { ControleAceite, ItemConsent } from "@ciclo/core/consentimento";
import type { AuthUser, Env } from "./env.ts";
import { HttpError, json, readJson, str, tipoJson } from "./http.ts";
import { carenciaDaLinha, colunasCarencia, erroCarencia } from "./conta-carencia.ts";
import { diaSql } from "./db.ts";
import { erroInterno, logarErro } from "./erro-log.ts";
import { cookie, sha256Hex, timingSafeEqualHex, touchUser, userRowToAuth } from "./auth.ts";
import type { UserRow } from "./auth.ts";
import type { Handler } from "./comida.ts";
import {
  COTAS_DO_DIA, EsperaAlvo, anotarFalha, anotarFalhaAlvo, anotarFalhaGlobal, bloqueioRestante, chaveAlvo, chaveIp, contarJanela, ehProducao, estadoGlobal, exigirAlvoLivre,
  exigirCotaGlobal, exigirTurnstile, lerFalhas, precisaTurnstile, turnstileLigado, zerarAlvo,
} from "./limites.ts";
import { msgSegredosFaltando, segredosFaltando, segredosInseguros, webauthnWhere } from "./ambiente.ts";
import { googleGet, googleInicio } from "./auth-google.ts";
import { aceiteStmts, aceitesVigentesSql, catalogoDe, estadoDosConsentimentos, eventosDe, revogarStmts } from "./consent.ts";
import { apagarDetalhadoStmts } from "./uso.ts";
import { eliminarPelaAdministracao, modoExecutor, pedidoDaAdministracao } from "./titular-executor.ts";
import { aberturaRevisao, erroRevisao, marcarRevisao, sqlAbertura } from "./conta-revisao.ts";
import { corrigirPerfilDaConta, salvarCadastro } from "./db.ts";
import { contaDaFalha, erroDaConta, lerEventos, registrarEvento, registrarFalhaEntrada } from "./conta-eventos.ts";

export const SESSION_COOKIE = "__Host-ciclo";
const CHALLENGE_MS = 5 * 60_000;
const MAX_PASSKEYS = 10;
const DIA_ATRASO_MS = 86_400_000;
const SEEN_EVERY_MS = 5 * 60_000;
/** #322 corrida de duas confirmações da mesma passkey: só vale se a outra usou a passkey há no máximo 60 s. */
const CORRIDA_MS = 60_000;
/** #288 a sessão da administração vence com 30 min parada: o último uso dela é gravado a cada minuto (não a cada 5). */
const SEEN_ADMIN_MS = 60_000;
/** Teto amplo de POST em /auth/* por IP (janela fixa). As tentativas que validam segredo têm o limite de 5/min e o bloqueio da #56. */
export const AUTH_LIMIT = { max: 30, windowMs: 10 * 60_000 } as const;

const te = new TextEncoder();
export const rnd = (n: number) => crypto.getRandomValues(new Uint8Array(n));
export const hex = (u8: Uint8Array) => [...u8].map((b) => b.toString(16).padStart(2, "0")).join("");
const sha = async (u8: Uint8Array) => new Uint8Array(await crypto.subtle.digest("SHA-256", u8));
const eqBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);
const syntheticEmail = (uid: string) => `p-${uid.replace(/-/g, "")}@passkey.invalid`;

export const sessionCookie = (token: string, maxAgeMs: number) =>
  `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${Math.floor(maxAgeMs / 1000)}`;
export const CLEAR_SESSION = `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

// ---- #165 vagas por fase (regra em packages/core/src/vagas.ts; aqui o SQL que repete a contagem, sempre com bind) ----
/** Contas que ocupam vaga (contaOcupaVaga): não-dono e ativas. Contas antigas, sem fase, também. */
export const CONTAS_VAGA = "(SELECT COUNT(*) FROM user WHERE role != 'owner' AND (deleted_at IS NULL OR em_revisao = 1))"; // #565 exclusão que não terminou segue ocupando
/** Convites que reservam vaga (conviteReservaVaga): de conta nova, não usados e não vencidos em `agora` (um placeholder ?n). */
// #234: o convite da conta de administração (papel = 'owner') não reserva vaga (a administração fica fora do teto).
export const PENDENTES_VAGA = (agora: string) => `(SELECT COUNT(*) FROM invites WHERE user_id IS NULL AND papel IS NULL AND used_at IS NULL AND expires_at > ${agora})`;
type FaseRow = { id: string; nome: string; teto: number; inicio: string; fim_testes: string | null; aberta: number; cota_escritas_dia: number; cota_r2_mb: number; created_at: number };
const FASE_COLS = "id, nome, teto, inicio, fim_testes, aberta, cota_escritas_dia, cota_r2_mb, created_at";
const FASE_ID_RE = /^[a-z0-9-]{1,40}$/;
/** Lista de pessoas do dono: todas as contas possíveis (trava + o dono), nunca corta em 50. */
const TETO_LISTA = TETO_SEGURANCA + 1;
const faseDto = (f: FaseRow) => ({ id: f.id, nome: f.nome, teto: f.teto, inicio: f.inicio, fimTestes: f.fim_testes, aberta: !!f.aberta, cotaEscritasDia: f.cota_escritas_dia, cotaR2Mb: f.cota_r2_mb });
/** Fase vigente = a criada por último (abrir a próxima fase = criar outra). Convite novo entra nela. #204: a MESMA regra em
 *  faseDoConvite, vagasAgora e na prévia do convite (/auth/convite), para a data mostrada ser a da fase que vale. */
const FASE_VIGENTE = (cols: string) => `SELECT ${cols} FROM fase ORDER BY created_at DESC, rowid DESC LIMIT 1`;
const faseVigente = (env: Env) => env.DB.prepare(FASE_VIGENTE(FASE_COLS)).first<FaseRow>();
/** Fase de um convite (pela hash); convite de antes das fases (fase_id nulo) usa a vigente. */
export async function faseDoConvite(env: Env, ih: string): Promise<FaseRow | null> {
  const f = await env.DB.prepare(`SELECT ${FASE_COLS.split(", ").map((c) => `f.${c}`).join(", ")} FROM invites i JOIN fase f ON f.id = i.fase_id WHERE i.code_hash = ?1`).bind(ih).first<FaseRow>();
  return f ?? await faseVigente(env);
}
export const contasNaoDono = async (env: Env) => (await env.DB.prepare(`SELECT ${CONTAS_VAGA} AS n`).first<{ n: number }>())?.n ?? 0;
/** Vagas agora (fase vigente, contas não-dono + pendentes; o dono fica fora) e o motivo de não poder convidar. Só contagens. */
async function vagasAgora(env: Env, now: number) {
  const [f, c] = await env.DB.batch([
    env.DB.prepare(FASE_VIGENTE(FASE_COLS)),
    env.DB.prepare(`SELECT ${CONTAS_VAGA} AS contas, ${PENDENTES_VAGA("?1")} AS pendentes`).bind(now),
  ]);
  const fase = (f.results[0] as FaseRow | undefined) ?? null;
  const cnt = c.results[0] as { contas: number; pendentes: number };
  const vagas = vagasDe(cnt.contas, cnt.pendentes, tetoVigente(fase, env.MAX_USERS));
  return { fase, vagas, motivo: motivoSemConvite(fase ? { nome: fase.nome, aberta: !!fase.aberta } : null, vagas) };
}
export const semVagas = (fase: { nome: string } | null) => new HttpError(409, `sem vagas na fase ${fase?.nome ?? "atual"}`, "sem_vagas");

// ---- sessão ----
type Via = "passkey" | "recuperacao" | "google"; // #170: Google também marca o reauth_at, como a passkey
/** Passkey ou código de recuperação que abriu a sessão. */
type Credencial = { de: "passkeys" | "recovery_codes"; chave: string };
/** Prepara a sessão nova (o INSERT vai dentro do batch de quem chama) e devolve o cookie. `cond` amarra o INSERT a uma condição SQL.
 *  `reauth` = houve Face ID agora (login e cadastro; código de recuperação não). `avisoOk` = null abre o aviso de aparelho novo. */
export async function sessionStmt(env: Env, uid: string, req: Request, via: Via, now: number, o: { cond?: string; condArgs?: unknown[]; reauth?: boolean; avisoOk?: number | null; herda?: Credencial } = {}) {
  const token = hex(rnd(32)), h = await sha256Hex(token), sid = hex(rnd(8));
  const ua = (req.headers.get("User-Agent") ?? "").slice(0, 300) || null;
  const exp = sessionExpiry(now, now);
  const base = o.herda ? 12 : 11; // ?1..?10 abaixo (?11 = a credencial de que a sessão herda o prazo); as condições vêm depois
  const origem = o.herda ? `FROM ${o.herda.de} WHERE ${o.herda.de === "passkeys" ? "id" : "code_hash"} = ?11` : "";
  const herda = o.herda ? `(SELECT apagar_apos ${origem})` : "NULL"; // #617 §4.3
  // sem a credencial (removida no meio) não há prazo para herdar: a sessão não nasce, em vez de nascer sem a trava
  const cond = (o.herda ? `EXISTS (SELECT 1 ${origem}) AND ` : "") + (o.cond ?? "1").replace(/\?(\d+)/g, (_m, n) => `?${Number(n) + base - 1}`);
  // #234 reauth_via: por onde foi a confirmação (a administração só aceita a passkey)
  const stmt = env.DB.prepare(`INSERT INTO sessions (id_hash, id, user_id, created_at, expires_at, last_seen_at, user_agent, via, reauth_at, aviso_ok, reauth_via, apagar_apos)
    SELECT ?1, ?2, ?3, ?4, ?5, ?4, ?6, ?7, ?8, ?9, ?10, ${herda} WHERE ${cond}`)
    .bind(h, sid, uid, now, exp, ua, via, o.reauth ? now : null, o.avisoOk === undefined ? now : o.avisoOk, o.reauth ? via : null, ...(o.herda ? [o.herda.chave] : []), ...(o.condArgs ?? []));
  return { stmt, cookie: sessionCookie(token, exp - now), sid };
}

/** Login num aparelho que nenhuma outra sessão viva da conta usa = aviso em Conta → Segurança ("Não fui eu"). */
export async function avisoDeAparelho(env: Env, uid: string, req: Request, now: number): Promise<number | null> {
  const meu = aparelhoDe(req.headers.get("User-Agent"));
  const { results } = await env.DB.prepare("SELECT user_agent FROM sessions WHERE user_id = ?1 AND expires_at > ?2 LIMIT 50").bind(uid, now).all<{ user_agent: string | null }>();
  return results.some((r) => aparelhoDe(r.user_agent) === meu) ? now : null;
}

type SessaoRow = UserRow & { sid: string; s_created: number; expires_at: number; s_seen: number | null; s_via: Via; reauth_at: number | null; reauth_via: ReauthVia | null; trava: number; aceites: number; apagar_apos: number | null };
/** #375 `aceites` = quantos itens de re-aceite estão aceitos AGORA (último evento do item = aceito, na versão vigente; revogado não vale). */
const sessaoSql = (aceites: string) => `SELECT s.id AS sid, s.created_at AS s_created, s.expires_at, s.last_seen_at AS s_seen, s.via AS s_via, s.reauth_at, s.reauth_via, s.trava,
    u.id, u.email, u.name, u.role, u.created_at, u.last_seen_at, u.onboarding_done_at, u.deleted_at, u.em_revisao, s.apagar_apos, ${colunasCarencia("u.id")},
    ${aceites} AS aceites
  FROM sessions s JOIN user u ON u.id = s.user_id WHERE s.id_hash = ?1`;

/** Sessão do cookie, viva (30 dias sem uso e 180 desde o login), sem renovar nem olhar a trava. null = sem sessão.
 *  #288 a da administração vence antes: 12 h desde o login e 30 min sem uso (core/papeis.ts sessaoAdminViva). */
export async function sessaoDoCookie(req: Request, env: Env, now: number): Promise<{ row: SessaoRow; token: string; exigidos: number } | null> {
  const token = cookie(req, SESSION_COOKIE);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return null;
  const ac = aceitesVigentesSql(catalogoDe(env), "u.id", 2);
  const row = await env.DB.prepare(sessaoSql(ac.sql)).bind(await sha256Hex(token), ...ac.args).first<SessaoRow>();
  if (!row || !sessaoViva(row, now)) return null;
  return { row, token, exigidos: ac.exigidos };
}
/** #322 A regra de sessão viva (cookie e sucessora do giro): conta ativa, 30 dias sem uso e 180 desde o login; administração, 12 h e 30 min. */
type Viva = { s_created: number; expires_at: number; s_seen: number | null; role: string; deleted_at: number | null };
const sessaoViva = (r: Viva, now: number) => r.deleted_at == null && sessionAlive({ createdAt: r.s_created, expiresAt: r.expires_at }, now)
  && (r.role !== "owner" || sessaoAdminViva({ createdAt: r.s_created, lastSeenAt: r.s_seen }, now));

/** #322 Cabeçalho com a conta que a tela tem aberta. Ausente = sem amarra (cliente antigo, MCP, dev). */
export const CONTA_HEADER = "X-Ciclo-Conta";
export const contaMudou = () => new HttpError(409, "a conta deste navegador mudou em outra aba; recarregue o app e tente de novo", "conta_mudou");
/** #322 A ação vale só para a conta que a tela conferiu: outra conta no cookie (login em outra aba) = 409, nada feito. */
export function exigirMesmaConta(esperada: string | null | undefined, uid: string) {
  if (esperada != null && esperada !== uid) throw contaMudou();
}

/** Usuário da sessão do cookie (renovada no uso) ou null. Nunca lança por cookie malformado.
 *  `trava`: o app voltou depois de mais de 7 dias fechado → pede Face ID de novo, sem deslogar (a sessão continua). */
export async function authenticateSession(req: Request, env: Env, now = Date.now()): Promise<{ user: AuthUser; setCookie?: string; trava?: boolean } | null> {
  const s = await sessaoDoCookie(req, env, now);
  if (!s) return null;
  const { row, token, exigidos } = s;
  const user: AuthUser = { ...userRowToAuth(row), via: "sessao", sessionId: row.sid, reauthAt: row.reauth_at, reauthVia: row.reauth_via, loginVia: row.s_via, sessaoEm: row.s_created, aceitePendente: row.aceites < exigidos, apagarApos: row.apagar_apos,
    contaEsperada: req.headers.get(CONTA_HEADER) };
  if (row.trava || precisaFaceId({ lastSeenAt: row.s_seen, createdAt: row.s_created }, now)) {
    if (!row.trava) await env.DB.prepare("UPDATE sessions SET trava = 1 WHERE id = ?1 AND user_id = ?2").bind(row.sid, row.id).run();
    return { user, trava: true };
  }
  // #288 a sessão da administração não renova (vence em 12 h) e grava o uso a cada minuto (vence com 30 min parada).
  // Pedido automático do app (a versão a cada 30 s) não conta como uso: a aba aberta e parada não segura a sessão.
  const admin = row.role === "owner";
  if (admin && !contaComoAtividade(req.method, new URL(req.url).pathname)) return { user };
  const renew = admin ? null : sessionRenewal({ createdAt: row.s_created, expiresAt: row.expires_at }, now);
  if (renew) await env.DB.prepare("UPDATE sessions SET expires_at = ?2, last_seen_at = ?3 WHERE id = ?1 AND user_id = ?4").bind(row.sid, renew, now, row.id).run();
  else if (row.s_seen == null || now - row.s_seen >= (admin ? SEEN_ADMIN_MS : SEEN_EVERY_MS)) await env.DB.prepare("UPDATE sessions SET last_seen_at = ?2 WHERE id = ?1 AND user_id = ?3").bind(row.sid, now, row.id).run();
  await touchUser(env, row, now);
  return { user, setCookie: renew ? sessionCookie(token, renew - now) : undefined };
}

/** #62 adicionar passkey: só com a sessão do cookie DESTRAVADA e Face ID (ou código de recuperação) dos últimos 5 min.
 *  Sem cookie, só o usuário de dev local (`quem`, localhost + DEV_NO_AUTH). Devolve o id da conta e se a sessão veio de um código.
 *  #288 na administração: Face ID por passkey, ou o código de recuperação recente na sessão que ele abriu; o Google nunca. */
async function contaParaAdicionar(req: Request, env: Env, quem: Quem, now: number): Promise<{ uid: string; porCodigo: boolean; trava: number | null }> {
  const cur = await sessaoDoCookie(req, env, now);
  if (!cur) {
    const me = await quem(req, env);
    if (me?.carencia) throw erroCarencia(me.carencia); // #617
    if (me?.emRevisao) throw erroRevisao(); // #565
    if (me?.via === "dev") return { uid: me.id, porCodigo: false, trava: null };
    throw new HttpError(401, "entre primeiro para adicionar uma passkey", "entrar");
  }
  const r = cur.row;
  exigirMesmaConta(req.headers.get(CONTA_HEADER), r.id); // #322
  const bloqueio = carenciaDaLinha(r);
  if (bloqueio) throw erroCarencia(bloqueio); // #617 conta bloqueada entra e confirma, mas não acrescenta acesso
  if (r.em_revisao) throw erroRevisao(); // #565 em revisão também não
  if (r.trava || precisaFaceId({ lastSeenAt: r.s_seen, createdAt: r.s_created }, now)) throw new HttpError(401, "confirme que é você com o Face ID", "faceid");
  if (r.role === "owner") {
    if (!podeAdicionarPasskeyAdmin({ loginVia: r.s_via, reauthVia: r.reauth_via, reauthAt: r.reauth_at }, now)) throw new HttpError(403, "confirme com o Face ID (passkey) ou um código de recuperação para adicionar a passkey", "reauth");
  } else exigirFaceId({ ...userRowToAuth(r), via: "sessao", sessionId: r.sid, reauthAt: r.reauth_at }, now);
  return { uid: r.id, porCodigo: r.s_via === "recuperacao", trava: travaDaCredencialNova({ reauthVia: r.reauth_via, apagarApos: r.apagar_apos }, now) };
}

/** #62: ações sensíveis (chave do Chat, convidar, apagar conta, códigos de recuperação, sair de todos, apagar passkey, "Fui eu") pedem Face ID nos últimos 5 min.
 *  #138: `janelaMs` encurta a janela (ex.: 60 s para subir teto, ativar ou trocar uma chave de API). Sem ela, os 5 min de sempre. */
export function exigirFaceId(u: AuthUser, now = Date.now(), janelaMs?: number) {
  exigirMesmaConta(u.contaEsperada, u.id); // #322 antes do Face ID: não pede a confirmação da conta errada
  if (u.via === "dev") return; // só localhost com DEV_NO_AUTH (não há passkey)
  if (u.via !== "sessao" || !faceIdRecente(u.reauthAt, now, janelaMs)) throw new HttpError(403, "confirme com o Face ID para continuar", "reauth");
}

/** #234 Ação de administração: só a passkey (Face ID) dos últimos 5 min; sessão de código de recuperação ou Google não basta. */
export function exigirFaceIdAdmin(u: AuthUser, now = Date.now()) {
  exigirMesmaConta(u.contaEsperada, u.id); // #322
  if (u.via === "dev") return; // só localhost com DEV_NO_AUTH
  if (u.via !== "sessao" || !faceIdAdminOk(u.reauthVia, u.reauthAt, now)) throw new HttpError(403, "confirme com o Face ID (passkey) para administrar", "reauth");
}

/** #288 Ação que muda algo na própria conta: a administração só aceita a passkey (Face ID) dos últimos 5 min; a de treino, a regra da #62. */
export function exigirFaceIdDoPapel(u: AuthUser, now = Date.now()) {
  if (u.role === "owner") exigirFaceIdAdmin(u, now); else exigirFaceId(u, now);
}

// ---- limite de tentativas (/auth/*) ----
/** Teto amplo por IP (HMAC com AUTH_PEPPER; nunca o IP puro). */
export const hitAuthLimit = async (env: Env, req: Request, now = Date.now()) => contarJanela(env, "ip:" + (await chaveIp(env, req)), AUTH_LIMIT, now);

// ---- desafio WebAuthn ----
type ChallengeData = {
  mode?: "convite" | "reset" | "bootstrap" | "adicionar" | "reauth" | "troca_email" | "girada"; uid?: string; nome?: string; invite?: string; email?: string | null; nova?: boolean;
  sid?: string; // #288 troca de e-mail: o desafio vale só para a sessão que o pediu. #237 reauth e marca do giro: a sessão que pediu / a girada
  cadastro?: Cadastro; // #62: sobrenome, sexo e nascimento (sem segredo) para criar a conta no fim da cerimônia
  admin?: boolean; antigo?: string; // #234 convite da conta de administração e o owner atual (que vira conta de treino)
  criado_em?: number; // #322 quando o desafio saiu (a janela da corrida da passkey conta daqui, não de expires_at)
};
async function newChallenge(env: Env, kind: "login" | "registro", uid: string | null, data: ChallengeData, now: number) {
  const challenge = b64urlEncode(rnd(32)), id = hex(rnd(16));
  await env.DB.batch([
    env.DB.prepare("DELETE FROM auth_challenge WHERE expires_at <= ?1").bind(now),
    env.DB.prepare("INSERT INTO auth_challenge (id, challenge, kind, user_id, data, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
      .bind(id, challenge, kind, uid, JSON.stringify({ ...data, criado_em: now }), now + CHALLENGE_MS),
  ]);
  return { id, challenge };
}
/** #322 De quem é o desafio, conferido no próprio DELETE (obrigatório): login = sem modo; registro = um dos modos de cadastro;
 *  reauth e troca de e-mail = desta conta e de uma destas sessões (a atual e, no reauth, a que ela substituiu no giro). */
type DeQuem = { mode: null | "registro" } | { mode: "reauth" | "troca_email"; uid: string; sids: [string, ...string[]] };
/** Consome o desafio (uso único): some do banco na primeira tentativa, certa ou errada. #237/#322 `de`: só consome o desafio desse
 *  modo, conta e sessão (conferidos ANTES, no próprio DELETE): o pedido de A não queima o desafio de B, nem o login o do reauth. */
async function takeChallenge(env: Env, id: unknown, kind: "login" | "registro", now: number, de: DeQuem) {
  if (typeof id !== "string" || !/^[0-9a-f]{32}$/.test(id)) throw new HttpError(400, "desafio inválido");
  let filtro = " AND json_valid(data) AND json_extract(data, '$.mode') IS NULL", args: unknown[] = [];
  if (de.mode === "registro") filtro = " AND json_valid(data) AND json_extract(data, '$.mode') IN ('convite', 'reset', 'bootstrap', 'adicionar')";
  else if ("sids" in de) {
    filtro = ` AND user_id = ?3 AND json_valid(data) AND json_extract(data, '$.mode') = ?4 AND json_extract(data, '$.uid') = ?3 AND json_extract(data, '$.sid') IN (${de.sids.map((_, i) => `?${5 + i}`).join(", ")})`;
    args = [de.uid, de.mode, ...de.sids];
  }
  const row = await env.DB.prepare(`DELETE FROM auth_challenge WHERE id = ?1 AND kind = ?2${filtro} RETURNING challenge, user_id, data, expires_at`)
    .bind(id, kind, ...args).first<{ challenge: string; user_id: string | null; data: string; expires_at: number }>();
  if (!row) throw new HttpError(400, de.mode === null || de.mode === "registro" ? "desafio vencido; tente de novo" : "desafio inválido");
  if (row.expires_at <= now) throw new HttpError(400, "desafio vencido; tente de novo");
  const data = JSON.parse(row.data) as ChallengeData;
  return { challenge: row.challenge, uid: row.user_id, data, desde: typeof data.criado_em === "number" ? data.criado_em : undefined };
}

// ---- verificação WebAuthn (WebCrypto) ----
const field = (o: unknown, k: string, max = 16_384): string => {
  const v = (o as Record<string, unknown> | null)?.[k];
  if (typeof v !== "string" || !v || v.length > max) throw new HttpError(400, `credencial sem ${k}`);
  return v;
};
const dec = (s: string) => { try { return b64urlDecode(s); } catch { throw new HttpError(400, "credencial malformada"); } };

async function verifyRegistration(req: Request, env: Env, cred: unknown, challenge: string) {
  const { rpId, origin } = webauthnWhere(req, env);
  const resp = (cred as Record<string, unknown> | null)?.response;
  const cdBytes = dec(field(resp, "clientDataJSON"));
  const err = checkClientData(new TextDecoder().decode(cdBytes), { type: "webauthn.create", challenge, origin });
  if (err) throw new HttpError(400, `passkey recusada (${err})`);
  let ad, jwk: Jwk, authData: Uint8Array;
  try {
    const att = cborDecode(dec(field(resp, "attestationObject", 65_536))).value;
    if (!(att instanceof Map) || !(att.get("authData") instanceof Uint8Array)) throw new Error("attestationObject");
    authData = att.get("authData") as Uint8Array;
    ad = parseAuthData(authData);
    if (!ad.credId || !ad.cose) throw new Error("sem credencial");
    jwk = coseToJwk(ad.cose);
  } catch { throw new HttpError(400, "passkey recusada (formato)"); } // #242: a mensagem da lib CBOR/WebAuthn não vai ao cliente
  if (!eqBytes(ad.rpIdHash, await sha(te.encode(rpId)))) throw new HttpError(400, "passkey recusada (rpId)");
  if (!ad.up || !ad.uv) throw new HttpError(400, "passkey recusada: confirme com Face ID, Touch ID ou senha do aparelho");
  const id = b64urlEncode(ad.credId);
  if (field(cred, "id", 1400) !== id) throw new HttpError(400, "passkey recusada (id)");
  await importJwk(jwk); // falha aqui = chave inválida
  const tr = (resp as Record<string, unknown>).transports;
  const transports = Array.isArray(tr) ? tr.filter((t): t is string => typeof t === "string" && /^[a-z-]{1,16}$/.test(t)).slice(0, 6) : [];
  return { id, jwk, counter: ad.signCount, transports, synced: backupEligible(authData) };
}

async function importJwk(jwk: Jwk) {
  try {
    return jwk.alg === "ES256"
      ? await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"])
      : await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  } catch { throw new HttpError(400, "passkey recusada (chave)"); }
}

/** `esperado` (#288): a passkey tem de ser desta conta, conferido ANTES de tocar no contador (a assinatura de B não mexe em B). */
async function verifyAssertion(req: Request, env: Env, cred: unknown, challenge: string, now: number, esperado?: string, desafioDesde?: number) {
  const { rpId, origin } = webauthnWhere(req, env);
  const id = field(cred, "id", 1400);
  const pk = await env.DB.prepare("SELECT p.id, p.user_id, p.public_key, p.alg, p.counter, p.last_used_at FROM passkeys p WHERE p.id = ?1")
    .bind(id).first<PasskeyRow>();
  if (!pk || (esperado !== undefined && pk.user_id !== esperado)) throw new HttpError(401, "passkey não reconhecida neste app"); // #741 uma resposta só: não diz se é de outra conta
  try { return await conferirAssinatura(req, env, cred, challenge, now, pk, { rpId, origin }, desafioDesde); } catch (e) { throw erroDaConta(e, pk.user_id); } // #779
}
type PasskeyRow = { id: string; user_id: string; public_key: string; alg: "ES256" | "RS256"; counter: number; last_used_at: number | null };
async function conferirAssinatura(req: Request, env: Env, cred: unknown, challenge: string, now: number, pk: PasskeyRow, { rpId, origin }: { rpId: string; origin: string }, desafioDesde?: number) {
  const resp = (cred as Record<string, unknown>).response;
  const cdBytes = dec(field(resp, "clientDataJSON")), adBytes = dec(field(resp, "authenticatorData")), sig = dec(field(resp, "signature"));
  const err = checkClientData(new TextDecoder().decode(cdBytes), { type: "webauthn.get", challenge, origin });
  if (err) throw new HttpError(401, `login recusado (${err})`);
  let ad;
  try { ad = parseAuthData(adBytes); } catch { throw new HttpError(401, "login recusado (authData)"); }
  if (!eqBytes(ad.rpIdHash, await sha(te.encode(rpId)))) throw new HttpError(401, "login recusado (rpId)");
  if (!ad.up || !ad.uv) throw new HttpError(401, "login recusado: confirme com Face ID, Touch ID ou senha do aparelho");
  const uh = (resp as Record<string, unknown>).userHandle;
  if (typeof uh === "string" && uh && b64urlEncode(te.encode(pk.user_id)) !== uh) throw new HttpError(401, "login recusado (conta)");
  const key = await importJwk(JSON.parse(pk.public_key) as Jwk);
  const msg = new Uint8Array(adBytes.length + 32); msg.set(adBytes); msg.set(await sha(cdBytes), adBytes.length);
  let ok = false;
  try {
    ok = pk.alg === "ES256"
      ? await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, derToRawEcdsa(sig), msg)
      : await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, sig, msg);
  } catch { ok = false; }
  if (!ok) throw new HttpError(401, "login recusado (assinatura)");
  if (!counterOk(pk.counter, ad.signCount)) {
    // #237 Face ID de novo: dois da mesma sessão ao mesmo tempo, o de contador maior gravou primeiro (6 vs 7). Assinatura válida e a
    // passkey usada DEPOIS que este desafio saiu = corrida, não clone. Fora dessa janela (ou sem contador), o aviso de sempre.
    // #322 janela estreita: a outra confirmação usou a passkey depois que ESTE desafio (desta sessão) saiu e há no máximo 60 s.
    if (desafioDesde !== undefined && ad.signCount > 0 && pk.last_used_at != null && pk.last_used_at >= desafioDesde && now - pk.last_used_at <= CORRIDA_MS) throw passkeyCorrida();
    throw new HttpError(401, "login recusado: esta passkey parece clonada. Use outra ou um código de recuperação.");
  }
  const up = await env.DB.prepare("UPDATE passkeys SET counter = ?2, last_used_at = ?3 WHERE id = ?1 AND user_id = ?4 AND counter = ?5")
    .bind(pk.id, ad.signCount, now, pk.user_id, pk.counter).run();
  if (!up.meta.changes) {
    // #237 a assinatura vale, mas outra confirmação desta passkey gravou o contador entre a leitura e a escrita: corrida, não falha
    const agora = await env.DB.prepare("SELECT counter FROM passkeys WHERE id = ?1 AND user_id = ?2").bind(pk.id, pk.user_id).first<{ counter: number }>();
    if (agora && agora.counter !== pk.counter) throw passkeyCorrida();
    throw new HttpError(401, "login recusado (tente de novo)");
  }
  return pk.user_id;
}

// ---- códigos ----
const newCode = (len: number) => codeFromBytes(rnd(Math.ceil((len * 5) / 8)), len);
async function recoveryStmts(env: Env, uid: string, now: number, cond = "1", condArgs: unknown[] = [], trava: number | null = null) {
  const codes = Array.from({ length: RECOVERY_COUNT }, () => newCode(RECOVERY_LEN));
  const stmts = await Promise.all(codes.map(async (c) => env.DB.prepare(
    `INSERT INTO recovery_codes (user_id, code_hash, created_at, apagar_apos) SELECT ?1, ?2, ?3, ?4 WHERE ${cond.replace(/\?(\d+)/g, (_m, n) => `?${Number(n) + 4}`)}`)
    .bind(uid, await sha256Hex("rc:" + c), now, trava, ...condArgs)));
  return { codes: codes.map(formatCode), stmts };
}
export const inviteHash = (code: string) => sha256Hex("inv:" + code);
/** #172 Mesmo trabalho em todo caminho do convite: o hash é calculado SEMPRE (código malformado vira o hash de "", que não existe)
 *  e a consulta roda SEMPRE; inexistente, usado, vencido e antigo (sem e-mail) caem no mesmo erro, com o mesmo status. */
export async function hashDoConvite(bruto: unknown) {
  const code = normalizeCode(bruto, INVITE_LEN);
  return { code, ih: await inviteHash(code ?? "") };
}
export const conviteInvalido = () => new HttpError(410, INVITE_MSG, "convite_invalido");
/** #172 Convite de conta nova com código válido e e-mail digitado: a espera do alvo (que dobra) vale antes de comparar o e-mail;
 *  e-mail diferente soma uma falha no alvo, e-mail certo zera. */
export async function conferirEmailDoConvite(env: Env, req: Request, ih: string, digitado: unknown, doConvite: string, now: number) {
  const alvo = await chaveAlvo(env, req, "convite", ih);
  await exigirAlvoLivre(env, alvo, now);
  if (!mesmoEmail(digitado, doConvite)) {
    await anotarFalhaAlvo(env, alvo, now);
    throw new HttpError(403, "este convite é de outro e-mail. Peça um convite para o seu.", "convite_email");
  }
  await zerarAlvo(env, alvo);
}
/** #62 aceite gravado, amarrado a uma condição SQL do batch. #375 Uma linha por item (só inserção): versão e hash do texto, UTC do servidor,
 *  controle acionado e HMAC do IP. O cadastro passa os itens que a pessoa marcou (`cad.aceites`); sem eles, todos os obrigatórios vigentes. */
export async function consentStmts(env: Env, req: Request, uid: string, now: number, cond = "1", condArgs: unknown[] = [], itens?: readonly ItemConsent[], controle: ControleAceite = "cadastro") {
  const ipHash = await chaveIp(env, req).catch(() => null);
  return aceiteStmts(env, ipHash, uid, now, itens ?? itensExigidosNoCadastro(catalogoDe(env)), controle, cond, condArgs);
}

/** Usuário já autenticado (cookie ou dev local) — para adicionar passkey. */
export type Quem = (req: Request, env: Env) => Promise<AuthUser | null>;

// ---- rotas /auth/* (sem sessão; limitadas por IP) ----
/** #328 Rotas conhecidas de /auth/*: só estas vão para o log. Qualquer outro caminho (ex.: /auth/google/<lixo>, que o cliente escolhe) vira
 *  uma rota fixa: o caminho digitado por quem chama não entra no log. Rota nova em handleAuth entra aqui (o teste auth-log-328 cobre). */
const ROTAS_AUTH_NO_LOG = new Set([
  "/auth/status", "/auth/legal", "/auth/logout", "/auth/login/options", "/auth/login", "/auth/reauth/options", "/auth/reauth", "/auth/register/options",
  "/auth/register", "/auth/setup/conferir", "/auth/convite", "/auth/recover", "/auth/google/inicio", "/auth/google/callback",
]);
const rotaAuthNoLog = (path: string) => (ROTAS_AUTH_NO_LOG.has(path) ? path : "/auth/(outra)");
export async function handleAuth(req: Request, env: Env, quem: Quem, now = Date.now()): Promise<Response> {
  const url = new URL(req.url), path = url.pathname;
  try {
    if (req.method === "GET" && path === "/auth/status") {
      const c = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM user WHERE role = 'owner') AS o, (SELECT COUNT(*) FROM passkeys) AS p").first<{ o: number; p: number }>();
      // #62: a tela #entrar diz "Acesso só por convite · X de 50 vagas usadas" (só a contagem, nenhum dado de conta). #165: vagas da fase
      // (contas não-dono + convites pendentes); `max` fica como apelido de `teto` para a tela #entrar.
      const { vagas: v } = await vagasAgora(env, now);
      return json({ bootstrap: bootstrapOpen(env, c), turnstile: turnstileLigado(env) ? env.TURNSTILE_SITE_KEY : null, vagas: { usadas: v.usadas, teto: v.teto, max: v.teto, livres: v.livres, cheio: v.cheio, texto: v.texto }, versoes: CONSENT_VERSAO,
        google: googleLigado(env) }); // #170: sem os dois secrets do Google, nenhum botão "Continuar com Google"
    }
    if (req.method === "GET" && path === "/auth/legal") {
      // #62 #privacidade: controlador = nome do dono (do banco) e o e-mail de contato CONTATO_EMAIL (var/secret; nunca no repositório).
      // O OWNER_EMAIL (que abre o 1º acesso) não sai daqui. Sem CONTATO_EMAIL, a tela diz "Fale com quem te convidou".
      const o = await env.DB.prepare("SELECT name, sobrenome FROM user WHERE role = 'owner'").first<{ name: string | null; sobrenome: string | null }>();
      const nome = [o?.name, o?.sobrenome].filter(Boolean).join(" ") || null;
      return json({ controlador: { nome, email: emailValido(env.CONTATO_EMAIL) }, versoes: CONSENT_VERSAO });
    }
    // #170 Entrar com Google: sem GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET, toda rota dele é 404. GET = navegação (início e retorno do Google).
    if (path.startsWith("/auth/google/")) {
      if (!googleLigado(env)) return json({ error: "rota não encontrada" }, 404);
      if (req.method === "GET") { exigirConfigSegura(env, req); return await googleGet(req, env, path, url, now); }
    }
    if (req.method !== "POST") return json({ error: "rota não encontrada" }, 404);
    // #228 (ASVS V7.4.1): sair sempre funciona, mesmo com config inválida (503) ou IP no limite (429). Só apaga a sessão do próprio cookie.
    if (path === "/auth/logout") {
      // CSRF barato, sem ler o corpo: formulário de outro site não envia application/json sem preflight. Recusado = 415 sem mexer na sessão.
      if (!tipoJson(req.headers.get("Content-Type"))) return json({ error: "use application/json" }, 415);
      return await logout(req, env);
    }
    exigirConfigSegura(env, req);
    const falta = segredosFaltando(env); // o limite depende do AUTH_PEPPER
    if (falta.length) return json({ error: msgSegredosFaltando(falta) }, 503);
    const wait = await hitAuthLimit(env, req, now);
    if (wait) return json({ error: "muitas tentativas; espere alguns minutos" }, 429, { "Retry-After": String(wait) });
    const faltaPrimeiroAcesso = segredosFaltando(env, true);
    if (faltaPrimeiroAcesso.length && await primeiroAcessoAberto(env)) {
      return json({ error: msgSegredosFaltando(faltaPrimeiroAcesso) }, 503);
    }
    const b = await readJson<Record<string, unknown>>(req, 70 * 1024);
    return await tentativa(req, env, path, b, now, (ts) => rotaAuth(req, env, quem, url, path, b, now, ts));
  } catch (e) {
    if (e instanceof EsperaAlvo) return json({ error: e.message, code: e.code }, 429, { "Retry-After": String(e.espera) });
    if (e instanceof HttpError) return e.resposta(e.status >= 500 ? logarErro("auth", rotaAuthNoLog(path), e) : undefined);
    return erroInterno(logarErro("auth", rotaAuthNoLog(path), e)); // #452 sem corpo nem e-mail: só rota, nome do erro e o id de correlação
  }
}

/** #56: toda rota de /auth/* (menos sair) passa pelo bloqueio de 15 min depois de 10 falhas seguidas do IP. As que validam
 *  segredo (login, registro, recuperação, convite, setup e a conferência do setup, #173) contam 5/min por IP; recuperação, setup, convite e o início do Google
 *  (#172) também têm limite global. O login por passkey não tem limite global (passkey não se adivinha): o dono sempre entra.
 *  Turnstile (quando ligado): sempre para criar conta por convite e, depois de 3 falhas seguidas, para começar qualquer tentativa.
 *  `rota` recebe se a requisição passou num Turnstile de verdade (o Google guarda isso no state para o callback). */
/** #237 Perdedor da corrida de dois Face ID da mesma sessão: a outra confirmação já girou o token (o cookie novo está a caminho).
 *  Só com prova: a marca do giro (abaixo) do hash DESTE cookie + passkey válida. Não soma falha do IP, não ganha sessão. */
const SESSAO_GIRADA = "sessao_girada", PASSKEY_CORRIDA = "passkey_corrida";
const SEM_FALHA = new Set<string | undefined>([SESSAO_GIRADA, PASSKEY_CORRIDA, "conta_mudou", CODIGO_CARENCIA, CODIGO_BLOQUEIO]);
const GIRO_MARCA_MS = 60_000;
const passkeyCorrida = () => new HttpError(409, "a passkey foi usada em outro pedido agora; tente de novo", PASSKEY_CORRIDA);
const sessaoGirada = () => new HttpError(409, "o Face ID já foi confirmado em outro pedido; tente de novo", SESSAO_GIRADA);
/** Marca do giro: linha técnica em auth_challenge (id = hash do token antigo, 64 hex: o takeChallenge só aceita 32, nunca vira desafio),
 *  gravada no MESMO batch do giro e só se a sessão antiga existia. Só vale com a sucessora viva: sem marca ou com a sucessora
 *  revogada (sair, sair de todos, encerrar), o cookie antigo é 401. */
async function marcaDoGiro(env: Env, oldHash: string, now: number): Promise<{ uid: string; sid: string } | null> {
  // #322 a sucessora "viva" pela MESMA regra do cookie (sessaoViva: teto de 180 dias, conta ativa, 12 h / 30 min na administração)
  const m = await env.DB.prepare(`SELECT a.user_id AS uid, json_extract(a.data, '$.sid') AS sid, s.created_at AS s_created, s.expires_at, s.last_seen_at AS s_seen, u.role, u.deleted_at
    FROM auth_challenge a JOIN sessions s ON s.id = json_extract(a.data, '$.nova') AND s.user_id = a.user_id JOIN user u ON u.id = a.user_id
    WHERE a.id = ?1 AND a.kind = 'login' AND json_valid(a.data) AND json_extract(a.data, '$.mode') = 'girada' AND a.expires_at > ?2`)
    .bind(oldHash, now).first<Viva & { uid: string; sid: string }>();
  return m && sessaoViva(m, now) ? { uid: m.uid, sid: m.sid } : null;
}
/** #322 A sessão que a atual substituiu no giro (marca de até 60 s): o desafio pedido por ela antes do giro, em outra aba, ainda vale. */
const antecessora = async (env: Env, uid: string, sid: string, now: number) => (await env.DB.prepare(`SELECT json_extract(data, '$.sid') AS sid FROM auth_challenge
  WHERE kind = 'login' AND user_id = ?1 AND json_valid(data) AND json_extract(data, '$.mode') = 'girada' AND json_extract(data, '$.nova') = ?2 AND expires_at > ?3`)
  .bind(uid, sid, now).first<{ sid: string | null }>())?.sid ?? null;
const entrarDeNovo = () => new HttpError(401, "entre de novo", "entrar");

async function tentativa(req: Request, env: Env, path: string, b: Record<string, unknown>, now: number, rota: (turnstileOk: boolean) => Promise<Response>): Promise<Response> {
  const ipk = await chaveIp(env, req), fk = "f:" + ipk;
  const f = await lerFalhas(env, fk);
  const preso = bloqueioRestante(f, now);
  if (preso) return json({ error: "muitas tentativas erradas; espere 15 minutos", code: "bloqueado" }, 429, { "Retry-After": String(preso) });
  const ehConferir = path === "/auth/setup/conferir"; // #173: mesmo cuidado das opções de registro com o código do primeiro acesso
  const opcoesComSegredo = (path === "/auth/register/options" && (b.setup != null || b.convite != null)) || ehConferir;
  const googleConvite = path === "/auth/google/inicio" && b.convite != null; // #170 criar conta com Google = mesmo cuidado do convite
  const conta = path === "/auth/login" || path === "/auth/register" || path === "/auth/recover" || path === "/auth/convite" || path === "/auth/reauth" || opcoesComSegredo || googleConvite;
  if (conta) {
    const wait = await contarJanela(env, "t:" + ipk, AUTH_TENTATIVAS, now);
    if (wait) return json({ error: "muitas tentativas; espere um pouco", code: "limite" }, 429, { "Retry-After": String(wait) });
  }
  const inicio = path === "/auth/login/options" || path === "/auth/register/options" || path === "/auth/recover" || ehConferir;
  let robo = (path === "/auth/register/options" && b.convite != null) || googleConvite || (inicio && precisaTurnstile(f, now));
  // Limite global (só falhas de verificação contam): no teto, passa quem tem Turnstile válido; sem Turnstile ligado, espera.
  const globais: Parameters<typeof estadoGlobal>[1][] = [];
  if (path === "/auth/recover") globais.push("recover");
  else if ((path === "/auth/register/options" && b.setup != null) || ehConferir) globais.push("setup");
  else if (path === "/auth/convite" || (path === "/auth/register/options" && b.convite != null) || googleConvite) globais.push("convite");
  if (path === "/auth/google/inicio" && b.intencao !== "vincular") globais.push("google"); // #172: o callback conta as falhas
  for (const g of globais) {
    const st = await estadoGlobal(env, g, now);
    if (st.estado === "fechado" || (st.estado === "turnstile" && !turnstileLigado(env)))
      return json({ error: "muitas tentativas no app; espere um pouco", code: "limite_global" }, 429, { "Retry-After": String(st.espera) });
    if (st.estado === "turnstile") robo = true;
  }
  if (robo) await exigirTurnstile(env, req, b.turnstile);
  let meio: MeioEntrada | null = null;
  try { return await rota(robo && turnstileLigado(env)); } catch (e) {
    if (conta && e instanceof HttpError && e.status >= 400 && e.status < 500 && e.status !== 429 && !SEM_FALHA.has(e.code)) {
      await anotarFalha(env, fk, now);
      meio = path === "/auth/login" || (path === "/auth/reauth" && e.code !== "entrar") ? "passkey" : path === "/auth/recover" ? "codigo" : null; // sessão vencida não é tentativa
    }
    if (globais.includes("recover") && e instanceof HttpError && e.status === 401) await anotarFalhaGlobal(env, "recover", now);
    if (globais.includes("setup") && e instanceof HttpError && e.code === "setup_errado") await anotarFalhaGlobal(env, "setup", now);
    if (globais.includes("convite") && e instanceof HttpError && (e.code === "convite_invalido" || e.code === "convite_email")) await anotarFalhaGlobal(env, "convite", now);
    // #779 por último, com ou sem conta conhecida, uma escrita só e depois da resposta: nem o corpo nem o tempo dizem se a conta existe
    if (meio) await registrarFalhaEntrada(req, env, contaDaFalha(e as HttpError), meio, now);
    if (ehConferir && e instanceof HttpError && e.code === "setup_errado") return json({ ok: false }); // #173: já contou; um corpo só
    throw e;
  }
  // O sucesso não zera as falhas do IP: elas decaem sozinhas (15 min sem falha).
}

async function logout(req: Request, env: Env) {
  const token = cookie(req, SESSION_COOKIE);
  try {
    const s = token && /^[0-9a-f]{64}$/.test(token) ? await env.DB.prepare("DELETE FROM sessions WHERE id_hash = ?1 RETURNING user_id").bind(await sha256Hex(token)).first<{ user_id: string }>() : null;
    if (s) await registrarEvento(req, env, s.user_id, { tipo: "sessao_encerrada" });
  } catch (e) {
    // banco fora: o cookie sai do navegador do mesmo jeito (a sessão vence sozinha); log só com o nome do erro
    return erroInterno(logarErro("auth", "/auth/logout", e), { "Set-Cookie": CLEAR_SESSION });
  }
  return json({ ok: true }, 200, { "Set-Cookie": CLEAR_SESSION });
}

/** #237 O perdedor da corrida leu a sessão DEPOIS do giro (o cookie antigo já não acha sessão). Só vira 409 com as três provas:
 *  a marca do giro do hash deste cookie, o desafio pedido por essa mesma sessão e a passkey da conta válida. Senão, volta e é 401. */
async function perdeuGiroDepois(req: Request, env: Env, b: Record<string, unknown>, now: number) {
  const token = cookie(req, SESSION_COOKIE);
  if (!token || !/^[0-9a-f]{64}$/.test(token)) return;
  const m = await marcaDoGiro(env, await sha256Hex(token), now);
  if (!m?.uid || !m.sid) return;
  try {
    const c = await takeChallenge(env, b.challengeId, "login", now, { mode: "reauth", uid: m.uid, sids: [m.sid] });
    await verifyAssertion(req, env, b.credential, c.challenge, now, m.uid, c.desde);
  } catch (e) {
    // #322 sem as provas, a mesma resposta do cookie revogado (401 entrar): 400 vs 401 não diz se o cookie antigo foi girado
    if (e instanceof HttpError && !SEM_FALHA.has(e.code)) throw entrarDeNovo();
    throw e;
  }
  throw sessaoGirada();
}

/** #311 O papel da conta que acabou de entrar: o app sabe que é a administração sem precisar de um 403 numa rota de treino. */
const papelDe = async (env: Env, uid: string) => (await env.DB.prepare("SELECT role FROM user WHERE id = ?1").bind(uid).first<{ role: string }>())?.role;

async function rotaAuth(req: Request, env: Env, quem: Quem, url: URL, path: string, b: Record<string, unknown>, now: number, turnstileOk = false): Promise<Response> {
  if (path === "/auth/login/options") {
    const c = await newChallenge(env, "login", null, {}, now);
    return json({ challengeId: c.id, options: { challenge: c.challenge, rpId: webauthnWhere(req, env).rpId, timeout: 120_000, userVerification: "required", allowCredentials: [] } });
  }
  if (path === "/auth/login") {
    // #322 só um desafio de login (sem modo) sai do banco: o do Face ID de novo (#62) e o da troca de e-mail (#288) ficam para quem os pediu
    const c = await takeChallenge(env, b.challengeId, "login", now, { mode: null });
    const uid = await verifyAssertion(req, env, b.credential, c.challenge, now);
    const s = await sessionStmt(env, uid, req, "passkey", now, { cond: "EXISTS (SELECT 1 FROM user WHERE id = ?1 AND deleted_at IS NULL)", condArgs: [uid], reauth: true, avisoOk: await avisoDeAparelho(env, uid, req, now), herda: { de: "passkeys", chave: field(b.credential, "id", 1400) } });
    // #288 a entrada da administração vai para o log (só ação e data; o INSERT só vale se a conta é a owner)
    await env.DB.batch([s.stmt, logStmt(env, uid, "login", null, "EXISTS (SELECT 1 FROM sessions WHERE id = ?1)", [s.sid])]);
    if (!(await env.DB.prepare("SELECT 1 FROM sessions WHERE id = ?1 AND user_id = ?2").bind(s.sid, uid).first())) throw erroDaConta(entrarDeNovo(), uid);
    const papel = await papelDe(env, uid);
    await registrarEvento(req, env, uid, { tipo: "entrada", meio: "passkey" }, now); // #779 depois das consultas da resposta
    return json({ ok: true, papel, conta: uid }, 200, { "Set-Cookie": s.cookie }); // #741 `conta`: outra conta não recebe o destino da anterior
  }
  // #62 Face ID de novo sem deslogar: destrava depois de 7 dias fechado e libera ações sensíveis por 5 min. #225: a sessão
  // continua (criação, via, aparelho, aviso), mas com token e id novos; o cookie antigo deixa de valer.
  if (path === "/auth/reauth/options") {
    const cur = await sessaoDoCookie(req, env, now);
    if (!cur) throw new HttpError(401, "entre de novo", "entrar");
    exigirMesmaConta(req.headers.get(CONTA_HEADER), cur.row.id); // #322 não pede o Face ID de outra conta na tela desta
    const { results } = await env.DB.prepare("SELECT id, transports FROM passkeys WHERE user_id = ?1").bind(cur.row.id).all<{ id: string; transports: string }>();
    const ch = await newChallenge(env, "login", cur.row.id, { mode: "reauth", uid: cur.row.id, sid: cur.row.sid }, now);
    return json({ challengeId: ch.id, options: { challenge: ch.challenge, rpId: webauthnWhere(req, env).rpId, timeout: 120_000, userVerification: "required",
      allowCredentials: results.map((r) => ({ type: "public-key", id: r.id })) } });
  }
  if (path === "/auth/reauth") {
    const cur = await sessaoDoCookie(req, env, now);
    if (!cur) { await perdeuGiroDepois(req, env, b, now); throw entrarDeNovo(); }
    exigirMesmaConta(req.headers.get(CONTA_HEADER), cur.row.id); // #322 antes de consumir o desafio
    // #237 o desafio tem de ser desta conta E desta sessão (conferido antes de consumir). #322 ou da sessão que esta substituiu no giro
    // (marca de 60 s): outra aba pediu o desafio antes do giro e confirma depois, já com o cookie novo. Vale como Face ID desta sessão.
    const ant = await antecessora(env, cur.row.id, cur.row.sid, now);
    const c = await takeChallenge(env, b.challengeId, "login", now, { mode: "reauth", uid: cur.row.id, sids: ant ? [cur.row.sid, ant] : [cur.row.sid] });
    // #779 a tentativa é na conta desta sessão, também com a passkey de outra
    const uid = await verifyAssertion(req, env, b.credential, c.challenge, now, cur.row.id, c.desde).catch((e) => { throw erroDaConta(e, cur.row.id); });
    // #225 (ASVS V7.2.4): o Face ID gira o token. Sessão nova (token e id novos, reauth_at = agora, destravada) com os demais
    // campos da anterior (created_at, via, aparelho, aviso), e a anterior apagada, num batch só (transação). O prazo segue
    // contado do login original (created_at preservado): o reauth não passa do teto de 180 dias.
    const oldHash = await sha256Hex(cur.token);
    const token = hex(rnd(32)), h = await sha256Hex(token), sid = hex(rnd(8));
    const exp = sessionExpiry(cur.row.s_created, now);
    await env.DB.batch([
      // #237 marca do giro (antes do DELETE, condicionada à sessão antiga: só a confirmação que gira grava)
      env.DB.prepare(`INSERT OR IGNORE INTO auth_challenge (id, challenge, kind, user_id, data, expires_at) SELECT ?1, '', 'login', ?2, ?3, ?4
        WHERE EXISTS (SELECT 1 FROM sessions WHERE id_hash = ?1 AND user_id = ?2)`).bind(oldHash, uid, JSON.stringify({ mode: "girada", sid: cur.row.sid, nova: sid }), now + GIRO_MARCA_MS),
      // #288 a 1ª passkey numa sessão aberta por código de recuperação é a entrada de verdade da administração: vai para o log
      logStmt(env, uid, "login", null, "EXISTS (SELECT 1 FROM sessions WHERE id_hash = ?1 AND user_id = ?2 AND via != 'passkey' AND (reauth_via IS NULL OR reauth_via != 'passkey'))", [oldHash, uid]),
      env.DB.prepare(`INSERT INTO sessions (id_hash, id, user_id, created_at, expires_at, last_seen_at, user_agent, via, reauth_at, trava, aviso_ok, reauth_via, apagar_apos)
        SELECT ?1, ?2, user_id, created_at, ?3, ?4, user_agent, via, ?4, 0, aviso_ok, 'passkey', (SELECT apagar_apos FROM passkeys WHERE id = ?7 AND user_id = ?6)
        FROM sessions WHERE id_hash = ?5 AND user_id = ?6 AND EXISTS (SELECT 1 FROM passkeys WHERE id = ?7 AND user_id = ?6)`).bind(h, sid, exp, now, oldHash, uid, field(b.credential, "id", 1400)),
      env.DB.prepare("DELETE FROM sessions WHERE id_hash = ?1 AND user_id = ?2").bind(oldHash, uid),
    ]);
    // Duas confirmações da mesma sessão ao mesmo tempo: só a primeira acha a linha antiga; a outra não ganha sessão.
    if (!(await env.DB.prepare("SELECT 1 FROM sessions WHERE id = ?1 AND user_id = ?2").bind(sid, uid).first())) {
      // #237 perdeu a corrida (passkey já verificada): 409 sem anotar falha só se ESTA sessão foi girada (marca do hash deste cookie).
      const m = await marcaDoGiro(env, oldHash, now);
      if (m && m.uid === uid && m.sid === cur.row.sid) throw sessaoGirada();
      throw entrarDeNovo();
    }
    return json({ ok: true, conta: uid }, 200, { "Set-Cookie": sessionCookie(token, exp - now) });
  }
  // O link de convite dá acesso às boas-vindas. A pessoa informa o endereço completo no cadastro.
  if (path === "/auth/convite") {
    const { ih } = await hashDoConvite(b.convite);
    // #173: + a data de fim da fase de testes da fase DO convite (#165; convite sem fase = fase vigente), na mesma consulta (#172: mesmo trabalho).
    // #204: a regra é a de faseDoConvite (fase do convite; sem ela, FASE_VIGENTE), com teste próprio.
    const inv = await env.DB.prepare(`SELECT i.user_id, i.email, i.nome, i.expires_at, i.used_at, i.papel, u.name AS por, t.name AS dono_reset,
        CASE WHEN f.id IS NULL THEN (${FASE_VIGENTE("fim_testes")}) ELSE f.fim_testes END AS fim_testes
      FROM invites i LEFT JOIN user u ON u.id = i.created_by LEFT JOIN user t ON t.id = i.user_id LEFT JOIN fase f ON f.id = i.fase_id WHERE i.code_hash = ?1`).bind(ih)
      .first<{ user_id: string | null; email: string | null; nome: string | null; expires_at: number; used_at: number | null; papel: string | null; por: string | null; dono_reset: string | null; fim_testes: string | null }>();
    if (inviteState(inv, now) !== "ok" || (!inv!.user_id && !inv!.email)) throw conviteInvalido(); // #172: inexistente, usado, vencido e antigo = igual
    const nomePublico = (nome: string | null) => nome && /[^\s@]+@[^\s@]+\.[^\s@]+/.test(nome) ? null : nome;
    return json({
      reset: !!inv!.user_id,
      admin: inv!.papel === "owner", // #268 a tela do convite diz "Conta de administração"
      nome: nomePublico(inv!.user_id ? inv!.dono_reset : inv!.nome),
      emailMascarado: inv!.user_id ? null : emailMascarado(inv!.email),
      por: nomePublico(inv!.por) ?? "o dono do app",
      expiresAt: inv!.expires_at,
      fimTestes: inv!.fim_testes ?? null,
    });
  }
  if (path === "/auth/register/options") return await registerOptions(req, env, b, quem, now);
  if (path === "/auth/setup/conferir") return await conferirSetup(env, b, now);
  if (path === "/auth/google/inicio") return await googleInicio(req, env, b, now, turnstileOk); // #170 (só chega aqui com o Google ligado)
  if (path === "/auth/register") return await register(req, env, b, quem, now);
  if (path === "/auth/recover") {
    const code = normalizeCode(b.codigo, RECOVERY_LEN);
    if (!code) throw new HttpError(400, "código no formato XXXX-XXXX-XX");
    const ch = await sha256Hex("rc:" + code);
    const r = await env.DB.prepare("SELECT user_id, used_at FROM recovery_codes WHERE code_hash = ?1").bind(ch).first<{ user_id: string; used_at: number | null }>();
    // #172 espera por CÓDIGO (não por conta nem IP): quem insiste no mesmo código espera 1 s, 2 s, 4 s… até 15 min, sem travar
    // os outros códigos da conta. Inexistente e usado fazem o mesmo trabalho (lê e grava a chave) e dão a mesma sequência de status.
    const alvo = await chaveAlvo(env, req, "codigo", ch);
    await exigirAlvoLivre(env, alvo, now);
    if (!r || r.used_at != null) {
      await anotarFalhaAlvo(env, alvo, now);
      const erro = new HttpError(401, "código inválido ou já usado");
      throw r ? erroDaConta(erro, r.user_id) : erro;
    }
    // Um batch só (transação): o código é queimado e a sessão só nasce se ESTA requisição o queimou.
    const s = await sessionStmt(env, r.user_id, req, "recuperacao", now, { cond: "EXISTS (SELECT 1 FROM recovery_codes WHERE code_hash = ?1 AND user_id = ?2 AND used_at = ?3)", condArgs: [ch, r.user_id, now], reauth: true, avisoOk: await avisoDeAparelho(env, r.user_id, req, now), herda: { de: "recovery_codes", chave: ch } });
    await env.DB.batch([
      env.DB.prepare("UPDATE recovery_codes SET used_at = ?2 WHERE code_hash = ?1 AND user_id = ?3 AND used_at IS NULL").bind(ch, now, r.user_id),
      s.stmt,
      logStmt(env, r.user_id, "login", "recuperacao", "EXISTS (SELECT 1 FROM sessions WHERE id = ?1)", [s.sid]), // #288 só a administração registra
    ]);
    if (!(await env.DB.prepare("SELECT 1 FROM sessions WHERE id = ?1 AND user_id = ?2").bind(s.sid, r.user_id).first())) throw erroDaConta(new HttpError(401, "código inválido ou já usado"), r.user_id);
    await zerarAlvo(env, alvo);
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ?1 AND used_at IS NULL").bind(r.user_id).first<{ n: number }>();
    const papel = await papelDe(env, r.user_id);
    await registrarEvento(req, env, r.user_id, { tipo: "entrada", meio: "codigo" }, now);
    return json({ ok: true, papel, restantes: left?.n ?? 0 }, 200, { "Set-Cookie": s.cookie });
  }
  return json({ error: "rota não encontrada" }, 404);
}

/** Em staging e produção, valores de dev bloqueiam login e chaves. Uma KEK inválida bloqueia o cofre (503 `config`).
 *  Só os NOMES vão ao log, nunca os valores; ao navegador, mensagem genérica. */
export function exigirConfigSegura(env: Env, req: Request, { cofre = false } = {}) {
  if (!ehProducao(env, req)) return;
  const ruins = segredosInseguros(env, { cofre });
  if (!ruins.length) return;
  console.error("config: segredo com valor de desenvolvimento ou curto demais:", ruins.join(","));
  throw new HttpError(503, "indisponível: configuração do servidor incompleta", "config");
}
/** Nenhum dono e nenhuma passkey: o primeiro acesso ainda pode acontecer (mesma contagem do /auth/status). */
async function primeiroAcessoAberto(env: Env): Promise<boolean> {
  const c = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM user WHERE role = 'owner') AS o, (SELECT COUNT(*) FROM passkeys) AS p").first<{ o: number; p: number }>();
  return (c?.o ?? 0) === 0 && (c?.p ?? 0) === 0;
}

/** Primeiro acesso aberto: OWNER_SETUP_CODE (≥ 16) e OWNER_EMAIL configurados, nenhum owner e nenhuma passkey ainda. */
function bootstrapOpen(env: Env, c: { o: number; p: number } | null) {
  return !!env.OWNER_SETUP_CODE && env.OWNER_SETUP_CODE.length >= 16 && !!emailValido(env.OWNER_EMAIL) && (c?.o ?? 0) === 0 && (c?.p ?? 0) === 0;
}

/** #62 cadastro (#173: nome, sobrenome e 18+; sexo e nascimento opcionais) + #375 todos os itens de consentimento obrigatórios (true explícito):
 *  faltou um, a conta não nasce (400, nada gravado). Os itens marcados vão em `aceites`, gravados na mesma batch da conta. */
export function cadastroDe(b: Record<string, unknown>, now: number, env?: Env): Cadastro {
  const r = validarCadastro(b, hojeCadastro(now)); // #204 dia de São Paulo
  if (!r.ok) throw new HttpError(400, r.erros.join("; "), "cadastro");
  const cat = env ? catalogoDe(env) : undefined;
  const a = aceiteDoCadastro(b, cat);
  if (!a.ok) throw new HttpError(400, `aceite o que é obrigatório para criar a conta: ${a.faltam.join(", ")}`, "aceite");
  // #376 formato novo: a versão EXIBIDA de cada item marcado vem junto; outra que não a vigente = 409 (o app relê e pede de novo)
  if (typeof b.itens === "object" && b.itens !== null && !Array.isArray(b.itens)) {
    const marcados = a.itens.filter((i) => (b.itens as Record<string, unknown>)[i] === true);
    const cv = conferirVersoes(marcados, b.versoes, cat, true);
    if (cv.erro) throw new HttpError(400, cv.erro, "aceite");
    if (!cv.ok) throw new HttpError(409, "o texto do aceite mudou: recarregue e aceite de novo", "versao_mudou");
  }
  return { ...r.valor!, aceites: a.itens };
}

/** #204 No fim da cerimônia, a idade do cadastro guardado no início é conferida de novo (regra e dia de agora). */
export function exigirCadastroAindaValido(cad: Cadastro | undefined, now: number) {
  if (!cadastroAindaValido(cad, hojeCadastro(now))) throw new HttpError(400, "nascimento: idade de 18 a 110 anos", "cadastro");
}

/** #174 Por que o primeiro acesso foi recusado, para o dono ver no `wrangler tail`. Só a categoria e a hora: nunca o código digitado, o configurado nem o e-mail. */
type MotivoPrimeiroAcesso = "codigo_errado" | "email_errado" | "fechado" | "segredo_ausente_ou_curto";
const logPrimeiroAcesso = (motivo: MotivoPrimeiroAcesso, now: number) => console.warn(`primeiro_acesso: ${motivo} ${new Date(now).toISOString()}`);
/** Primeiro acesso fechado (já há dono ou passkey, ou faltam os secrets) → 403, igual em toda rota do setup. */
async function exigirPrimeiroAcessoAberto(env: Env, now: number) {
  const c = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM user WHERE role = 'owner') AS o, (SELECT COUNT(*) FROM passkeys) AS p").first<{ o: number; p: number }>();
  if (!bootstrapOpen(env, c)) { logPrimeiroAcesso((c?.o ?? 0) > 0 || (c?.p ?? 0) > 0 ? "fechado" : "segredo_ausente_ou_curto", now); throw new HttpError(403, "o primeiro acesso já foi feito"); }
}
/** OWNER_SETUP_CODE (hash + tempo constante) E e-mail do OWNER_EMAIL (`mesmoEmail`). As duas comparações rodam sempre, qualquer
 *  que seja a errada, e o erro é um só (`setup_errado`): quem tenta não descobre qual dos dois errou. Vazio = errado. */
async function exigirSetupCerto(env: Env, setup: unknown, email: unknown, now: number) {
  const got = typeof setup === "string" ? setup.trim() : "";
  const codigoOk = timingSafeEqualHex(await sha256Hex(got), await sha256Hex(env.OWNER_SETUP_CODE!));
  // #204 o e-mail também passa por hash + tempo constante (mesma regra do mesmoEmail: normalizado, vazio nunca confere), sempre,
  // qualquer que seja o resultado do código: os dois caminhos fazem o mesmo trabalho, e o teste confere isso pelas chamadas de hash
  const hashEmail = (v: unknown) => sha256Hex("email:" + (emailValido(v) ?? ""));
  const emailOk = timingSafeEqualHex(await hashEmail(email), await hashEmail(env.OWNER_EMAIL)) && emailValido(email) !== null;
  if (!got || !codigoOk || !emailOk) { logPrimeiroAcesso(!got || !codigoOk ? "codigo_errado" : "email_errado", now); throw new HttpError(403, "código de configuração ou e-mail errado", "setup_errado"); }
}
/** #173 POST /auth/setup/conferir { setup, email }: o passo 1 do primeiro acesso confere na hora, sem esperar o Face ID.
 *  Certo → { ok: true }; errado → `setup_errado`, que o `tentativa` conta (IP e global do setup) e devolve como { ok: false }.
 *  Não cria desafio, sessão nem conta, e nunca devolve o que foi digitado nem o configurado. */
async function conferirSetup(env: Env, b: Record<string, unknown>, now: number): Promise<Response> {
  await exigirPrimeiroAcessoAberto(env, now);
  str(b.setup, "setup", 256, false); str(b.email, "email", 254, false); // tipo e tamanho (o valor nunca volta na mensagem)
  await exigirSetupCerto(env, b.setup, b.email, now);
  return json({ ok: true });
}

async function registerOptions(req: Request, env: Env, b: Record<string, unknown>, quem: Quem, now: number): Promise<Response> {
  let data: ChallengeData, targetUid: string, userName: string;
  if (b.setup != null) {
    // #62: o dono nasce SÓ aqui, com o OWNER_SETUP_CODE E o e-mail igual ao secret OWNER_EMAIL, e nasce vazio.
    // O código é exigido sempre antes do Face ID (vazio = errado). Fecha para sempre quando já existe owner ou qualquer passkey.
    await exigirPrimeiroAcessoAberto(env, now);
    await exigirSetupCerto(env, b.setup, b.email, now); // a resposta é a mesma para os dois
    const cad = cadastroDe(b, now, env); // #165: o dono fica fora da conta de vagas
    targetUid = crypto.randomUUID(); userName = cad.nome;
    data = { mode: "bootstrap", uid: targetUid, nome: cad.nome, email: emailValido(env.OWNER_EMAIL), nova: true, cadastro: cad };
  } else if (b.convite != null) {
    const { ih } = await hashDoConvite(b.convite);
    const inv = await env.DB.prepare("SELECT i.user_id, i.email, i.expires_at, i.used_at, i.papel, i.created_by, u.role AS por_role FROM invites i LEFT JOIN user u ON u.id = i.created_by WHERE i.code_hash = ?1").bind(ih)
      .first<{ user_id: string | null; email: string | null; expires_at: number; used_at: number | null; papel: string | null; created_by: string; por_role: string | null }>();
    if (inviteState(inv, now) !== "ok" || (!inv!.user_id && !inv!.email)) throw conviteInvalido(); // #172: um erro só
    if (inv!.papel === "owner") {
      // #234 convite da conta de administração: e-mail do convite, cadastro e quem convidou ainda é o owner. Não ocupa vaga.
      if (inv!.por_role !== "owner") throw conviteInvalido();
      await conferirEmailDoConvite(env, req, ih, b.email, inv!.email!, now);
      const cad: Cadastro = { ...cadastroDe(b, now, env), sexo: null, nascimento: null }; // a administração guarda só nome e sobrenome
      targetUid = crypto.randomUUID(); userName = cad.nome;
      data = { mode: "convite", uid: targetUid, invite: ih, nome: cad.nome, email: inv!.email, nova: true, cadastro: cad, admin: true, antigo: inv!.created_by };
    } else if (inv!.user_id) {
      const u = await env.DB.prepare("SELECT name, em_revisao FROM user WHERE id = ?1").bind(inv!.user_id).first<{ name: string | null; em_revisao: number }>();
      if (u?.em_revisao) throw conviteInvalido(); // #635 link de reset de antes da marca não entra na conta em revisão
      targetUid = inv!.user_id; userName = u?.name ?? "Ciclo";
      data = { mode: "reset", uid: targetUid, invite: ih, nome: userName }; // só o hash vai ao banco
    } else {
      // #62: o convite é amarrado ao e-mail; outro e-mail = recusado (#172: com espera que dobra por convite)
      await conferirEmailDoConvite(env, req, ih, b.email, inv!.email!, now);
      const cad = cadastroDe(b, now, env);
      // #165: este convite já reservou a vaga; aqui só confere se as contas não passaram do teto da fase dele (o teto pode ter baixado)
      const fase = await faseDoConvite(env, ih);
      if ((await contasNaoDono(env)) >= tetoVigente(fase, env.MAX_USERS)) throw semVagas(fase);
      await exigirCotaGlobal(env, now); // #56: a 95% do grátis, conta nova por convite para (o dono ainda cria convite e reseta acesso)
      targetUid = crypto.randomUUID(); userName = cad.nome;
      data = { mode: "convite", uid: targetUid, invite: ih, nome: cad.nome, email: inv!.email, nova: true, cadastro: cad };
    }
  } else {
    // #62: adicionar passkey é ação sensível (sessão destravada + Face ID recente), conferida aqui e de novo no /auth/register
    const { uid } = await contaParaAdicionar(req, env, quem, now);
    const me = await env.DB.prepare("SELECT name FROM user WHERE id = ?1").bind(uid).first<{ name: string | null }>();
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?1").bind(uid).first<{ n: number }>();
    if ((n?.n ?? 0) >= MAX_PASSKEYS) throw new HttpError(409, `máximo de ${MAX_PASSKEYS} passkeys; apague uma`);
    targetUid = uid; userName = me?.name ?? "Ciclo";
    data = { mode: "adicionar", uid };
  }
  const { results: ex } = data.nova ? { results: [] as { id: string }[] }
    : await env.DB.prepare("SELECT id FROM passkeys WHERE user_id = ?1").bind(targetUid).all<{ id: string }>();
  const c = await newChallenge(env, "registro", data.nova ? null : targetUid, data, now);
  return json({
    challengeId: c.id,
    options: {
      challenge: c.challenge, rp: { name: "Ciclo", id: new URL(req.url).hostname },
      user: { id: b64urlEncode(te.encode(targetUid)), name: userName, displayName: userName },
      pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
      timeout: 120_000, attestation: "none",
      authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
      excludeCredentials: ex.map((r) => ({ type: "public-key", id: r.id })),
    },
  });
}

async function register(req: Request, env: Env, b: Record<string, unknown>, quem: Quem, now: number): Promise<Response> {
  const c = await takeChallenge(env, b.challengeId, "registro", now, { mode: "registro" });
  const pk = await verifyRegistration(req, env, b.credential, c.challenge);
  const d = c.data, uid = d.uid!;
  if (await env.DB.prepare("SELECT 1 FROM passkeys WHERE id = ?1").bind(pk.id).first()) throw new HttpError(409, "esta passkey já está cadastrada");
  const pkInsert = (cond: string, args: unknown[], trava: number | null = null) => env.DB.prepare(
    `INSERT INTO passkeys (id, user_id, public_key, alg, counter, transports, synced, created_at, apagar_apos) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 WHERE ${cond.replace(/\?(\d+)/g, (_m, n) => `?${Number(n) + 9}`)}`)
    .bind(pk.id, uid, JSON.stringify(pk.jwk), pk.jwk.alg, pk.counter, JSON.stringify(pk.transports), pk.synced ? 1 : 0, now, trava, ...args);
  let codes: string[] | undefined, passkeysAntigas = 0;
  let s: Awaited<ReturnType<typeof sessionStmt>> | undefined;
  if (d.mode === "convite" || d.mode === "reset") {
    const ih = d.invite!; // já é o hash (auth_challenge.data nunca guarda o código)
    // Tudo numa transação: o convite só é gasto se ainda vale; o resto só acontece se ESTE convite foi gasto por esta conta.
    const used = "EXISTS (SELECT 1 FROM invites WHERE code_hash = ?1 AND used_by = ?2 AND used_at = ?3)";
    const usedArgs = [ih, uid, now];
    const rc = await recoveryStmts(env, uid, now, used, usedArgs);
    s = await sessionStmt(env, uid, req, "passkey", now, { cond: used, condArgs: usedArgs, reauth: true });
    const cad = d.cadastro;
    if (d.mode === "convite" && !cad) throw new HttpError(400, "desafio inválido");
    if (d.mode === "convite") exigirCadastroAindaValido(cad, now);
    // #165: teto da fase do convite; o convite usado já reservou a vaga, então só as contas não-dono entram na conta (não conta duas vezes)
    const fase = d.mode === "convite" ? await faseDoConvite(env, ih) : null;
    const teto = tetoVigente(fase, env.MAX_USERS);
    const stmts = d.mode === "convite" && d.admin
      ? await stmtsContaAdmin(env, req, ih, uid, d, now, used, usedArgs)
      : d.mode === "convite"
      ? [
        env.DB.prepare(`INSERT INTO user (id, email, name, sobrenome, sexo, nascimento, role, created_at, last_seen_at, fase_id)
          SELECT ?1, ?2, ?3, ?7, ?8, ?9, 'user', ?4, ?4, (SELECT fase_id FROM invites WHERE code_hash = ?6)
          WHERE ${CONTAS_VAGA} < ?5 AND EXISTS (SELECT 1 FROM invites WHERE code_hash = ?6 AND used_at IS NULL AND user_id IS NULL AND expires_at > ?4)`)
          .bind(uid, d.email ?? syntheticEmail(uid), d.nome!, now, teto, ih, cad!.sobrenome, cad!.sexo, cad!.nascimento),
        env.DB.prepare("UPDATE invites SET used_by = ?2, used_at = ?3 WHERE code_hash = ?1 AND used_at IS NULL AND user_id IS NULL AND expires_at > ?3 AND EXISTS (SELECT 1 FROM user WHERE id = ?2)")
          .bind(ih, uid, now),
        ...await consentStmts(env, req, uid, now, used, usedArgs, cad!.aceites),
      ]
      : [
        env.DB.prepare(`UPDATE invites SET used_by = ?2, used_at = ?3 WHERE code_hash = ?1 AND used_at IS NULL AND user_id = ?2 AND expires_at > ?3 AND ${SEM_REVISAO("?2")}`).bind(ih, uid, now),
        // reset de acesso: passkeys, sessões, códigos e o Google (#170) antigos deixam de valer (os dados ficam)
        ...["passkeys", "sessions", "recovery_codes", "user_google"].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?2 AND ${used}`).bind(ih, uid, now)),
        ...revogarStmts(env, null, uid, now, ["transferencia_google"], "privacidade", used, usedArgs), // #642 sem o vínculo, o aceite do envio também sai
      ];
    try {
      const res = await env.DB.batch([...stmts, pkInsert(used, usedArgs), ...rc.stmts, s.stmt]);
      if (d.mode === "reset") passkeysAntigas = res[1]?.meta.changes ?? 0; // o DELETE em passkeys é o 2º do lote do reset
    } catch (e) {
      if (e instanceof Error && /UNIQUE/i.test(e.message)) throw new HttpError(409, "não deu para criar a conta com este convite; peça um novo a quem te convidou"); // sem revelar se o e-mail existe
      throw e;
    }
    const ok = await env.DB.prepare("SELECT 1 FROM invites WHERE code_hash = ?1 AND used_by = ?2 AND used_at = ?3").bind(ih, uid, now).first();
    if (!ok) {
      if (d.mode === "convite" && !d.admin && (await contasNaoDono(env)) >= teto) throw semVagas(fase);
      throw conviteInvalido();
    }
    codes = rc.codes;
  } else if (d.mode === "bootstrap") {
    const cond = "EXISTS (SELECT 1 FROM user WHERE id = ?1 AND role = 'owner')";
    const cad = d.cadastro;
    if (!cad || !d.email || !d.nova) throw new HttpError(400, "desafio inválido");
    exigirCadastroAindaValido(cad, now);
    const rc = await recoveryStmts(env, uid, now, cond, [uid]);
    s = await sessionStmt(env, uid, req, "passkey", now, { cond, condArgs: [uid], reauth: true });
    // #62: o dono nasce vazio, com o e-mail do OWNER_EMAIL (sem promover conta antiga: o caminho do Access saiu)
    // #165: o dono fica fora do teto de vagas (D3: "50 + dono")
    const first = env.DB.prepare(`INSERT INTO user (id, email, name, sobrenome, sexo, nascimento, role, created_at, last_seen_at) SELECT ?1, ?2, ?3, ?5, ?6, ?7, 'owner', ?4, ?4
        WHERE NOT EXISTS (SELECT 1 FROM user WHERE role = 'owner') AND NOT EXISTS (SELECT 1 FROM passkeys)`)
      .bind(uid, d.email, d.nome!, now, cad.sobrenome, cad.sexo, cad.nascimento);
    try {
      await env.DB.batch([first, pkInsert(cond, [uid]), ...rc.stmts, ...await consentStmts(env, req, uid, now, cond, [uid], cad.aceites), s.stmt]);
    } catch (e) {
      if (e instanceof Error && /UNIQUE/i.test(e.message)) throw new HttpError(409, "já existe uma conta com este e-mail; apague-a antes (scripts/limpar-legado.mjs)");
      throw e;
    }
    if (!(await env.DB.prepare("SELECT 1 FROM passkeys WHERE id = ?1 AND user_id = ?2").bind(pk.id, uid).first())) throw new HttpError(403, "o primeiro acesso já foi feito");
    codes = rc.codes;
  } else {
    if (!c.uid || c.uid !== uid) throw new HttpError(400, "desafio inválido");
    // #62: a mesma sessão (destravada, Face ID recente) tem que terminar a cerimônia; nenhuma sessão nova nasce aqui
    const quemAdiciona = await contaParaAdicionar(req, env, quem, now);
    if (quemAdiciona.uid !== uid) throw new HttpError(403, "a passkey é da conta que está aberta neste aparelho");
    const cond = "(SELECT COUNT(*) FROM passkeys WHERE user_id = ?1) < ?2";
    // #288 passkey nova da administração vai para o log, no mesmo batch e só se ela entrou. Alvo `recuperacao` = criada numa
    // sessão aberta por código: trava por 24 h a troca de e-mail, apagar passkey e gerar códigos (TRAVA_RECUPERACAO_MS).
    await env.DB.batch([pkInsert(cond, [uid, MAX_PASSKEYS], quemAdiciona.trava),
      logStmt(env, uid, "passkey_adicionada", quemAdiciona.porCodigo ? "recuperacao" : null, "EXISTS (SELECT 1 FROM passkeys WHERE id = ?1 AND user_id = ?2)", [pk.id, uid])]);
    if (!(await env.DB.prepare("SELECT 1 FROM passkeys WHERE id = ?1").bind(pk.id).first())) throw new HttpError(409, `máximo de ${MAX_PASSKEYS} passkeys`);
  }
  const papel = await papelDe(env, uid);
  await registrarEvento(req, env, uid, [...(passkeysAntigas ? [{ tipo: "passkey_removida", por: "administracao" } as const] : []), { tipo: "passkey_criada" }], now);
  return json({ ok: true, conta: uid, papel, ...(codes ? { codigos: codes } : {}), sincronizada: pk.synced }, 201, // #398 `conta`: o dono da preferência de aparência que o cadastro grava a seguir
     s ? { "Set-Cookie": s.cookie } : {});
}

/** #234 A troca de papel, numa transação só, valendo só se ESTE convite de administração ainda vale e quem o criou ainda é o owner:
 *  o owner atual vira conta de treino (role=user, os dados ficam), a conta nova nasce owner (vazia), os convites e o log passam para ela,
 *  outro convite de administração pendente cai e o log registra. Ordem: rebaixar antes (o índice só deixa um owner). */
async function stmtsContaAdmin(env: Env, req: Request, ih: string, uid: string, d: ChallengeData, now: number, used: string, usedArgs: unknown[]) {
  const cad = d.cadastro!;
  // confere de novo na hora: quem convidou ainda é o owner (o INSERT abaixo ainda exige que ele tenha virado user neste batch)
  const ant = await env.DB.prepare("SELECT role FROM user WHERE id = ?1").bind(d.antigo!).first<{ role: string }>();
  if (ant?.role !== "owner") throw conviteInvalido();
  const valido = "EXISTS (SELECT 1 FROM invites WHERE code_hash = ?1 AND papel = 'owner' AND created_by = ?2 AND used_at IS NULL AND user_id IS NULL AND expires_at > ?3)";
  return [
    env.DB.prepare(`UPDATE user SET role = 'user' WHERE id = ?2 AND role = 'owner' AND ${valido}`).bind(ih, d.antigo!, now),
    env.DB.prepare(`INSERT INTO user (id, email, name, sobrenome, sexo, nascimento, role, created_at, last_seen_at)
        SELECT ?4, ?5, ?6, ?7, NULL, NULL, 'owner', ?3, ?3 WHERE NOT EXISTS (SELECT 1 FROM user WHERE role = 'owner')
          AND EXISTS (SELECT 1 FROM user WHERE id = ?2 AND role = 'user') AND ${valido}`)
      .bind(ih, d.antigo!, now, uid, d.email!, d.nome!, cad.sobrenome),
    env.DB.prepare("UPDATE invites SET used_by = ?2, used_at = ?3 WHERE code_hash = ?1 AND papel = 'owner' AND used_at IS NULL AND user_id IS NULL AND expires_at > ?3 AND EXISTS (SELECT 1 FROM user WHERE id = ?2 AND role = 'owner')")
      .bind(ih, uid, now),
    env.DB.prepare(`DELETE FROM invites WHERE papel = 'owner' AND used_at IS NULL AND ${used}`).bind(...usedArgs),
    env.DB.prepare(`UPDATE invites SET created_by = ?4 WHERE created_by = ?5 AND ${used}`).bind(...usedArgs, uid, d.antigo!),
    env.DB.prepare(`UPDATE admin_log SET user_id = ?4 WHERE user_id = ?5 AND ${used}`).bind(...usedArgs, uid, d.antigo!),
    env.DB.prepare(`INSERT INTO admin_log (user_id, acao, alvo, created_at) SELECT ?2, 'conta_admin_criada', NULL, ?3 WHERE ${used}`).bind(...usedArgs),
    ...await consentStmts(env, req, uid, now, used, usedArgs, cad.aceites),
  ];
}

/** #234 A conta (placeholder `n`) ainda é a de administração NO BANCO: toda escrita de administração e o log levam isto,
 *  no mesmo batch. Se a troca de papel acontecer no meio, nem a ação nem o log ficam com a conta antiga. */
/** #635 A conta `n` não está em revisão: reset de acesso (criar o link e usar) só vale assim. */
const SEM_REVISAO = (n: string) => `NOT EXISTS (SELECT 1 FROM user WHERE id = ${n} AND em_revisao = 1)`;
const MSG_SEM_RESET = "Conta em revisão: o acesso não se reseta. Se a pessoa confirmar que tem 18 anos ou mais, libere e então resete. Cópia dos dados: pelo contato da Política de Privacidade.";
export const OWNER_AINDA = (n: string) => `EXISTS (SELECT 1 FROM user WHERE id = ${n} AND role = 'owner')`;
const desloca = (cond: string, k: number) => cond.replace(/\?(\d+)/g, (_m, n) => `?${Number(n) + k}`);
/** #234 Linha do log de administração (só ação, id do alvo e data; nunca e-mail nem dado de saúde), para ir no batch da ação.
 *  `cond` (placeholders a partir de ?1) amarra o log ao efeito da ação. */
export const logStmt = (env: Env, uid: string, acao: AcaoAdmin, alvo: string | null, cond = "1", condArgs: unknown[] = [], canal: { assunto: AssuntoCanal; prova?: ProvaCanal } | null = null) =>
  env.DB.prepare(`INSERT INTO admin_log (user_id, acao, alvo, created_at, prova, pedido) SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE ${OWNER_AINDA("?1")} AND ${desloca(cond, 6)}`)
    .bind(uid, acao, alvo ? alvo.slice(0, 64) : null, Date.now(), canal?.prova ?? null, canal?.assunto ?? null, ...condArgs); // #621 `prova`: só o tipo
const naoEhMaisAdmin = () => new HttpError(403, "só a conta de administração");

/** #621 As aberturas do contato que são a última coisa registrada daquele assunto naquela conta: nem respondidas, nem desfeitas. */
export const SEM_RESPOSTA = `SELECT a.alvo, a.pedido, a.prova FROM admin_log a WHERE a.pedido IS NOT NULL AND a.alvo IS NOT NULL AND a.acao IN ('canal_exclusao', 'canal_bloqueio', 'canal_renovacao')
  AND NOT EXISTS (SELECT 1 FROM admin_log b WHERE b.alvo = a.alvo AND b.pedido = a.pedido AND b.id > a.id)`;

/** #234 A conta de treino tem o espelho autorizado pela conta de administração (a de administração nunca tem). Só a conta do
 *  dono do app (decisão de 22/12), também para marca antiga. */
export async function espelhoAutorizado(env: Env, uid: string): Promise<boolean> {
  const c = await env.DB.prepare("SELECT email FROM user WHERE id = ?1 AND role = 'user' AND espelho_autorizado = 1 AND deleted_at IS NULL").bind(uid).first<{ email: string }>();
  return !!c && podeMarcarEspelho(c.email, env.OWNER_EMAIL);
}

export { naoEhMaisAdmin }; // #621 titular-canal.ts

// ---- rotas autenticadas em /api/account/* ----
// #234 o roteador (api.ts, rotaPermitida) já barra a conta de treino nas rotas de administração; owner() e o Face ID ficam aqui de novo.
/** Escritas de hoje (contador global, sem dado de conta) e o percentual da faixa (#206). */
const usoDoDia = (env: Env, now: number) => env.DB.prepare("SELECT escritas FROM uso_dia WHERE dia = ?1").bind(diaUtc(now));
const pctDaCota = (linhas: unknown[]) => alertaEscritasDono((linhas as { escritas: number }[])[0]?.escritas ?? 0);
const separacaoDe = (env: Env, uid: string) => env.DB.prepare("SELECT 1 AS x FROM admin_log WHERE user_id = ?1 AND acao = 'conta_admin_criada' LIMIT 1").bind(uid);
/** #311 Esta conta de administração nasceu da separação (há uma conta de treino para entrar)? */
export const contaSeparada = async (env: Env, uid: string) => (await separacaoDe(env, uid).all()).results.length > 0;
export const owner = (u: AuthUser) => { if (u.role !== "owner") throw new HttpError(403, "só a conta de administração"); };

export function registerConta(on: (method: string, path: string, h: Handler) => void) {
  on("GET", "/api/account/devices", async (_req, env, _p, u) => {
    const admin = u.role === "owner", agoraDev = Date.now();
    const [s, p, rc, g0] = await env.DB.batch([
      env.DB.prepare("SELECT id, created_at, expires_at, last_seen_at, user_agent, via, aviso_ok FROM sessions WHERE user_id = ?1 AND expires_at > ?2 AND created_at > ?3 ORDER BY COALESCE(last_seen_at, created_at) DESC LIMIT 50").bind(u.id, Date.now(), Date.now() - SESSION_MAX_MS),
      env.DB.prepare("SELECT id, created_at, last_used_at, synced, transports FROM passkeys WHERE user_id = ?1 ORDER BY created_at").bind(u.id),
      env.DB.prepare("SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ?1 AND used_at IS NULL").bind(u.id),
      env.DB.prepare("SELECT email_no_vinculo, created_at, last_used_at FROM user_google WHERE user_id = ?1").bind(u.id),
    ]);
    const g = g0.results[0] as { email_no_vinculo: string; created_at: number; last_used_at: number | null } | undefined;
    type S = { id: string; created_at: number; expires_at: number; last_seen_at: number | null; user_agent: string | null; via: string; aviso_ok: number | null };
    type P = { id: string; created_at: number; last_used_at: number | null; synced: number; transports: string };
    return json({
      // #62 aviso = login em aparelho novo ainda não confirmado ("Fui eu" / "Não fui eu"); a própria sessão nunca avisa a si mesma
      // #288 sessão da administração já vencida (12 h ou 30 min parada) não aparece como ativa
      sessions: (s.results as S[]).filter((r) => !admin || sessaoAdminViva({ createdAt: r.created_at, lastSeenAt: r.last_seen_at }, agoraDev)).map((r) => ({ id: r.id, aparelho: aparelhoDe(r.user_agent), createdAt: r.created_at, lastSeenAt: r.last_seen_at, expiresAt: r.expires_at, via: r.via, atual: r.id === u.sessionId, aviso: r.aviso_ok == null && r.id !== u.sessionId })),
      passkeys: (p.results as P[]).map((r) => ({ id: r.id, createdAt: r.created_at, lastUsedAt: r.last_used_at, sincronizada: !!r.synced })),
      codigosRestantes: (rc.results[0] as { n: number } | undefined)?.n ?? 0,
      via: u.via ?? null,
      // #170 Google: ligado no servidor (os dois secrets) e o vínculo desta conta (só o e-mail do momento do vínculo e as datas)
      // #288 a administração entra só com passkey: nenhum botão do Google para ela
      google: { disponivel: googleLigado(env) && !admin, conectado: !!g, email: g?.email_no_vinculo ?? null, desde: g?.created_at ?? null, ultimoUso: g?.last_used_at ?? null },
      // #288 só a administração: última troca de e-mail, quando pode trocar de novo e quantas passkeys ela precisa para convidar
      ...(admin ? { admin: await infoAdmin(env, u.id, Date.now()) } : {}),
    });
  });

  // #779 Conta › Segurança: os últimos eventos da própria conta (nunca os de outra, nem para a administração)
  on("GET", "/api/account/eventos", async (_req, env, _p, u) => json({ eventos: await lerEventos(env, u.id) }));

  // #170 Desconectar o Google: Face ID recente e só se sobrar outro jeito de entrar (uma passkey), conferido no mesmo DELETE.
  // No mesmo batch, as sessões abertas pelo Google caem (menos esta) e o aceite é retirado (#642, desconectarGoogle).
  on("DELETE", "/api/account/google", async (req, env, _p, u) => {
    if (!(await desconectarGoogle(req, env, u, "privacidade"))) throw new HttpError(404, "nenhum Google conectado");
    return json({ ok: true });
  });

  on("DELETE", "/api/account/sessions/:id", async (req, env, p, u) => {
    const saiu = await env.DB.prepare("DELETE FROM sessions WHERE id = ?1 AND user_id = ?2 RETURNING user_agent").bind(p.id, u.id).first<{ user_agent: string | null }>();
    if (!saiu) throw new HttpError(404, "sessão não encontrada");
    await registrarEvento(req, env, u.id, { tipo: "sessao_encerrada", ua: saiu.user_agent }); // #779 o aparelho que saiu, não o que deu a ordem
    return p.id === u.sessionId ? json({ ok: true }, 200, { "Set-Cookie": CLEAR_SESSION }) : json({ ok: true });
  });

  // #62 "Fui eu": o aviso de login em aparelho novo some. Só para OUTRA sessão e com Face ID recente (quem entrou não se "aprova").
  on("POST", "/api/account/sessions/:id/ok", async (_req, env, p, u) => {
    exigirFaceIdDoPapel(u); // #288 na administração, só a passkey
    if (p.id === u.sessionId) throw new HttpError(400, "o aviso é para confirmar outro aparelho");
    const r = await env.DB.prepare("UPDATE sessions SET aviso_ok = ?3 WHERE id = ?1 AND user_id = ?2").bind(p.id, u.id, Date.now()).run();
    if (!r.meta.changes) throw new HttpError(404, "sessão não encontrada");
    return json({ ok: true });
  });

  // "Sair de todos" (e "Não fui eu"): toda sessão da conta (inclusive esta) deixa de valer na hora. Tokens do Claude ficam (revogue em Conta).
  on("POST", "/api/account/logout-all", async (req, env, _p, u) => {
    exigirFaceIdDoPapel(u); // #288 na administração, só a passkey
    const r = await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(u.id).run();
    if (r.meta.changes) await registrarEvento(req, env, u.id, { tipo: "sessoes_encerradas" });
    return json({ ok: true, encerradas: r.meta.changes }, 200, { "Set-Cookie": CLEAR_SESSION });
  });

  on("DELETE", "/api/account/passkeys/:id", async (req, env, p, u) => {
    exigirFaceIdDoPapel(u); // #62: apagar passkey pede Face ID (#288: na administração, só a passkey)
    await exigirSemTravaRecuperacao(env, u, Date.now());
    const passkey = "SELECT 1 FROM passkeys WHERE id = ?1 AND user_id = ?2";
    if (!(await env.DB.prepare(passkey).bind(p.id, u.id).first())) throw new HttpError(404, "passkey não encontrada");
    // #288 o log (só da administração) vai antes do DELETE, condicionado à passkey existir e não ser a única; um batch só
    const pode = `EXISTS (${passkey}) AND (SELECT COUNT(*) FROM passkeys WHERE user_id = ?2) > 1`;
    await env.DB.batch([
      logStmt(env, u.id, "passkey_removida", null, pode, [p.id, u.id]),
      env.DB.prepare(`DELETE FROM passkeys WHERE id = ?1 AND user_id = ?2 AND (SELECT COUNT(*) FROM passkeys WHERE user_id = ?2) > 1`).bind(p.id, u.id),
    ]);
    if (await env.DB.prepare(passkey).bind(p.id, u.id).first()) throw new HttpError(409, "é a sua única passkey: adicione outra antes de apagar");
    await registrarEvento(req, env, u.id, { tipo: "passkey_removida" });
    return json({ ok: true });
  });

  on("POST", "/api/account/recovery-codes", async (req, env, _p, u) => {
    exigirFaceIdDoPapel(u); // #62: ver os códigos de recuperação pede Face ID (#288: na administração, só a passkey)
    await exigirSemTravaRecuperacao(env, u, Date.now());
    // #617 código gerado numa sessão do Google herda o prazo: não é desvio para confirmar a eliminação
    const now = Date.now(), rc = await recoveryStmts(env, u.id, now, "1", [], travaDaCredencialNova(u, now));
    await env.DB.batch([env.DB.prepare("DELETE FROM recovery_codes WHERE user_id = ?1").bind(u.id), ...rc.stmts]);
    await registrarEvento(req, env, u.id, { tipo: "codigos_novos" }, now);
    return json({ codigos: rc.codes, aviso: "guarde agora: os códigos não aparecem de novo" }, 201);
  });

  // ---- owner: pessoas e convites (nunca dado de saúde: só nome, papel, criação e último acesso) ----
  // #311 a releitura automática da faixa: só o percentual (sem pessoas, convites nem registro) e não conta como uso (core)
  on("GET", "/api/account/cota", async (_req, env, _p, u) => {
    owner(u);
    exigirFaceIdAdmin(u);
    return json({ alertaEscritasPct: pctDaCota((await usoDoDia(env, Date.now()).all()).results) });
  });

  on("GET", "/api/account/people", async (_req, env, _p, u) => {
    owner(u);
    exigirFaceIdAdmin(u); // #234: ver a lista de participantes também é ação de administração
    const now = Date.now(), PELO_CANAL = "FROM pedido_titular p WHERE p.user_id = user.id AND p.origem = 'canal' AND p.estado = 'em_carencia'";
    const [pp, inv, uso, lg, sep, resp] = await env.DB.batch([
      env.DB.prepare(`SELECT id, name, email, role, espelho_autorizado, em_revisao, created_at, last_seen_at, CASE WHEN bloqueado_ate > ?2 THEN bloqueado_ate END AS bloqueado_ate, bloqueio_renovado,
        (SELECT p.executar_em ${PELO_CANAL}) AS canal_ate, (SELECT p.codigo ${PELO_CANAL}) AS canal_codigo, (SELECT p.recebido_em ${PELO_CANAL}) AS canal_recebido, (SELECT p.prova ${PELO_CANAL} AND p.respondido_em IS NULL) AS canal_sem_resposta, CASE WHEN em_revisao THEN ${sqlAbertura("user.id")} END AS revisao_desde FROM user ORDER BY created_at LIMIT ?1`).bind(TETO_LISTA, now),
      env.DB.prepare("SELECT id, email, nome, user_id, papel, created_at, expires_at FROM invites WHERE created_by = ?1 AND used_at IS NULL AND expires_at > ?2 ORDER BY created_at DESC LIMIT 50").bind(u.id, now),
      usoDoDia(env, now),
      env.DB.prepare("SELECT acao, alvo, created_at, prova FROM admin_log WHERE user_id = ?1 ORDER BY created_at DESC, id DESC LIMIT 50").bind(u.id),
      // #311 `separada` vem do servidor: o log devolve só as 50 mais recentes e a linha conta_admin_criada pode ter saído dele
      separacaoDe(env, u.id),
      env.DB.prepare(SEM_RESPOSTA), // #621 o que o contato abriu e ainda não foi respondido à pessoa
    ]);
    type R = { id: string; name: string | null; email: string; bloqueado_ate: number | null; bloqueio_renovado: number; canal_ate: number | null; canal_codigo: string | null; canal_recebido: number | null; canal_sem_resposta: ProvaCanal | null; role: string; espelho_autorizado: number; em_revisao: number; created_at: number; last_seen_at: number | null; revisao_desde: number | null };
    type I = { id: string; email: string | null; nome: string | null; user_id: string | null; papel: string | null; created_at: number; expires_at: number };
    type L = { acao: AcaoAdmin; alvo: string | null; created_at: number; prova: ProvaCanal | null };
    const { fase, vagas, motivo } = await vagasAgora(env, now);
    const semResposta = resp.results as { alvo: string; pedido: AssuntoCanal; prova: ProvaCanal }[];
    /** O pedido que segue de pé e falta responder, com o que a resposta precisa dizer (o código some daqui depois do "respondi"). */
    const aResponder = (r: R): ParaResponder[] => [
      // a data certa nasce com a resposta: até lá, a mais cedo que ela pode ser
      ...(r.canal_sem_resposta ? [{ assunto: "exclusao" as const, prova: r.canal_sem_resposta, ate: executarRespondido(r.canal_ate!, now), codigo: r.canal_codigo!, recebidoEm: r.canal_recebido! }] : []),
      ...semResposta.filter((x) => x.alvo === r.id && x.pedido === "bloqueio" && r.bloqueado_ate).map((x) => ({ assunto: "bloqueio" as const, prova: x.prova, ate: r.bloqueado_ate! })),
    ];
    // #618 alerta da administração: eliminações vencidas há mais de 2 h e não terminadas, em qualquer estado e com o executor em
    // qualquer modo; e, por 7 dias, a categoria confirmada que venceu sem apagar. Só o número e os dias de atraso da mais antiga,
    // sem dizer de quem (docs/18 §4.2)
    const atraso = await env.DB.prepare(`SELECT COUNT(*) AS n, MIN(executar_em) AS t FROM pedido_titular
      WHERE (executar_em < ?1 AND estado IN ('em_carencia', 'executando', 'executado', 'falhou'))
        OR (estado = 'expirado' AND tipo = 'eliminar_categoria' AND confirmado_em IS NOT NULL AND encerrado_em >= ${diaSql("?2")})`)
      .bind(now - ATRASO_ALERTA_MS, now - ALERTA_EXPIRADO_MS).first<{ n: number; t: number | null }>();
    return json({
      pedidosAtrasados: atraso?.n ?? 0, pedidosAtrasadosDias: atraso?.t == null ? 0 : Math.floor((now - atraso.t) / DIA_ATRASO_MS),
      // #165: fase vigente, vagas (contas não-dono + convites pendentes; o número vem sempre daqui) e por que não dá para convidar
      fase: fase ? faseDto(fase) : null, vagas, motivo,
      alertaEscritasPct: pctDaCota(uso.results),
      people: (pp.results as R[]).map((r) => ({ id: r.id, nome: r.name ?? "Sem nome", role: r.role, espelhoAutorizado: !!r.espelho_autorizado, emRevisao: !!r.em_revisao,
        ...(r.role === "user" && podeMarcarEspelho(r.email, env.OWNER_EMAIL) ? { podeEspelho: true } : {}), // #620 a tela só oferece para a conta de treino do dono (o e-mail não sai)
        ...(r.canal_ate ? { canalExclusaoEm: r.canal_ate } : {}), ...(r.bloqueado_ate ? { bloqueadoAte: r.bloqueado_ate, bloqueioRenovado: !!r.bloqueio_renovado } : {}), // #621 só o que o contato abriu
        ...(((x) => (x.length ? { responder: x } : {}))(aResponder(r))),
        ...(r.revisao_desde ? { revisaoAte: prazoRevisao(r.revisao_desde) } : {}), createdAt: r.created_at, lastSeenAt: r.last_seen_at, eu: r.id === u.id })),
      invites: (inv.results as I[]).map((r) => ({ id: r.id, email: r.email, nome: r.nome, reset: !!r.user_id, admin: r.papel === "owner", createdAt: r.created_at, expiresAt: r.expires_at })),
      separada: sep.results.length > 0,
      log: (lg.results as L[]).map((r) => ({ acao: r.acao, alvo: r.alvo, em: r.created_at, ...(r.prova ? { prova: r.prova } : {}) })),
    });
  });

  on("POST", "/api/account/invites", async (req, env, _p, u) => {
    owner(u);
    exigirFaceIdAdmin(u); // #62: convidar pede Face ID
    await exigirDuasPasskeys(env, u); // #288 aparelho principal + reserva antes de convidar
    const b = await readJson<Record<string, unknown>>(req, 2 * 1024);
    // #62: convite amarrado ao e-mail e com o nome de quem foi convidado (aparece nas boas-vindas)
    const email = emailValido(str(b.email, "email", 254));
    if (!email) throw new HttpError(400, "e-mail inválido");
    const nome = nomeValido(b.nome);
    if (!nome) throw new HttpError(400, "nome de 1 a 40 letras");
    // #165: o convite entra na fase vigente; fase fechada não emite convite novo (os já emitidos valem até vencer)
    const fase = await faseVigente(env);
    if (!fase || !fase.aberta) throw new HttpError(409, fase ? `a fase ${fase.nome} está fechada: abra a fase para convidar` : "nenhuma fase aberta", "fase_fechada");
    if (await env.DB.prepare("SELECT 1 FROM user WHERE email = ?1").bind(email).first()) throw new HttpError(409, "já existe uma conta com este e-mail");
    const r = await createInvite(req, env, u.id, null, email, nome, { fase: fase.id, teto: tetoVigente(fase, env.MAX_USERS) }, { log: "convite_criado", minPasskeys: minPasskeysDe(u) });
    if (!r) { await exigirDuasPasskeys(env, u); throw semVagas(fase); }
    return json(r, 201);
  });

  // #234 Convite de uso único da conta de administração (o passo manual da troca, docs/05): o dono cria a passkey dela com este link.
  // Quando usado, a conta nova vira owner e esta vira conta de treino (role=user, com os dados). Só um pendente; depois de usado, não nasce outro.
  on("POST", "/api/account/invites/admin", async (req, env, _p, u) => {
    owner(u);
    exigirFaceIdAdmin(u);
    await exigirDuasPasskeys(env, u); // #288 também o convite da administração
    const b = await readJson<Record<string, unknown>>(req, 2 * 1024);
    const email = emailValido(str(b.email, "email", 254));
    if (!email) throw new HttpError(400, "e-mail inválido");
    const nome = nomeValido(b.nome);
    if (!nome) throw new HttpError(400, "nome de 1 a 40 letras");
    if (await env.DB.prepare("SELECT 1 FROM invites WHERE papel = 'owner' AND used_at IS NOT NULL LIMIT 1").first()) throw new HttpError(409, "a conta de administração já foi separada", "admin_separado");
    if (await env.DB.prepare("SELECT 1 FROM user WHERE email = ?1").bind(email).first()) throw new HttpError(409, "já existe uma conta com este e-mail: use outro para a conta de administração");
    // só um pendente (índice único parcial): apagar o anterior e criar o novo vão no mesmo batch; vale 1 hora
    const antes = [env.DB.prepare(`DELETE FROM invites WHERE papel = 'owner' AND used_at IS NULL AND ${OWNER_AINDA("?1")}`).bind(u.id)];
    const r = await createInvite(req, env, u.id, null, email, nome, undefined, { papel: "owner", antes, log: "convite_admin_criado", minPasskeys: minPasskeysDe(u) });
    if (!r) { await exigirDuasPasskeys(env, u); throw naoEhMaisAdmin(); }
    return json(r, 201);
  });

  on("DELETE", "/api/account/invites/:id", async (_req, env, p, u) => {
    owner(u);
    exigirFaceIdAdmin(u); // #234
    const meu = "EXISTS (SELECT 1 FROM invites WHERE id = ?1 AND created_by = ?2 AND used_at IS NULL)";
    if (!(await env.DB.prepare(`SELECT ${meu} AS x`).bind(p.id, u.id).first<{ x: number }>())?.x) throw new HttpError(404, "convite não encontrado");
    // log antes do DELETE, condicionado ao convite ainda existir; os dois só valem com a conta ainda owner
    await env.DB.batch([
      logStmt(env, u.id, "convite_revogado", p.id, meu, [p.id, u.id]),
      env.DB.prepare(`DELETE FROM invites WHERE id = ?1 AND created_by = ?2 AND used_at IS NULL AND ${OWNER_AINDA("?2")}`).bind(p.id, u.id),
    ]);
    return json({ ok: true });
  });

  // ---- #165 fases (só o dono, com Face ID recente): ver, abrir a próxima e editar teto, fim da fase de testes e aberta ----
  on("GET", "/api/account/fases", async (_req, env, _p, u) => {
    owner(u);
    exigirFaceIdAdmin(u);
    const { results } = await env.DB.prepare(`SELECT ${FASE_COLS} FROM fase ORDER BY created_at DESC, rowid DESC LIMIT 100`).all<FaseRow>();
    const { vagas, motivo } = await vagasAgora(env, Date.now());
    return json({ fases: results.map(faseDto), vigente: results[0]?.id ?? null, vagas, motivo });
  });

  on("POST", "/api/account/fases", async (req, env, _p, u) => {
    owner(u);
    exigirFaceIdAdmin(u);
    const b = await readJson<Record<string, unknown>>(req, 2 * 1024);
    const r = validarFase(b, "criar", { hoje: new Date().toISOString().slice(0, 10) });
    if (!r.ok) throw new HttpError(400, r.erros.join("; "));
    const v = r.valor, id = faseIdDe(v.nome)!;
    // Copia as cotas da fase anterior; na primeira, usa as cotas padrão.
    const ant = await faseVigente(env), now = Date.now();
    try {
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO fase (id, nome, teto, inicio, fim_testes, aberta, cota_escritas_dia, cota_r2_mb, created_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 WHERE ${OWNER_AINDA("?10")}`)
          .bind(id, v.nome, v.teto, v.inicio, v.fimTestes, v.aberta ? 1 : 0, ant?.cota_escritas_dia ?? COTA_ESCRITAS_DIA, ant?.cota_r2_mb ?? Math.round(CONTA_R2_MAX_BYTES / 1048576),
            Math.max(now, (ant?.created_at ?? 0) + 1), u.id),
        logStmt(env, u.id, "fase_criada", id, "EXISTS (SELECT 1 FROM fase WHERE id = ?1)", [id]),
      ]);
    } catch (e) {
      if (e instanceof Error && /UNIQUE|PRIMARY/i.test(e.message)) throw new HttpError(409, "já existe uma fase com esse nome");
      throw e;
    }
    const f = await env.DB.prepare(`SELECT ${FASE_COLS} FROM fase WHERE id = ?1`).bind(id).first<FaseRow>();
    if (!f) throw naoEhMaisAdmin();
    return json({ fase: faseDto(f) }, 201);
  });

  on("PATCH", "/api/account/fases/:id", async (req, env, p, u) => {
    owner(u);
    exigirFaceIdAdmin(u);
    const b = await readJson<Record<string, unknown>>(req, 2 * 1024);
    const f = FASE_ID_RE.test(p.id) ? await env.DB.prepare(`SELECT ${FASE_COLS} FROM fase WHERE id = ?1`).bind(p.id).first<FaseRow>() : null;
    if (!f) throw new HttpError(404, "fase não encontrada");
    const r = validarFase(b, "editar", { hoje: new Date().toISOString().slice(0, 10), inicio: f.inicio });
    if (!r.ok) throw new HttpError(400, r.erros.join("; "));
    const v = r.valor, has = (k: keyof typeof v) => Object.prototype.hasOwnProperty.call(v, k) ? 1 : 0;
    // CASE WHEN ?n THEN valor ELSE coluna: só o que veio muda. Baixar o teto não derruba ninguém: só barra convite e conta nova.
    const upd = env.DB.prepare(`UPDATE fase SET teto = CASE WHEN ?2 THEN ?3 ELSE teto END, fim_testes = CASE WHEN ?4 THEN ?5 ELSE fim_testes END,
        aberta = CASE WHEN ?6 THEN ?7 ELSE aberta END, cota_escritas_dia = COALESCE(?8, cota_escritas_dia),
        cota_r2_mb = COALESCE(?9, cota_r2_mb) WHERE id = ?1 AND ${OWNER_AINDA("?10")}`)
      .bind(f.id, has("teto"), v.teto ?? null, has("fimTestes"), v.fimTestes ?? null, has("aberta"), v.aberta ? 1 : 0, v.cotaEscritasDia ?? null, v.cotaR2Mb ?? null, u.id);
    await env.DB.batch([upd, logStmt(env, u.id, "fase_editada", f.id)]);
    const n = await env.DB.prepare(`SELECT ${FASE_COLS} FROM fase WHERE id = ?1`).bind(f.id).first<FaseRow>();
    return json({ fase: faseDto(n!) });
  });

  // Resetar o acesso de outra pessoa: as sessões e os tokens do Claude caem agora; o convite novo troca as passkeys e os códigos. Os dados ficam.
  on("POST", "/api/account/people/:id/reset", async (req, env, p, u) => {
    owner(u);
    exigirFaceIdAdmin(u);
    await exigirDuasPasskeys(env, u); // #288 o reset também gera convite
    if (p.id === u.id) throw new HttpError(400, "para você mesmo, use um código de recuperação ou adicione uma passkey");
    const t = await env.DB.prepare("SELECT id, em_revisao FROM user WHERE id = ?1").bind(p.id).first<{ id: string; em_revisao: number }>();
    if (!t) throw new HttpError(404, "pessoa não encontrada");
    // #635 o link de reset deixaria quem o recebe entrar como a pessoa e apagar a conta antes do prazo da revisão
    if (t.em_revisao) throw new HttpError(409, MSG_SEM_RESET, "em_revisao");
    // sessões caem e os tokens do Claude dela são revogados agora (quem tinha acesso perde tudo); os dados ficam
    // #234 tudo num batch só com o convite e o log, e só se esta conta ainda é a de administração
    // marcada no meio do caminho: nada cai e o convite não nasce
    const ainda = `${OWNER_AINDA("?2")} AND ${SEM_REVISAO("?1")}`;
    const antes = [
      env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?1 AND ${ainda}`).bind(t.id, u.id),
      env.DB.prepare(`DELETE FROM user_google WHERE user_id = ?1 AND ${ainda}`).bind(t.id, u.id), // #170: o Google antigo não entra mais na conta resetada
      env.DB.prepare(`UPDATE mcp_token SET revoked_at = ?3 WHERE user_id = ?1 AND revoked_at IS NULL AND ${ainda}`).bind(t.id, u.id, Date.now()),
      env.DB.prepare(`UPDATE espelho_token SET revoked_at = ?3 WHERE user_id = ?1 AND revoked_at IS NULL AND ${ainda}`).bind(t.id, u.id, Date.now()), // #216
      ...revogarStmts(env, null, t.id, Date.now(), ["transferencia_google"], "privacidade", ainda, [t.id, u.id]), // #642 por último: `houve` usa a posição
    ];
    let caiu: D1Result[] = [];
    const r = await createInvite(req, env, u.id, t.id, null, null, undefined, { antes, feito: (x) => { caiu = x; }, log: "acesso_resetado", alvoLog: t.id, minPasskeys: minPasskeysDe(u) }); // reset de acesso não ocupa vaga
    if (!r) {
      await exigirDuasPasskeys(env, u);
      if (!(await env.DB.prepare(`SELECT ${SEM_REVISAO("?1")} AS x`).bind(t.id).first<{ x: number }>())?.x) throw new HttpError(409, MSG_SEM_RESET, "em_revisao");
      throw naoEhMaisAdmin();
    }
    // #779 na conta da pessoa, sem dizer quem é a administração. As passkeys antigas só saem quando o link é usado (register)
    const por = "administracao", houve = (i: number) => (caiu[i]?.meta.changes ?? 0) > 0; // posições em `antes`
    await registrarEvento(req, env, t.id, [{ tipo: "acesso_resetado", por }, ...(houve(2) ? [{ tipo: "conector_desligado", por } as const] : []), ...(houve(1) ? [{ tipo: "google_desligado", por } as const] : [])]);
    return json(r, 201);
  });

  // #234 espelho_autorizado: só a conta de administração, com Face ID recente, liga e desliga a marca de uma conta de treino.
  on("PUT", "/api/account/people/:id/espelho", async (req, env, p, u) => {
    owner(u);
    exigirFaceIdAdmin(u);
    const v = validarEspelhoAutorizado(await readJson<unknown>(req, 1024));
    if (!v.ok) throw new HttpError(400, v.erro);
    const alvo = "EXISTS (SELECT 1 FROM user WHERE id = ?1 AND role = 'user' AND deleted_at IS NULL)";
    const conta = await env.DB.prepare("SELECT email, em_revisao FROM user WHERE id = ?1 AND role = 'user' AND deleted_at IS NULL").bind(p.id).first<{ email: string; em_revisao: number }>();
    if (!conta) throw new HttpError(404, "conta de treino não encontrada");
    // decisão do dono (22/12): o espelho é só da conta de treino dele. Desligar vale para qualquer uma
    if (v.valor && !podeMarcarEspelho(conta.email, env.OWNER_EMAIL)) throw new HttpError(403, "o espelho é só da conta de treino do dono do app", "espelho_so_dono", undefined, true);
    if (conta.em_revisao && v.valor) throw new HttpError(409, "a conta está em revisão: decida a revisão antes de autorizar o espelho"); // #565
    await env.DB.batch([
      env.DB.prepare(`UPDATE user SET espelho_autorizado = ?2 WHERE id = ?1 AND role = 'user' AND deleted_at IS NULL AND (?2 = 0 OR em_revisao = 0) AND ${OWNER_AINDA("?3")}`).bind(p.id, v.valor ? 1 : 0, u.id),
      logStmt(env, u.id, v.valor ? "espelho_ligado" : "espelho_desligado", p.id, alvo, [p.id]),
    ]);
    return json({ ok: true, espelhoAutorizado: v.valor });
  });

  // #565 conta em revisão (idade de menor declarada): a administração libera, mantém ou apaga, com Face ID recente. O registro leva
  // a ação e o id da conta, nunca idade. "manter" só registra; "liberar" tira a marca no mesmo lote do registro (antes dela sair).
  const emRevisaoViva = "EXISTS (SELECT 1 FROM user WHERE id = ?1 AND role != 'owner' AND em_revisao = 1 AND deleted_at IS NULL)";
  const jaDecidida = () => new HttpError(409, "esta conta já teve outra decisão: atualize a lista");
  on("PUT", "/api/account/people/:id/revisao", async (req, env, p, u) => {
    owner(u);
    exigirFaceIdAdmin(u);
    const v = validarDecisaoRevisao(await readJson<unknown>(req, 1024));
    if (!v.ok) throw new HttpError(400, v.erro);
    if (!(await env.DB.prepare(`SELECT ${emRevisaoViva} AS x`).bind(p.id).first<{ x: number }>())?.x) throw new HttpError(404, "conta em revisão não encontrada");
    const liberar = v.valor === "liberar";
    const res = await env.DB.batch([
      logStmt(env, u.id, liberar ? "revisao_liberada" : "revisao_mantida", p.id, emRevisaoViva, [p.id]),
      ...(liberar ? [env.DB.prepare(`UPDATE user SET em_revisao = 0 WHERE id = ?1 AND em_revisao = 1 AND deleted_at IS NULL AND ${OWNER_AINDA("?2")}`).bind(p.id, u.id)] : []),
    ]);
    if (!res[res.length - 1].meta.changes) throw jaDecidida(); // perdeu a corrida: nada mudou e nada foi registrado
    return json({ ok: true, emRevisao: !liberar });
  });
  // Apagar a conta que está em revisão (#565, pela exclusão da #618). `deleted_at` reserva a conta antes (a partir daí não há mais liberar); se apagar falhar no
  // meio, ela segue na lista, em revisão, ocupando a vaga (CONTAS_VAGA), e o mesmo botão tenta de novo. A de administração e as
  // demais nunca passam.
  on("DELETE", "/api/account/people/:id/revisao", async (req, env, p, u) => {
    owner(u);
    exigirFaceIdAdmin(u);
    const corpo = await readJson<unknown>(req, 1024);
    if (!(await env.DB.prepare("SELECT 1 AS x FROM user WHERE id = ?1 AND role != 'owner' AND em_revisao = 1").bind(p.id).first())) throw new HttpError(404, "conta em revisão não encontrada");
    const nao = recusaApagarRevisao(corpo, await aberturaRevisao(env, p.id), Date.now()); // prazo e confirmação (core)
    if (nao) throw new HttpError(nao.status, nao.erro);
    // #618 é a mesma exclusão verificada do pedido da pessoa: sem o executor ligado, nada acontece
    if (modoExecutor(env) !== "ligado") throw new HttpError(503, "não dá para apagar agora: nada foi apagado. Tente mais tarde", "exclusao_indisponivel", undefined, true);
    // o pedido nasce no mesmo lote do `deleted_at`: se o Worker parar aqui, o cron termina sozinho
    const agora = Date.now();
    // #621 um pedido do contato em aberto garante 48 h, contadas da resposta à pessoa: apagar daqui não as encurta
    const doCanal = "FROM pedido_titular pc WHERE pc.user_id = ?1 AND pc.origem = 'canal' AND pc.estado = 'em_carencia' AND COALESCE(pc.respondido_em, ?2) > ?3";
    const canal = await env.DB.prepare(`SELECT pc.respondido_em AS t ${doCanal}`).bind(p.id, agora, agora - CARENCIA_MINIMA_CANAL_MS).first<{ t: number | null }>();
    if (canal) throw new HttpError(409, canal.t == null ? "há um pedido desta conta pelo contato, sem resposta: responda à pessoa e marque Já respondi. Ela só pode ser apagada 48 horas depois"
      : `há um pedido desta conta pelo contato: ela só pode ser apagada a partir de ${diaHora(executarRespondido(0, canal.t))}`, "canal_48h");
    const res = await env.DB.batch([
      env.DB.prepare(`UPDATE user SET deleted_at = ?2 WHERE id = ?1 AND role != 'owner' AND em_revisao = 1 AND ${OWNER_AINDA("?4")} AND NOT EXISTS (SELECT 1 ${doCanal})`).bind(p.id, agora, agora - CARENCIA_MINIMA_CANAL_MS, u.id),
      ...pedidoDaAdministracao(env, p.id, agora),
      // o registro também: depois do lote o cron já pode apagar a conta, e o id dela voltaria ao log sem ninguém para tirar
      logStmt(env, u.id, "revisao_apagada", p.id, "EXISTS (SELECT 1 FROM user WHERE id = ?1 AND em_revisao = 1 AND deleted_at = ?2)", [p.id, agora]),
    ]);
    if (!res[0].meta.changes) throw new HttpError(404, "conta em revisão não encontrada");
    // pedido registrado, D1 e R2, verificação: o alvo dos registros de revisão é anulado no mesmo lote do apagar
    if (!await eliminarPelaAdministracao(env, p.id)) throw new HttpError(500, "a exclusão não terminou: o app tenta de novo sozinho, e este botão também", "exclusao_incompleta", undefined, true);
    return json({ ok: true });
  });

  // ---- #288 trocar o e-mail da administração (ADR-0019): sem e-mail enviado; a prova de posse é a passkey com Face ID NA HORA ----
  // Desafio novo só para esta ação (não vale a janela de 5 min do Face ID, nem código de recuperação, Google ou sessão antiga).
  on("POST", "/api/account/email/opcoes", async (req, env, _p, u) => {
    owner(u);
    if (u.via !== "sessao" || !u.sessionId) throw passkeyNaHora();
    const now = Date.now();
    await exigirTrocaLiberada(env, u.id, now); // antes do Face ID: não pede a passkey para nada
    await exigirSemTravaRecuperacao(env, u, now);
    const { results } = await env.DB.prepare("SELECT id FROM passkeys WHERE user_id = ?1").bind(u.id).all<{ id: string }>();
    if (!results.length) throw passkeyNaHora();
    const ch = await newChallenge(env, "login", u.id, { mode: "troca_email", uid: u.id, sid: u.sessionId }, now);
    return json({ challengeId: ch.id, options: { challenge: ch.challenge, rpId: webauthnWhere(req, env).rpId, timeout: 120_000, userVerification: "required",
      allowCredentials: results.map((r) => ({ type: "public-key", id: r.id })) } });
  });

  // { challengeId, credential, email, confirmacao } → numa transação só: e-mail novo, desassociação total do antigo (Google, convites,
  // desafios), log `email_trocado` (sem e-mail) e TODAS as sessões da administração caem, inclusive esta. Erro ao cliente sem e-mail.
  on("POST", "/api/account/email", async (req, env, _p, u) => {
    owner(u);
    const b = await readJson<Record<string, unknown>>(req, 32 * 1024);
    if (u.via !== "sessao" || !u.sessionId || b.challengeId == null || b.credential == null) throw passkeyNaHora();
    const v = validarTrocaEmail(b, u.email);
    if (!v.ok) throw new HttpError(400, v.erro, v.code);
    const now = Date.now();
    await exigirTrocaLiberada(env, u.id, now);
    await exigirSemTravaRecuperacao(env, u, now);
    // passkey na hora: desafio desta ação, desta conta e desta sessão, de uso único (some na 1ª tentativa, certa ou errada)
    let uid: string;
    try {
      const c = await takeChallenge(env, b.challengeId, "login", now, { mode: "troca_email", uid: u.id, sids: [u.sessionId] });
      if (c.data.mode !== "troca_email" || c.uid !== u.id || c.data.uid !== u.id || c.data.sid !== u.sessionId) throw passkeyNaHora();
      uid = await verifyAssertion(req, env, b.credential, c.challenge, now, u.id);
    } catch (e) {
      if (e instanceof HttpError) throw passkeyNaHora();
      throw e;
    }
    if (uid !== u.id) throw passkeyNaHora();
    const novo = v.email, antigo = emailValido(u.email);
    if (!antigo) throw new HttpError(409, "não deu para trocar o e-mail agora; tente de novo");
    // outra conta ou convite pendente: conferido só depois da passkey (uma sessão roubada não descobre quais e-mails existem)
    const emUso = "EXISTS (SELECT 1 FROM user WHERE email = ?2) OR EXISTS (SELECT 1 FROM invites WHERE email = ?2 AND used_at IS NULL AND expires_at > ?5)";
    const args = [u.id, novo, antigo, now - TROCA_EMAIL_MS, now, u.sessionId];
    // cada comando recebe só os parâmetros até o maior ?n que usa (o D1 recusa parâmetro sobrando)
    const st = (sql: string) => env.DB.prepare(sql).bind(...args.slice(0, Math.max(...[...sql.matchAll(/\?(\d+)/g)].map((m) => Number(m[1])))));
    if ((await st(`SELECT (${emUso}) AS x`).first<{ x: number }>())?.x) throw emailEmUso();
    // A troca vale só se ESTA requisição mudou o e-mail e não houve troca nos últimos 7 dias; o log entra por último (depois dele, `livre` vira falso).
    const livre = "NOT EXISTS (SELECT 1 FROM admin_log WHERE user_id = ?1 AND acao = 'email_trocado' AND created_at > ?4)";
    const trocou = `EXISTS (SELECT 1 FROM user WHERE id = ?1 AND role = 'owner' AND email = ?2) AND ${livre}`;
    // a sessão que pediu ainda existe (não caiu num "Sair de todos" ou noutra troca no meio): reconfirmado no próprio UPDATE
    const sessaoViva = "EXISTS (SELECT 1 FROM sessions WHERE id = ?6 AND user_id = ?1)";
    let mudou = 0;
    try {
      const res = await env.DB.batch([
        st(`UPDATE user SET email = ?2 WHERE id = ?1 AND role = 'owner' AND email = ?3 AND ${livre} AND NOT (${emUso}) AND ${sessaoViva}`),
        // desassociação total do antigo: o Google (sub e email_no_vinculo), o e-mail dos convites usados por esta conta ou com o antigo,
        // os desafios em andamento desta conta ou que citem o antigo e todas as sessões (entrar de novo só com a passkey)
        st(`DELETE FROM user_google WHERE user_id = ?1 AND ${trocou}`),
        st(`UPDATE invites SET email = NULL WHERE (used_by = ?1 OR email = ?3) AND ${trocou}`),
        st(`DELETE FROM auth_challenge WHERE (user_id = ?1 OR (json_valid(data) AND json_extract(data, '$.email') = ?3)) AND ${trocou}`),
        st(`DELETE FROM sessions WHERE user_id = ?1 AND ${trocou}`),
        st(`INSERT INTO admin_log (user_id, acao, alvo, created_at) SELECT ?1, 'email_trocado', NULL, ?5 WHERE ${trocou}`),
      ]);
      mudou = res[0]?.meta?.changes ?? 0;
    } catch (e) {
      if (e instanceof Error && /UNIQUE/i.test(e.message)) throw emailEmUso();
      throw e;
    }
    // o sucesso é a linha alterada por ESTA requisição; quem perdeu a corrida recebe o motivo certo
    if (mudou !== 1) {
      await exigirTrocaLiberada(env, u.id, Date.now()); // outra troca ganhou → 429
      if (!(await st(`SELECT ${sessaoViva} AS x`).first<{ x: number }>())?.x) throw new HttpError(401, "entre de novo", "entrar");
      if ((await st(`SELECT (${emUso}) AS x`).first<{ x: number }>())?.x) throw emailEmUso();
      throw new HttpError(409, "não deu para trocar o e-mail agora; tente de novo");
    }
    await registrarEvento(req, env, u.id, { tipo: "email_trocado" }, now);
    return json({ ok: true }, 200, { "Set-Cookie": CLEAR_SESSION });
  });

  // #62 Conta → Perfil: nome, sobrenome, sexo, nascimento, altura e peso (todos editáveis; os três primeiros não ficam vazios)
  on("PATCH", "/api/account/perfil", async (req, env, _p, u) => {
    if (u.role === "owner") exigirFaceIdAdmin(u); // #288 o nome da administração é o do controlador em #privacidade: Face ID por passkey
    // #622 `eraErro` (campos cujo valor antigo estava errado), `apagarCopias` e `valorErrado`: correção também nas cópias
    const { confirmado, eraErro, apagarCopias, valorErrado, de, ...b } = await readJson<Record<string, unknown>>(req, 2 * 1024); // #565 `confirmado`: o "Sim, tenho N" da tela; nunca é gravado
    const so = perfilDoPapel(u.role, b); // #234 a conta de administração guarda só nome e sobrenome
    if (so) throw new HttpError(400, so);
    const hoje = hojeCadastro(Date.now()); // #204 dia de São Paulo
    // #565 nascimento de menor (novo, ou confirmado pela pessoa) marca a conta antes da correção: nada deste corpo é gravado
    if (declaraMenorConta(b, (await perfilConta(env, u.id)).nascimento, hoje, confirmado === true)) await marcarRevisao(env, u.id);
    const c = lerPedidoDeCorrecao({ eraErro, apagarCopias, valorErrado }, "conta");
    if (!c.ok) throw new HttpError(400, c.erro, undefined, undefined, false);
    const r = validarPerfilConta(b, hoje);
    if (!r.ok) throw new HttpError(400, r.erros.join("; "));
    let correcao = {};
    if (c.pedido.erro.length || c.pedido.apagar.length) correcao = await corrigirPerfilDaConta(env, u.id, r.valor, c.pedido, hoje, de); // #630 `de`: o que a tela tinha
    else await salvarCadastro(env, u.id, r.valor, de);
    return json({ ok: true, perfil: await perfilConta(env, u.id), ...correcao });
  });

  // #375 estado dos consentimentos: versão, data e situação de cada item, os pendentes e o "o que mudou" (livre mesmo com aceite pendente)
  on("GET", "/api/account/consents", async (_req, env, _p, u) => json(await estadoDosConsentimentos(env, u.id)));

  // #62 aceite (de novo) da versão vigente. #375 `{ itens: { item: true } }` (cada item true explícito; `controle`: reaceite ou privacidade);
  // o corpo antigo { termos: versão, privacidade: versão } continua valendo e aceita os dois. Só inserção.
  on("POST", "/api/account/consent", async (req, env, _p, u) => {
    const b = await readJson<Record<string, unknown>>(req, 4096);
    const cat = catalogoDe(env);
    const novo = typeof b.itens === "object" && b.itens !== null;
    const entrada = novo ? b.itens : aceiteLegado(b, cat); // #375 o corpo antigo só vale enquanto só termos, privacidade e 18+ são exigidos
    const v = validarAceite(entrada, cat);
    if (!v.ok) throw new HttpError(400, `aceite a versão vigente dos itens: ${v.erros.join("; ")}`, "aceite");
    if (!novo && !(v.itens.includes("termos") && v.itens.includes("privacidade"))) throw new HttpError(400, "aceite a versão vigente dos termos e da privacidade", "aceite");
    const itens = novo ? v.itens : (["termos", "privacidade"] as ItemConsent[]);
    const controle = controleDe(b.controle);
    // #376 a tela manda a versão que MOSTROU de cada item: mudou no meio (publicação entre abrir e aceitar) = 409, nada gravado, a tela relê
    const cv = conferirVersoes(itens, b.versoes, cat, novo && controle !== "privacidade"); // #376 #625 o re-aceite e o pedido na hora sempre mandam a versão exibida
    if (cv.erro) throw new HttpError(400, cv.erro, "aceite");
    if (!cv.ok) return json({ error: "o texto mudou enquanto você lia: leia de novo e aceite", code: "versao_mudou", mudaram: cv.mudaram }, 409);
    await env.DB.batch(await consentStmts(env, req, u.id, Date.now(), "1", [], itens, controle));
    return json({ ok: true, versoes: CONSENT_VERSAO, pendentes: (await estadoDosConsentimentos(env, u.id)).pendentes });
  });

  // #375 revogar (linha nova 'revogado'; nada é apagado). Só o revogável e só o que está aceito. Basta a sessão viva (como no aceite; sessão
  // travada já volta 401 `faceid` no index.ts). Revogar saúde ou transferência deixa a conta só lendo, exportando e
  // apagando: esses pedem `confirmar: true` e, sem ele, a resposta (409) traz a consequência (efeito, prazo e como apagar a conta).
  on("POST", "/api/account/consent/revogar", async (req, env, _p, u) => {
    const b = await readJson<Record<string, unknown>>(req, 4096);
    const cat = catalogoDe(env);
    const v = validarRevogacao(b.itens, estadoConsent(await eventosDe(env, u.id), cat), cat, b.confirmar === true);
    if (v.precisaConfirmar) return json({ error: "revogar isso deixa o app bloqueado nesta conta (só baixar os dados, apagar a conta ou aceitar de novo): confirme com confirmar: true", code: "confirmar", bloqueia: v.bloqueia, consequencias: v.consequencias }, 409);
    if (!v.ok) throw new HttpError(400, `não dá para revogar: ${v.erros.join("; ")}`, "revogar");
    if (v.itens.includes("transferencia_google")) { // #642 retirar = desconectar, tudo ou nada: sozinho no pedido
      if (v.itens.length > 1) throw new HttpError(400, "retire o aceite do Google em um pedido só dele", "revogar");
      await desconectarGoogle(req, env, u, controleDe(b.controle, "privacidade"));
      return json({ ok: true, revogados: v.itens, consequencias: v.consequencias, ...(await estadoDosConsentimentos(env, u.id)) });
    }
    const ipHash = await chaveIp(env, req).catch(() => null);
    // #377 revogar a medição detalhada apaga os detalhes dela no mesmo lote (efeito "apagar_detalhes")
    const apagarUso = v.itens.includes("medicao_detalhada") ? await apagarDetalhadoStmts(env, u.id) : [];
    await env.DB.batch([...revogarStmts(env, ipHash, u.id, Date.now(), v.itens, controleDe(b.controle, "privacidade")), ...apagarUso]);
    return json({ ok: true, revogados: v.itens, consequencias: v.consequencias, ...(await estadoDosConsentimentos(env, u.id)) });
  });
}

/** #170 #642 Tira o vínculo, as outras sessões abertas pelo Google e o aceite do envio, num lote só. Quem não tem passkey é recusado: a
 *  contagem vale de novo dentro do lote (outra aba pode ter mexido). Sem vínculo, só retira o aceite, se houver, e devolve false. */
async function desconectarGoogle(req: Request, env: Env, u: AuthUser, controle: ControleAceite): Promise<boolean> {
  const tem = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM user_google WHERE user_id = ?1) AS g, (SELECT COUNT(*) FROM passkeys WHERE user_id = ?1) AS p").bind(u.id).first<{ g: number; p: number }>();
  // antes do Face ID: quem só tem o Google não tem passkey para confirmar, e precisa saber o que fazer
  if (tem?.g && !podeDesvincularGoogle(tem.p)) throw new HttpError(409, "o Google é o seu único jeito de entrar: adicione uma passkey antes de desconectar", "ultimo_acesso");
  // só passkey, para todos: com o login do Google valendo de prova, quem perdeu a passkey ficaria só com a perdida
  exigirMesmaConta(u.contaEsperada, u.id);
  if (u.via !== "dev" && (u.via !== "sessao" || !faceIdAdminOk(u.reauthVia, u.reauthAt, Date.now()))) throw new HttpError(403, "confirme com o Face ID (passkey) para desconectar o Google", "reauth");
  const vinculo = "EXISTS (SELECT 1 FROM user_google WHERE user_id = ?1)", passkey = "(SELECT COUNT(*) FROM passkeys WHERE user_id = ?1) >= 1";
  const ipHash = await chaveIp(env, req).catch(() => null);
  const r = await env.DB.batch([
    ...revogarStmts(env, ipHash, u.id, Date.now(), ["transferencia_google"], controle, `(NOT ${vinculo} OR ${passkey})`, [u.id]),
    env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?1 AND via = 'google' AND (?2 IS NULL OR id != ?2) AND ${vinculo} AND ${passkey}`).bind(u.id, u.sessionId ?? null),
    env.DB.prepare(`DELETE FROM user_google WHERE user_id = ?1 AND ${passkey}`).bind(u.id),
  ]);
  // a última passkey pode ter sumido no meio (outra aba): aí nada muda
  if (await env.DB.prepare("SELECT 1 FROM user_google WHERE user_id = ?1").bind(u.id).first()) throw new HttpError(409, "tente de novo");
  if (r.at(-1)?.meta.changes) await registrarEvento(req, env, u.id, { tipo: "google_desligado" });
  return !!tem?.g;
}

/** Controle acionado do aceite avulso: reaceite (tela de re-aceite), privacidade (Conta → Privacidade) ou na_hora (#625, pedido ao usar o recurso). O cadastro é fixado pelo servidor. */
function controleDe(v: unknown, padrao: ControleAceite = "reaceite"): ControleAceite {
  if (v == null) return padrao;
  if (v === "reaceite" || v === "privacidade" || v === "na_hora") return v;
  throw new HttpError(400, "controle: reaceite, privacidade ou na_hora", "aceite");
}

// ---- #288 apoio da administração ----
const passkeyNaHora = () => new HttpError(403, "confirme com o Face ID (passkey) agora para trocar o e-mail", "passkey_na_hora");
const emailEmUso = () => new HttpError(409, "este e-mail não pode ser usado na administração", "email_em_uso");
/** Data da última troca do e-mail da administração (pelo log; null = nunca). */
export async function ultimaTrocaEmail(env: Env, uid: string): Promise<number | null> {
  return (await env.DB.prepare("SELECT MAX(created_at) AS t FROM admin_log WHERE user_id = ?1 AND acao = 'email_trocado'").bind(uid).first<{ t: number | null }>())?.t ?? null;
}
/** Uma troca a cada 7 dias → 429 com Retry-After. */
async function exigirTrocaLiberada(env: Env, uid: string, now: number) {
  const espera = esperaTrocaEmail(await ultimaTrocaEmail(env, uid), now);
  if (espera) throw new HttpError(429, "o e-mail da administração já foi trocado nos últimos 7 dias", "troca_email_espera", Math.ceil(espera / 1000));
}
/** Passkey criada numa sessão aberta por código de recuperação nas últimas 24 h (log `passkey_adicionada` com alvo `recuperacao`):
 *  a administração não troca o e-mail, não apaga passkey nem gera códigos. Um código vazado não vira tomada total antes de o dono
 *  ver o registro e reagir; a passkey dele continua entrando. */
async function exigirSemTravaRecuperacao(env: Env, u: AuthUser, now: number) {
  if (u.role !== "owner") return;
  const t = (await env.DB.prepare("SELECT MAX(created_at) AS t FROM admin_log WHERE user_id = ?1 AND acao = 'passkey_adicionada' AND alvo = 'recuperacao'").bind(u.id).first<{ t: number | null }>())?.t;
  if (t != null && now - Math.min(t, now) < TRAVA_RECUPERACAO_MS)
    throw new HttpError(423, "uma passkey foi criada com código de recuperação nas últimas 24 h: esta ação volta depois desse prazo", "trava_recuperacao", Math.ceil((Math.min(t, now) + TRAVA_RECUPERACAO_MS - now) / 1000));
}
const minPasskeysDe = (u: AuthUser) => (u.via === "dev" ? 0 : PASSKEYS_MIN_ADMIN);
/** Convidar (e resetar acesso, que também gera convite) só com duas passkeys: perder um aparelho não tranca a administração. */
async function exigirDuasPasskeys(env: Env, u: AuthUser) {
  if (u.via === "dev") return; // só localhost com DEV_NO_AUTH (não há passkey)
  const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM passkeys WHERE user_id = ?1").bind(u.id).first<{ n: number }>())?.n ?? 0;
  if (!podeConvidarComPasskeys(n)) throw new HttpError(409, "adicione a passkey de um segundo aparelho (reserva) em Conta → Segurança antes de convidar", "duas_passkeys");
}
/** Conta → Segurança da administração: última troca de e-mail, a partir de quando pode trocar de novo e o mínimo de passkeys. */
async function infoAdmin(env: Env, uid: string, now: number) {
  const ultima = await ultimaTrocaEmail(env, uid), espera = esperaTrocaEmail(ultima, now);
  return { emailTrocadoEm: ultima, proximaTrocaEm: espera ? now + espera : null, passkeysMin: PASSKEYS_MIN_ADMIN };
}

/** #62 dados da conta (Conta → Perfil e o avatar). Nunca dado de outra conta. */
export async function perfilConta(env: Env, uid: string) {
  const r = await env.DB.prepare("SELECT name, sobrenome, sexo, nascimento, altura_cm, peso_kg, CASE WHEN bloqueio_aviso = 1 AND bloqueado_ate <= ?2 THEN bloqueado_ate END AS bloqueio_fim FROM user WHERE id = ?1").bind(uid, Date.now())
    .first<{ name: string | null; sobrenome: string | null; sexo: string | null; nascimento: string | null; altura_cm: number | null; peso_kg: number | null; bloqueio_fim: number | null }>();
  return { nome: r?.name ?? null, sobrenome: r?.sobrenome ?? null, sexo: r?.sexo ?? null, nascimento: r?.nascimento ?? null, alturaCm: r?.altura_cm ?? null, pesoKg: r?.peso_kg ?? null, ...(r?.bloqueio_fim ? { bloqueioFim: r.bloqueio_fim } : {}) };
}

/** Cria o convite. #165: convite de conta nova (`vaga`) só nasce se contas não-dono + pendentes < teto E a fase ainda está aberta,
 *  tudo no mesmo INSERT (dois convites ao mesmo tempo não passam do teto). null = sem vaga. Reset de acesso não ocupa vaga. */
type OpcoesConvite = { papel?: "owner"; antes?: D1PreparedStatement[]; /** os resultados do lote, `antes` primeiro (só se o convite nasceu) */ feito?: (r: D1Result[]) => void; log: AcaoAdmin; alvoLog?: string; minPasskeys?: number };
async function createInvite(req: Request, env: Env, by: string, forUid: string | null, email: string | null, nome: string | null, vaga: { fase: string; teto: number } | undefined, o: OpcoesConvite) {
  const code = newCode(INVITE_LEN), now = Date.now(), id = hex(rnd(8));
  const prazo = o.papel === "owner" ? INVITE_ADMIN_MS : INVITE_MS; // #234 convite da administração vale 1 hora
  // #234 o convite só nasce com quem convida ainda owner no banco; as escritas de antes, o convite e o log vão num batch só
  const res = await env.DB.batch([
    ...(o.antes ?? []),
    env.DB.prepare(`INSERT INTO invites (code_hash, id, created_by, user_id, email, nome, created_at, expires_at, fase_id, papel)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?11 WHERE ${OWNER_AINDA("?3")} AND (SELECT COUNT(*) FROM passkeys WHERE user_id = ?3) >= ?12 AND (?4 IS NULL OR ${SEM_REVISAO("?4")}) AND (?9 IS NULL OR (${CONTAS_VAGA} + ${PENDENTES_VAGA("?7")} < ?10 AND EXISTS (SELECT 1 FROM fase WHERE id = ?9 AND aberta = 1)))`)
      .bind(await inviteHash(code), id, by, forUid, email, nome, now, now + prazo, vaga?.fase ?? null, vaga?.teto ?? 0, o.papel ?? null, o.minPasskeys ?? 0),
    logStmt(env, by, o.log, o.alvoLog ?? id, "EXISTS (SELECT 1 FROM invites WHERE id = ?1)", [id]),
  ]);
  if (!(await env.DB.prepare("SELECT 1 FROM invites WHERE id = ?1").bind(id).first())) return null;
  o.feito?.(res);
  const shown = formatCode(code);
  return { id, codigo: shown, expiresAt: now + prazo, link: `${new URL(req.url).origin}/#convite/${shown}`, aviso: "envie agora: o código não aparece de novo" };
}

/** Limpeza (cron de hora em hora): sessões vencidas, desafios velhos, convites vencidos há 30 dias e contadores antigos. */
export async function purgeAuth(env: Env, now = Date.now()) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?1 OR created_at <= ?2").bind(now, now - SESSION_MAX_MS),
    env.DB.prepare("DELETE FROM auth_challenge WHERE expires_at <= ?1").bind(now),
    env.DB.prepare("DELETE FROM invites WHERE used_at IS NULL AND expires_at <= ?1").bind(now - 30 * 86_400_000),
    // #774 só as cotas do dia ficam até o dia acabar (senão zerariam a cada hora); os demais contadores saem depois da janela do login
    env.DB.prepare(`DELETE FROM auth_rate_limit WHERE window_start <= ?1 AND NOT (window_start = ?2 AND substr(key, 1, instr(key, ':') - 1) IN (${COTAS_DO_DIA.map((_, i) => `?${i + 3}`).join(", ")}))`)
      .bind(now - AUTH_LIMIT.windowMs, inicioJanela(now, 86_400_000), ...COTAS_DO_DIA),
  ]);
}
