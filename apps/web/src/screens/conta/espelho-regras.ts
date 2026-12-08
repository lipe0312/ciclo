import { ESPELHO_MAX_BYTES, ESPELHO_MAX_BYTES_LOTE, ESPELHO_TABELAS, lotesDoEspelho, sanitizarEspelho } from "@ciclo/core/espelho";
// #186 Regras puras do botão "Carregar espelho" (Conta → Dados): só no staging e resumo só com contagens.
/** O botão só aparece com o ambiente que o servidor diz em /api/health. Produção, túnel e local: nunca. */
export const espelhoVisivel = (ambiente: unknown): boolean => ambiente === "staging";

/** #215 Só as tabelas que o espelho conhece (uma chave desconhecida na resposta nunca é repetida na tela). */
const TABELAS: ReadonlySet<string> = new Set(ESPELHO_TABELAS);
/** "Espelho carregado: session 2 · set_log 7". Só nomes de tabela conhecidos e números inteiros da resposta; nada mais é repetido. */
export function resumoEspelho(resp: unknown): string {
  const linhas = (resp as { linhas?: unknown } | null)?.linhas;
  const partes = linhas && typeof linhas === "object"
    ? Object.entries(linhas as Record<string, unknown>).filter(([t, n]) => TABELAS.has(t) && Number.isInteger(n)).map(([t, n]) => `${t} ${n}`)
    : [];
  return partes.length ? `Espelho carregado: ${partes.join(" · ")}` : "Espelho carregado.";
}

// o mesmo teto do servidor (core), medido em cada corpo sanitizado; #215 espelho maior vai em lotes, nunca com o teto maior
const FRASE_GRANDE = "Um registro do espelho passa de 2 MB sozinho: gere o espelho de novo com npm run espelho.";

/** #210 O navegador sanitiza o arquivo (allowlist do core) e só o resultado sobe ao Worker, que revalida. Erro = frase fixa, sem eco.
 *  #215 Espelho grande sai em lotes por tabela (o 1º com perfil e academias), cada um um espelho completo. */
export function prepararEspelho(texto: string): { ok: true; lotes: unknown[] } | { ok: false; t: string } {
  let bruto: unknown;
  try { bruto = JSON.parse(texto); } catch { return { ok: false, t: "Esse arquivo não é o espelho (.espelho/espelho.json)." }; }
  const r = sanitizarEspelho(bruto);
  if (!r.ok) return { ok: false, t: `Esse arquivo não serve: ${r.erro}.` };
  const lotes = lotesDoEspelho(r.espelho, ESPELHO_MAX_BYTES_LOTE);
  if (lotes.some((l) => new TextEncoder().encode(JSON.stringify(l)).length > ESPELHO_MAX_BYTES)) return { ok: false, t: FRASE_GRANDE };
  return { ok: true, lotes };
}

/** Único caminho do envio: sanitiza, mede e só então chama `post` com cada lote sanitizado, um de cada vez (o 1º substitui,
 *  os seguintes completam e levam o token da carga que o lote anterior devolveu). Devolve a frase para o dono, só com a soma
 *  das contagens das tabelas que o espelho conhece. */
export async function enviarEspelho(texto: string, post: (corpo: unknown, lote: { n: number; de: number; carga: string | null }) => Promise<unknown>): Promise<{ ok: boolean; t: string }> {
  const p = prepararEspelho(texto);
  if (!p.ok) return p;
  const soma: Record<string, number> = {};
  let carga: string | null = null;
  for (const [i, corpo] of p.lotes.entries()) {
    const resp = await post(corpo, { n: i + 1, de: p.lotes.length, carga });
    const r = (resp ?? {}) as { linhas?: unknown; carga?: unknown };
    carga = typeof r.carga === "string" && CARGA_RE.test(r.carga) ? r.carga : null;
    if (r.linhas && typeof r.linhas === "object")
      for (const [t, n] of Object.entries(r.linhas as Record<string, unknown>)) if (TABELAS.has(t) && Number.isInteger(n)) soma[t] = (soma[t] ?? 0) + (n as number);
  }
  return { ok: true, t: resumoEspelho({ linhas: soma }) + (p.lotes.length > 1 ? ` (${p.lotes.length} lotes)` : "") };
}
const CARGA_RE = /^[0-9a-f]{16}\.[0-9a-f]{64}$/;
