// #740 Envio único (ADR-0026): a chave que o app manda com o registro entra no MESMO lote da escrita. Ou os dois ficam, ou nenhum: o
// reenvio de um pedido que já gravou (resposta perdida, app morto, duas abas) devolve o mesmo id sem gravar de novo.
import { ENVIO_HEADER, ENVIO_VALIDADE_MS, ROTAS_COM_CHAVE, chaveEnvioValida, impressaoDoEnvio, resumoSha256 } from "@ciclo/core/envio-unico";
import { MEDIA_MAX_BYTES } from "@ciclo/core";
import type { Env } from "./env.ts";
import { HttpError, json, lerBytesLimitado, lerCorpoLimitado, tamanhoDeclarado } from "./http.ts";

/** `chave` já é o resumo (SHA-256 de conta + chave do pedido): o valor que veio do aparelho não é guardado. */
export interface Envio { chave: string; impressao: string; /** só no arquivo: a impressão nasce quando os bytes são lidos. `pedido` é a chave crua, só em memória */ arquivo?: { pedido: string; alvo: string } }
/** Tabela (com user_id e id) do registro criado. Constante do código, nunca do pedido. */
type Tabela = "food_log" | "cardio_log" | "pain" | "inbox" | "meal_template" | "plan_edit" | "claude_memory" | "media";

/** A chave do pedido, ou null (rota já idempotente, app antigo). Arquivo: o corpo só é lido depois (`imprimirArquivo`).
 *  A impressão usa a chave CRUA, que não é gravada: só com a linha da tabela não dá para testar palpites do que foi registrado. */
export async function lerEnvio(req: Request, uid: string, rota: string): Promise<Envio | null> {
  const pedido = req.headers.get(ENVIO_HEADER);
  if (pedido === null || !ROTAS_COM_CHAVE.includes(rota)) return null;
  if (!chaveEnvioValida(pedido)) throw new HttpError(400, `${ENVIO_HEADER} inválido`, undefined, undefined, false);
  const url = new URL(req.url), chave = await resumoSha256(`${uid}\n${pedido}`), alvo = `${rota} ${url.pathname}${url.search}`;
  if (rota === "POST /api/media") return { chave, impressao: "", arquivo: { pedido, alvo: `${alvo}\n${req.headers.get("Content-Type")}` } };
  return { chave, impressao: await impressaoDoEnvio(pedido, alvo, await lerCorpoLimitado(req.clone(), 64 * 1024)) };
}
/** Impressão da mídia: os bytes que chegaram, resumidos aqui (o tamanho e a chave do aparelho não provam que é o mesmo arquivo). */
export async function imprimirArquivo(e: Envio | undefined, bytes: Uint8Array<ArrayBuffer>) {
  if (e?.arquivo) e.impressao = await impressaoDoEnvio(e.arquivo.pedido, e.arquivo.alvo, await resumoSha256(bytes));
}

/** A resposta de um envio que já gravou nesta conta; null = ainda não gravou. */
export async function jaEnviado(req: Request, env: Env, uid: string, e: Envio): Promise<Response | null> {
  const r = await env.DB.prepare("SELECT impressao, ref FROM envio_unico WHERE user_id = ?1 AND chave = ?2").bind(uid, e.chave).first<{ impressao: string; ref: string | null }>();
  if (!r) return null;
  if (e.arquivo) {
    // a foto que a pessoa apagou pode ser enviada de novo
    if (!(await env.DB.prepare("SELECT 1 AS x FROM media WHERE user_id = ?1 AND id = ?2 AND deleted_at IS NULL").bind(uid, r.ref).first())) {
      await env.DB.prepare("DELETE FROM envio_unico WHERE user_id = ?1 AND chave = ?2").bind(uid, e.chave).run();
      return null;
    }
    if (!e.impressao) {
      const tamanho = tamanhoDeclarado(req, MEDIA_MAX_BYTES);
      if (!tamanho || req.bodyUsed) return null; // sem tamanho válido, a rota responde 413 sem ler o corpo
      await imprimirArquivo(e, await lerBytesLimitado(req, tamanho));
    }
  }
  if (r.impressao !== e.impressao) throw new HttpError(422, "Este envio já foi usado em outro registro. Confira e registre de novo.", "chave_reusada");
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
