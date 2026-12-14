// #419 Preferência "Tabelas no lugar dos gráficos": vale para todo cartão de gráfico e fica neste aparelho (não vai para a conta).
import { useEffect, useState } from "preact/hooks";
import { lsGet, lsSet } from "../util.ts";

const CHAVE = "ciclo.graficos.tabelas";
let ligada = lsGet<boolean>(CHAVE, false) === true;
const ouvintes = new Set<() => void>();

export const tabelasNoLugar = (): boolean => ligada;
export function definirTabelasNoLugar(v: boolean) {
  ligada = v; lsSet(CHAVE, v);
  ouvintes.forEach((f) => f());
}
/** Hook: re-renderiza quando a preferência muda. */
export function useTabelasNoLugar(): boolean {
  const [v, set] = useState(ligada);
  useEffect(() => { const f = () => set(ligada); ouvintes.add(f); f(); return () => { ouvintes.delete(f); }; }, []);
  return v;
}
