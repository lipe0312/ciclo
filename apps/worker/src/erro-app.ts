// #744 POST /api/erro-app (ADR-0027): o relato do app vira UMA linha no log de observabilidade. No D1 só o contador do limite
// (chave = HMAC da conta, sem o relato; o cron apaga de hora em hora). O index.ts chama já com sessão, Origin e aceite conferidos.
// Fica fora do handleApi de propósito: não gasta a cota de escritas da pessoa nem sobe a versão da conta.
import { RELATO_MAX_BYTES, lerRelatoErro } from "@ciclo/core/erro-app";
import type { Env } from "./env.ts";
import { erroInterno, logarErro, logarRelato } from "./erro-log.ts";
import { HttpError, SECURITY_HEADERS, json, readJson } from "./http.ts";
import { ehProducao, hmacHex } from "./limites.ts";

export const ERRO_APP_PATH = "/api/erro-app";
/** Por conta. A janela não passa da do AUTH_LIMIT, para o purgeAuth apagar o contador. */
export const LIMITE_RELATO = { max: 20, windowMs: 10 * 60_000 } as const;

/** Como no limites.ts: em produção e staging só o secret AUTH_PEPPER (sem ele, falha fechado); local usa um fixo. */
function pepper(env: Env, req: Request) {
  if (env.AUTH_PEPPER) return env.AUTH_PEPPER;
  if (ehProducao(env, req)) throw new HttpError(503, "relato indisponível: configuração do servidor incompleta", "config");
  return "ciclo-erro-dev";
}

const publicadas = new WeakMap<object, string[]>();
/** As versões que o servidor conhece: o hash da entrada do app e da página de consentimento que ELE publica agora (e "dev").
 *  Só fica em memória o resultado pronto e completo: resposta que falhou não fica, e ninguém espera a busca de outro pedido. */
async function versoes(env: Env, req: Request): Promise<string[]> {
  const guardadas = publicadas.get(env.ASSETS);
  if (guardadas) return guardadas;
  const porPagina = await Promise.all(["/", "/autorizar"].map(async (p) => {
    try {
      const r = await env.ASSETS.fetch(new Request(new URL(p, req.url)));
      return r.ok ? [...(await r.text()).matchAll(/src="\/assets\/[^"]*-([\w-]{8})\.js"/g)].map((m) => m[1]!) : [];
    } catch { return []; }
  }));
  const todas = ["dev", ...porPagina.flat()];
  if (porPagina.every((h) => h.length)) publicadas.set(env.ASSETS, todas);
  return todas;
}

/** +1 na janela e devolve 0; no teto NÃO grava (como o `contarBalde` do db.ts) e devolve os segundos de espera. */
async function contar(env: Env, chave: string, now = Date.now()): Promise<number> {
  const { max, windowMs } = LIMITE_RELATO, w = now - (now % windowMs);
  const r = await env.DB.prepare(`INSERT INTO auth_rate_limit (key, window_start, count) VALUES (?1, ?2, 1)
    ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window_start = ?2 THEN count + 1 ELSE 1 END, window_start = ?2
    WHERE window_start != ?2 OR count < ?3 RETURNING count`).bind(chave, w, max).first<{ count: number }>();
  return r ? 0 : Math.ceil((w + windowMs - now) / 1000);
}

export async function handleErroApp(req: Request, env: Env, uid: string): Promise<Response> {
  if (req.method !== "POST") return json({ error: "rota não encontrada" }, 404);
  try {
    const chave = `erro:${(await hmacHex(pepper(env, req), `erro:${uid}`)).slice(0, 32)}`;
    const relato = lerRelatoErro(await readJson(req, RELATO_MAX_BYTES), await versoes(env, req));
    if (!relato) throw new HttpError(400, "relato inválido", "relato_invalido", undefined, false); // recusado antes de contar
    const espera = await contar(env, chave);
    if (espera) return json({ error: "muitos relatos; tente de novo mais tarde" }, 429, { "Retry-After": String(espera) });
    logarRelato(relato);
    return new Response(null, { status: 204, headers: SECURITY_HEADERS });
  } catch (e) {
    if (e instanceof HttpError) return e.resposta(e.status >= 500 ? logarErro("api", ERRO_APP_PATH, e) : undefined);
    return erroInterno(logarErro("api", ERRO_APP_PATH, e));
  }
}
