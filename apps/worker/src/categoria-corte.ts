// #646 Depois de apagar uma categoria, o servidor guarda a hora do corte: a escrita feita antes dela, parada na fila de outro aparelho,
// não traz o dado de volta. A regra (qual hora vale e o que sai) é do core; aqui só a leitura e a recusa.
import { categoriasAntes, escritaSemApagadas, textoApagadas, tocaCategoria, type Categoria, type Cortes } from "@ciclo/core";
import { APAGADO_HEADER, FEITA_HEADER, horaDaEscrita, lerFeita } from "@ciclo/core/envio-unico";
import type { Env } from "./env.ts";
import { HttpError, json, lerCorpoLimitado, tipoJson } from "./http.ts";

/** Quando a pessoa apagou cada categoria. O pedido confirmado que ainda não terminou já conta. O comprovado vale para o que foi apagado
 *  antes desta tabela: dele só se sabe o dia, e o começo do dia nunca barra o que veio depois. */
export async function cortesDaConta(env: Env, uid: string): Promise<Cortes> {
  const { results } = await env.DB.prepare(`SELECT categoria, em FROM categoria_corte WHERE user_id = ?1
    UNION ALL SELECT categoria, executar_em FROM pedido_titular WHERE user_id = ?1 AND tipo = 'eliminar_categoria' AND estado IN ('executando', 'executado', 'falhou', 'comprovado') AND executar_em IS NOT NULL`)
    .bind(uid).all<{ categoria: Categoria; em: number }>();
  const cortes: Cortes = {};
  for (const r of results) cortes[r.categoria] = Math.max(cortes[r.categoria] ?? 0, r.em);
  return cortes;
}

/** Para o lote que apaga: o corte existe se, e só se, a categoria foi apagada. Sem a conta (saiu antes de a categoria rodar), nada. */
export const marcarCorte = (env: Env, uid: string, categoria: Categoria, em: number) =>
  env.DB.prepare("INSERT INTO categoria_corte (user_id, categoria, em) SELECT id, ?2, ?3 FROM user WHERE id = ?1 ON CONFLICT(user_id, categoria) DO UPDATE SET em = MAX(em, excluded.em)").bind(uid, categoria, em);

/** A resposta que o app reconhece (avisa a pessoa e relê). */
export const comApagadas = (res: Response, tiradas: readonly Categoria[]): Response => { if (tiradas.length) res.headers.set(APAGADO_HEADER, tiradas.join(",")); return res; };
/** Não sobrou nada da escrita: 409 com o motivo, e nada é gravado. */
export const recusaApagada = (tiradas: readonly Categoria[]) => comApagadas(json({ error: textoApagadas(tiradas), code: "categoria_apagada", msg_humana: true }, 409), tiradas);
/** App de antes desta versão: não diz de quando é a escrita, então não dá para saber se ela é de antes do apagar. */
export const appAntigo = () => new HttpError(409, "O app deste aparelho está desatualizado, e isto ainda não foi salvo. Recarregue o app e tente de novo.", "app_antigo");

/** Confere a escrita com os cortes da conta e chama a rota com o que pode ser gravado. O perfil tem conferência própria (saveProfile). */
export async function semApagadas(req: Request, env: Env, uid: string, rodar: (req: Request) => Promise<Response>): Promise<Response> {
  const path = new URL(req.url).pathname;
  if (!tocaCategoria(req.method, path)) return rodar(req);
  const cortes = await cortesDaConta(env, uid);
  if (!Object.keys(cortes).length) return rodar(req);
  const feita = lerFeita(req.headers.get(FEITA_HEADER));
  const antes = categoriasAntes(cortes, feita ? horaDaEscrita(feita, Date.now()) : 0);
  if (!antes.length) return rodar(req);
  // a rota inteira é de uma categoria: nem precisa do corpo (foto, laudo)
  const inteira = escritaSemApagadas({ method: req.method, path }, antes);
  if (!inteira.item) { if (!feita) throw appAntigo(); return recusaApagada(inteira.tiradas); }
  if (!tipoJson(req.headers.get("Content-Type"))) return rodar(req);
  const texto = await lerCorpoLimitado(req.clone(), 64 * 1024);
  let body: unknown;
  try { body = JSON.parse(texto); } catch { return rodar(req); } // a rota responde o erro de sempre
  if (!body || typeof body !== "object" || Array.isArray(body)) return rodar(req);
  const { item, tiradas } = escritaSemApagadas({ method: req.method, path, body }, antes);
  if (!tiradas.length) return rodar(req);
  if (!feita) throw appAntigo();
  if (!item) return recusaApagada(tiradas);
  const headers = new Headers(req.headers);
  headers.delete("Content-Length");
  return comApagadas(await rodar(new Request(req.url, { method: req.method, headers, body: JSON.stringify(item.body) })), tiradas);
}
