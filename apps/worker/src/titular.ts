// #616 Direitos do titular (LGPD, art. 18): pedir, confirmar, desfazer e consultar o pedido que apaga (docs/18 §4).
// As regras estão em packages/core/src/titular.ts; quem apaga é o executor (#618) e quem bloqueia a conta é a #617.
// Todo SQL leva o user_id da sessão (a exceção é a consulta pública pelo código, §4.4) e todo UPDATE exige o estado anterior.
import {
  CATEGORIAS, ESTADOS_ATIVOS, JANELA_APAGAR_MS, PRAZO_CONFIRMAR_MS, TIPOS_PEDIDO, confirmacaoExpirada, estadoAoConfirmar, executarEm,
  hojeCadastro, palavraConfere, podeDesfazer, podeTransitar, registroVencido, soDia,
  type Categoria, type EstadoPedido, type TipoPedido,
} from "@ciclo/core";
import { AUTH_LIMIT, CLEAR_SESSION, exigirFaceId, exigirFaceIdAdmin, exigirFaceIdDoPapel, exigirMesmaConta, hex, rnd } from "./auth-conta.ts";
import { donaComOutras } from "./db.ts";
import type { AuthUser, Env } from "./env.ts";
import { HttpError, json, oneOf, readJson } from "./http.ts";
import { chaveIp, contarJanela } from "./limites.ts";

type Handler = (req: Request, env: Env, params: Record<string, string>, u: AuthUser) => Promise<Response>;
interface Linha {
  id: string; codigo: string | null; tipo: TipoPedido; categoria: Categoria | null; estado: EstadoPedido; criado_em: number; expira_em: number;
  confirmado_em: number | null; executar_em: number | null; encerrado_em: number | null; contagens: string | null;
}
const COLUNAS = "id, codigo, tipo, categoria, estado, criado_em, expira_em, confirmado_em, executar_em, encerrado_em, contagens";
const ATIVOS = ESTADOS_ATIVOS.map((e) => `'${e}'`).join(", "); // constantes do core, nunca do usuário

/** O estado como está agora: quem passou dos 10 min sem confirmar já é `expirado`, mesmo antes de a linha ser marcada. */
const estadoAgora = (p: Linha, now: number): EstadoPedido =>
  p.estado === "aguardando_confirmacao" && confirmacaoExpirada(p.expira_em, now) ? "expirado" : p.estado;
const saida = (p: Linha, now: number) => ({
  id: p.id, tipo: p.tipo, categoria: p.categoria, estado: estadoAgora(p, now), codigo: p.codigo, criadoEm: p.criado_em, expiraEm: p.expira_em,
  confirmadoEm: p.confirmado_em, executarEm: p.executar_em, encerradoEm: p.encerrado_em, contagens: p.contagens ? JSON.parse(p.contagens) as Record<string, number> : null,
});

async function achar(env: Env, uid: string, id: string): Promise<Linha> {
  const p = await env.DB.prepare(`SELECT ${COLUNAS} FROM pedido_titular WHERE id = ?1 AND user_id = ?2`).bind(id, uid).first<Linha>();
  if (!p) throw new HttpError(404, "pedido não encontrado");
  return p;
}
const expirarVencidos = (env: Env, uid: string, now: number) => env.DB.prepare(`UPDATE pedido_titular SET estado = 'expirado', encerrado_em = ?3
  WHERE user_id = ?1 AND estado = 'aguardando_confirmacao' AND expira_em <= ?2`).bind(uid, now, soDia(now)).run();

/** #54 A dona não sai enquanto houver outras contas. */
async function recusarDonaComContas(env: Env, uid: string) {
  if (await env.DB.prepare(`SELECT 1 AS x FROM user WHERE id = ?1 AND ${donaComOutras("?1")}`).bind(uid).first())
    throw new HttpError(409, "apague ou passe as outras contas antes: a dona não sai enquanto houver outras pessoas", "dona_com_contas");
}

