// #565 A trava da conta, num ponto só: quem está barrado, o que passa e a resposta 423. A regra é do core (revisao-conta.ts);
// aqui ficam a marca no banco e o encaixe no index.ts, no OAuth, no push, nas rotinas e no export do espelho.
import { CODIGO_REVISAO, MSG_REVISAO, declaraMenorPerfil, livreEmRevisao } from "@ciclo/core";
import type { AuthUser, Env } from "./env.ts";
import { HttpError, json } from "./http.ts";

export const respostaRevisao = () => json({ error: MSG_REVISAO, code: CODIGO_REVISAO }, 423);
export const erroRevisao = () => new HttpError(423, MSG_REVISAO, CODIGO_REVISAO);

/** A conta pode seguir com este pedido? null = sim; senão, a resposta. Sem método e caminho (MCP, mídia) nada passa. */
export function barreiraDaConta(u: AuthUser, metodo?: string, caminho?: string): Response | null {
  if (!u.emRevisao || (metodo && caminho && livreEmRevisao(metodo, caminho))) return null;
  return respostaRevisao();
}

/** Condição SQL dos caminhos sem pedido (cron, push): a conta da coluna `col` (constante do código) não está em revisão. */
export const foraDeRevisao = (col: string) => `NOT EXISTS (SELECT 1 FROM user rv WHERE rv.id = ${col} AND rv.em_revisao = 1)`;

/** Marca a conta e interrompe o pedido (nada mais do que veio é gravado). A de administração nunca se marca: senão ninguém
 *  liberaria ninguém; para ela o valor cai na recusa normal do validador. */
export async function marcarRevisao(env: Env, uid: string): Promise<void> {
  const r = await env.DB.prepare("UPDATE user SET em_revisao = 1 WHERE id = ?1 AND role != 'owner'").bind(uid).run();
  if (r.meta.changes) throw erroRevisao();
}

/** Perfil que chega (app ou IA) com idade de menor: marca. Vem antes de qualquer outra validação do mesmo corpo. */
export async function barrarPerfilDeMenor(env: Env, uid: string, patch: unknown): Promise<void> {
  if (!declaraMenorPerfil(patch, {})) return; // sem idade de menor no corpo: nem lê o banco
  const r = await env.DB.prepare("SELECT json_extract(data, '$.age') AS age FROM profile WHERE user_id = ?1").bind(uid).first<{ age: unknown }>();
  if (declaraMenorPerfil(patch, r)) await marcarRevisao(env, uid);
}
