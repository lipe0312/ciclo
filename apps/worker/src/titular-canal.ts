// #621 Pedido do titular que chegou pelo contato (docs/18 §3.4 e §6.3), aberto pela administração em nome da pessoa. As regras são do
// core (titular-canal.ts); aqui ficam as rotas e o SQL. Contra um e-mail falso:
// - só a administração, com a passkey dos últimos 5 min, e só com o tipo da prova forte (não há onde escrever texto nem anexar nada);
// - no mínimo 48 h até apagar; a pessoa vê ao entrar e desfaz com a passkey ou um código, e quem só tem o Google desfaz pelo contato;
// - repetir não adianta: um pedido em andamento não muda de data, e quem já desfez não recebe outro do contato por 30 dias.
// Tudo num lote: a condição, a escrita, o registro (ação, conta, data e tipo da prova) e as sessões.
import {
  BLOQUEIO_MS, ESPERA_CANAL_MS, dataHoraRevisao, executarPeloCanal, validarDesfazerCanal, validarPedidoCanal, type PedidoCanal,
} from "@ciclo/core";
import { OWNER_AINDA, exigirFaceIdAdmin, hex, logStmt, naoEhMaisAdmin, owner, rnd } from "./auth-conta.ts";
import { carenciaDe, semExclusao } from "./conta-carencia.ts";
import { diaSql } from "./db.ts";
import type { AuthUser, Env } from "./env.ts";
import { HttpError, json } from "./http.ts";
import { corpo, desfazer, exigirPodeDesfazer, registroDesfeito } from "./titular.ts";

type Handler = (req: Request, env: Env, params: Record<string, string>, u: AuthUser) => Promise<Response>;
const conflito = (msg: string, code: string) => new HttpError(409, msg, code);
/** A pessoa (coluna `col`) não desfez um pedido do contato depois do instante `n` (placeholder). */
const semDesfazerRecente = (col: string, n: string) => `NOT EXISTS (SELECT 1 FROM admin_log ad WHERE ad.acao = 'canal_desfeito' AND ad.alvo = ${col} AND ad.created_at > ${n})`;

interface Alvo { em_revisao: number; bloqueado_ate: number | null; bloqueio_renovado: number; desfez: number | null }
/** Só conta de treino que existe: a de administração pede no app dela. */
async function lerAlvo(env: Env, uid: string): Promise<Alvo> {
  const r = await env.DB.prepare(`SELECT em_revisao, bloqueado_ate, bloqueio_renovado, (SELECT MAX(created_at) FROM admin_log WHERE acao = 'canal_desfeito' AND alvo = ?1) AS desfez
    FROM user WHERE id = ?1 AND role = 'user' AND deleted_at IS NULL`).bind(uid).first<Alvo>();
  if (!r) throw new HttpError(404, "conta de treino não encontrada");
  return r;
}
/** Por que o lote não mudou nada (ou por que nem começar). */
async function recusar(env: Env, uid: string, tipo: PedidoCanal["tipo"], now: number) {
  const a = await lerAlvo(env, uid), c = await carenciaDe(env, uid);
  if (c && c.estado !== "bloqueada") throw conflito("esta conta já tem uma exclusão em andamento: a data dela não muda", "pedido_em_andamento");
  const bloqueada = a.bloqueado_ate != null && a.bloqueado_ate > now;
  if (tipo === "renovar_bloqueio") {
    if (!bloqueada) throw conflito("esta conta não está bloqueada", "sem_bloqueio");
    if (a.bloqueio_renovado) throw conflito("o bloqueio já foi renovado uma vez: ele acaba sozinho", "bloqueio_ja_renovado");
    return;
  }
  if (a.desfez != null && a.desfez + ESPERA_CANAL_MS > now)
    throw conflito(`a pessoa desfez um pedido do contato: outro só a partir de ${dataHoraRevisao(a.desfez + ESPERA_CANAL_MS)}. Ela consegue entrar: peça que faça o pedido no app`, "canal_em_espera");
  if (tipo !== "bloquear_conta") return;
  if (a.em_revisao) throw conflito("a conta está em revisão: o uso já está parado", "conta_revisao");
  if (bloqueada) throw conflito("esta conta já está bloqueada", "ja_bloqueada");
  if (a.bloqueado_ate != null && a.bloqueado_ate + ESPERA_CANAL_MS > now)
    throw conflito(`um bloqueio acabou há pouco: outro só a partir de ${dataHoraRevisao(a.bloqueado_ate + ESPERA_CANAL_MS)}`, "canal_em_espera");
}
const mudou = () => conflito("a conta mudou agora há pouco: atualize a lista e confira", "tente_de_novo");

