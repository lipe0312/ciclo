// #617 A trava da conta parada (docs/18 §4.3), num ponto só: quem está barrado, o que passa e a resposta 423. A regra é do core
// (titular.ts e titular-canal.ts); aqui ficam a leitura no banco e o encaixe no index.ts, no OAuth, no push, nas rotinas e no export
// do espelho. Dois motivos, cada um com o seu texto e a sua lista de rotas:
// - exclusão: não há marca na conta; quem bloqueia é o próprio pedido (pedido_titular), e o desfazer libera na mesma hora;
// - #621 bloqueio a pedido (§3.4): `user.bloqueado_ate` no futuro. Passou a data, a conta está liberada, sem rotina nenhuma.
// Com os dois, vale a exclusão. Em revisão por idade (#565) o bloqueio não conta: aquela trava já para tudo e dá mais saídas.
import {
  CODIGO_BLOQUEIO, CODIGO_CARENCIA, ESTADOS_QUE_BLOQUEIAM, livreEmBloqueio, livreEmCarencia, mensagemBloqueio, mensagemCarencia, type EstadoPedido,
} from "@ciclo/core";
import type { AuthUser, Env } from "./env.ts";
import { HttpError, json } from "./http.ts";

const BLOQUEIA = ESTADOS_QUE_BLOQUEIAM.map((e) => `'${e}'`).join(", "); // constantes do core, nunca do usuário
/** Condição SQL (#621): o pedido do contato que a administração ainda não respondeu à pessoa. Sem data e sem execução. */
export const semResposta = (pt: string) => `(${pt}.origem = 'canal' AND ${pt}.estado = 'em_carencia' AND ${pt}.respondido_em IS NULL)`;
const pedidoQueBloqueia = (col: string) => `FROM pedido_titular pt WHERE pt.user_id = ${col} AND pt.tipo = 'eliminar_conta' AND pt.estado IN (${BLOQUEIA})`;
/** Condição SQL: a conta da coluna `col` não está com a exclusão em andamento. */
export const semExclusao = (col: string) => `NOT EXISTS (SELECT 1 ${pedidoQueBloqueia(col)})`;
const AGORA = "(unixepoch() + 1) * 1000"; // o segundo seguinte: quem liberou agora já está livre (o prazo de 30 dias acaba até 1 s antes)
const bloqueioDe = (col: string) => `FROM user bq WHERE bq.id = ${col} AND bq.em_revisao = 0 AND bq.bloqueado_ate > ${AGORA}`;
/** Colunas para os SELECTs de autenticação: a exclusão (quando e em que pé) e o bloqueio da conta da coluna `col` (constante do código). */
export const colunasCarencia = (col: string) => `(SELECT pt.executar_em ${pedidoQueBloqueia(col)}) AS carencia_ate, (SELECT pt.estado ${pedidoQueBloqueia(col)}) AS carencia_estado,
  (SELECT ${semResposta("pt")} ${pedidoQueBloqueia(col)}) AS carencia_sem_data,
  (SELECT bq.bloqueado_ate ${bloqueioDe(col)}) AS parada_ate`;
/** Condição SQL dos caminhos sem pedido (cron, push, confirmar categoria): a conta da coluna `col` não está parada. */
export const foraDaCarencia = (col: string) => `${semExclusao(col)} AND NOT EXISTS (SELECT 1 ${bloqueioDe(col)})`;

/** `semData` (#621): o pedido do contato sem resposta; `ate` é só a data antes da qual a conta não sai, e não se promete a ninguém. */
export interface Carencia { semData?: true; ate: number; estado: EstadoPedido | "bloqueada" }
export interface LinhaCarencia { carencia_ate?: number | null; carencia_estado?: EstadoPedido | null; carencia_sem_data?: number | null; parada_ate?: number | null }
export const carenciaDaLinha = (r: LinhaCarencia): Carencia | null =>
  r.carencia_ate != null ? { ate: r.carencia_ate, estado: r.carencia_estado ?? "em_carencia", ...(r.carencia_sem_data ? { semData: true as const } : {}) } : r.parada_ate != null ? { ate: r.parada_ate, estado: "bloqueada" } : null;
export const codigoCarencia = (c: Carencia) => (c.estado === "bloqueada" ? CODIGO_BLOQUEIO : CODIGO_CARENCIA);
export const textoCarencia = (c: Carencia) => (c.estado === "bloqueada" ? mensagemBloqueio(c.ate) : mensagemCarencia(c.semData ? null : c.ate, c.estado));
export const respostaCarencia = (c: Carencia) =>
  json({ error: textoCarencia(c), code: codigoCarencia(c), ...(c.estado === "bloqueada" ? { bloqueadoAte: c.ate } : { executarEm: c.semData ? null : c.ate }) }, 423);
export const erroCarencia = (c: Carencia) => new HttpError(423, textoCarencia(c), codigoCarencia(c));
export async function carenciaDe(env: Env, uid: string): Promise<Carencia | null> {
  const r = await env.DB.prepare(`SELECT ${colunasCarencia("?1")}`).bind(uid).first<LinhaCarencia>();
  return r ? carenciaDaLinha(r) : null;
}

/** A conta pode seguir com este pedido? null = sim; senão, a resposta. Sem método e caminho (MCP, mídia) nada passa. */
export function barreiraDaCarencia(u: AuthUser, metodo?: string, caminho?: string): Response | null {
  if (!u.carencia) return null;
  const livre = u.carencia.estado === "bloqueada" ? livreEmBloqueio : livreEmCarencia;
  return metodo && caminho && livre(metodo, caminho) ? null : respostaCarencia(u.carencia);
}
