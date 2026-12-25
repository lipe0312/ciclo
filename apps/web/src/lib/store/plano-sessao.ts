// #638 Guarda o plano da sessão no servidor, uma edição por vez por sessão (a 2ª se baseia na 1ª: a ordem não pode trocar no caminho),
// e diz se ainda há uma sendo salva (em voo ou na fila offline). Quem vence ao sincronizar é regra do core (`planoQueVence`).
import { queue, send } from "../api/index.ts";

const emVoo = new Map<string, Promise<void>>();
const caminho = (id: string) => `/api/sessions/${encodeURIComponent(id)}/plan`;

/** Há PUT do plano desta sessão em voo ou na fila offline. */
export const planoSalvando = (id: string) => emVoo.has(id) || queue.some((q) => q.method === "PUT" && q.path === caminho(id));

/** Manda o plano (`plan.versao`, feita sobre `base`). Gravou → `salvou`; recusado pelo servidor → `recusou`. Sem rede: fica na fila. */
export function salvarPlano(id: string, plan: unknown, base: string | null, o: { salvou: () => void; recusou: () => void }) {
  const corpo = { plan: structuredClone(plan), base };
  const vez: Promise<void> = (emVoo.get(id) ?? Promise.resolve())
    .then(() => send<{ saved?: boolean }>("PUT", caminho(id), corpo))
    .then((r) => { if (r?.saved) o.salvou(); }, () => o.recusou())
    .finally(() => { if (emVoo.get(id) === vez) emVoo.delete(id); });
  emVoo.set(id, vez);
}
