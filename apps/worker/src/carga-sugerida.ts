// #249 A carga sugerida para o MCP (ciclo_estado, ciclo_historico, revisão): a MESMA função do app (core: nextTarget), sobre as
// últimas sessões do exercício no local certo (core: escolherHistorico). Só exercícios do catálogo (o `cus_` não tem faixa nem passo).
import { EXERCISE_BY_ID, escolherHistorico, nextTarget } from "@ciclo/core";
import type { SessaoLugar } from "@ciclo/core";

export interface CargaSugerida { kg: number; reps: number; sobe: boolean; motivo: string; academia: string | null }

/** `gymId` undefined = a academia da sessão mais recente (null = sem academia). Sem histórico aqui (aparelho novo na academia) → null. */
export function cargaSugerida(exerciseId: string, sessoes: readonly SessaoLugar[], gymId?: string | null): CargaSugerida | null {
  const ex = EXERCISE_BY_ID[exerciseId];
  if (!ex || !sessoes.length) return null;
  const lugar = gymId === undefined ? [...sessoes].sort((a, b) => b.startedAt - a.startedAt)[0].gymId : gymId;
  const e = escolherHistorico(exerciseId, sessoes, lugar);
  const t = e.ultima ? nextTarget(e.sessoes, ex.r, ex.inc) : null;
  if (!t || !e.ultima) return null;
  const atual = Math.max(...e.ultima.sets.map((s) => s.kg));
  return { kg: t.kg, reps: t.reps, sobe: t.kg > atual, motivo: t.reason, academia: lugar };
}
/** Uma linha curta para o resumo do Claude. */
export const linhaCarga = (c: CargaSugerida) => `${c.sobe ? "subir para" : "manter"} ${c.kg} kg × ${c.reps} · ${c.motivo}`;
