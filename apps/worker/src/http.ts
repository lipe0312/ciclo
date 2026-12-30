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
  status: number; code?: string; retryAfter?: number; humana: boolean;
  /** `code` (opcional) é um motivo curto e estável que o app usa para escolher a mensagem (ex.: transcrição).
   *  `humana` (#452): a frase foi escrita para a pessoa ler (4xx por padrão); só então o app a mostra em vez do texto do mapa.
   *  Os validadores abaixo (campo obrigatório, fora da faixa, JSON inválido) passam `false`: são para o desenvolvedor. */
  constructor(status: number, msg: string, code?: string, retryAfter?: number, humana = status < 500) {
    super(msg); this.status = status; this.code = code; this.retryAfter = retryAfter; this.humana = humana;
  }
  resposta(ref?: string): Response {
    return json({ error: this.message, code: this.code, ...(this.humana ? { msg_humana: true } : {}), ...(ref ? { ref } : {}) }, this.status, this.retryAfter ? { "Retry-After": String(this.retryAfter) } : {});
  }
}

export function json(data: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...SECURITY_HEADERS, ...extra },
  });
}

/** #450/#443 O Content-Type é application/json? Tipo exato (sem diferenciar maiúsculas; parâmetros como charset valem); "application/jsonp"
 *  e valor ambíguo com vírgula ("application/json, text/plain") não passam. Único verificador (readJson e /auth/logout). */
export function tipoJson(contentType: string | null | undefined): boolean {
  const v = contentType ?? "";
  return !v.includes(",") && v.split(";")[0]!.trim().toLowerCase() === "application/json";
}

/** #450 Lê o corpo em blocos e para no teto (sem Content-Length, não materializa o corpo inteiro antes do 413). */
export const lerCorpoLimitado = async (req: Request | Response, maxBytes: number): Promise<string> => new TextDecoder().decode(await lerBytesLimitado(req, maxBytes));
export async function lerBytesLimitado(req: Request | Response, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  if (!req.body) return new Uint8Array(0);
  const leitor = req.body.getReader();
  const blocos: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) { await leitor.cancel().catch(() => {}); throw new HttpError(413, "corpo grande demais", undefined, undefined, false); }
    blocos.push(value);
  }
  const todo = new Uint8Array(total);
  let pos = 0;
  for (const b of blocos) { todo.set(b, pos); pos += b.byteLength; }
  return todo;
}
/** #740 O Content-Length de um envio de arquivo; null = ausente, zero, inválido ou acima do teto: o corpo não pode ser lido. */
export function tamanhoDeclarado(req: Request, maxBytes: number): number | null {
  const v = req.headers.get("Content-Length") ?? "", n = /^\d+$/.test(v) ? Number(v) : 0;
  return n > 0 && n <= maxBytes ? n : null;
}

export async function readJson<T = Record<string, unknown>>(req: Request, maxBytes = 64 * 1024): Promise<T> {
  const len = Number(req.headers.get("Content-Length") ?? "0");
  if (len > maxBytes) throw new HttpError(413, "corpo grande demais", undefined, undefined, false);
  if (!tipoJson(req.headers.get("Content-Type"))) throw new HttpError(415, "use application/json", undefined, undefined, false);
  const text = await lerCorpoLimitado(req, maxBytes);
  try { return JSON.parse(text) as T; } catch { throw new HttpError(400, "JSON inválido", undefined, undefined, false); }
}

/** #66 Corpo application/x-www-form-urlencoded (endpoints OAuth). Aceita JSON também (algumas ferramentas mandam). */
export async function readForm(req: Request, maxBytes = 8 * 1024): Promise<Record<string, string>> {
  const len = Number(req.headers.get("Content-Length") ?? "0");
  if (len > maxBytes) throw new HttpError(413, "corpo grande demais", undefined, undefined, false);
  const ct = req.headers.get("Content-Type") ?? "";
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "corpo grande demais", undefined, undefined, false);
  if (ct.includes("application/json")) {
    let o: unknown;
    try { o = JSON.parse(text); } catch { throw new HttpError(400, "JSON inválido", undefined, undefined, false); }
    if (!o || typeof o !== "object" || Array.isArray(o)) throw new HttpError(400, "corpo inválido", undefined, undefined, false);
    return Object.fromEntries(Object.entries(o).filter(([, v]) => typeof v === "string")) as Record<string, string>;
  }
  if (!ct.includes("application/x-www-form-urlencoded")) throw new HttpError(415, "use application/x-www-form-urlencoded", undefined, undefined, false);
  return Object.fromEntries(new URLSearchParams(text));
}

// ---- validação mínima (sem dependências) ----
export const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
export function str(v: unknown, field: string, max = 500, required = true): string | null {
  if (v == null || v === "") { if (required) throw new HttpError(400, `${field} obrigatório`, undefined, undefined, false); return null; }
  if (typeof v !== "string" || v.length > max) throw new HttpError(400, `${field} inválido`, undefined, undefined, false);
  return v;
}
export function int(v: unknown, field: string, min: number, max: number, required = true): number | null {
  if (v == null) { if (required) throw new HttpError(400, `${field} obrigatório`, undefined, undefined, false); return null; }
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw new HttpError(400, `${field} fora de ${min}..${max}`, undefined, undefined, false);
  return v;
}
export function num(v: unknown, field: string, min: number, max: number, required = true): number | null {
  if (v == null) { if (required) throw new HttpError(400, `${field} obrigatório`, undefined, undefined, false); return null; }
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max) throw new HttpError(400, `${field} fora de ${min}..${max}`, undefined, undefined, false);
  return v;
}
export function oneOf<T extends string>(v: unknown, field: string, opts: readonly T[]): T {
  if (typeof v !== "string" || !opts.includes(v as T)) throw new HttpError(400, `${field} deve ser ${opts.join("|")}`, undefined, undefined, false);
  return v as T;
}
export function date(v: unknown, field = "date"): string {
  if (!isDate(v)) throw new HttpError(400, `${field} deve ser YYYY-MM-DD`, undefined, undefined, false);
  return v;
}
/** #147 Mês no formato AAAA-MM (01 a 12). */
export function mes(v: unknown, field: string): string {
  if (typeof v !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) throw new HttpError(400, `${field} deve ser AAAA-MM`, undefined, undefined, false);
  return v;
}
export const id = () => crypto.randomUUID();

/** #248 Id de academia (o mesmo padrão da rota /api/gyms e dos filtros de histórico). */
export const GYM_ID = /^[a-z0-9_-]{1,40}$/;
