// #406 Um foco por vez: o cartão que está sendo editado avisa a conversa, e composer e sugestões saem (decisao-comida §3).
// Cada cartão tem um id; o contador é o número de cartões em edição agora.
import { useEffect, useState } from "preact/hooks";

const ids = new Set<string>();
const subs = new Set<() => void>();

/** `on`: o cartão entrou em edição; `false`: saiu (ou foi desmontado). Repetir não conta duas vezes. */
export function editarCartao(id: string, on: boolean): void {
  const antes = ids.size;
  if (on) ids.add(id); else ids.delete(id);
  if (ids.size !== antes) subs.forEach((f) => f());
}
export const editandoAgora = () => ids.size;
export function useEditando(): number {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return ids.size;
}
