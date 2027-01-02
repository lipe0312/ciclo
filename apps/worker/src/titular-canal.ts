// #621 Pedido do titular que chegou pelo contato (docs/18 §3.4 e §6.3), aberto pela administração em nome da pessoa. As regras são do
// core (titular-canal.ts); aqui ficam as rotas e o SQL. Contra um e-mail falso e contra o engano:
// - só a administração, com a passkey dos últimos 5 min, e só com o tipo da prova forte (não há onde escrever texto nem anexar nada);
// - o e-mail do cadastro, digitado, confere a conta escolhida: não é prova, não é guardado e a recusa não diz qual é o certo;
// - a exclusão só tem data depois de a administração responder à pessoa: 48 h dali no mínimo, e nunca antes da data de uma que foi
//   desfeita; a pessoa vê ao entrar e desfaz;
// - repetir não adianta: o que a pessoa desfez e o bloqueio que acabou esperam 30 dias para se repetir, com qualquer prova.
// Tudo num lote: a condição, a escrita, o registro (ação, assunto, conta, data e tipo da prova) e as sessões.
import {
  BLOQUEIO_MS, ESPERA_CANAL_MS, assuntoDoTipo, dataHoraRevisao, emailValido, esperaAte, executarPeloCanal, executarRespondido, mensagemEspera, recusaRecebido,
  validarConferir, validarDesfazerCanal, validarPedidoCanal, validarRespondido, type AssuntoCanal, type PedidoCanal, type TipoCanal,
} from "@ciclo/core";
import { OWNER_AINDA, SEM_RESPOSTA, exigirFaceIdAdmin, hex, logStmt, naoEhMaisAdmin, owner, rnd } from "./auth-conta.ts";
import { registrarEvento } from "./conta-eventos.ts";
import { carenciaDe, semExclusao, semResposta, type Carencia } from "./conta-carencia.ts";
import { diaSql } from "./db.ts";
import type { AuthUser, Env } from "./env.ts";
import { HttpError, json } from "./http.ts";
import { corpo, desfazer, exigirPodeDesfazer, registroDesfeito, restaParada } from "./titular.ts";
import { modoExecutor } from "./titular-executor.ts";

type Handler = (req: Request, env: Env, params: Record<string, string>, u: AuthUser) => Promise<Response>;
const conflito = (msg: string, code: string) => new HttpError(409, msg, code);
// pela pessoa, ou pela rotina que terminou o desfazer dela. O da administração (`canal_cancelado`) não gera espera
const DESFEITOS = "('canal_desfeito', 'canal_encerrado')";
/** SQL: a pessoa não desfez este assunto há pouco. Assunto = constante do código. */
const semDesfazerRecente = (a: AssuntoCanal, col: string, desde: string) =>
  `NOT EXISTS (SELECT 1 FROM admin_log ad WHERE ad.alvo = ${col} AND ad.pedido = '${a}' AND ad.acao IN ${DESFEITOS} AND ad.created_at > ${desde})`;

interface Alvo { email: string; created_at: number; em_revisao: number; bloqueado_ate: number | null; bloqueio_renovado: number; exclusao_nao_antes: number | null;
  exclusao_desfeita: number | null; bloqueio_desfeito: number | null }
/** Só conta de treino que existe: a de administração pede no app dela. */
async function lerAlvo(env: Env, uid: string): Promise<Alvo> {
  const desfeito = (a: AssuntoCanal) => `(SELECT MAX(created_at) FROM admin_log WHERE alvo = ?1 AND pedido = '${a}' AND acao IN ${DESFEITOS})`;
  const r = await env.DB.prepare(`SELECT email, created_at, em_revisao, bloqueado_ate, bloqueio_renovado, exclusao_nao_antes, ${desfeito("exclusao")} AS exclusao_desfeita,
      ${desfeito("bloqueio")} AS bloqueio_desfeito
    FROM user WHERE id = ?1 AND role = 'user' AND deleted_at IS NULL`).bind(uid).first<Alvo>();
  if (!r) throw new HttpError(404, "conta de treino não encontrada");
  return r;
}
/** O e-mail digitado é o da conta escolhida? Só compara: a recusa é a mesma para qualquer erro e não mostra o certo. */
function conferirEmail(a: Alvo, digitado: string) {
  if (a.email.endsWith("@passkey.invalid")) throw new HttpError(400, "esta conta não tem e-mail no cadastro, e pelo contato não há como conferir. Use Resetar acesso: a pessoa entra e pede no app", "sem_email");
  if (emailValido(a.email) !== digitado) throw new HttpError(400, "o e-mail digitado não confere com o cadastro da conta escolhida. Nada foi feito: confira a conta e o e-mail", "email_nao_confere");
}

