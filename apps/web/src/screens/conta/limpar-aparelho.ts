// #619 Depois de apagar uma categoria, o aparelho não pode trazer nada de volta: a fila sem internet e o rascunho dos Primeiros passos
// perdem o que recriaria o dado, e as cópias de tela saem. O treino aberto só cai quando a categoria é Treinos. Quem chama recarrega
// o app em seguida, que busca tudo do servidor.
import { perfilSemCategoria, rascunhosSemCategoria, type Categoria } from "@ciclo/core";
import { changed, queue, type Q } from "../../lib/api/index.ts";
import { PURGA, filaSem, type Purga } from "../../lib/api/purga.ts";
import { S } from "../../lib/store/index.ts";
import { CHAVE_RASCUNHOS } from "../../lib/store/dono.ts";
import { descarregar, esquecerDaMemoria } from "../../lib/store/rascunhos.ts";
import { lsGet, lsSet } from "../../lib/util.ts";

const COPIAS = /^ciclo:v1:(srv|evolucao|treinar):/;
const SESSAO = "ciclo:v1:srv:sessao", RASCUNHO = "ciclo:pp-rascunho";

export function limparCopias(categoria: Categoria, conta: string | null) {
  queue.splice(0, queue.length, ...filaSem(queue, categoria, conta));
  changed();
  // #740 e o que está no aparelho sem estar na fila desta aba: o que ainda está no ar (se falhar, não volta) e o que outra aba guardou
  lsSet("ciclo:v1:queue", filaSem(lsGet<Q[]>("ciclo:v1:queue", []), categoria, conta));
  const treinos = categoria === "treinos";
  // o que está em memória não pode ser regravado antes de recarregar
  if (treinos) { Object.assign(S, { session: null, plan: null, past: {}, pastOutra: {} }); S.ui.locked = false; }
  // o rascunho volta ao servidor na próxima abertura: só o da mesma conta é filtrado
  const r = lsGet<{ conta?: string; data?: object } | null>(RASCUNHO, null);
  if (conta && r?.conta === conta && r.data) lsSet(RASCUNHO, { conta, data: perfilSemCategoria(r.data, categoria) });
  // #739 o que foi escrito e não salvo (check-in, comida, academia…) também recriaria o dado; o que está na memória vai antes ao aparelho
  descarregar();
  const g = lsGet<{ conta?: string; itens?: Record<string, { em: number; v: unknown }> } | null>(CHAVE_RASCUNHOS, null);
  if (conta && g?.conta === conta && g.itens) lsSet(CHAVE_RASCUNHOS, { conta, itens: rascunhosSemCategoria(g.itens, categoria) });
  esquecerDaMemoria(categoria); // #757 sem recarregar (resposta incerta), a próxima tecla regravaria o que acabou de sair
  // a marca vai depois dos rascunhos: a outra aba, ao recebê-la (#757), já encontra o aparelho filtrado
  lsSet(PURGA, [...lsGet<Purga[]>(PURGA, []).slice(-8), { em: Date.now(), categoria, conta }]);
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && COPIAS.test(k) && (treinos || k !== SESSAO)) localStorage.removeItem(k); }
  } catch { /* sem storage */ }
}
