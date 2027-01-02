// #619 Depois de apagar uma categoria, a fila sem internet (desta aba e das outras) não pode trazer o dado de volta. Só baixa quando
// houve algum apagar neste aparelho. #646 O servidor também recusa o que é de antes do apagar: aqui sai só o que com certeza é.
import { filaSemCategoria, type Categoria } from "@ciclo/core";
import { lsGet } from "../util.ts";
import { contaNaFila, type Q } from "./index.ts";

/** Marca gravada por quem apagou; cada aba aplica antes de mandar a fila que tem na memória (lib/api/fila.ts). */
export const PURGA = "ciclo:v1:purga";
/** `feita`: a mesma hora no relógio do servidor. */
export interface Purga { em: number; categoria: Categoria; conta: string | null; feita?: number }

/** O item é da conta que apagou? #774 O sem dono não: ninguém sabe de quem é, então a pessoa responde (#739). O que ela já disse ser
 *  dela vai ao servidor, que decide pela hora e diz o motivo. */
const daConta = (q: Q, conta: string | null) => !!conta && !q.adotado && contaNaFila(q) === conta;
/** A fila sem o que recriaria a categoria. `em` marca os que ficaram: a cópia deles em outra aba larga o dado também. */
export const filaSem = (fila: readonly Q[], categoria: Categoria, conta: string | null, em = Date.now()): Q[] =>
  fila.flatMap((q) => (daConta(q, conta) ? filaSemCategoria([q], categoria).map((x) => ({ ...x, purga: em })) : [q]));

/** Feito antes do apagar? Pelos dois relógios: se discordam (o do aparelho mudou), fica, e o servidor decide. */
const antes = (q: Q, p: Purga) => (q.em ?? 0) <= p.em && (q.feita === undefined || p.feita === undefined || q.feita <= p.feita);
/** Outra aba apagou uma categoria: a fila que esta tem na memória larga o que é de antes. O registrado depois fica. */
export function aplicarPurgas(fila: Q[], mudou: () => void) {
  let mexeu = false;
  for (const p of lsGet<Purga[]>(PURGA, [])) for (const q of [...fila]) {
    if ((q.purga ?? 0) >= p.em || !daConta(q, p.conta) || !antes(q, p)) continue;
    const [fica] = filaSemCategoria([q], p.categoria);
    if (fica) { q.body = fica.body; q.purga = p.em; } else fila.splice(fila.indexOf(q), 1);
    mexeu = true;
  }
  if (mexeu) mudou();
}
