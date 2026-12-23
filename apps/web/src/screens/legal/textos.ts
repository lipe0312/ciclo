// #633 Os textos de docs/legal baixam à parte (só quando uma tela legal ou Meus consentimentos abre). `controlador` vem do
// próprio servidor (/auth/legal): preenche {{CONTROLADOR}} e {{CONTATO}}.
import { useEffect, useState } from "preact/hooks";
import { SERVER, api } from "../../lib/api/index.ts";
import type { DocTexto } from "../../../../../docs/legal/tipos.ts";

export interface Controlador { nome: string | null; email: string | null }
export interface Textos { gerados: readonly DocTexto[]; arquivados: readonly DocTexto[] }

const baixar = (): Promise<Textos> => Promise.all([import("../../../../../docs/legal/gerado/textos.gerado.ts"), import("../../../../../docs/legal/gerado/arquivo.gerado.ts")])
  .then(([g, a]) => ({ gerados: g.LEGAIS, arquivados: a.ARQUIVADOS }));

export function useTextos() {
  const [textos, setTextos] = useState<Textos | null>(null);
  const [falhou, setFalhou] = useState(false);
  const tentar = () => { setFalhou(false); baixar().then(setTextos, () => setFalhou(true)); };
  useEffect(tentar, []);
  return { textos, falhou, tentar };
}
export type EstadoTextos = ReturnType<typeof useTextos>;

/** `dado` definido (mesmo null): quem chamou já cuida de buscar. */
export function useControlador(dado?: Controlador | null): Controlador | null {
  const [c, setC] = useState<Controlador | null>(null);
  useEffect(() => { if (dado === undefined && SERVER) api<{ controlador: Controlador }>("GET", "/auth/legal").then((r) => setC(r.controlador), () => {}); }, []);
  return dado === undefined ? c : dado;
}
