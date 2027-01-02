// Worker "ciclo": serve o app (assets estáticos), /api (JSON) e /mcp (connector do Claude) + cron.
import type { AuthUser, Env } from "./env.ts";
import { DEV_USER_RE, authenticateApi, authenticateMcp, isLocalDev } from "./auth.ts";
import { handleApi, reconciliarOrfaos, uploadMedia } from "./api.ts";
import { HttpError, json } from "./http.ts";
import { definirAmbienteLog, erroInterno, foiPrevista, logarErro } from "./erro-log.ts";
import { ERRO_APP_PATH, handleErroApp } from "./erro-app.ts";
import { AGORA_HEADER } from "@ciclo/core/envio-unico";
import { handleAuth, purgeAuth } from "./auth-conta.ts";
import { handleMcp, recusarMcp } from "./mcp.ts";
import { purgePrevias } from "./mcp-previa.ts";
import { closeStaleSessions, hitRateLimit, purgeTrash } from "./db.ts";
import { sendDueRests } from "./push.ts";
import { ambiente } from "./ambiente.ts";
import { purgeExpiredExams } from "./diario.ts";
import { purgeLimites } from "./limites.ts";
import { purgeEnvios } from "./envio-unico.ts";
import { guardarCtx, purgeEventos } from "./conta-eventos.ts";
import { limiteBorda } from "./borda.ts";
import { handleOauth, purgeOauth } from "./oauth.ts";
import { ESPELHO_CRON, ESPELHO_EXPORT_PATH, MSG_IA_CONTA_ADMIN, podeEscrever, podeUsarMcp, rotaDoTokenEspelho, wwwAuthenticate } from "@ciclo/core";
import { handleDevCenario } from "./dev-cenario.ts";
import { subirVersaoDepois } from "./versao.ts";
import { rodarRotinas } from "./cerebro-chat.ts";
import { ESPELHO_PATH, espelhoLigado, handleEspelho } from "./dev-espelho.ts";
import { apagarCopiasDoEspelho, bearerEspelho, handleExportEspelho, rodarEspelhoSemanal } from "./espelho-semanal.ts";
import { rodarUso } from "./uso.ts";
import { statusDoPedido } from "./titular.ts";
import { barreiraDaCarencia } from "./conta-carencia.ts";
import { rodarTitular } from "./titular-executor.ts";
import { barreiraDaConta } from "./conta-revisao.ts";
import { podeEnviar } from "./terceiros.ts";

const LIVRE_SEM_ACEITE = new Set(["GET /api/account", "GET /api/account/consents", "POST /api/account/consent", "POST /api/account/consent/revogar", "GET /api/account/export", "DELETE /api/account", "POST /api/account/logout-all"]);
// #66: o 401 diz onde está a metadata OAuth (RFC 9728): o claude.ai descobre o login sozinho a partir da URL do /mcp.
// #287 o cliente MCP/conector mostra o `error`: texto fixo e claro (só administra; conecte com a conta de treino), sem dado da conta
const contaAdmin = () => json({ error: MSG_IA_CONTA_ADMIN, code: "conta_admin" }, 403);
const unauthorized = (req: Request) => json({ error: "não autorizado" }, 401, { "WWW-Authenticate": wwwAuthenticate(new URL(req.url).origin) });

/** #625 O assistente conectado lê e grava os dados da conta: com o item em vigor, só com o aceite (revogar vale na chamada seguinte). */
const assistenteSemAceite = async (env: Env, uid: string): Promise<Response | null> =>
  (await podeEnviar(env, uid, { recurso: "ia_propria", operador: "assistente" })).ok ? null
    : json({ error: "autorize no app do Ciclo, em Perfil → Sua IA, o envio dos seus dados à sua IA", code: "sem_autorizacao" }, 403);

/** Por que esta conta não usa o /mcp agora (`{error, code}`); null = pode. */
async function barradoNoMcp(env: Env, u: AuthUser): Promise<Response | null> {
  if (!podeUsarMcp(u.role)) return contaAdmin(); // #234 a conta de administração não usa MCP (nem token criado antes da troca)
  // #617 exclusão e #565 revisão, travas independentes: nenhuma ferramenta, e a chave não é revogada (desfazer ou liberar devolve)
  const barrada = barreiraDaCarencia(u) ?? barreiraDaConta(u);
  if (barrada) return barrada;
  if (u.aceitePendente) return json({ error: "aceite os termos e a privacidade atualizados no app do Ciclo antes de usar pela sua IA", code: "aceite" }, 403); // #62
  return assistenteSemAceite(env, u.id);
}

