// #452 Texto de erro para a pessoa: a parte mínima, que vai no JS inicial. O mapa completo (status e código do Worker → frase)
// fica em ./mapa.ts e só baixa quando um pedido falha.

export const SEM_REDE = "Sem conexão. Confira o sinal e tente de novo.";

/** Marca um erro como "mensagem escrita para a pessoa ler" (sem rede, validação; o HttpError já traz `status`). Qualquer outro Error é interno. */
export const erroHumano = <E extends Error>(e: E): E => Object.assign(e, { humano: true });

/** O texto que a tela pode mostrar: só o de erro humano; mensagem de exceção qualquer (stack, "Failed to fetch", JSON) vira `fallback`. */
export const textoDoErro = (e: unknown, fallback: string): string =>
  (e as { humano?: boolean; status?: number } | null)?.humano || (e as { status?: number } | null)?.status ? (e as Error).message : fallback;
