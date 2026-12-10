// Utilidades HTTP: respostas JSON com cabeçalhos de segurança, leitura de corpo com limite, validação leve.

export const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Cache-Control": "no-store",
  // Respostas da API não são página: nada carrega nem embute (a CSP do app fica em apps/web/public/_headers).
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; sandbox",
};

export class HttpError extends Error {
  status: number; code?: string; retryAfter?: number;
  /** `code` (opcional) é um motivo curto e estável que o app usa para escolher a mensagem (ex.: transcrição). */
  constructor(status: number, msg: string, code?: string, retryAfter?: number) {
    super(msg); this.status = status; this.code = code; this.retryAfter = retryAfter;
  }
  resposta(): Response {
    return json({ error: this.message, code: this.code }, this.status, this.retryAfter ? { "Retry-After": String(this.retryAfter) } : {});
  }
}

export function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS, ...extra },
  });
}

export async function readJson<T = Record<string, unknown>>(req: Request, maxBytes = 64 * 1024): Promise<T> {
  const len = Number(req.headers.get("Content-Length") ?? "0");
  if (len > maxBytes) throw new HttpError(413, "corpo grande demais");
  if (!(req.headers.get("Content-Type") ?? "").includes("application/json")) throw new HttpError(415, "use application/json");
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "corpo grande demais");
  try { return JSON.parse(text) as T; } catch { throw new HttpError(400, "JSON inválido"); }
}

/** #66 Corpo application/x-www-form-urlencoded (endpoints OAuth). Aceita JSON também (algumas ferramentas mandam). */
export async function readForm(req: Request, maxBytes = 8 * 1024): Promise<Record<string, string>> {
  const len = Number(req.headers.get("Content-Length") ?? "0");
  if (len > maxBytes) throw new HttpError(413, "corpo grande demais");
  const ct = req.headers.get("Content-Type") ?? "";
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "corpo grande demais");
  if (ct.includes("application/json")) {
    let o: unknown;
    try { o = JSON.parse(text); } catch { throw new HttpError(400, "JSON inválido"); }
    if (!o || typeof o !== "object" || Array.isArray(o)) throw new HttpError(400, "corpo inválido");
    return Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  }
  if (!ct.includes("application/x-www-form-urlencoded")) throw new HttpError(415, "use application/x-www-form-urlencoded");
  return Object.fromEntries(new URLSearchParams(text));
}

// ---- validação mínima (sem dependências) ----
export const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
export function str(v: unknown, field: string, max = 500, required = true): string | null {
  if (v == null || v === "") { if (required) throw new HttpError(400, `${field} obrigatório`); return null; }
  if (typeof v !== "string" || v.length > max) throw new HttpError(400, `${field} inválido`);
  return v;
}
export function int(v: unknown, field: string, min: number, max: number, required = true): number | null {
  if (v == null) { if (required) throw new HttpError(400, `${field} obrigatório`); return null; }
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw new HttpError(400, `${field} fora de ${min}..${max}`);
  return v;
}
export function num(v: unknown, field: string, min: number, max: number, required = true): number | null {
  if (v == null) { if (required) throw new HttpError(400, `${field} obrigatório`); return null; }
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new HttpError(400, `${field} fora de ${min}..${max}`);
  return v;
}
export function oneOf<T extends string>(v: unknown, field: string, opts: readonly T[]): T {
  if (typeof v !== "string" || !opts.includes(v as T)) throw new HttpError(400, `${field} deve ser ${opts.join("|")}`);
  return v as T;
}
export function date(v: unknown, field = "date"): string {
  if (!isDate(v)) throw new HttpError(400, `${field} deve ser YYYY-MM-DD`);
  return v;
}
/** #147 Mês no formato AAAA-MM (01 a 12). */
export function mes(v: unknown, field: string): string {
  if (typeof v !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw new HttpError(400, `${field} deve ser AAAA-MM`);
  return v;
}
export const id = () => crypto.randomUUID();

/** #248 Id de academia (o mesmo padrão da rota /api/gyms e dos filtros de histórico). */
export const GYM_ID = /^[a-z0-9_-]{1,40}$/;
