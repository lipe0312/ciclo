// #619 Depois de apagar uma categoria, a fila sem internet (desta aba e das outras) não pode trazer o dado de volta. Separado da
// limpeza das cópias (screens/conta/limpar-aparelho.ts) para a drenagem da fila não carregar o estado do app junto.
import { filaSemCategoria, type Categoria } from "@ciclo/core";
import { contaNaFila, type Q } from "./index.ts";

/** Marca gravada por quem apagou; cada aba aplica antes de mandar a fila que tem na memória. */
export const PURGA = "ciclo:v1:purga";
export interface Purga { em: number; categoria: Categoria; conta: string | null }

/** A fila sem o que recriaria a categoria; item de outra conta neste aparelho fica como está. */
export const filaSem = (fila: readonly Q[], categoria: Categoria, conta: string | null): Q[] =>
  fila.flatMap((q) => (conta && contaNaFila(q) && contaNaFila(q) !== conta ? [q] : filaSemCategoria([q], categoria)));