/** Cria o pedido sem mudar nada da conta. Já havendo um ativo igual (de conta: no máximo 1 por pessoa), devolve o existente. */
async function pedir(env: Env, uid: string, tipo: TipoPedido, categoria: Categoria | null, now: number) {
  if (tipo === "eliminar_conta") await recusarDonaComContas(env, uid);
  await expirarVencidos(env, uid, now);
  const r = await env.DB.prepare(`INSERT INTO pedido_titular (id, user_id, tipo, categoria, estado, criado_em, expira_em)
    SELECT ?1, ?2, ?3, ?4, 'aguardando_confirmacao', ?5, ?6
    WHERE NOT EXISTS (SELECT 1 FROM pedido_titular WHERE user_id = ?2 AND tipo = ?3 AND categoria IS ?4 AND estado IN (${ATIVOS}))`)
    .bind(hex(rnd(16)), uid, tipo, categoria, now, now + PRAZO_CONFIRMAR_MS).run();
  const p = await env.DB.prepare(`SELECT ${COLUNAS} FROM pedido_titular WHERE user_id = ?1 AND tipo = ?2 AND categoria IS ?3 AND estado IN (${ATIVOS})`)
    .bind(uid, tipo, categoria).first<Linha>();
  return { pedido: p!, novo: r.meta.changes > 0 };
}

/** Face ID de até 60 s para apagar (#288: na administração, só a passkey). */
function exigirFaceIdParaApagar(u: AuthUser, now: number) {
  if (u.role === "owner") exigirFaceIdAdmin(u, now);
  exigirFaceId(u, now, JANELA_APAGAR_MS);
}

/** Confirma (quem chama já conferiu Face ID e palavra): conta → carência de 7 dias e sai de todo aparelho; categoria → executando. */
async function confirmar(env: Env, u: AuthUser, id: string, now: number): Promise<Response> {
  const p = await achar(env, u.id, id);
  const destino = estadoAoConfirmar(p.tipo), atual = estadoAgora(p, now);
  if (atual === "expirado") {
    await expirarVencidos(env, u.id, now);
    throw new HttpError(410, "o tempo para confirmar acabou: peça de novo", "pedido_expirado");
  }
  const jaConfirmado = () => new HttpError(409, "este pedido já foi confirmado", "pedido_ja_confirmado");
  if (!podeTransitar(atual, destino, p.tipo)) throw jaConfirmado();
  const conta = p.tipo === "eliminar_conta";
  const novo: Linha = { ...p, estado: destino, codigo: conta ? hex(rnd(16)) : null, confirmado_em: now, executar_em: conta ? executarEm(now) : now };
  const res = await env.DB.batch([
    env.DB.prepare(`UPDATE pedido_titular SET estado = ?3, codigo = ?4, confirmado_em = ?5, executar_em = ?6
      WHERE id = ?1 AND user_id = ?2 AND estado = 'aguardando_confirmacao' AND expira_em > ?5 AND (tipo != 'eliminar_conta' OR NOT ${donaComOutras("?2")})`)
      .bind(id, u.id, destino, novo.codigo, now, novo.executar_em),
    // só quem ganhou a transição derruba as sessões: o código é desta chamada
    ...(conta ? [env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND EXISTS (SELECT 1 FROM pedido_titular WHERE id = ?2 AND user_id = ?1 AND codigo = ?3)")
      .bind(u.id, id, novo.codigo)] : []),
  ]);
  if (!res[0]!.meta.changes) {
    if (conta) await recusarDonaComContas(env, u.id);
    throw jaConfirmado();
  }
  return json({ ok: true, pedido: saida(novo, now) }, 200, conta && u.via === "sessao" ? { "Set-Cookie": CLEAR_SESSION } : {});
}

/** Desfazer na carência: perde a corrida para o executor = 409. O registro sai da pessoa e fica só com o dia (§4.4). */
async function desfazer(env: Env, u: AuthUser, id: string, now: number): Promise<Response> {
  const p = await achar(env, u.id, id);
  const dia = (ms: number | null) => (ms == null ? null : soDia(ms));
  const novo: Linha = { ...p, estado: "cancelado", criado_em: soDia(p.criado_em), expira_em: soDia(p.expira_em),
    confirmado_em: dia(p.confirmado_em), executar_em: dia(p.executar_em), encerrado_em: soDia(now) };
  // a #618 grava o cancelamento no diário externo (§6.2) depois deste UPDATE
  const r = await env.DB.prepare(`UPDATE pedido_titular SET estado = 'cancelado', user_id = NULL, criado_em = ?4, expira_em = ?5, confirmado_em = ?6,
      executar_em = ?7, encerrado_em = ?8 WHERE id = ?1 AND user_id = ?2 AND estado = 'em_carencia' AND executar_em > ?3`)
    .bind(id, u.id, now, novo.criado_em, novo.expira_em, novo.confirmado_em, novo.executar_em, novo.encerrado_em).run();
  if (!r.meta.changes) {
    if (p.estado === "aguardando_confirmacao" || p.estado === "expirado") throw new HttpError(409, "não há o que desfazer neste pedido", "nada_a_desfazer");
    throw new HttpError(409, "o prazo acabou: a exclusão já começou, sem volta", "sem_volta");
  }
  return json({ ok: true, pedido: saida(novo, now) });
}

