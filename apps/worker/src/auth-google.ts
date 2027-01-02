// #170 Entrar com Google (ADR-0017): OIDC authorization code no servidor com PKCE S256. Nenhum script do Google na página
// (a CSP não muda): o app só navega para accounts.google.com e o Google volta para /auth/google/callback.
// Regras puras no core (google.ts: PKCE, URL, corpo do token, assinatura RS256 e claims). Aqui: SQL (sempre com bind), cookie,
// limite e a troca do código. #232 a assinatura do id_token é conferida (google-chaves.ts) ANTES das claims.
// A conta é presa ao `sub`, NUNCA ao e-mail: e-mail do Google igual ao de uma conta sem Google é recusado (sem vincular sozinho).
// Token, código e e-mail nunca vão para o log.
import { AUTH_TENTATIVAS, cadastroAindaValido, hojeCadastro, b64urlEncode, faceIdRecente, inviteState, mesmoEmail, precisaFaceId, tetoVigente } from "@ciclo/core";
import type { Cadastro } from "@ciclo/core";
import {
  GOOGLE_CALLBACK, GOOGLE_COOKIE, GOOGLE_STATE_MS, GOOGLE_TOKEN_URL, corpoTokenGoogle, googleReautenticou, intencaoGoogle, pkceS256, pkceVerifierDe,
  urlAutorizacaoGoogle, validarIdToken,
} from "@ciclo/core/google";
import type { CodigoGoogle, IdentidadeGoogle, IntencaoGoogle } from "@ciclo/core/google";
import { avisoGoogleVisto } from "@ciclo/core/aviso-google";
import { conferirVersoes } from "@ciclo/core/consentimento";
import type { Env } from "./env.ts";
import { HttpError, SECURITY_HEADERS, json } from "./http.ts";
import { carenciaDaLinha, erroCarencia } from "./conta-carencia.ts";
import { destinoSemTexto } from "@ciclo/core/entrar-retomar";
import { registrarEvento, registrarFalhaEntrada } from "./conta-eventos.ts";
import { verificarIdTokenGoogle } from "./google-chaves.ts";
import { cookie, timingSafeEqualHex, userRowToAuth } from "./auth.ts";
import {
  anotarFalha, anotarFalhaAlvo, anotarFalhaGlobal, bloqueioRestante, chaveAlvo, chaveIp, contarJanela, estadoGlobal, exigirCotaGlobal, lerFalhas, turnstileLigado,
} from "./limites.ts";
import { msgSegredosFaltando, segredosFaltando, webauthnWhere } from "./ambiente.ts";
import {
  CONTAS_VAGA, CONTA_HEADER, avisoDeAparelho, cadastroDe, conferirEmailDoConvite, consentStmts, contasNaoDono, conviteInvalido, exigirFaceId, faseDoConvite,
  hashDoConvite, hex, hitAuthLimit, rnd, semVagas, sessaoDoCookie, sessionStmt,
} from "./auth-conta.ts";
import { erroRevisao } from "./conta-revisao.ts";
import { aceiteStmts, catalogoDe, googleAceitoSql } from "./consent.ts";

/** O que fica no auth_challenge (kind 'google', 10 min, uso único). Nunca o código do convite (só o hash) nem segredo do Google. */
interface DadosGoogle {
  intencao: IntencaoGoogle; verifier: string;
  uid?: string; sid?: string;                                         // vincular: a conta e a sessão que pediram
  invite?: string; email?: string; nome?: string; cadastro?: Cadastro; // criar: hash do convite, e-mail do convite e o cadastro
  volta?: string;                                                     // #741 entrar: a tela onde a pessoa estava (rota interna, sem texto livre)
  aceite?: string; em?: number;                                       // #642 criar: a versão do aceite do envio ao Google e a hora do toque
  ts?: boolean;                                                       // #172 o início passou num Turnstile de verdade
}

