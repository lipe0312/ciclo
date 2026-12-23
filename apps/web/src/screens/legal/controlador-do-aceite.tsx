// #633 O aceite de texto PUBLICADO só se conclui com quem responde pelos dados: nome e contato vindos de /auth/legal. Com os textos
// de hoje nada é pedido. Usado pelo cadastro, pelo re-aceite e pela medição.
import { useEffect, useState } from "preact/hooks";
import { pedeControlador } from "@ciclo/core/textos-vigentes";
import type { DocTextoLegal } from "@ciclo/core/consentimento";
import { api } from "../../lib/api/index.ts";
import { Botao } from "../../lib/ui/botao.tsx";
import { Icon } from "../../lib/ui/index.tsx";
import type { Controlador } from "./textos.ts";

export const SEM_QUEM_RESPONDE = "Não deu para carregar quem responde pelos seus dados. Sem isso o aceite não é concluído.";
/** O controlador completo (nome e contato), ou null. */
export const buscarControlador = (): Promise<Controlador | null> =>
  api<{ controlador?: Controlador }>("GET", "/auth/legal").then((r) => r.controlador ?? null, () => null);
export const completo = (c: Controlador | null): boolean => !!c?.nome && !!c.email;

/** `marcador`: o servidor mandou texto com {{...}} (o app pode estar aberto de antes da publicação). */
export function useControladorDoAceite(docs: readonly (DocTextoLegal | null)[], marcador = false) {
  const precisa = marcador || docs.some((d) => pedeControlador(d));
  const [c, setC] = useState<Controlador | null | undefined>(undefined); // undefined = carregando
  const tentar = () => { setC(undefined); void buscarControlador().then(setC); };
  useEffect(() => { if (precisa) tentar(); }, [precisa]);
  return { controlador: c ?? null, ok: !precisa || completo(c ?? null), carregando: c === undefined, tentar };
}

export function FaltaControlador({ a }: { a: ReturnType<typeof useControladorDoAceite> }) {
  if (a.ok) return null;
  if (a.carregando) return <p class="small sub" role="status">Carregando quem responde pelos seus dados…</p>;
  return <div role="alert"><div class="note warn"><Icon id="warn" /><span>{SEM_QUEM_RESPONDE}</span></div><Botao v="texto" cheio onClick={a.tentar}>Tentar de novo</Botao></div>;
}