/** A rota antiga (`DELETE /api/account`): pede e confirma a eliminação da conta, com as mesmas regras das rotas novas. */
export async function eliminarConta(env: Env, u: AuthUser, now = Date.now()): Promise<Response> {
  exigirFaceIdParaApagar(u, now);
  const { pedido } = await pedir(env, u.id, "eliminar_conta", null, now);
  return confirmar(env, u, pedido.id, now);
}

export function registerTitular(on: (method: string, path: string, h: Handler) => void) {
  on("GET", "/api/titular/pedidos", async (_req, env, _p, u) => {
    const { results } = await env.DB.prepare(`SELECT ${COLUNAS} FROM pedido_titular WHERE user_id = ?1 ORDER BY criado_em DESC LIMIT 50`).bind(u.id).all<Linha>();
    const now = Date.now();
    return json({ pedidos: results.map((p) => saida(p, now)) });
  });

  on("POST", "/api/titular/pedidos", async (req, env, _p, u) => {
    const b = await readJson<Record<string, unknown>>(req, 1024);
    if (u.role === "owner") exigirFaceIdDoPapel(u); // #288 na administração, toda escrita pede a passkey
    const tipo = oneOf(b.tipo, "tipo", TIPOS_PEDIDO);
    const categoria = tipo === "eliminar_categoria" ? oneOf(b.categoria, "categoria", CATEGORIAS) : null;
    const now = Date.now(), r = await pedir(env, u.id, tipo, categoria, now);
    return json({ pedido: saida(r.pedido, now) }, r.novo ? 201 : 200);
  });

  on("POST", "/api/titular/pedidos/:id/confirmar", async (req, env, p, u) => {
    const b = await readJson<Record<string, unknown>>(req, 1024);
    const now = Date.now();
    exigirFaceIdParaApagar(u, now);
    if (!palavraConfere(b.palavra)) throw new HttpError(400, 'digite "apagar" para confirmar');
    return confirmar(env, u, p.id!, now);
  });

  on("POST", "/api/titular/pedidos/:id/desfazer", async (_req, env, p, u) => {
    const now = Date.now();
    exigirMesmaConta(u.contaEsperada, u.id);
    if (u.role === "owner") exigirFaceIdAdmin(u, now);
    else if (u.via !== "dev" && !(u.via === "sessao" && podeDesfazer(u, now))) throw new HttpError(403, "confirme com o Face ID para continuar", "reauth");
    return desfazer(env, u, p.id!, now);
  });
}

/** §4.4 Consulta pública pelo código (sem cookie): só o estado e o dia. Inexistente, vencido ou nunca confirmado respondem igual. */
export async function statusDoPedido(req: Request, env: Env, now = Date.now()): Promise<Response> {
  const espera = await contarJanela(env, "titular:" + (await chaveIp(env, req)), AUTH_LIMIT, now);
  if (espera) return json({ error: "muitas tentativas; tente de novo em instantes", code: "limite" }, 429, { "Retry-After": String(espera) });
  const b = await readJson<Record<string, unknown>>(req, 1024);
  const codigo = typeof b?.codigo === "string" ? b.codigo.toLowerCase().replace(/[\s-]/g, "") : "";
  const p = /^[0-9a-f]{32}$/.test(codigo)
    ? await env.DB.prepare("SELECT estado, confirmado_em, executar_em, encerrado_em FROM pedido_titular WHERE codigo = ?1").bind(codigo)
      .first<Pick<Linha, "estado" | "confirmado_em" | "executar_em" | "encerrado_em">>()
    : null;
  if (!p || (p.encerrado_em != null && registroVencido(p.encerrado_em, now))) return json({ estado: null, dia: null });
  const quando = p.encerrado_em ?? (p.estado === "em_carencia" ? p.confirmado_em : p.executar_em);
  return json({ estado: p.estado, dia: quando == null ? null : hojeCadastro(quando) });
}