const TOKEN_TIMEOUT_MS = 10_000;
const CODE_RE = /^[\x21-\x7e]{1,2048}$/;
const STATE_RE = /^[0-9a-f]{32}$/;
const googleCookie = (state: string) => `${GOOGLE_COOKIE}=${state}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${GOOGLE_STATE_MS / 1000}`;
/** #741 O app já manda o destino limpo; com texto livre ou fora do formato, o servidor não guarda nem devolve: abre o Hoje. */
const voltaOk = (v: unknown): string => (destinoSemTexto(v) === v ? v : "#hoje");
const LIMPA_COOKIE = `${GOOGLE_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
const redirectUri = (req: Request, env: Env) => webauthnWhere(req, env).origin + GOOGLE_CALLBACK;

/** 302 para uma rota do app (sempre relativa: nunca URL de fora) com os cookies dados. */
function voltar(rota: string, cookies: string[] = []): Response {
  const h = new Headers({ ...SECURITY_HEADERS, Location: `/${rota}` });
  for (const c of cookies) h.append("Set-Cookie", c);
  return new Response(null, { status: 302, headers: h });
}
/** #739 Sessão criada fora da tela de entrar: com o sinal, o app retém o que está no aparelho até o servidor dizer a conta. */
const sessaoNova = (rota: string) => `${rota}${rota.includes("?") ? "&" : "?"}entrou=1`;
const comCodigo = (base: string, c: CodigoGoogle) => `${base}${base.includes("?") ? "&" : "?"}google=${c}`;
const telaDe = (i: IntencaoGoogle | undefined) => (i === "vincular" ? "#conta/seguranca" : "#entrar");

/** Grava state (128 bits), nonce e code_verifier; devolve a URL do Google e o cookie que prende o state a este navegador. */
async function iniciar(req: Request, env: Env, d: Omit<DadosGoogle, "verifier">, now: number, antes: D1PreparedStatement[] = []) {
  const state = hex(rnd(16)), nonce = b64urlEncode(rnd(16)), verifier = pkceVerifierDe(rnd(32));
  const dados: DadosGoogle = { ...d, verifier };
  await env.DB.batch([
    ...antes,
    env.DB.prepare("DELETE FROM auth_challenge WHERE expires_at <= ?1").bind(now),
    env.DB.prepare("INSERT INTO auth_challenge (id, challenge, kind, user_id, data, expires_at) VALUES (?1, ?2, 'google', ?3, ?4, ?5)")
      .bind(state, nonce, d.intencao === "vincular" ? d.uid! : null, JSON.stringify(dados), now + GOOGLE_STATE_MS),
  ]);
  const url = urlAutorizacaoGoogle({ clientId: env.GOOGLE_CLIENT_ID!.trim(), redirectUri: redirectUri(req, env), state, nonce, codeChallenge: await pkceS256(verifier) });
  return { url, cookie: googleCookie(state) };
}

/** Vincular: só a sessão do cookie, destravada e com Face ID recente (5 min). Devolve a conta e a sessão. */
async function quemVincula(req: Request, env: Env, now: number) {
  const cur = await sessaoDoCookie(req, env, now);
  if (!cur) throw new HttpError(401, "entre primeiro para conectar o Google", "entrar");
  const r = cur.row;
  const bloqueio = carenciaDaLinha(r);
  if (bloqueio) throw erroCarencia(bloqueio); // #617 conta bloqueada entra e confirma, mas não acrescenta acesso
  if (r.em_revisao) throw erroRevisao(); // #565 em revisão também não
  if (r.role !== "user") throw new HttpError(403, "a conta de administração entra só com passkey: o Google não se conecta a ela", "conta_admin"); // #234
  if (r.trava || precisaFaceId({ lastSeenAt: r.s_seen, createdAt: r.s_created }, now)) throw new HttpError(401, "confirme que é você com o Face ID", "faceid");
  exigirFaceId({ ...userRowToAuth(r), via: "sessao", sessionId: r.sid, reauthAt: r.reauth_at, contaEsperada: req.headers.get(CONTA_HEADER) }, now); // #322
  const g = await env.DB.prepare("SELECT 1 FROM user_google WHERE user_id = ?1").bind(r.id).first();
  if (g) throw new HttpError(409, "esta conta já tem um Google conectado", "ja_tem_google");
  return { uid: r.id, sid: r.sid };
}

const semAceite = () => new HttpError(400, "Para usar o Google, leia o aviso e marque a autorização de envio. Se ela não aparece, recarregue o app.", "autorizar_google");
/** #642 Conectar, com o item em vigor: o aceite (true explícito, na versão exibida) é gravado ANTES de ir ao Google. Em rascunho, nada muda. */
async function aceiteDeConectar(req: Request, env: Env, uid: string, b: Record<string, unknown>, now: number): Promise<D1PreparedStatement[]> {
  const cat = catalogoDe(env);
  if (!cat.transferencia_google.vigente) return [];
  if ((b.itens as Record<string, unknown> | null | undefined)?.transferencia_google !== true) throw semAceite();
  const cv = conferirVersoes(["transferencia_google"], b.versoes, cat, true);
  if (cv.erro) throw new HttpError(400, cv.erro, "aceite");
  if (!cv.ok) throw new HttpError(409, "o texto do aceite mudou: recarregue e aceite de novo", "versao_mudou");
  return aceiteStmts(env, await chaveIp(env, req).catch(() => null), uid, now, ["transferencia_google"], "na_hora", "1", [], true); // cada ida é um ato novo
}

/** POST /auth/google/inicio (passa pelo limite de /auth/*; criar também pelo Turnstile e pelos 5/min, como o convite).
 *  criar leva o cadastro no corpo (nome, sexo e nascimento nunca vão na URL). Responde a URL do Google e o cookie do state.
 *  `ts` = passou num Turnstile agora: fica no state, e o callback só deixa seguir sem ele com o limite global livre (#172). */
export async function googleInicio(req: Request, env: Env, b: Record<string, unknown>, now: number, ts = false): Promise<Response> {
  const intencao = intencaoGoogle(b.intencao);
  if (!intencao) throw new HttpError(400, "intencao deve ser entrar|criar|vincular");
  const g = catalogoDe(env).transferencia_google; // #642
  let d: Omit<DadosGoogle, "verifier">, antes: D1PreparedStatement[] = [];
  if (intencao === "entrar") {
    if (!avisoGoogleVisto(b.aviso, g)) throw new HttpError(409, "O aviso sobre o Google mudou. Recarregue o app para ler antes de continuar.", "aviso_google");
    d = { intencao, volta: voltaOk(b.volta), ts };
  } else if (intencao === "vincular") {
    const quem = await quemVincula(req, env, now);
    antes = await aceiteDeConectar(req, env, quem.uid, b, now);
    d = { intencao, ...quem };
  } else {
    // mesmo caminho do convite da passkey: convite de conta nova, e-mail do convite, cadastro, teto da fase e cota global
    const { ih } = await hashDoConvite(b.convite);
    const inv = await env.DB.prepare("SELECT user_id, email, expires_at, used_at, papel FROM invites WHERE code_hash = ?1").bind(ih)
      .first<{ user_id: string | null; email: string | null; expires_at: number; used_at: number | null; papel: string | null }>();
    if (inviteState(inv, now) !== "ok" || (!inv!.user_id && !inv!.email)) throw conviteInvalido(); // #172: um erro só
    if (inv!.user_id) throw new HttpError(400, "para recuperar o acesso, crie a passkey neste aparelho", "convite_reset");
    if (inv!.papel === "owner") throw new HttpError(400, "a conta de administração entra só com passkey: crie a passkey neste aparelho", "convite_admin"); // #234
    await conferirEmailDoConvite(env, req, ih, b.email, inv!.email!, now);
    const cad = cadastroDe(b, now, env);
    if (g.vigente && !cad.aceites?.includes("transferencia_google")) throw semAceite(); // #642
    const fase = await faseDoConvite(env, ih);
    if ((await contasNaoDono(env)) >= tetoVigente(fase, env.MAX_USERS)) throw semVagas(fase);
    await exigirCotaGlobal(env, now);
    d = { intencao, uid: crypto.randomUUID(), invite: ih, email: inv!.email!, nome: cad.nome, cadastro: cad, em: now, ...(g.vigente ? { aceite: g.versao } : {}), ts };
  }
  const r = await iniciar(req, env, d, now, antes);
  return json({ url: r.url }, 200, { "Set-Cookie": r.cookie });
}

/** GET /auth/google/inicio?intencao=entrar (navegação, 302) e GET /auth/google/callback (volta do Google). Vincular só por POST. */
export async function googleGet(req: Request, env: Env, path: string, url: URL, now: number): Promise<Response> {
  if (path !== "/auth/google/inicio" && path !== GOOGLE_CALLBACK) return json({ error: "rota não encontrada" }, 404);
  { const falta = segredosFaltando(env); if (falta.length) return json({ error: msgSegredosFaltando(falta) }, 503); }
  const ipk = await chaveIp(env, req), fk = "f:" + ipk;
  if (bloqueioRestante(await lerFalhas(env, fk), now)) return voltar(comCodigo("#entrar", "limite"), [LIMPA_COOKIE]);
  if (path === "/auth/google/inicio") {
    const intencao = intencaoGoogle(url.searchParams.get("intencao"));
    const tela = telaDe(intencao ?? undefined);
    if (await hitAuthLimit(env, req, now)) return voltar(comCodigo(tela, "limite"));
    // #172 o link (GET) não carrega Turnstile: com o limite global do Google no teto, só o POST com Turnstile começa
    if ((await estadoGlobal(env, "google", now)).estado !== "livre") return voltar(comCodigo(tela, "limite"));
    // criar e vincular só por POST: o cadastro vai no corpo (nunca na URL) e vincular passa pela checagem de origem do POST
    if (intencao !== "entrar") return voltar(comCodigo(tela, "erro"));
    if (!avisoGoogleVisto(url.searchParams.get("aviso"), catalogoDe(env).transferencia_google)) return voltar(comCodigo(tela, "autorizar")); // #642 link sem o aviso lido
    const r = await iniciar(req, env, { intencao }, now);
    return new Response(null, { status: 302, headers: { ...SECURITY_HEADERS, Location: r.url, "Set-Cookie": r.cookie } });
  }
  // ---- callback: conta no limite por IP (AUTH_TENTATIVAS) ----
  if (await contarJanela(env, "t:" + ipk, AUTH_TENTATIVAS, now)) return voltar(comCodigo("#entrar", "limite"), [LIMPA_COOKIE]);
  // #172 limite global do Google (todas as origens): fechado recusa; no teto, só segue quem começou com Turnstile
  const glob = (await estadoGlobal(env, "google", now)).estado;
  if (glob === "fechado") return voltar(comCodigo("#entrar", "limite"), [LIMPA_COOKIE]);
  // state inválido só conta no IP (é aleatório: somá-lo no global deixaria 20 IPs pôr o Google em Turnstile para todos).
  // O global soma só o que passou pelo Google: sub desconhecido e e-mail ≠ convite.
  let entrando = true; // #779 até ler o state, supõe entrada; conectar e criar conta não são tentativa de entrar
  /** #779 Entrada recusada: conta no total do dia, por último. Cancelar e Google fora do ar não passam por aqui. */
  const recusar = async (tela: string, c: CodigoGoogle) => {
    if (entrando) await registrarFalhaEntrada(req, env, null, "google", now);
    return voltar(comCodigo(tela, c), [LIMPA_COOKIE]);
  };
  const falha = async (tela: string, c: CodigoGoogle) => {
    await anotarFalha(env, fk, now);
    if (c !== "state") await anotarFalhaGlobal(env, "google", now);
    return recusar(tela, c);
  };
  const state = url.searchParams.get("state") ?? "";
  if (!STATE_RE.test(state)) return falha("#entrar", "state");
  // o state é gasto na leitura (certo ou errado, some do banco)
  const row = await env.DB.prepare("DELETE FROM auth_challenge WHERE id = ?1 AND kind = 'google' RETURNING challenge, data, expires_at")
    .bind(state).first<{ challenge: string; data: string; expires_at: number }>();
  if (!row || row.expires_at <= now) return falha("#entrar", "state");
  let d: DadosGoogle;
  try { d = JSON.parse(row.data) as DadosGoogle; } catch { return falha("#entrar", "state"); }
  entrando = d.intencao === "entrar";
  let tela = telaDe(d.intencao);
  if (glob === "turnstile" && !(d.ts && turnstileLigado(env)) && d.intencao !== "vincular") return voltar(comCodigo(tela, "limite"), [LIMPA_COOKIE]);
  const doNavegador = cookie(req, GOOGLE_COOKIE) ?? "";
  if (!STATE_RE.test(doNavegador) || !timingSafeEqualHex(doNavegador, state)) return falha(tela, "state");
  // #741 só daqui em diante é o navegador que começou: o destino entra na resposta (conferido de novo), também no erro
  const volta = voltaOk(d.volta);
  if (d.intencao === "entrar" && volta !== "#hoje") tela += `?volta=${encodeURIComponent(volta)}`;
  if (url.searchParams.get("error")) return voltar(comCodigo(tela, "cancelado"), [LIMPA_COOKIE]); // a pessoa cancelou no Google
  const code = url.searchParams.get("code") ?? "";
  if (!CODE_RE.test(code)) return recusar(tela, "token");

  const troca = await trocarCodigo(req, env, code, d.verifier);
  if (!troca.ok) return troca.erro === "token" ? recusar(tela, "token") : voltar(comCodigo(tela, troca.erro), [LIMPA_COOKIE]);
  // #232 assinatura RS256 primeiro (chaves do Google fora do ar → "fora", genérico); as claims só do texto verificado
  const ass = await verificarIdTokenGoogle(troca.idToken, now);
  if (!ass.ok) return ass.erro === "token" ? await falha(tela, "token") : voltar(comCodigo(tela, "fora"), [LIMPA_COOKIE]); // fora do ar não conta
  const v = validarIdToken(ass.claims, { clientId: env.GOOGLE_CLIENT_ID!.trim(), nonce: row.challenge, now });
  if (!v.ok) return recusar(tela, v.erro === "email_verificado" ? "email_nao_verificado" : "token");
  const id = v.valor;

  if (d.intencao === "entrar") return await entrar(req, env, id, now, falha, tela, volta);
  if (d.intencao === "criar") return await criar(req, env, d, id, now, falha);
  return await vincular(req, env, d, id, now);
}

/** Troca o código no endpoint de token do Google: host fixo, sem seguir redirect, com timeout. Corpo de erro descartado. */
async function trocarCodigo(req: Request, env: Env, code: string, verifier: string): Promise<{ ok: true; idToken: string } | { ok: false; erro: CodigoGoogle }> {
  let r: Response;
  try {
    r = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST", redirect: "manual", signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: corpoTokenGoogle({ code, clientId: env.GOOGLE_CLIENT_ID!.trim(), clientSecret: env.GOOGLE_CLIENT_SECRET!.trim(), redirectUri: redirectUri(req, env), codeVerifier: verifier }),
    });
  } catch { return { ok: false, erro: "fora" }; }
  if (r.status >= 500 || (r.status >= 300 && r.status < 400)) { await r.body?.cancel(); return { ok: false, erro: "fora" }; }
  if (!r.ok) { await r.body?.cancel(); return { ok: false, erro: "token" }; }
  try {
    const o = await r.json() as { id_token?: unknown };
    return typeof o?.id_token === "string" ? { ok: true, idToken: o.id_token } : { ok: false, erro: "token" };
  } catch { return { ok: false, erro: "token" }; }
}

type Falha = (tela: string, c: CodigoGoogle) => Promise<Response>;

/** entrar: procura SÓ pelo sub. sub desconhecido → recusa; e-mail igual ao de uma conta sem Google → recusa (nunca vincula sozinho). */
async function entrar(req: Request, env: Env, id: IdentidadeGoogle, now: number, falha: Falha, tela: string, volta: string): Promise<Response> {
  // #234 só conta de treino (role=user): a de administração entra só com passkey
  const g = await env.DB.prepare("SELECT g.user_id FROM user_google g JOIN user u ON u.id = g.user_id WHERE g.sub = ?1 AND u.deleted_at IS NULL AND u.role = 'user'")
    .bind(id.sub).first<{ user_id: string }>();
  if (!g) return falha(tela, "desconhecido"); // #172 a mesma resposta tenha ou não conta com este e-mail (não revela quem é cliente)
  const uid = g.user_id;
  const s = await sessionStmt(env, uid, req, "google", now, {
    cond: "EXISTS (SELECT 1 FROM user_google g JOIN user u ON u.id = g.user_id WHERE g.user_id = ?1 AND g.sub = ?2 AND u.deleted_at IS NULL AND u.role = 'user')", condArgs: [uid, id.sub],
    reauth: googleReautenticou(id.authTime, now), avisoOk: await avisoDeAparelho(env, uid, req, now), // só com auth_time recente (max_age)
  });
  const res = await env.DB.batch([
    env.DB.prepare("UPDATE user_google SET last_used_at = ?3 WHERE user_id = ?1 AND sub = ?2").bind(uid, id.sub, now),
    s.stmt,
  ]);
  if (res[1]?.meta.changes) await registrarEvento(req, env, uid, { tipo: "entrada", meio: "google" }, now); // #779 só se a sessão nasceu
  return voltar(sessaoNova(volta), [LIMPA_COOKIE, s.cookie]);
}

/** criar: convite válido + e-mail do Google = e-mail do convite. Mesmo caminho atômico da passkey (teto da fase, convite gasto no batch). */
async function criar(req: Request, env: Env, d: DadosGoogle, id: IdentidadeGoogle, now: number, falha: Falha): Promise<Response> {
  const tela = "#entrar";
  if (!d.uid || !d.invite || !d.email || !d.cadastro) return voltar(comCodigo(tela, "erro"), [LIMPA_COOKIE]);
  const g = catalogoDe(env).transferencia_google;
  if (g.vigente && d.aceite !== g.versao) return voltar(comCodigo(tela, "autorizar"), [LIMPA_COOKIE]); // #642 entrou em vigor ou mudou no meio
  if (!mesmoEmail(id.email, d.email)) { await anotarFalhaAlvo(env, await chaveAlvo(env, req, "convite", d.invite), now); return falha(tela, "email_convite"); }
  if (await env.DB.prepare("SELECT 1 FROM user_google WHERE sub = ?1").bind(id.sub).first()) return voltar(comCodigo(tela, "outra_conta"), [LIMPA_COOKIE]);
  if (await env.DB.prepare("SELECT 1 FROM user WHERE email = ?1").bind(d.email).first()) return voltar(comCodigo(tela, "sem_vinculo"), [LIMPA_COOKIE]);
  if (!cadastroAindaValido(d.cadastro, hojeCadastro(now))) return voltar(comCodigo(tela, "erro"), [LIMPA_COOKIE]); // #204 idade de novo, com a regra de agora
  const uid = d.uid, ih = d.invite, cad = d.cadastro;
  const used = "EXISTS (SELECT 1 FROM invites WHERE code_hash = ?1 AND used_by = ?2 AND used_at = ?3)";
  const usedArgs = [ih, uid, now];
  const fase = await faseDoConvite(env, ih);
  const teto = tetoVigente(fase, env.MAX_USERS);
  const s = await sessionStmt(env, uid, req, "google", now, { cond: used, condArgs: usedArgs, reauth: googleReautenticou(id.authTime, now) });
  try {
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO user (id, email, name, sobrenome, sexo, nascimento, role, created_at, last_seen_at, fase_id)
        SELECT ?1, ?2, ?3, ?7, ?8, ?9, 'user', ?4, ?4, (SELECT fase_id FROM invites WHERE code_hash = ?6)
        WHERE ${CONTAS_VAGA} < ?5 AND EXISTS (SELECT 1 FROM invites WHERE code_hash = ?6 AND used_at IS NULL AND user_id IS NULL AND papel IS NULL AND expires_at > ?4)`)
        .bind(uid, d.email, d.nome ?? cad.nome, now, teto, ih, cad.sobrenome, cad.sexo, cad.nascimento),
      env.DB.prepare("UPDATE invites SET used_by = ?2, used_at = ?3 WHERE code_hash = ?1 AND used_at IS NULL AND user_id IS NULL AND expires_at > ?3 AND EXISTS (SELECT 1 FROM user WHERE id = ?2)")
        .bind(ih, uid, now),
      ...await consentStmts(env, req, uid, d.em ?? now, used, usedArgs, cad.aceites), // #204 + #375: os itens marcados no cadastro, na hora do toque (#642)
      env.DB.prepare(`INSERT INTO user_google (user_id, sub, email_no_vinculo, created_at, last_used_at) SELECT ?1, ?2, ?3, ?4, ?4 WHERE EXISTS (SELECT 1 FROM invites WHERE code_hash = ?5 AND used_by = ?1 AND used_at = ?4)`)
        .bind(uid, id.sub, id.email, now, ih),
      s.stmt,
    ]);
  } catch (e) {
    if (e instanceof Error && /UNIQUE/i.test(e.message)) return voltar(comCodigo(tela, "convite"), [LIMPA_COOKIE]); // sem revelar o motivo
    throw e;
  }
  const ok = await env.DB.prepare("SELECT 1 FROM invites WHERE code_hash = ?1 AND used_by = ?2 AND used_at = ?3").bind(ih, uid, now).first();
  if (!ok) return voltar(comCodigo(tela, (await contasNaoDono(env)) >= teto ? "sem_vagas" : "convite"), [LIMPA_COOKIE]);
  await registrarEvento(req, env, uid, { tipo: "entrada", meio: "google" }, now);
  return voltar(sessaoNova("#personalizar"), [LIMPA_COOKIE, s.cookie]); // #398 conta nova pelo Google passa pelo passo 2 de 3 (Personalize o seu tema) antes do Hoje
}