/** #744 A área do pedido, para o log do que escapou: nunca o pathname (pode trazer nome, e-mail ou id). */
const areaDe = (path: string) => ["/api", "/auth", "/mcp", "/oauth", "/.well-known"].find((a) => path === a || path.startsWith(`${a}/`)) ?? "/assets";

/** #744 Rede de segurança: 5xx que um módulo devolveu sem registrar (sem `ref`) ganha a linha no log e o código na resposta. */
async function comRastro(res: Response, area: string): Promise<Response> {
  if (res.status < 500 || foiPrevista(res)) return res;
  const corpo = res.headers.get("Content-Type")?.includes("json") ? await res.clone().json().catch(() => null) as Record<string, unknown> | null : null;
  if (corpo?.ref) return res;
  const ref = logarErro("worker", area, Object.assign(new Error(), { name: `Http${res.status}` }));
  return corpo ? new Response(JSON.stringify({ ...corpo, ref }), { status: res.status, headers: res.headers }) : res;
}

async function rotear(req: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
  // #230 limite na borda, antes de qualquer leitura no D1 (ADR-0018)
  const limitado = await limiteBorda(req, env);
  if (limitado) return limitado;
  const url = new URL(req.url);

  // #216 token "espelho:ler": escopo único (GET do export do espelho). Em qualquer outra rota ou método, 403 antes de tudo.
  if (bearerEspelho(req) !== null && !rotaDoTokenEspelho(req.method, url.pathname)) return json({ error: "este token só lê o export do espelho", code: "escopo_espelho" }, 403);
  if (url.pathname === ESPELHO_EXPORT_PATH) return handleExportEspelho(req, env); // só com o token do espelho (sessão e token do MCP: 401)

  if (url.pathname === "/api/health") return json({ ok: true, version: env.APP_VERSION, ambiente: ambiente(env) });

  // #66 OAuth 2.1 do MCP: metadata, registro dinâmico, authorize, token, revoke e a decisão da tela /autorizar.
  if (url.pathname.startsWith("/.well-known/") || url.pathname.startsWith("/oauth/")) {
    // #744 banco fora ao ler a sessão não é "sem sessão": sobe para o handleOauth, que registra e responde 500 do protocolo
    const r = await handleOauth(req, env, async (r2, e) => (await authenticateApi(r2, e))?.user ?? null);
    if (r) return r;
  }

  if (url.pathname === "/mcp") {
    const u = await authenticateMcp(req, env);
    if (!u) return unauthorized(req);
    const recusa = await barradoNoMcp(env, u);
    if (recusa) return recusarMcp(req, recusa); // #311 toda recusa do /mcp sai em JSON-RPC, por aqui
    return handleMcp(req, env, u, ctx);
  }

  // Upload de mídia pelo Claude Code (apps/mcp-local), protegido pelo mesmo token do MCP (da conta)
  if (url.pathname === "/mcp/media" && req.method === "POST") {
    const u = await authenticateMcp(req, env);
    if (!u) return unauthorized(req);
    if (!podeUsarMcp(u.role)) return contaAdmin(); // #234
    const barrada = barreiraDaCarencia(u) ?? barreiraDaConta(u); // #617 #565
    if (barrada) return barrada;
    if (u.aceitePendente) return json({ error: "aceite os termos e a privacidade atualizados no app", code: "aceite" }, 403); // #62
    if (!podeEscrever(u.escopo)) return json({ error: "esta conexão só tem o escopo ler" }, 403, { "WWW-Authenticate": `Bearer error="insufficient_scope", scope="ler escrever"` }); // #81
    const semAceite = await assistenteSemAceite(env, u.id); // #625 a mesma trava do /mcp
    if (semAceite) return semAceite;
    try {
      const wait = await hitRateLimit(env, u.id, "upload", Date.now(), false); // #202/#285 soma na estimativa no batch do upload aceito
      if (wait) return json({ error: "muitas requisições; tente de novo em instantes" }, 429, { "Retry-After": String(wait) });
      const up = await uploadMedia(req, env, u.id);
      if (up.status < 400) await subirVersaoDepois(env, u.id, ctx); // #114 mídia enviada pelo Claude Code também atualiza o app aberto
      return up;
    } catch (e) { return e instanceof HttpError ? e.resposta() : erroInterno(logarErro("upload", "/mcp/media", e)); }
  }

  // Só em dev local: troca o usuário de dev pelo navegador (/api/dev/user?u=b) gravando o cookie ciclo_dev_user.
  if (url.pathname === "/api/dev/user") {
    if (!isLocalDev(req, env)) return json({ error: "rota não encontrada" }, 404);
    const slug = url.searchParams.get("u") ?? "";
    if (!DEV_USER_RE.test(slug)) return json({ error: "u inválido (a-z, 0-9, _ e -)" }, 400);
    // #70: `t` = tela para abrir já logado (npm run dev:cenario --tela); só rota simples, nunca URL externa
    const t = url.searchParams.get("t") ?? "";
    if (t && !/^[a-z0-9][a-z0-9/_-]{0,60}$/.test(t)) return json({ error: "t inválido" }, 400);
    return new Response(null, { status: 302, headers: { Location: t ? `/#${t}` : "/", "Set-Cookie": `ciclo_dev_user=${slug}; Path=/; SameSite=Strict; HttpOnly`, "Cache-Control": "no-store" } });
  }

  // #70 cenários de teste local: botão "↺ cenário" (só localhost; 404 fora do dev:cenario)
  const dc = await handleDevCenario(req, env);
  if (dc) return dc;

  // #54 login próprio (passkey, convite, recuperação). Mesma regra de origem da API; limite por IP dentro.
  if (url.pathname.startsWith("/auth/")) {
    if (req.method !== "GET" && req.method !== "HEAD") {
      const origin = req.headers.get("Origin");
      if (origin && origin !== url.origin) return json({ error: "origem inválida" }, 403);
    }
    return handleAuth(req, env, async (r, e) => (await authenticateApi(r, e))?.user ?? null); // #744 banco fora sobe: o handleAuth registra e responde 5xx
  }

  if (url.pathname.startsWith("/api/")) {
    // CSRF: escrita só da própria origem (o app não usa CORS)
    if (req.method !== "GET" && req.method !== "HEAD") {
      const origin = req.headers.get("Origin");
      // #744 o relato exige Origin (o fetch do navegador sempre o manda em POST): ausente também é recusado
      if (origin ? origin !== url.origin : url.pathname === ERRO_APP_PATH) return json({ error: "origem inválida" }, 403);
    }
    // #616 consulta pública do pedido pelo código (quem apagou a conta não tem mais sessão): sem cookie, só estado e dia
    if (req.method === "POST" && url.pathname === "/api/titular/status") {
      try { return await statusDoPedido(req, env); } catch (e) { return e instanceof HttpError ? e.resposta() : erroInterno(logarErro("api", "/api/titular/status", e)); }
    }
    let a;
    try { a = await authenticateApi(req, env); } catch (e) { return erroInterno(logarErro("api", "/api/(sessão)", e)); } // #452 rota fixa: o pathname bruto pode trazer e-mail ou id
    if (!a) return json({ error: "não autorizado", code: "entrar" }, 401);
    // #62: app fechado há mais de 7 dias → Face ID de novo, sem deslogar (a sessão continua; /auth/reauth destrava)
    if (a.trava) return json({ error: "confirme que é você com o Face ID", code: "faceid" }, 401);
    // #617 conta em exclusão e #565 conta em revisão: duas travas, cada uma com a sua lista no core; a rota tem de passar nas duas
    // (rota nova nasce barrada). Com as duas, responde a da exclusão. Vem antes do aceite, do espelho e do relato de erro (#744).
    const barrada = barreiraDaCarencia(a.user, req.method, url.pathname) ?? barreiraDaConta(a.user, req.method, url.pathname);
    if (barrada) return barrada;
    // #62: versão nova dos termos/privacidade → aceite antes de usar (dá para ler a conta, exportar, apagar e aceitar)
    if (a.user.aceitePendente && !LIVRE_SEM_ACEITE.has(`${req.method} ${url.pathname}`) && !url.pathname.startsWith("/api/titular/")) return json({ error: "aceite os termos e a privacidade atualizados", code: "aceite" }, 403);
    // #169 espelho da conta do dono: a rota só é registrada no staging (fora dele cai no 404 do roteador, como inexistente)
    // #234 handleEspelho só aceita conta de treino com espelho_autorizado (ligado pela conta de administração)
    if (url.pathname === ESPELHO_PATH && espelhoLigado(env)) return handleEspelho(req, env, a.user);
    const res = url.pathname === ERRO_APP_PATH ? await handleErroApp(req, env, a.user.id) : await handleApi(req, env, a.user, ctx); // #744
    res.headers.set(AGORA_HEADER, String(Date.now())); // #772 o app acerta por aqui a diferença entre os relógios
    // sessão renovada no uso (30 dias a partir de agora, até o teto de 180); a rota pode ter limpado o cookie (sair) e isso vence
    if (a.setCookie && !res.headers.has("Set-Cookie")) res.headers.append("Set-Cookie", a.setCookie);
    return res;
  }

  return env.ASSETS.fetch(req);
}

