// #565 A trava da conta, num ponto só: quem está barrado, o que passa e a resposta 423. A regra é do core (revisao-conta.ts);
// aqui ficam a marca no banco e o encaixe no index.ts, no OAuth, no push, nas rotinas e no export do espelho.
import { CODIGO_REVISAO, MSG_REVISAO, declaraMenorPerfil, livreEmRevisao, prazoRevisao } from "@ciclo/core";
import { foraDaCarencia } from "./conta-carencia.ts";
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

/** #565 + #617 A conta não está em nenhuma das duas travas: é a condição dos caminhos sem pedido (cron, push, Chat, espelho). */
export const contaLiberada = (col: string) => `${foraDaCarencia(col)} AND ${foraDeRevisao(col)}`;

/** Marca a conta e interrompe o pedido (nada mais do que veio é gravado). A marca tira a autorização de espelho e, na primeira
 *  vez, abre a revisão no registro (ação, conta e data: é daí que sai o prazo). A de administração nunca se marca: senão ninguém
 *  liberaria ninguém; para ela o valor cai na recusa normal do validador. */
export async function marcarRevisao(env: Env, uid: string): Promise<void> {
  const [, marca] = await env.DB.batch([
    env.DB.prepare(`INSERT INTO admin_log (user_id, acao, alvo, created_at) SELECT o.id, 'revisao_aberta', a.id, ?2 FROM user o, user a
      WHERE o.role = 'owner' AND a.id = ?1 AND a.role != 'owner' AND a.em_revisao = 0 LIMIT 1`).bind(uid, Date.now()),
    env.DB.prepare("UPDATE user SET em_revisao = 1, espelho_autorizado = 0 WHERE id = ?1 AND role != 'owner'").bind(uid),
  ]);
  if (marca.meta.changes) throw erroRevisao();
}

/** Até quando a administração decide (abertura + prazo); null sem abertura registrada. */
export const sqlAbertura = (col: string) => `(SELECT MAX(created_at) FROM admin_log WHERE acao = 'revisao_aberta' AND alvo = ${col})`;
export async function aberturaRevisao(env: Env, uid: string): Promise<number | null> {
  return (await env.DB.prepare(`SELECT ${sqlAbertura("?1")} AS t`).bind(uid).first<{ t: number | null }>())?.t ?? null;
}
export async function revisaoAte(env: Env, uid: string): Promise<number | null> {
  const t = await aberturaRevisao(env, uid);
  return t ? prazoRevisao(t) : null;
}

/** Perfil que chega (app ou IA) com idade de menor: marca. Vem antes de qualquer outra validação do mesmo corpo. */
export async function barrarPerfilDeMenor(env: Env, uid: string, patch: unknown, confirmado = false): Promise<void> {
  if (!declaraMenorPerfil(patch, {})) return; // sem idade de menor no corpo: nem lê o banco
  const r = await env.DB.prepare("SELECT json_extract(data, '$.age') AS age FROM profile WHERE user_id = ?1").bind(uid).first<{ age: unknown }>();
  if (declaraMenorPerfil(patch, r, confirmado)) await marcarRevisao(env, uid);
}
