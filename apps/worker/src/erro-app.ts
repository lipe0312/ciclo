// #744 POST /api/erro-app (ADR-0027): o relato do app vira UMA linha no log de observabilidade. No D1 só o contador do limite
// (chave = HMAC da conta, sem o relato; o cron apaga de hora em hora). O index.ts chama já com sessão, Origin e aceite conferidos.
// Fica fora do handleApi de propósito: não gasta a cota de escritas da pessoa nem sobe a versão da conta.
import { RELATO_MAX_BYTES, lerRelatoErro } from "@ciclo/core/erro-app";
import type { Env } from "./env.ts";
import { erroInterno, logarErro, logarRelato } from "./erro-log.ts";
import { HttpError, SECURITY_HEADERS, json, readJson } from "./http.ts";
import { contarJanela, hmacHex } from "./limites.ts";

export const ERRO_APP_PATH = "/api/erro-app";
/** Por conta. A janela não passa da do AUTH_LIMIT, para o purgeAuth apagar o contador. */
export const LIMITE_RELATO = { max: 20, windowMs: 10 * 60_000 } as const;

export async function handleErroApp(req: Request, env: Env, uid: string): Promise<Response> {
  if (req.method !== "POST") return json({ error: "rota não encontrada" }, 404);
  try {
    const chave = `erro:${(await hmacHex(env.AUTH_PEPPER || "ciclo-erro", uid)).slice(0, 32)}`;
    const espera = await contarJanela(env, chave, LIMITE_RELATO);
    if (espera) return json({ error: "muitos relatos; tente de novo mais tarde" }, 429, { "Retry-After": String(espera) });
    const relato = lerRelatoErro(await readJson(req, RELATO_MAX_BYTES));
    if (!relato) throw new HttpError(400, "relato inválido", "relato_invalido", undefined, false);
    logarRelato(relato);
    return new Response(null, { status: 204, headers: SECURITY_HEADERS });
  } catch (e) {
    return e instanceof HttpError ? e.resposta() : erroInterno(logarErro("api", ERRO_APP_PATH, e));
  }
}
