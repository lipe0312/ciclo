// #619 Depois de apagar uma categoria, o aparelho não pode trazer nada de volta: a fila sem internet perde o que recriaria o dado e
// as cópias de tela (treino, semana, Hoje, rascunhos) saem. Quem chama recarrega o app em seguida, que busca tudo do servidor.
import type { Categoria } from "@ciclo/core";
import { queue } from "../../lib/api/index.ts";
import { PURGA, filaSem, type Purga } from "../../lib/api/purga.ts";
import { S } from "../../lib/store/index.ts";
import { lsGet, lsSet } from "../../lib/util.ts";

const COPIAS = /^ciclo:(v1:(srv|evolucao|treinar):|pp)/;

export function limparCopias(categoria: Categoria, conta: string | null) {
  queue.splice(0, queue.length, ...filaSem(queue, categoria, conta));
  lsSet("ciclo:v1:queue", queue);
  lsSet(PURGA, [...lsGet<Purga[]>(PURGA, []).slice(-8), { em: Date.now(), categoria, conta }]);
  // o que está em memória não pode ser regravado antes de recarregar
  Object.assign(S, { session: null, plan: null, past: {}, pastOutra: {} });
  S.ui.locked = false;
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && COPIAS.test(k)) localStorage.removeItem(k); }
  } catch { /* sem storage */ }
}
