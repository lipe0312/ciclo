// #58 Ambiente de testes: de onde vêm o rpId e a origem do WebAuthn, e qual faixa o app mostra.
// Local (localhost) funciona sem nada; o túnel (cloudflared) chega com outro host e em https.
import { mesmoEmail } from "@ciclo/core";
import type { Env } from "./env.ts";

export type Ambiente = "producao" | "staging" | "tunel";

/** rpId = host da requisição (sem porta). Origem = PUBLIC_ORIGIN, se houver; senão a da requisição. No túnel de dev
 *  (DEV_TUNNEL=1, só passado pelo `npm run dev:tunnel`) o wrangler vê http, então vale o X-Forwarded-Proto do cloudflared. */
export function webauthnWhere(req: Request, env: Pick<Env, "PUBLIC_ORIGIN" | "DEV_TUNNEL">): { rpId: string; origin: string } {
  const u = new URL(req.url);
  const fixa = env.PUBLIC_ORIGIN?.trim();
  // Local e túnel usam o host da requisição (o PUBLIC_ORIGIN do wrangler.jsonc é o de produção e quebraria o passkey no localhost).
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1" || env.DEV_TUNNEL === "1";
  if (fixa && !local) { try { const o = new URL(fixa); if (o.protocol === "https:" || o.hostname === "localhost") return { rpId: o.hostname, origin: o.origin }; } catch { /* ignora valor inválido */ } }
  const https = env.DEV_TUNNEL === "1" && req.headers.get("X-Forwarded-Proto") === "https";
  return { rpId: u.hostname, origin: https ? `https://${u.host}` : u.origin };
}

export const ambiente = (env: Pick<Env, "ENVIRONMENT" | "DEV_TUNNEL">): Ambiente | null =>
  env.ENVIRONMENT === "staging" ? "staging" : env.DEV_TUNNEL === "1" ? "tunel" : null;

/** Staging falha fechado: sem AUTH_PEPPER o /auth/* (POST) não responde (503); o OWNER_SETUP_CODE só é exigido enquanto o primeiro
 *  acesso está aberto (nenhum dono e nenhuma passkey, #174). Depois dele, só o pepper: o runbook manda apagar o código. Produção segue
 *  as regras próprias (#54). (#62: sem OWNER_EMAIL o primeiro acesso simplesmente não abre.) */
export const segredosFaltando = (env: Pick<Env, "ENVIRONMENT" | "AUTH_PEPPER" | "OWNER_SETUP_CODE">, primeiroAcessoAberto = false): string[] =>
  env.ENVIRONMENT === "staging" ? (primeiroAcessoAberto ? (["AUTH_PEPPER", "OWNER_SETUP_CODE"] as const) : (["AUTH_PEPPER"] as const)).filter((k) => !env[k]) : [];
export const msgSegredosFaltando = (falta: string[]) => `ambiente de testes sem ${falta.length > 1 ? "os secrets" : "o secret"} ${falta.join(" e ")}`;

// ---- #174 Valor de mentira em staging/produção: falha fechado (503 `config` no login e nas chaves; o local segue) ----
const DEV_PREFIXO = "dev-nao-usar-";
const OWNER_EMAIL_EXEMPLO = "dono@exemplo.com"; // .dev.vars.example
/** Valores de mentira que já estiveram no `.dev.vars.example` (e as chaves de teste do Turnstile, que sempre passam): nunca valem fora do local. */
const DEV_ANTIGOS = new Set(["troque-por-um-token-de-64-caracteres-hex-gerado-com-openssl-rand", "troque-por-um-codigo-local"]);
export const valorDeDev = (v: string): boolean => {
  const t = v.trim();
  return t.startsWith(DEV_PREFIXO) || DEV_ANTIGOS.has(t) || /^[123]x0{20,}[A-Za-z]{2}$/.test(t);
};
const SEGREDOS_DE_VALOR = ["AUTH_PEPPER", "OWNER_SETUP_CODE", "TURNSTILE_SITE_KEY", "TURNSTILE_SECRET", "GOOGLE_CLIENT_SECRET", "VAPID_PRIVATE_KEY"] as const;
/** Mesma regra do `lerKeks` (core/chaves.ts): base64 PADRÃO (atob) com exatamente 32 bytes; qualquer outra coisa é KEK inválida. */
const kekValida = (v: string): boolean => { try { return atob(v.trim()).length === 32; } catch { return false; } };
/** Nomes de secrets com valor de dev. Nas rotas do cofre, inclui também KEKs inválidas. */
export function segredosInseguros(env: object, { cofre = false } = {}): string[] {
  const e = env as Record<string, unknown>, ruins: string[] = [];
  for (const k of SEGREDOS_DE_VALOR) { const v = e[k]; if (typeof v === "string" && v.trim() && valorDeDev(v)) ruins.push(k); }
  if (mesmoEmail(e.OWNER_EMAIL, OWNER_EMAIL_EXEMPLO)) ruins.push("OWNER_EMAIL");
  if (!cofre) return ruins;
  for (const k of Object.keys(e).sort()) {
    const v = e[k];
    if (/^KEK_V[1-9]$/.test(k) && typeof v === "string" && v.trim() && (valorDeDev(v) || !kekValida(v))) ruins.push(k);
  }
  return ruins;
}
