// #230 (ADR-0018) Limite de requisições na borda, ANTES de qualquer leitura no D1: 3 bindings de Rate Limiting do Workers
// (config da plataforma em wrangler.jsonc, não é dependência npm). Janela de 60 s, aproximada por local; os limites exatos
// (login, escrita, cotas) continuam no D1 atrás (ADR-0012, db.ts).
// - RL_IP: por origem (CF-Connecting-IP, IPv6 pelo /64), todas as rotas. RL_AUTH: por origem em /auth/* e /oauth/*.
// - RL_CONTA: por conta em /api/* e /mcp*. A conta só sai do D1, então a chave é o SHA-256 do cookie de sessão ou do Bearer
//   (um por sessão/token; sem leitura extra). Sem credencial, só vale o limite por origem.
// - Binding ausente (dev local, testes) ou com erro: a requisição passa. Local = decidido pela config (ehProducao), nunca por cabeçalho.
import { grupoIp } from "@ciclo/core";
import type { Env, LimiteBinding } from "./env.ts";
import { json } from "./http.ts";
import { ehProducao } from "./limites.ts";
import { cookie, sha256Hex } from "./auth.ts";
import { SESSION_COOKIE } from "./auth-conta.ts";

export const BORDA_PERIODO_S = 60;
export const BORDA_MSG = "muitas requisições; tente de novo em instantes";

/** Rota sem ids para o log: só os dois primeiros segmentos. */
const rotaDoLog = (path: string) => "/" + path.split("/").filter(Boolean).slice(0, 2).join("/");

async function passa(rl: LimiteBinding | undefined, key: string): Promise<boolean> {
  if (!rl) return true;
  try { return (await rl.limit({ key })).success !== false; } catch { return true; } // erro do binding: passa (cotas e limites do D1 seguem atrás)
}

/** Chave da conta sem o D1: SHA-256 do cookie de sessão (/api) ou do Bearer (/mcp). Nunca o valor puro. */
async function chaveConta(req: Request): Promise<string | null> {
  const b = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const cru = cookie(req, SESSION_COOKIE) || b;
  return cru ? (await sha256Hex(cru.slice(0, 512))).slice(0, 32) : null;
}

/** null = segue; Response = 429 (genérico, com Retry-After; log só com categoria e rota). */
export async function limiteBorda(req: Request, env: Env): Promise<Response | null> {
  if (!env.RL_IP && !env.RL_AUTH && !env.RL_CONTA) return null;
  if (!ehProducao(env, req)) return null;
  const path = new URL(req.url).pathname;
  const origem = grupoIp(req.headers.get("CF-Connecting-IP") ?? "");
  const negar = (categoria: "ip" | "auth" | "conta") => {
    console.warn("limite_borda", categoria, rotaDoLog(path));
    return json({ error: BORDA_MSG, code: "limite" }, 429, { "Retry-After": String(BORDA_PERIODO_S) });
  };
  if (origem) {
    if (!(await passa(env.RL_IP, origem))) return negar("ip");
    if ((path.startsWith("/auth/") || path.startsWith("/oauth/")) && !(await passa(env.RL_AUTH, origem))) return negar("auth");
  }
  if (env.RL_CONTA && (path.startsWith("/api/") || path === "/mcp" || path.startsWith("/mcp/"))) {
    let k: string | null = null;
    try { k = await chaveConta(req); } catch { k = null; }
    if (k && !(await passa(env.RL_CONTA, k))) return negar("conta");
  }
  return null;
}
