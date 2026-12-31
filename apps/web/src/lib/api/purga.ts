// #619 Depois de apagar uma categoria, a fila sem internet (desta aba e das outras) não pode trazer o dado de volta. Só baixa quando
// houve algum apagar neste aparelho.
import { filaSemCategoria, type Categoria } from "@ciclo/core";
import { lsGet } from "../util.ts";
import { contaNaFila, type Q } from "./index.ts";

/** Marca gravada por quem apagou; cada aba aplica antes de mandar a fila que tem na memória (lib/api/fila.ts). */
export const PURGA = "ciclo:v1:purga";
export interface Purga { em: number; categoria: Categoria; conta: string | null }

/** A fila sem o que recriaria a categoria; item de outra conta (ou com dono, quando não se sabe qual é a conta), ou que
 *  esta conta já disse não ser dela (#739), fica como está. */
export const filaSem = (fila: readonly Q[], categoria: Categoria, conta: string | null): Q[] =>
  fila.flatMap((q) => ((contaNaFila(q) ? contaNaFila(q) !== conta : !!conta && q.naoDe?.includes(conta)) ? [q] : filaSemCategoria([q], categoria)));

/** Outra aba apagou uma categoria depois que esta abriu: a fila que esta tem na memória não pode trazer o dado de volta. */
const aplicadas = new Set<number>();
export function aplicarPurgas(fila: Q[], mudou: () => void) {
  for (const p of lsGet<Purga[]>(PURGA, [])) {
    if (p.em <= performance.timeOrigin || aplicadas.has(p.em)) continue;
    aplicadas.add(p.em);
    fila.splice(0, fila.length, ...filaSem(fila, p.categoria, p.conta));
    mudou();
  }
}
