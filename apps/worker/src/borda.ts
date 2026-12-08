// #230 (ADR-0018) Limite de requisições na borda, ANTES de qualquer leitura no D1: bindings de Rate Limiting do Workers
// (config da plataforma em wrangler.jsonc, não é dependência npm). Janela de 60 s, aproximada por local; os limites exatos
// (login, escrita, cotas) continuam no D1 atrás (ADR-0012, db.ts).
// Por rota:
// - /api/*: RL_IP (origem) + RL_CONTA (só com cookie de sessão de formato válido).
// - /mcp*: só RL_CONTA, pelo Bearer de formato válido (conectores como claude.ai e ChatGPT chamam de poucos IPs: um limite por origem
//   derrubaria todo mundo junto). Sem Bearer válido: RL_IP.
// - /auth/*, /oauth/authorize|decidir|pedido (navegador): RL_IP + RL_AUTH. Exceção (#228): POST /auth/logout não passa por limite nenhum da borda (sair sempre funciona; é 1 DELETE por cookie).
// - /oauth/token|register|revoke e /.well-known/* (servidor a servidor, poucos IPs): só RL_SRV, teto maior.
// - resto: RL_IP.
// A conta só sai do D1, então a chave é o HMAC (AUTH_PEPPER; sem ele, SHA-256) da credencial de formato válido: conta por credencial, não por pessoa.
// Binding ausente (dev local, testes) ou com erro: a requisição passa. Local = decidido pela config (ehProducao), nunca por cabeçalho.
import { grupoIp } from "@ciclo/core";
import type { Env, LimiteBinding } from "./env.ts";
import { json } from "./http.ts";
import { ehProducao, hmacHex } from "./limites.ts";
import { cookie, sha256Hex } from "./auth.ts";
import { SESSION_COOKIE } from "./auth-conta.ts";

export const BORDA_PERIODO_S = 60;
export const BORDA_MSG = "muitas requisições; tente de novo em instantes";
/** Mesmos formatos que a autenticação aceita (auth.ts TOKEN_RE, oauth.ts ACCESS_RE e a sessão de auth-conta.ts). */
const BEARER_RE = /^ciclo_[0-9a-f]{16}_[0-9a-f]{64}$/;
const SESSAO_RE = /^[0-9a-f]{64}$/;

type Modo = "mcp" | "api" | "navegador" | "servidor" | "geral";
type Categoria = "api" | "mcp" | "auth" | "oauth" | "outra";
const SERVIDOR = new Set(["/oauth/token", "/oauth/register", "/oauth/revoke"]);

/** Modo de limite e categoria fixa para o log (nunca texto da URL). */
function classificar(path: string): { modo: Modo; cat: Categoria } {
  if (path === "/mcp" || path.startsWith("/mcp/")) return { modo: "mcp", cat: "mcp" };
  if (path.startsWith("/api/")) return { modo: "api", cat: "api" };
  if (path.startsWith("/auth/")) return { modo: "navegador", cat: "auth" };
  if (path.startsWith("/oauth/")) return { modo: SERVIDOR.has(path) ? "servidor" : "navegador", cat: "oauth" };
  if (path.startsWith("/.well-known/")) return { modo: "servidor", cat: "oauth" };
  return { modo: "geral", cat: "outra" };
}

async function passa(rl: LimiteBinding | undefined, key: () => Promise<string>): Promise<boolean> {
  if (!rl) return true;
  try { return (await rl.limit({ key: await key() })).success !== false; } catch { return true; } // erro do binding: passa (D1 segue atrás)
}

/** Chave sem dado em claro: HMAC com AUTH_PEPPER (sem ele, SHA-256) de `tipo:valor`. */
async function chave(env: Env, tipo: string, valor: string) {
  const msg = `borda:${tipo}:${valor}`;
  return (env.AUTH_PEPPER ? await hmacHex(env.AUTH_PEPPER, msg) : await sha256Hex(msg)).slice(0, 32);
}

/** null = segue; Response = 429 (genérico, com Retry-After; log só com limite e categoria fixa). */
export async function limiteBorda(req: Request, env: Env): Promise<Response | null> {
  if (!env.RL_IP && !env.RL_AUTH && !env.RL_CONTA && !env.RL_SRV) return null;
  if (!ehProducao(env, req)) return null;
  const path = new URL(req.url).pathname;
  if (req.method === "POST" && path === "/auth/logout") return null;
  const { modo, cat } = classificar(path);
  // sem CF-Connecting-IP válido em produção: todos dividem a chave "sem-origem" (falha fechada de leve)
  const origem = grupoIp(req.headers.get("CF-Connecting-IP") ?? "") ?? "sem-origem";
  const porIp = () => chave(env, "ip", origem);
  const negar = (qual: "ip" | "auth" | "conta" | "servidor") => {
    console.warn("limite_borda", qual, cat);
    const h: Record<string, string> = { "Retry-After": String(BORDA_PERIODO_S) };
    if (path.startsWith("/oauth/")) { // RFC 6749 §5.2 / 4.1.2.1
      if (modo === "servidor") h["Access-Control-Allow-Origin"] = "*";
      return json({ error: "temporarily_unavailable", error_description: BORDA_MSG }, 429, h);
    }
    return json({ error: BORDA_MSG, code: "limite" }, 429, h);
  };

  if (modo === "servidor") return (await passa(env.RL_SRV, porIp)) ? null : negar("servidor");
  if (modo === "mcp") {
    const b = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
    if (BEARER_RE.test(b)) return (await passa(env.RL_CONTA, () => chave(env, "conta", b))) ? null : negar("conta");
    return (await passa(env.RL_IP, porIp)) ? null : negar("ip");
  }
  if (!(await passa(env.RL_IP, porIp))) return negar("ip");
  if (modo === "navegador" && !(await passa(env.RL_AUTH, porIp))) return negar("auth");
  if (modo === "api") {
    const c = cookie(req, SESSION_COOKIE);
    if (c && SESSAO_RE.test(c) && !(await passa(env.RL_CONTA, () => chave(env, "conta", c)))) return negar("conta");
  }
  return null;
}
