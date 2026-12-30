// #678 Clipes do catálogo de exercícios (ADR-0023): os mesmos arquivos para todas as contas. Só leitura; quem publica é o script do
// dono (scripts/animacoes-publicar.mjs), que usa daqui os temas, os formatos e a chave no R2.
import { EXERCISE_BY_ID } from "@ciclo/core";
import type { Env } from "./env.ts";
import type { Handler } from "./comida.ts";
import { sha256Hex } from "./auth.ts";
import { HttpError, SECURITY_HEADERS, json } from "./http.ts";
import { servirDoR2 } from "./midia-r2.ts";

export const TEMAS_CLIPE = ["escuro", "claro"] as const;
export const MIME_CLIPE = { webm: "video/webm", mp4: "video/mp4", webp: "image/webp" } as const;
export type TemaClipe = (typeof TEMAS_CLIPE)[number];
export type FormatoClipe = keyof typeof MIME_CLIPE;
export type MidiaCatalogo = Record<string, Partial<Record<TemaClipe, Partial<Record<FormatoClipe, string>>>>>;

export const PREFIXO_CATALOGO = "catalogo/";
/** O hash faz parte do nome: conteúdo novo = endereço novo. O CHECK da tabela exige esta mesma forma. */
export const chaveDoClipe = (exercicio: string, tema: string, hash: string, formato: string) => `${PREFIXO_CATALOGO}${exercicio}/${tema}-${hash}.${formato}`;
const ARQUIVO = /^(escuro|claro)-([0-9a-f]{16})\.(webm|mp4|webp)$/;
export const noCatalogo = (exercicio: string) => Object.hasOwn(EXERCISE_BY_ID, exercicio);

/** `private`: a resposta exige login e pode levar o cookie renovado, então nenhum cache compartilhado a guarda (ADR-0023). */
const CACHE_LISTA = "private, no-cache", CACHE_ARQUIVO = "private, max-age=31536000, immutable";

/** If-None-Match: lista de etags, com ou sem W/ (a Cloudflare enfraquece a etag ao comprimir), ou *. */
const semMudanca = (req: Request, etag: string) =>
  (req.headers.get("If-None-Match") ?? "").split(",").map((t) => t.trim().replace(/^W\//, "")).some((t) => t === "*" || t === etag);
const naoMudou = (etag: string, cache: string) => new Response(null, { status: 304, headers: { ...SECURITY_HEADERS, ETag: etag, "Cache-Control": cache } });

async function listarMidia(env: Env): Promise<MidiaCatalogo> {
  const { results } = await env.DB.prepare("SELECT exercicio, tema, formato, r2_key FROM catalogo_midia ORDER BY exercicio, tema, formato")
    .all<{ exercicio: string; tema: TemaClipe; formato: FormatoClipe; r2_key: string }>();
  const midia: MidiaCatalogo = {};
  for (const r of results) if (noCatalogo(r.exercicio)) ((midia[r.exercicio] ??= {})[r.tema] ??= {})[r.formato] = `/api/catalogo/midia/${r.r2_key.slice(PREFIXO_CATALOGO.length)}`;
  return midia;
}

export function registerMidiaCatalogo(on: (method: string, path: string, h: Handler) => void) {
  on("GET", "/api/catalogo/midia", async (req, env) => {
    const corpo = { midia: await listarMidia(env) };
    const etag = `"${await sha256Hex(JSON.stringify(corpo))}"`;
    return semMudanca(req, etag) ? naoMudou(etag, CACHE_LISTA) : json(corpo, 200, { ETag: etag, "Cache-Control": CACHE_LISTA });
  });
  on("GET", "/api/catalogo/midia/:exercicio/:arquivo", async (req, env, p) => {
    if (!env.MEDIA) throw new HttpError(501, "R2 não configurado");
    const [, tema, hash, formato] = ARQUIVO.exec(p.arquivo ?? "") ?? [];
    if (!hash || !noCatalogo(p.exercicio ?? "")) throw new HttpError(404, "não encontrado");
    // a chave e o tamanho vêm do índice; o que veio no endereço só escolhe a linha
    const m = await env.DB.prepare("SELECT r2_key, bytes FROM catalogo_midia WHERE exercicio = ?1 AND tema = ?2 AND formato = ?3 AND hash = ?4")
      .bind(p.exercicio, tema, formato, hash).first<{ r2_key: string; bytes: number }>();
    if (!m) throw new HttpError(404, "não encontrado");
    const etag = `"${hash}"`;
    if (semMudanca(req, etag)) return naoMudou(etag, CACHE_ARQUIVO);
    return servirDoR2(req, env.MEDIA, { ...m, mime: MIME_CLIPE[formato as FormatoClipe] }, { ETag: etag, "Cache-Control": CACHE_ARQUIVO });
  });
}
