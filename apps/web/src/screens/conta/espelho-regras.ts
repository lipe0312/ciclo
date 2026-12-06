import { ESPELHO_MAX_BYTES, ESPELHO_MAX_BYTES_LOTE, lotesDoEspelho, sanitizarEspelho } from "@ciclo/core";
// #186 Regras puras do botão "Carregar espelho" (Conta → Dados): só no staging e resumo só com contagens.
/** O botão só aparece com o ambiente que o servidor diz em /api/health. Produção, túnel e local: nunca. */
export const espelhoVisivel = (ambiente: unknown): boolean => ambiente === "staging";

const TABELA = /^[a-z_]{1,30}$/;
/** "Espelho carregado: session 2 · set_log 7". Só nomes de tabela e números inteiros da resposta; nada mais é repetido. */
export function resumoEspelho(resp: unknown): string {
  const linhas = (resp as { linhas?: unknown } | null)?.linhas;
  const partes = linhas && typeof linhas === "object"
    ? Object.entries(linhas as Record<string, unknown>).filter(([t, n]) => TABELA.test(t) && Number.isInteger(n)).map(([t, n]) => `${t} ${n}`)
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
 *  os seguintes completam). Devolve a frase para o dono, só com a soma das contagens. */
export async function enviarEspelho(texto: string, post: (corpo: unknown, lote: { n: number; de: number }) => Promise<unknown>): Promise<{ ok: boolean; t: string }> {
  const p = prepararEspelho(texto);
  if (!p.ok) return p;
  const soma: Record<string, number> = {};
  for (const [i, corpo] of p.lotes.entries()) {
    const resp = await post(corpo, { n: i + 1, de: p.lotes.length });
    const linhas = (resp as { linhas?: unknown } | null)?.linhas;
    if (linhas && typeof linhas === "object") for (const [t, n] of Object.entries(linhas as Record<string, unknown>)) if (Number.isInteger(n)) soma[t] = (soma[t] ?? 0) + (n as number);
  }
  return { ok: true, t: resumoEspelho({ linhas: soma }) + (p.lotes.length > 1 ? ` (${p.lotes.length} lotes)` : "") };
}
