import { sanitizarEspelho } from "@ciclo/core";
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

export const ESPELHO_MAX_BYTES = 2 * 1024 * 1024; // o mesmo teto do servidor, medido no corpo sanitizado (o que vai no POST)
const FRASE_GRANDE = "O espelho sanitizado passa de 2 MB: gere o espelho de novo com npm run espelho, com menos histórico.";

/** #210 O navegador sanitiza o arquivo (allowlist do core) e só o resultado sobe ao Worker, que revalida. Erro = frase fixa, sem eco. */
export function prepararEspelho(texto: string): { ok: true; corpo: unknown } | { ok: false; t: string } {
  let bruto: unknown;
  try { bruto = JSON.parse(texto); } catch { return { ok: false, t: "Esse arquivo não é o espelho (.espelho/espelho.json)." }; }
  const r = sanitizarEspelho(bruto);
  if (!r.ok) return { ok: false, t: `Esse arquivo não serve: ${r.erro}.` };
  if (new TextEncoder().encode(JSON.stringify(r.espelho)).length > ESPELHO_MAX_BYTES) return { ok: false, t: FRASE_GRANDE };
  return { ok: true, corpo: r.espelho };
}

/** Único caminho do envio: sanitiza, mede e só então chama `post` com o corpo sanitizado. Devolve a frase para o dono. */
export async function enviarEspelho(texto: string, post: (corpo: unknown) => Promise<unknown>): Promise<{ ok: boolean; t: string }> {
  const p = prepararEspelho(texto);
  if (!p.ok) return p;
  return { ok: true, t: resumoEspelho(await post(p.corpo)) };
}
