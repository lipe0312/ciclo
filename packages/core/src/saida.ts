// #626 Saída que ficou por terminar (o logout falhou no aparelho): o app refaz o logout antes de abrir qualquer dado.

/** O logout terminou? Só 2xx com `ok: true` do nosso servidor (não a página de um portal cativo). Ele nunca responde 401 nessa rota. */
export const saidaConcluida = (status: number, ok: unknown) => status >= 200 && status < 300 && ok === true;
