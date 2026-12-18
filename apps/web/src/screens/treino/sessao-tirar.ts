// #429 Tirar a última série pendente e desfazer o "não fiz", com "Desfazer" por 5 s. Fora de sessao.ts: só o modo treino e as folhas usam (JS inicial, #64).
import { C, S, commit } from "../../lib/store/index.ts";
import { send } from "../../lib/api/index.ts";
import { toast } from "../../lib/ui/index.tsx";
import { editedSet, ensureLogs } from "./sessao.ts";

/** #429 Remove a última série pendente (regra no core: `serieRemovivel`) e oferece "Desfazer" por 5 s: a série volta com o que tinha. */
export function dropSet(i: number) {
  const it: C.PlanItem = S.session.plan.items[i], logs = ensureLogs(it);
  if (C.serieRemovivel(logs.map((l) => l.done)) < 0) return;
  const tirada = logs.pop()!, n = logs.length + 1; it.sets = logs.length; commit();
  toast(`Série ${n} removida`, { acao: { rotulo: "Desfazer", fn: () => { if (S.session?.logs[it.exerciseId] === logs && logs.length < 12) { logs.push(tirada); it.sets = logs.length; commit(); } } } });
}
/** Uma fila por exercício para o "não fiz": o Desfazer só manda o DELETE depois que o POST do motivo terminou (senão o motivo reaparece). */
const fila = new Map<string, Promise<unknown>>();
const encadeia = (chave: string, f: () => Promise<unknown>) => { const p = (fila.get(chave) ?? Promise.resolve()).catch(() => {}).then(f); fila.set(chave, p); return p; };
export function marcarNaoFiz(exerciseId: string, reason: string) {
  const s = S.session; if (!s) return;
  void encadeia(`${s.id}:${exerciseId}`, () => send("POST", `/api/sessions/${encodeURIComponent(s.id)}/skip`, { exerciseId, reason })).catch(() => {});
}
/** #429 Desfaz o "não fiz": o exercício volta a pendente aqui e no servidor. Se o servidor recusar, avisa que o Desfazer vale só neste aparelho. */
export function desfazerNaoFiz(exerciseId: string) {
  const s = S.session; if (!s || !s.skipped[exerciseId]) return;
  delete s.skipped[exerciseId]; commit();
  void encadeia(`${s.id}:${exerciseId}`, () => send("DELETE", `/api/sessions/${encodeURIComponent(s.id)}/skip/${encodeURIComponent(exerciseId)}`))
    .catch(() => toast("O Desfazer valeu só neste aparelho: o servidor não respondeu", "erro"));
}

/** #429 Série por tempo no stepper: grava os segundos (1 a 3600) no log, como se tivesse digitado, e corrige se a série já foi feita. */
export function mexerTempo(i: number, k: number, valor: number) {
  const it: C.PlanItem = S.session.plan.items[i], l = ensureLogs(it)[k];
  l.seg = l.segOk = String(Math.max(1, Math.min(3600, Math.round(valor)))); editedSet(i, k);
}

