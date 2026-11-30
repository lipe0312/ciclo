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