/** Por que este pedido não pode ser aberto agora. null = pode. */
interface Impedimento { code: string; erro: string }
const SEM_EXECUTOR = "exclusao_indisponivel";
function impedimento(env: Env, a: Alvo, c: Carencia | null, tipo: TipoCanal, now: number): Impedimento | null {
  if (c && c.estado !== "bloqueada") return { code: "pedido_em_andamento", erro: c.semData ? "esta conta já tem uma exclusão pelo contato, esperando a resposta à pessoa" : c.estado === "em_carencia" ? `esta conta já tem uma exclusão marcada para ${dataHoraRevisao(c.ate)}: a data não muda` : "a exclusão desta conta já começou" };
  const bloqueada = a.bloqueado_ate != null && a.bloqueado_ate > now;
  // #774 sem o executor a exclusão nunca rodaria e a conta ficaria parada: recusa, como no pedido feito pela própria pessoa (#618)
  if (tipo === "eliminar_conta" && modoExecutor(env) === "desligado") return { code: SEM_EXECUTOR, erro: "não dá para apagar agora: o apagamento está desligado no servidor. Nada foi feito e a conta segue como está" };
  if (tipo === "renovar_bloqueio") return !bloqueada ? { code: "sem_bloqueio", erro: "esta conta não está bloqueada" }
    : a.bloqueio_renovado ? { code: "bloqueio_ja_renovado", erro: "o bloqueio já foi renovado uma vez: ele acaba sozinho" } : null;
  const assunto = assuntoDoTipo(tipo), exclusao = assunto === "exclusao";
  if (!exclusao && a.em_revisao) return { code: "conta_revisao", erro: "a conta está em revisão: o uso já está parado" };
  if (!exclusao && bloqueada) return { code: "ja_bloqueada", erro: "esta conta já está bloqueada" };
  // o bloqueio que acabou sozinho não tem registro: vale a data dele
  const ate = esperaAte(exclusao ? a.exclusao_desfeita : Math.max(a.bloqueio_desfeito ?? 0, a.bloqueado_ate ?? 0) || null, now);
  return ate == null ? null : { code: "canal_em_espera", erro: mensagemEspera(assunto, ate) };
}
const mudou = () => conflito("a conta mudou agora há pouco: atualize a lista e confira", "tente_de_novo");