/** Exclusão: o pedido nasce em carência, com o código de consulta (vai na resposta do e-mail). As sessões caem; entrar segue permitido. */
async function abrirExclusao(env: Env, u: AuthUser, uid: string, p: PedidoCanal, now: number): Promise<Response> {
  const id = hex(rnd(16)), codigo = hex(rnd(16)), executarEm = executarPeloCanal(p.recebidoEm, now);
  const pode = `EXISTS (SELECT 1 FROM user a WHERE a.id = ?1 AND a.role = 'user' AND a.deleted_at IS NULL) AND ${OWNER_AINDA("?2")} AND ${semExclusao("?1")} AND ${semDesfazerRecente("?1", "?3")}`;
  const criado = "EXISTS (SELECT 1 FROM pedido_titular WHERE id = ?1)";
  await env.DB.batch([
    // a pessoa abriu a tela de apagar e não confirmou: aquele pedido dá lugar a este
    env.DB.prepare(`UPDATE pedido_titular SET estado = 'expirado', user_id = NULL, criado_em = ${diaSql("criado_em")}, expira_em = ${diaSql("expira_em")}, encerrado_em = ${diaSql("?4")}
      WHERE user_id = ?1 AND tipo = 'eliminar_conta' AND estado = 'aguardando_confirmacao' AND ${pode}`).bind(uid, u.id, now - ESPERA_CANAL_MS, now),
    env.DB.prepare(`INSERT INTO pedido_titular (id, user_id, codigo, tipo, estado, criado_em, expira_em, confirmado_em, executar_em, origem, prova, recebido_em)
      SELECT ?4, ?1, ?5, 'eliminar_conta', 'em_carencia', ?6, ?6, ?6, ?7, 'canal', ?8, ?9 WHERE ${pode}`)
      .bind(uid, u.id, now - ESPERA_CANAL_MS, id, codigo, now, executarEm, p.prova, p.recebidoEm),
    env.DB.prepare(`DELETE FROM sessions WHERE user_id = ?2 AND ${criado}`).bind(id, uid),
    logStmt(env, u.id, "canal_exclusao", uid, criado, [id], p.prova),
  ]);
  if (!await env.DB.prepare(`SELECT 1 AS x WHERE ${criado}`).bind(id).first()) throw mudou();
  return json({ ok: true, executarEm, codigo }, 201);
}

