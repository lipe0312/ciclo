// #429 Tirar a última série pendente e desfazer o "não fiz", com "Desfazer" por 5 s. Fora de sessao.ts: só o modo treino e as folhas usam (JS inicial, #64).
import { C, S, commit } from "../../lib/store/index.ts";
import { send } from "../../lib/api/index.ts";
import { toast } from "../../lib/ui/index.tsx";
import { ensureLogs } from "./sessao.ts";

/** #429 Remove a última série pendente (regra no core: `serieRemovivel`) e oferece "Desfazer" por 5 s: a série volta com o que tinha. */
export function dropSet(i: number) {
  const it: C.PlanItem = S.session.plan.items[i], logs = ensureLogs(it);
  if (C.serieRemovivel(logs.map((l) => l.done)) < 0) return;
  const tirada = logs.pop()!, n = logs.length + 1; it.sets = logs.length; commit();
  toast(`Série ${n} removida`, { acao: { rotulo: "Desfazer", fn: () => { if (S.session?.logs[it.exerciseId] === logs && logs.length < 12) { logs.push(tirada); it.sets = logs.length; commit(); } } } });
}
/** #429 Desfaz o "não fiz": o exercício volta a pendente (aqui e no servidor, que refaz o resumo se for o caso). */
export function desfazerNaoFiz(exerciseId: string) {
  const s = S.session; if (!s || !s.skipped[exerciseId]) return;
  delete s.skipped[exerciseId]; commit();
  void send("DELETE", `/api/sessions/${encodeURIComponent(s.id)}/skip/${encodeURIComponent(exerciseId)}`).catch(() => {});
}
