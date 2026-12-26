// #740 Envio único (ADR-0026): a chave que o app manda com o registro entra no MESMO lote da escrita. Ou os dois ficam, ou nenhum: o
// reenvio de um pedido que já gravou (resposta perdida, app morto, duas abas) devolve o mesmo id sem gravar de novo.
import { ENVIO_HEADER, ENVIO_VALIDADE_MS, ROTAS_COM_CHAVE, chaveEnvioValida, impressaoDoEnvio } from "@ciclo/core/envio-unico";
import type { Env } from "./env.ts";
import { HttpError, json, lerCorpoLimitado } from "./http.ts";

export interface Envio { chave: string; impressao: string }
/** Tabela (com user_id e id) do registro criado. Constante do código, nunca do pedido. */
type Tabela = "food_log" | "cardio_log" | "pain" | "inbox" | "meal_template" | "plan_edit" | "claude_memory" | "media";

/** A chave do pedido, ou null (rota já idempotente, app antigo). Arquivo: a impressão usa tipo, tamanho e parâmetros, sem ler o corpo. */
export async function lerEnvio(req: Request, rota: string): Promise<Envio | null> {
  const chave = req.headers.get(ENVIO_HEADER);
  if (chave === null || !ROTAS_COM_CHAVE.includes(rota)) return null;
  if (!chaveEnvioValida(chave)) throw new HttpError(400, `${ENVIO_HEADER} inválido`, undefined, undefined, false);
  const url = new URL(req.url);
  const corpo = rota === "POST /api/media" ? `${req.headers.get("Content-Type")}|${req.headers.get("Content-Length")}` : await lerCorpoLimitado(req.clone(), 64 * 1024);
  return { chave, impressao: await impressaoDoEnvio(chave, `${rota} ${url.pathname}${url.search}`, corpo) };
}

/** A resposta de um envio que já gravou nesta conta; null = ainda não gravou. */
export async function jaEnviado(env: Env, uid: string, e: Envio, rota: string): Promise<Response | null> {
  const r = await env.DB.prepare("SELECT impressao, ref FROM envio_unico WHERE user_id = ?1 AND chave = ?2").bind(uid, e.chave).first<{ impressao: string; ref: string | null }>();
  if (!r) return null;
  if (r.impressao !== e.impressao) throw new HttpError(422, "Este envio já foi usado em outro registro. Confira e registre de novo.", "chave_reusada");
  // a foto que a pessoa apagou pode ser enviada de novo
  if (rota === "POST /api/media" && !(await env.DB.prepare("SELECT 1 AS x FROM media WHERE user_id = ?1 AND id = ?2 AND deleted_at IS NULL").bind(uid, r.ref).first())) {
    await env.DB.prepare("DELETE FROM envio_unico WHERE user_id = ?1 AND chave = ?2").bind(uid, e.chave).run();
    return null;
  }
  return json({ ok: true, repetido: true, ...(r.ref ? { id: r.ref } : {}) });
}

/** Para o fim do lote da escrita. Chave repetida quebra a chave primária e desfaz o lote inteiro. Com `tabela`, só marca se o registro
 *  entrou (o INSERT condicionado a um teto pode não gravar nada). Sem envio, nada. */
export function marcarEnvio(env: Env, uid: string, e: Envio | undefined, ref: string | null = null, tabela?: Tabela): D1PreparedStatement[] {
  if (!e) return [];
  return [env.DB.prepare(`INSERT INTO envio_unico (user_id, chave, impressao, ref, criado_em) SELECT ?1, ?2, ?3, ?4, ?5${tabela ? ` WHERE EXISTS (SELECT 1 FROM ${tabela} WHERE user_id = ?1 AND id = ?4)` : ""}`)
    .bind(uid, e.chave, e.impressao, ref, Date.now())];
}

/** Cron: chaves vencidas de todas as contas. */
export const purgeEnvios = (env: Env, agora = Date.now()) =>
  env.DB.prepare("DELETE FROM envio_unico WHERE criado_em < ?1").bind(agora - ENVIO_VALIDADE_MS).run();