/** Bloqueio por 30 dias (as sessões caem) ou a única renovação (+30 dias). Acaba sozinho pela data. */
async function bloquear(env: Env, u: AuthUser, uid: string, p: PedidoCanal, now: number): Promise<Response> {
  const novo = p.tipo === "bloquear_conta", conta = `id = ?1 AND role = 'user' AND deleted_at IS NULL AND em_revisao = 0 AND ${OWNER_AINDA("?2")} AND ${semExclusao("?1")}`;
  const muda = novo
    ? env.DB.prepare(`UPDATE user SET bloqueado_ate = ?3, bloqueio_renovado = 0, bloqueio_aviso = 1 WHERE ${conta}
        AND (bloqueado_ate IS NULL OR bloqueado_ate <= ?4) AND ${semDesfazerRecente("?1", "?4")}`).bind(uid, u.id, now + BLOQUEIO_MS, now - ESPERA_CANAL_MS)
    : env.DB.prepare(`UPDATE user SET bloqueado_ate = bloqueado_ate + ?3, bloqueio_renovado = 1 WHERE ${conta} AND bloqueado_ate > ?4 AND bloqueio_renovado = 0`).bind(uid, u.id, BLOQUEIO_MS, now);
  const [r] = await env.DB.batch([
    muda,
    logStmt(env, u.id, novo ? "canal_bloqueio" : "canal_renovacao", uid, "changes() > 0", [], p.prova),
    ...(novo ? [env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND changes() > 0").bind(uid)] : []),
  ]);
  if (!r!.meta.changes) throw mudou();
  return json({ ok: true, bloqueadoAte: (await lerAlvo(env, uid)).bloqueado_ate }, novo ? 201 : 200);
}

export function registerCanal(on: (method: string, path: string, h: Handler) => void) {
  on("POST", "/api/account/people/:id/pedido", async (req, env, p, u) => {
    owner(u);
    exigirFaceIdAdmin(u);
    const now = Date.now(), v = validarPedidoCanal(await corpo(req), now);
    if (!v.ok) throw new HttpError(400, v.erro);
    await recusar(env, p.id!, v.valor.tipo, now);
    return (v.valor.tipo === "eliminar_conta" ? abrirExclusao : bloquear)(env, u, p.id!, v.valor, now);
  });

  // quem só entra com o Google não desfaz sozinho (§4.3): prova a identidade pelo contato e a administração desfaz
  on("POST", "/api/account/people/:id/pedido/desfazer", async (req, env, p, u) => {
    owner(u);
    exigirFaceIdAdmin(u);
    const v = validarDesfazerCanal(await corpo(req));
    if (!v.ok) throw new HttpError(400, v.erro);
    const uid = p.id!, now = Date.now(), registro = logStmt(env, u.id, "canal_cancelado", uid, "changes() > 0", [], v.valor.prova);
    await lerAlvo(env, uid);
    if (v.valor.tipo === "eliminar_conta") {
      const c = await carenciaDe(env, uid);
      const pedido = c && c.estado !== "bloqueada" ? await env.DB.prepare(`SELECT id FROM pedido_titular WHERE user_id = ?1 AND tipo = 'eliminar_conta' AND estado = ?2`).bind(uid, c.estado).first<{ id: string }>() : null;
      if (!pedido) throw conflito("não há exclusão para desfazer nesta conta", "nada_a_desfazer");
      await desfazer(env, { id: uid }, pedido.id, now, registro);
      return json({ ok: true });
    }
    const [r] = await env.DB.batch([
      env.DB.prepare(`UPDATE user SET bloqueado_ate = NULL, bloqueio_renovado = 0, bloqueio_aviso = 0 WHERE id = ?1 AND bloqueado_ate > ?2 AND ${OWNER_AINDA("?3")}`).bind(uid, now, u.id),
      registro,
    ]);
    if (!r!.meta.changes) {
      if (!await env.DB.prepare(`SELECT 1 AS x WHERE ${OWNER_AINDA("?1")}`).bind(u.id).first()) throw naoEhMaisAdmin();
      throw conflito("esta conta não está bloqueada", "sem_bloqueio");
    }
    return json({ ok: true });
  });

  // a própria pessoa: libera antes do prazo (a mesma prova do desfazer) ou, com o bloqueio já acabado, só dispensa o aviso
  on("POST", "/api/titular/bloqueio/liberar", async (req, env, _p, u) => {
    await corpo(req);
    const now = Date.now();
    if (u.carencia?.estado !== "bloqueada") {
      await env.DB.prepare("UPDATE user SET bloqueio_aviso = 0 WHERE id = ?1 AND bloqueio_aviso = 1 AND bloqueado_ate <= ?2").bind(u.id, now).run();
      return json({ ok: true });
    }
    exigirPodeDesfazer(u, now);
    await env.DB.batch([
      env.DB.prepare("UPDATE user SET bloqueado_ate = ?2, bloqueio_aviso = 0 WHERE id = ?1 AND bloqueado_ate > ?2").bind(u.id, now),
      registroDesfeito(env, u.id, now),
    ]);
    return json({ ok: true });
  });
}
