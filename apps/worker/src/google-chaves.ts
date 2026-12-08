// #232 Assinatura do id_token do Google (ASVS V9.1, ADR-0017). As regras (cabeçalho só RS256, leitura do JWKS, max-age e a
// conferência RS256) são do core; aqui só a busca do JWKS (host fixo, sem redirect, com timeout) e o cache dele.
// Cache em dois níveis: memória do isolate e caches.default (no workers.dev o Cache API não guarda nada, então a memória
// é o que segura). Kid fora do cache → busca de novo UMA vez por requisição, com cache: "no-store". Corpo com teto em bytes.
// Chaves indisponíveis → falha fechada ("fora").
// Nada do token vai para o log.
import { GOOGLE_CERTS_URL, cabecalhoIdToken, lerJwksGoogle, precisaBuscarDeNovo, ttlChavesGoogle, verificarIdTokenRs256 } from "@ciclo/core/google";
import type { ChaveGoogle } from "@ciclo/core/google";

const CERTS_TIMEOUT_MS = 5_000;
const CERTS_MAX_BYTES = 64 * 1024;
const ATE = "x-ciclo-ate";

let memoria: { chaves: ChaveGoogle[]; ate: number } | null = null;
/** Esvazia o cache em memória (teste: simula outro isolate). */
export const zerarChavesGoogle = () => { memoria = null; };

const cacheApi = (): Cache | null => (typeof caches !== "undefined" && caches?.default ? caches.default : null);
const chaveCache = () => new Request(GOOGLE_CERTS_URL);

/** Chaves ainda válidas: memória do isolate, depois caches.default. Erro de cache = sem cache. */
async function doCache(now: number): Promise<ChaveGoogle[] | null> {
  if (memoria && memoria.ate > now) return memoria.chaves;
  memoria = null;
  const c = cacheApi();
  if (!c) return null;
  try {
    const r = await c.match(chaveCache());
    if (!r) return null;
    const ate = Number(r.headers.get(ATE));
    const chaves = lerJwksGoogle(await r.json());
    if (!chaves || !Number.isFinite(ate) || ate <= now) return null;
    memoria = { chaves, ate };
    return chaves;
  } catch { return null; }
}

/** Lê o corpo com teto em BYTES (não em caracteres): passou do teto → cancela o resto e devolve null. */
async function corpoComTeto(r: Response, max: number): Promise<Uint8Array | null> {
  const declarado = r.headers.get("Content-Length");
  if (declarado != null && !(/^\d{1,10}$/.test(declarado) && Number(declarado) <= max)) { await r.body?.cancel(); return null; }
  if (!r.body) return new Uint8Array();
  const leitor = r.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) { await leitor.cancel(); return null; }
      partes.push(value);
    }
  } catch { return null; }
  const out = new Uint8Array(total);
  let i = 0;
  for (const p of partes) { out.set(p, i); i += p.byteLength; }
  return out;
}

/** Busca o JWKS do Google. Qualquer falha (rede, timeout, status, corpo grande, JSON ou nenhuma chave boa) → null.
 *  `semCache` (busca extra por kid novo): `cache: "no-store"`, para nenhum cache no caminho devolver o JWKS antigo. */
async function buscar(now: number, semCache = false): Promise<ChaveGoogle[] | null> {
  let r: Response;
  try {
    r = await fetch(GOOGLE_CERTS_URL, {
      method: "GET", redirect: "manual", signal: AbortSignal.timeout(CERTS_TIMEOUT_MS), headers: { Accept: "application/json" },
      ...(semCache ? { cache: "no-store" as const } : {}),
    });
  } catch { return null; }
  if (r.status !== 200) { await r.body?.cancel(); return null; }
  const bytes = await corpoComTeto(r, CERTS_MAX_BYTES);
  if (!bytes) return null;
  let chaves: ChaveGoogle[] | null;
  try { chaves = lerJwksGoogle(JSON.parse(new TextDecoder().decode(bytes))); } catch { return null; }
  if (!chaves) return null;
  const ttl = ttlChavesGoogle(r.headers.get("Cache-Control"), r.headers.get("Age"));
  const c = cacheApi();
  if (ttl > 0) {
    const ate = now + ttl * 1000;
    memoria = { chaves, ate };
    if (c) {
      try {
        await c.put(chaveCache(), new Response(JSON.stringify({ keys: chaves.map((k) => ({ kty: "RSA", use: "sig", alg: "RS256", ...k })) }), {
          headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${ttl}`, [ATE]: String(ate) },
        }));
      } catch { /* sem cache: a próxima busca refaz */ }
    }
  } else {
    // o Google não deixa guardar (ou já venceu no caminho): some da memória E do caches.default, senão o JWKS velho volta
    memoria = null;
    if (c) { try { await c.delete(chaveCache()); } catch { /* nada a apagar */ } }
  }
  return chaves;
}

/** Confere a assinatura do id_token ANTES das claims. ok → só as claims do texto assinado. "fora" = sem chaves (o Google
 *  não respondeu); "token" = assinatura, alg, kid ou formato recusados. */
export async function verificarIdTokenGoogle(jwt: string, now: number): Promise<{ ok: true; claims: Record<string, unknown> } | { ok: false; erro: "fora" | "token" }> {
  const h = cabecalhoIdToken(jwt);
  if (!h.ok) return { ok: false, erro: "token" }; // alg none/HS*/outro: recusa sem nem buscar as chaves
  let buscou = false;
  let chaves = await doCache(now);
  if (!chaves) { chaves = await buscar(now); buscou = true; }
  if (!chaves) return { ok: false, erro: "fora" };
  let v = await verificarIdTokenRs256(jwt, chaves);
  if (precisaBuscarDeNovo(v, buscou)) { // kid fora do cache (ou chave que não importa): UMA busca a mais, sem cache no caminho
    chaves = await buscar(now, true); buscou = true;
    if (!chaves) return { ok: false, erro: "fora" };
    v = await verificarIdTokenRs256(jwt, chaves);
  }
  return v.ok ? { ok: true, claims: v.claims } : { ok: false, erro: "token" };
}
