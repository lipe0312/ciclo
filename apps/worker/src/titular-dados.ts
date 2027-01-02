// #619 "O que o app guarda de mim" (docs/18 §3.1) e "Quem recebe seus dados" (§3.7): só leitura, só da conta da sessão.
// Contagens por categoria (as tabelas do core, que são as que o apagar leva) e o que está ligado de verdade. Nada de conteúdo sai daqui.
import {
  CAMPOS_DA_CATEGORIA, CATEGORIAS, CHAVES_DA_CATEGORIA, temChaveSql, COPIAS_DA_CATEGORIA, TABELAS_DA_CATEGORIA, chavesDoPerfil, configOpenai, ehProvedorIa, tokenValido, type Categoria,
} from "@ciclo/core";
import { configHaiku } from "@ciclo/core/porcao-ia";
import type { AuthUser, Env } from "./env.ts";
import { json } from "./http.ts";

type Handler = (req: Request, env: Env, params: Record<string, string>, u: AuthUser) => Promise<Response>;
interface Token { created_at: number; last_used_at: number | null }

/** Valor "vazio" de uma coluna, como constante SQL (só constantes do core chegam aqui). */
const lit = (v: string | number | null) => (v === null ? "NULL" : typeof v === "number" ? String(v) : `'${v.replaceAll("'", "''")}'`);
/** O que o apagar da categoria também limpa em tabelas de outra (colunas zeradas e linhas derivadas): sem isto a tela diria "nada". */
const emOutrasTabelas = (c: Categoria) => [
  ...(CAMPOS_DA_CATEGORIA[c] ?? []).map((x) => `EXISTS (SELECT 1 FROM ${x.tabela} WHERE ${x.dono ?? "user_id"} = ?1${x.onde ? ` AND (${x.onde})` : ""} AND NOT (${
    Object.entries(x.vazio).map(([k, v]) => `${k} IS ${lit(v)}`).join(" AND ")}))`),
  ...(CHAVES_DA_CATEGORIA[c] ?? []).map((x) => `EXISTS (SELECT 1 FROM ${x.tabela} WHERE user_id = ?1 AND ${temChaveSql(x)})`),
  ...(COPIAS_DA_CATEGORIA[c] ?? []).map((x) => `EXISTS (SELECT 1 FROM ${x.tabela} WHERE user_id = ?1 AND (${x.onde}))`),
].join(" OR ") || "0";

export function registerTitularDados(on: (method: string, path: string, h: Handler) => void) {
  on("GET", "/api/titular/dados", async (_req, env, _p, u) => {
    const q = (sql: string, ...a: unknown[]) => env.DB.prepare(sql).bind(u.id, ...a), now = Date.now();
    const [contagens, noPerfil, fora, ligado, chaves, tokens] = await env.DB.batch([
      // os nomes de tabela são constantes do core, nunca do usuário
      q(`SELECT ${CATEGORIAS.map((c) => `(${TABELAS_DA_CATEGORIA[c].map((t) => `(SELECT COUNT(*) FROM ${t} WHERE user_id = ?1)`).join(" + ")}) AS ${c}`).join(", ")}`),
      // campos preenchidos no perfil e nas cópias antigas dele (vazio não é dado)
      q(`SELECT DISTINCT j.key AS k FROM (SELECT data FROM profile WHERE user_id = ?1 UNION ALL SELECT data FROM profile_history WHERE user_id = ?1) p, json_each(p.data) j
        WHERE j.value IS NOT NULL AND j.value NOT IN ('', '[]', '{}')`),
      q(`SELECT ${CATEGORIAS.map((c) => `(${emOutrasTabelas(c)}) AS ${c}`).join(", ")}`),
      q(`SELECT EXISTS (SELECT 1 FROM user_google WHERE user_id = ?1) AS google, EXISTS (SELECT 1 FROM push_subscription WHERE user_id = ?1) AS avisos,
        (SELECT espelho_autorizado FROM user WHERE id = ?1) AS espelho`),
      q("SELECT DISTINCT provedor FROM chave_ia WHERE user_id = ?1 AND ativo = 1 ORDER BY provedor"),
      q("SELECT created_at, last_used_at FROM mcp_token WHERE user_id = ?1 AND revoked_at IS NULL AND (expires_at IS NULL OR expires_at > ?2 OR refresh_hash IS NOT NULL)", now),
    ]);
    const n = contagens!.results[0] as Record<Categoria, number>, campos = new Set((noPerfil!.results as { k: string }[]).map((r) => r.k));
    const outras = fora!.results[0] as Record<Categoria, number>;
    const l = ligado!.results[0] as { google: number; avisos: number; espelho: number | null };
    return json({
      categorias: Object.fromEntries(CATEGORIAS.map((c) => [c, { registros: n[c], fora: !!outras[c] || chavesDoPerfil(c).some((k) => campos.has(k)) }])),
      recebe: {
        google: !!l.google, avisos: !!l.avisos, espelho: !!l.espelho,
        chaves: (chaves!.results as { provedor: string }[]).map((r) => r.provedor).filter(ehProvedorIa),
        iaConectada: (tokens!.results as Token[]).some((t) => tokenValido({ createdAt: t.created_at, lastUsedAt: t.last_used_at, revokedAt: null }, now)),
        // a chave é do controlador: vale para toda conta, com ou sem IA conectada pela pessoa
        iaDoApp: [...(configHaiku(env).ligado ? ["anthropic"] : []), ...(configOpenai(env).ligado ? ["openai"] : [])],
      },
    });
  });
}