/** vincular: a MESMA sessão que pediu (com Face ID recente na hora do pedido). sub de outra conta → recusa. */
async function vincular(req: Request, env: Env, d: DadosGoogle, id: IdentidadeGoogle, now: number): Promise<Response> {
  const tela = "#conta/seguranca";
  const cur = await sessaoDoCookie(req, env, now);
  if (!cur || !d.uid || cur.row.id !== d.uid || cur.row.sid !== d.sid || cur.row.trava || cur.row.role !== "user" || cur.row.carencia_ate != null || cur.row.em_revisao) return voltar(comCodigo(tela, "sessao"), [LIMPA_COOKIE]); // #234 nunca na administração; #617 e #565 nem em exclusão ou revisão
  // o pedido teve Face ID de até 5 min; o Google tem até 10 min para voltar
  if (!faceIdRecente(cur.row.reauth_at, now, GOOGLE_STATE_MS + 5 * 60_000)) return voltar(comCodigo(tela, "reauth"), [LIMPA_COOKIE]);
  const dono = await env.DB.prepare("SELECT user_id FROM user_google WHERE sub = ?1").bind(id.sub).first<{ user_id: string }>();
  if (dono) return voltar(comCodigo(tela, dono.user_id === d.uid ? "conectado" : "outra_conta"), [LIMPA_COOKIE]);
  // #642 em vigor, o vínculo só nasce com o aceite de agora valendo no mesmo comando (outra aba pode ter retirado)
  const g = catalogoDe(env).transferencia_google, aceito = g.vigente ? googleAceitoSql("?1", 5) : "1";
  try {
    const r = await env.DB.prepare(`INSERT INTO user_google (user_id, sub, email_no_vinculo, created_at, last_used_at) SELECT ?1, ?2, ?3, ?4, NULL WHERE ${aceito}`)
      .bind(d.uid, id.sub, id.email, now, ...(g.vigente ? [g.versao] : [])).run();
    if (!r.meta.changes) return voltar(comCodigo(tela, "autorizar"), [LIMPA_COOKIE]);
  } catch (e) {
    if (e instanceof Error && /UNIQUE/i.test(e.message)) return voltar(comCodigo(tela, /user_id/.test(e.message) ? "ja_tem_google" : "outra_conta"), [LIMPA_COOKIE]);
    throw e;
  }
  await registrarEvento(req, env, d.uid, { tipo: "google_ligado" }, now);
  return voltar(comCodigo(tela, "conectado"), [LIMPA_COOKIE]);
}
