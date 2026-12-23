// #619 Depois de apagar uma categoria, o aparelho não pode trazer nada de volta: a fila sem internet e o rascunho dos Primeiros passos
// perdem o que recriaria o dado, e as cópias de tela saem. O treino aberto só cai quando a categoria é Treinos. Quem chama recarrega
// o app em seguida, que busca tudo do servidor.
import { perfilSemCategoria, type Categoria } from "@ciclo/core";
import { queue } from "../../lib/api/index.ts";
import { PURGA, filaSem, type Purga } from "../../lib/api/purga.ts";
import { S } from "../../lib/store/index.ts";
import { lsGet, lsSet } from "../../lib/util.ts";

const COPIAS = /^ciclo:v1:(srv|evolucao|treinar):/;
const SESSAO = "ciclo:v1:srv:sessao", RASCUNHO = "ciclo:pp-rascunho";

export function limparCopias(categoria: Categoria, conta: string | null) {
  queue.splice(0, queue.length, ...filaSem(queue, categoria, conta));
  lsSet("ciclo:v1:queue", queue);
  lsSet(PURGA, [...lsGet<Purga[]>(PURGA, []).slice(-8), { em: Date.now(), categoria, conta }]);
  const treinos = categoria === "treinos";
  // o que está em memória não pode ser regravado antes de recarregar
  if (treinos) { Object.assign(S, { session: null, plan: null, past: {}, pastOutra: {} }); S.ui.locked = false; }
  // o rascunho volta ao servidor na próxima abertura: só o da mesma conta é filtrado
  const r = lsGet<{ conta?: string; data?: object } | null>(RASCUNHO, null);
  if (conta && r?.conta === conta && r.data) lsSet(RASCUNHO, { conta, data: perfilSemCategoria(r.data, categoria) });
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && COPIAS.test(k) && (treinos || k !== SESSAO)) localStorage.removeItem(k); }
  } catch { /* sem storage */ }
}
