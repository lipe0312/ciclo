// #617 A trava da conta em carência (docs/18 §4.3), num ponto só: quem está barrado, o que passa e a resposta 423. A regra é do
// core (titular.ts); aqui ficam a leitura no banco e o encaixe no index.ts, no OAuth, no push, nas rotinas e no export do espelho.
// Não há marca na conta: quem bloqueia é o próprio pedido de eliminação (pedido_titular), e o desfazer libera na mesma hora.
import { CODIGO_CARENCIA, ESTADOS_QUE_BLOQUEIAM, livreEmCarencia, mensagemCarencia } from "@ciclo/core";
import type { AuthUser, Env } from "./env.ts";
import { HttpError, json } from "./http.ts";

const BLOQUEIA = ESTADOS_QUE_BLOQUEIAM.map((e) => `'${e}'`).join(", "); // constantes do core, nunca do usuário
const pedidoQueBloqueia = (col: string) => `FROM pedido_titular pt WHERE pt.user_id = ${col} AND pt.tipo = 'eliminar_conta' AND pt.estado IN (${BLOQUEIA})`;
/** Coluna para os SELECTs de autenticação: quando a conta da coluna `col` (constante do código) será apagada, ou NULL. */
export const sqlCarencia = (col: string) => `(SELECT pt.executar_em ${pedidoQueBloqueia(col)})`;
/** Condição SQL dos caminhos sem pedido (cron, push, confirmar categoria): a conta da coluna `col` não está bloqueada. */
export const foraDaCarencia = (col: string) => `NOT EXISTS (SELECT 1 ${pedidoQueBloqueia(col)})`;

export const respostaCarencia = (executarEm: number) => json({ error: mensagemCarencia(executarEm), code: CODIGO_CARENCIA, executarEm }, 423);
export const erroCarencia = (executarEm: number) => new HttpError(423, mensagemCarencia(executarEm), CODIGO_CARENCIA);
export async function carenciaDe(env: Env, uid: string): Promise<number | null> {
  return (await env.DB.prepare(`SELECT ${sqlCarencia("?1")} AS t`).bind(uid).first<{ t: number | null }>())?.t ?? null;
}

/** A conta pode seguir com este pedido? null = sim; senão, a resposta. Sem método e caminho (MCP, mídia) nada passa. */
export function barreiraDaCarencia(u: AuthUser, metodo?: string, caminho?: string): Response | null {
  if (u.carenciaAte == null || (metodo && caminho && livreEmCarencia(metodo, caminho))) return null;
  return respostaCarencia(u.carenciaAte);
}
