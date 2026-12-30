// #572 Busca de produto por código de barras no Open Food Facts (ADR-0014 e ADR-0025). Só o CÓDIGO sai (nunca a conta, o texto
// ou o IP da pessoa: a chamada é do Worker), pela porta de terceiros, com a autorização do item `transferencia_off`. Timeout de 2 s
// e cache global no D1 (`alimento_externo`, chave = SHA-256 de "offc:<código>"): achado vale 30 dias, "não achado" vale 1 dia
// (o produto pode entrar no OFF depois). Erro de rede, tempo ou redirecionamento não vira cache. Nada do código vai para log.
import { COTA_CODIGO_DIA, MAX_BYTES_OFF, MSG_SEM_COTA_CODIGO, URL_OFF_CODIGO, normalizarProdutoOff, validarCodigo } from "@ciclo/core/comida-codigo";
import type { ProdutoCodigo } from "@ciclo/core/comida-codigo";
import { CACHE_PORCAO_DIAS } from "@ciclo/core/porcao-ia";
import type { Env } from "./env.ts";
import { sha256Hex } from "./auth.ts";
import { HttpError } from "./http.ts";
import { buscarTerceiro } from "./terceiros.ts";
import { contarJanela } from "./limites.ts";

const OFF_TIMEOUT_MS = 2_000;
const DIA = 86_400_000;
const NAO_ACHADO_DIAS = 1;
const UA = "Ciclo/0.1 (app pessoal de treino)";

export type BuscaCodigo = { achado: true; produto: ProdutoCodigo } | { achado: false; motivo: "nao_achado" | "indisponivel" };

/** Código já validado pelo chamador (ou `validarCodigo` aqui recusa com 400). `EnvioNegado` (403) sobe: a tela pede a autorização. */
export async function buscarPorCodigo(env: Env, uid: string, entrada: string, now = Date.now()): Promise<BuscaCodigo> {
  const v = validarCodigo(entrada);
  if (!v.ok) throw new HttpError(400, v.erro);
  const chave = await sha256Hex(`offc:${v.codigo}`);
  const hit = await env.DB.prepare("SELECT resultado, created_at FROM alimento_externo WHERE chave = ?1 AND created_at >= ?2")
    .bind(chave, now - CACHE_PORCAO_DIAS * DIA).first<{ resultado: string; created_at: number }>();
  if (hit) {
    try {
      const r = JSON.parse(hit.resultado) as { produto?: ProdutoCodigo | null };
      if (r.produto) return { achado: true, produto: r.produto };
      if (hit.created_at >= now - NAO_ACHADO_DIAS * DIA) return { achado: false, motivo: "nao_achado" };
    } catch { /* refaz */ }
  }
  // cota diária por conta, só para o que sai do Worker (a chave do contador é o hash do id, nunca o id)
  const espera = await contarJanela(env, `offc:${(await sha256Hex("offc:" + uid)).slice(0, 32)}`, { max: COTA_CODIGO_DIA, windowMs: DIA }, now);
  if (espera) throw new HttpError(429, MSG_SEM_COTA_CODIGO, "cota_codigo", espera);
  let r: Response;
  try {
    r = await buscarTerceiro(env, uid, { recurso: "off", operador: "openfoodfacts" }, URL_OFF_CODIGO(v.codigo), { signal: AbortSignal.timeout(OFF_TIMEOUT_MS), headers: { "User-Agent": UA } });
  } catch (e) {
    if (e instanceof HttpError) throw e; // sem autorização ou recurso desligado: a tela explica e pede
    return { achado: false, motivo: "indisponivel" };
  }
  let produto: ProdutoCodigo | null = null;
  if (r.status === 404) produto = null; // a API v2 responde 404 com status 0 para código que não existe no OFF
  else if (!r.ok) return { achado: false, motivo: "indisponivel" };
  else {
    const corpo = await lerComTeto(r, MAX_BYTES_OFF);
    if (corpo == null) return { achado: false, motivo: "indisponivel" }; // grande demais: não lê o resto nem vira cache
    let json: unknown = null;
    try { json = JSON.parse(corpo); } catch { /* JSON estranho = não achado */ }
    produto = normalizarProdutoOff(json, v.codigo);
  }
  await env.DB.prepare("INSERT INTO alimento_externo (chave, resultado, created_at) VALUES (?1, ?2, ?3) ON CONFLICT(chave) DO UPDATE SET resultado = excluded.resultado, created_at = excluded.created_at")
    .bind(chave, JSON.stringify({ produto }), now).run();
  return produto ? { achado: true, produto } : { achado: false, motivo: "nao_achado" };
}

/** Corpo como texto com teto de bytes, mesmo sem Content-Length; passou do teto = null (e o resto não é baixado). */
async function lerComTeto(r: Response, max: number): Promise<string | null> {
  if (Number(r.headers.get("Content-Length") ?? "0") > max) { await r.body?.cancel().catch(() => {}); return null; }
  const leitor = r.body?.getReader();
  if (!leitor) return "";
  const partes: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await leitor.cancel().catch(() => {}); return null; }
    partes.push(value);
  }
  const tudo = new Uint8Array(total);
  let o = 0;
  for (const p of partes) { tudo.set(p, o); o += p.byteLength; }
  return new TextDecoder().decode(tudo);
}