/** Exclusão: o pedido nasce em carência, com o código de consulta (vai na resposta do e-mail). As sessões caem; entrar segue permitido. */
async function abrirExclusao(env: Env, u: AuthUser, uid: string, p: PedidoCanal, now: number): Promise<Response> {
  const id = hex(rnd(16)), codigo = hex(rnd(16)), executarEm = executarPeloCanal(p.recebidoEm!, now);
  const pode = `EXISTS (SELECT 1 FROM user a WHERE a.id = ?1 AND a.role = 'user' AND a.deleted_at IS NULL) AND ${OWNER_AINDA("?2")} AND ${semExclusao("?1")} AND ${semDesfazerRecente("exclusao", "?1", "?3")}`;
  const base = [uid, u.id, now - ESPERA_CANAL_MS], criado = "EXISTS (SELECT 1 FROM pedido_titular WHERE id = ?1)";
  await env.DB.batch([
    // a pessoa abriu a tela de apagar e não confirmou: aquele pedido dá lugar a este
    env.DB.prepare(`UPDATE pedido_titular SET estado = 'expirado', user_id = NULL, criado_em = ${diaSql("criado_em")}, expira_em = ${diaSql("expira_em")}, encerrado_em = ${diaSql("?4")}
      WHERE user_id = ?1 AND tipo = 'eliminar_conta' AND estado = 'aguardando_confirmacao' AND ${pode}`).bind(...base, now),
    // a data de uma exclusão desfeita é o mínimo (`executarPeloCanal` no core), lida aqui dentro para valer também na corrida
    env.DB.prepare(`INSERT INTO pedido_titular (id, user_id, codigo, tipo, estado, criado_em, expira_em, confirmado_em, executar_em, origem, prova, recebido_em)
      SELECT ?4, ?1, ?5, 'eliminar_conta', 'em_carencia', ?6, ?6, ?6, MAX(?7, COALESCE((SELECT x.exclusao_nao_antes FROM user x WHERE x.id = ?1), 0)), 'canal', ?8, ?9 WHERE ${pode}`)
      .bind(...base, id, codigo, now, executarEm, p.prova, p.recebidoEm),
    env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?2 AND ${criado}`).bind(id, uid),
    logStmt(env, u.id, "canal_exclusao", uid, criado, [id], { assunto: "exclusao", prova: p.prova }),
  ]);
  const feito = await env.DB.prepare("SELECT executar_em AS t FROM pedido_titular WHERE id = ?1").bind(id).first<{ t: number }>();
  if (!feito) throw mudou();
  return json({ ok: true, naoAntes: feito.t, codigo }, 201); // a data certa nasce com a resposta à pessoa
}

/** Bloqueio por 30 dias (as sessões caem) ou a única renovação (+30 dias). Acaba sozinho pela data. */
async function bloquear(env: Env, u: AuthUser, uid: string, p: PedidoCanal, now: number): Promise<Response> {
  const novo = p.tipo === "bloquear_conta", conta = `id = ?1 AND role = 'user' AND deleted_at IS NULL AND em_revisao = 0 AND ${OWNER_AINDA("?2")} AND ${semExclusao("?1")}`;
  const muda = novo
    ? env.DB.prepare(`UPDATE user SET bloqueado_ate = ?3, bloqueio_renovado = 0, bloqueio_aviso = 1 WHERE ${conta} AND (bloqueado_ate IS NULL OR bloqueado_ate <= ?4)
        AND ${semDesfazerRecente("bloqueio", "?1", "?4")}`).bind(uid, u.id, now + BLOQUEIO_MS, now - ESPERA_CANAL_MS)
    : env.DB.prepare(`UPDATE user SET bloqueado_ate = bloqueado_ate + ?3, bloqueio_renovado = 1 WHERE ${conta} AND bloqueado_ate > ?4 AND bloqueio_renovado = 0`).bind(uid, u.id, BLOQUEIO_MS, now);
  const [r] = await env.DB.batch([
    muda,
    logStmt(env, u.id, novo ? "canal_bloqueio" : "canal_renovacao", uid, "changes() > 0", [], { assunto: "bloqueio", prova: p.prova }),
    ...(novo ? [env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND changes() > 0").bind(uid)] : []),
  ]);
  if (!r!.meta.changes) throw mudou();
  return json({ ok: true, bloqueadoAte: (await lerAlvo(env, uid)).bloqueado_ate }, novo ? 201 : 200);
}

export function registerCanal(on: (method: string, path: string, h: Handler) => void) {
  // o que dá para fazer com a conta escolhida, só depois de o e-mail do cadastro conferir (ele vai no corpo, nunca no endereço): o que
  // impede cada pedido e a data mínima de uma exclusão desfeita
  on("POST", "/api/account/people/:id/pedido/conferir", async (req, env, p, u) => {
    owner(u);
    exigirFaceIdAdmin(u);
    const v = validarConferir(await corpo(req));
    if (!v.ok) throw new HttpError(400, v.erro);
    const now = Date.now(), a = await lerAlvo(env, p.id!);
    conferirEmail(a, v.valor);
    const c = await carenciaDe(env, p.id!);
    const impede = Object.fromEntries((["eliminar_conta", "bloquear_conta", "renovar_bloqueio"] as const).map((t) => [t, impedimento(env, a, c, t, now)] as const).filter(([, x]) => x));
    return json({ impede, exclusaoEm: c?.estado === "em_carencia" ? c.ate : null, naoAntes: a.exclusao_nao_antes });
  });

  on("POST", "/api/account/people/:id/pedido", async (req, env, p, u) => {
    owner(u);
    exigirFaceIdAdmin(u);
    const now = Date.now(), v = validarPedidoCanal(await corpo(req), now);
    if (!v.ok) throw new HttpError(400, v.erro);
    const a = await lerAlvo(env, p.id!);
    conferirEmail(a, v.valor.email);
    const dia = v.valor.recebidoEm == null ? null : recusaRecebido(v.valor.recebidoEm, now, a.created_at);
    if (dia) throw new HttpError(400, dia);
    const i = impedimento(env, a, await carenciaDe(env, p.id!), v.valor.tipo, now);
    if (i) throw i.code === SEM_EXECUTOR ? new HttpError(503, i.erro, i.code, undefined, true) : conflito(i.erro, i.code);
    const exclusao = v.valor.tipo === "eliminar_conta", r = await (exclusao ? abrirExclusao : bloquear)(env, u, p.id!, v.valor, now);
    await registrarEvento(req, env, p.id!, { tipo: exclusao ? "exclusao_pedida" : "bloqueio_pedido", por: "administracao" }, now); // #779 na conta da pessoa; o que foi recusado já lançou
    return r;
  });

  // a administração escreveu ao e-mail do cadastro (data, código e como desfazer): só então as 48 h começam a contar
  on("POST", "/api/account/people/:id/pedido/respondido", async (req, env, p, u) => {
    owner(u);
    exigirFaceIdAdmin(u);
    const v = validarRespondido(await corpo(req));
    if (!v.ok) throw new HttpError(400, v.erro);
    await lerAlvo(env, p.id!);
    // sem nada a responder (toque repetido, ou já desfeito), nada muda e nada é registrado
    if (v.valor === "exclusao") {
      const now = Date.now();
      await env.DB.batch([
        env.DB.prepare(`UPDATE pedido_titular SET respondido_em = ?2, executar_em = MAX(executar_em, ?3) WHERE user_id = ?1 AND tipo = 'eliminar_conta' AND ${semResposta("pedido_titular")} AND ${OWNER_AINDA("?4")}`)
          .bind(p.id, now, executarRespondido(0, now), u.id),
        logStmt(env, u.id, "canal_respondido", p.id!, "changes() > 0", [], { assunto: "exclusao" }),
      ]);
    } else await logStmt(env, u.id, "canal_respondido", p.id!, `EXISTS (SELECT 1 FROM (${SEM_RESPOSTA}) f WHERE f.alvo = ?1 AND f.pedido = ?2)`, [p.id, v.valor], { assunto: v.valor }).run();
    return json({ ok: true });
  });

  // quem não consegue entrar, ou confirmou no app e só tem o Google (§4.3): prova a identidade pelo contato e a administração desfaz
  on("POST", "/api/account/people/:id/pedido/desfazer", async (req, env, p, u) => {
    owner(u);
    exigirFaceIdAdmin(u);
    const v = validarDesfazerCanal(await corpo(req));
    if (!v.ok) throw new HttpError(400, v.erro);
    const uid = p.id!, now = Date.now(), exclusao = v.valor.tipo === "eliminar_conta";
    const registro = logStmt(env, u.id, "canal_cancelado", uid, "changes() > 0", [], { assunto: exclusao ? "exclusao" : "bloqueio", prova: v.valor.prova });
    conferirEmail(await lerAlvo(env, uid), v.valor.email);
    if (exclusao) {
      const c = await carenciaDe(env, uid);
      const pedido = c && c.estado !== "bloqueada" ? await env.DB.prepare(`SELECT id FROM pedido_titular WHERE user_id = ?1 AND tipo = 'eliminar_conta' AND estado = ?2`).bind(uid, c.estado).first<{ id: string }>() : null;
      if (!pedido) throw conflito("não há exclusão para desfazer nesta conta", "nada_a_desfazer");
      await desfazer(env, { id: uid }, pedido.id, now, registro);
      return json({ ok: true, resta: await restaParada(env, uid) });
    }
    const [r] = await env.DB.batch([
      env.DB.prepare(`UPDATE user SET bloqueado_ate = NULL, bloqueio_renovado = 0, bloqueio_aviso = 0 WHERE id = ?1 AND bloqueado_ate > ?2 AND ${OWNER_AINDA("?3")}`).bind(uid, now, u.id),
      registro,
    ]);
    if (!r!.meta.changes) {
      if (!await env.DB.prepare(`SELECT 1 AS x WHERE ${OWNER_AINDA("?1")}`).bind(u.id).first()) throw naoEhMaisAdmin();
      throw conflito("esta conta não está bloqueada", "sem_bloqueio");
    }
    return json({ ok: true, resta: await restaParada(env, uid) });
  });

  // a própria pessoa: libera antes do prazo (a mesma prova do desfazer) ou, com o bloqueio já acabado, só dispensa o aviso
  on("POST", "/api/titular/bloqueio/liberar", async (req, env, _p, u) => {
    await corpo(req);
    const now = Date.now();
    if (u.carencia?.estado !== "bloqueada") {
      await env.DB.prepare("UPDATE user SET bloqueio_aviso = 0 WHERE id = ?1 AND bloqueio_aviso = 1 AND bloqueado_ate <= ?2").bind(u.id, now).run();
      return json({ ok: true });
    }
    await exigirPodeDesfazer(env, u, now, "canal"); // o bloqueio só nasce pelo contato
    await env.DB.batch([
      env.DB.prepare("UPDATE user SET bloqueado_ate = ?2, bloqueio_aviso = 0 WHERE id = ?1 AND bloqueado_ate > ?2").bind(u.id, now),
      registroDesfeito(env, u.id, now, "bloqueio"),
    ]);
    return json({ ok: true });
  });
}