export default {
  // #744 Todo caminho passa por aqui: exceção que escapar vira 500 genérico com código, e o log leva área, classe e ambiente.
  async fetch(req: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    definirAmbienteLog(env);
    guardarCtx(req, ctx); // #779 o registro de segurança grava depois da resposta
    const area = areaDe(new URL(req.url).pathname);
    try { return await comRastro(await rotear(req, env, ctx), area); }
    catch (e) { return e instanceof HttpError ? e.resposta(e.status >= 500 ? logarErro("worker", area, e) : undefined) : erroInterno(logarErro("worker", area, e)); }
  },

  // Cron de 1 min: avisa o fim do descanso por Web Push (#25) e, a cada 30 min, fecha treinos esquecidos
  // de todas as contas (iniciou = foi; máx. 2 h) e apaga o texto bruto de exames vencidos (#27). De hora em hora, as
  // rotinas do Chat (#89) que a pessoa ligou, com a chave e o teto dela (nunca escrita direta: o resultado é proposta).
  async scheduled(c: ScheduledController, env: Env, ctx: ExecutionContext) {
    definirAmbienteLog(env);
    // #744 cada rotina isolada: a que falhar deixa nome e classe do erro no log, e as outras seguem
    const rotina = (nome: string, f: () => Promise<unknown>) => ctx.waitUntil((async () => f())().catch((e) => { logarErro("cron", nome, e); }));
    // #216 cron do espelho (domingo 06:00 UTC): só o env staging o declara; fora dele não faz nada. Não roda as outras rotinas.
    if (c.cron === ESPELHO_CRON) {
      // #744 a rotina resolve com o código da falha (não lança): o código vira a classe na linha do log
      if (espelhoLigado(env)) rotina("espelho", async () => {
        const r = await rodarEspelhoSemanal(env, c.scheduledTime);
        if (r !== "ok" && r !== "desligado") throw Object.assign(new Error(), { name: `Espelho_${r}` });
      });
      return;
    }
    rotina("push-descanso", () => sendDueRests(env));
    if (new Date(c.scheduledTime).getUTCMinutes() % 30 === 0) {
      rotina("fechar-treinos", () => closeStaleSessions(env));
      rotina("exames", () => purgeExpiredExams(env, c.scheduledTime)); // #27: texto bruto de exame some em até 7 dias
    }
    if (new Date(c.scheduledTime).getUTCMinutes() === 0) {
      rotina("lixeira", () => purgeTrash(env)); // lixeira de 30 dias (#26)
      rotina("orfaos", () => reconciliarOrfaos(env)); // #350 arquivos que ficaram no R2 sem linha em media
      rotina("auth", () => purgeAuth(env, c.scheduledTime)); // sessões vencidas, desafios e convites velhos (#54)
      rotina("limites", () => purgeLimites(env, c.scheduledTime)); // falhas de login e uso diário antigos (#56)
      rotina("envios", () => purgeEnvios(env, c.scheduledTime)); // chaves de envio com mais de 30 dias (#740)
      rotina("eventos", () => purgeEventos(env, c.scheduledTime)); // registro de segurança com mais de 180 dias (#779)
      rotina("oauth", () => purgeOauth(env, c.scheduledTime)); // pedidos/códigos OAuth vencidos e clientes ociosos (#66)
      rotina("previas", () => purgePrevias(env, c.scheduledTime)); // prévias do MCP vencidas há mais de 1 dia (#81)
      rotina("rotinas-chat", () => rodarRotinas(env, c.scheduledTime)); // #89 rotinas com a chave da pessoa (liga/desliga, hora, teto do cofre)
      rotina("uso", () => rodarUso(env, c.scheduledTime)); // #377 medição detalhada > 90 dias some; pessoas ativas do dia (só o número)
      // #618 pedidos do titular: expira e purga para todas as contas; com TITULAR_EXECUTOR ligado, apaga os vencidos e refaz os que falharam
      rotina("titular", () => rodarTitular(env, c.scheduledTime));
      // #618 staging: a cópia do espelho sem rodada `ok` há 14 dias sai
      if (espelhoLigado(env)) rotina("espelho-limpeza", () => apagarCopiasDoEspelho(env, c.scheduledTime));
    }
  },
} satisfies ExportedHandler<Env>;
