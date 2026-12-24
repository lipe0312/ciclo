// Entrega de um arquivo do R2, com Range (o Safari só toca vídeo se o servidor responder 206). Usada pela mídia da conta
// (GET /api/media/:id) e pelos clipes do catálogo (#678). Quem chama já conferiu o acesso e tirou a chave e o tipo do banco.
import { HttpError } from "./http.ts";

export async function servirDoR2(req: Request, bucket: R2Bucket, m: { r2_key: string; mime: string; bytes: number }, extra: Record<string, string>): Promise<Response> {
  const base = { "Content-Type": m.mime, "X-Content-Type-Options": "nosniff", "Accept-Ranges": "bytes", "Content-Security-Policy": "default-src 'none'; media-src 'self'; img-src 'self'; sandbox", ...extra };
  const r = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("Range") ?? "");
  if (r && (r[1] || r[2]) && m.bytes > 0) {
    let start = r[1] ? Number(r[1]) : Math.max(0, m.bytes - Number(r[2])), end = r[1] && r[2] ? Number(r[2]) : m.bytes - 1;
    end = Math.min(end, m.bytes - 1);
    if (start > end || start >= m.bytes) return new Response(null, { status: 416, headers: { ...base, "Content-Range": `bytes */${m.bytes}` } });
    const part = await bucket.get(m.r2_key, { range: { offset: start, length: end - start + 1 } });
    if (!part) throw new HttpError(404, "não encontrado");
    return new Response(part.body, { status: 206, headers: { ...base, "Content-Range": `bytes ${start}-${end}/${m.bytes}`, "Content-Length": String(end - start + 1) } });
  }
  const obj = await bucket.get(m.r2_key);
  if (!obj) throw new HttpError(404, "não encontrado");
  return new Response(obj.body, { headers: base });
}
